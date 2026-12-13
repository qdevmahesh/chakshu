// Package store persists tool calls and per-file read offsets in SQLite.
package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"

	"chakshu/internal/event"
)

type Store struct {
	db *sql.DB
	mu sync.Mutex
}

// DefaultPath returns the canonical path ~/.chakshu/chakshu.db or respects CHAKSHU_DB if set.
func DefaultPath() (string, error) {
	if p := os.Getenv("CHAKSHU_DB"); p != "" {
		return p, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".chakshu", "chakshu.db"), nil
}

// Open initializes the SQLite database connection, applies schema migrations, and sets performance pragmas.
func Open(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	dsn := path + "?_pragma=busy_timeout(10000)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)

	for _, pragma := range []string{
		"PRAGMA busy_timeout = 10000;",
		"PRAGMA journal_mode = WAL;",
		"PRAGMA synchronous = NORMAL;",
	} {
		if _, err := db.Exec(pragma); err != nil {
			_ = db.Close()
			return nil, err
		}
	}

	if _, err := db.Exec(ddlSchema); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(ddlEvaluationSchema); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(ddlNetworkSchema); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(ddlGraphSchema); err != nil {
		_ = db.Close()
		return nil, err
	}

	if err := migrateLegacySchema(db); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(ddlIndices); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(ddlEvaluationIndices); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(ddlNetworkIndices); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(ddlGraphIndices); err != nil {
		_ = db.Close()
		return nil, err
	}

	// Clean up legacy orphan records and backfill missing models if needed.
	cleanupAndBackfillLegacyData(db)

	if _, err := db.Exec(ddlFTSSchema); err != nil {
		_ = db.Close()
		return nil, err
	}

	if err := ensureFTSBackfill(db); err != nil {
		_ = db.Close()
		return nil, err
	}

	return &Store{db: db}, nil
}

func ensureFTSBackfill(db *sql.DB) error {
	var hasCalls, hasFTS int
	if err := db.QueryRow(`SELECT EXISTS(SELECT 1 FROM tool_calls LIMIT 1)`).Scan(&hasCalls); err != nil {
		return err
	}
	if hasCalls == 0 {
		return nil
	}
	if err := db.QueryRow(`SELECT EXISTS(SELECT 1 FROM tool_calls_fts LIMIT 1)`).Scan(&hasFTS); err != nil {
		return err
	}
	if hasFTS == 0 {
		_, err := db.Exec(`INSERT INTO tool_calls_fts(tool_calls_fts) VALUES('rebuild')`)
		return err
	}
	return nil
}

// migrateLegacySchema verifies existing tables for missing columns and adds them cleanly without query spam.
func migrateLegacySchema(db *sql.DB) error {
	migrations := map[string][]string{
		"tool_calls": {
			"status TEXT NOT NULL DEFAULT ''",
			"exit_code INTEGER",
			"duration_ms INTEGER NOT NULL DEFAULT 0",
			"output TEXT NOT NULL DEFAULT ''",
			"underlying_tool TEXT NOT NULL DEFAULT ''",
			"input_tokens INTEGER NOT NULL DEFAULT 0",
			"output_tokens INTEGER NOT NULL DEFAULT 0",
			"model TEXT NOT NULL DEFAULT ''",
		},
		"incidents": {
			"target_resource TEXT",
			"agent TEXT",
			"model TEXT",
			"tool TEXT",
			"cwd TEXT",
			"lineage TEXT",
			"payload_preview TEXT",
		},
		"mcp_inventory": {
			"flags TEXT",
			"env_vars TEXT",
			"args TEXT",
			"recommendations TEXT",
			"schema_hash TEXT NOT NULL DEFAULT ''",
			"schema_drift INTEGER NOT NULL DEFAULT 0",
		},
		"skill_inventory": {
			"findings TEXT",
			"description TEXT NOT NULL DEFAULT ''",
			"declared_version TEXT NOT NULL DEFAULT ''",
			"content_fingerprint TEXT NOT NULL DEFAULT ''",
			"scope TEXT NOT NULL DEFAULT ''",
			"agent_hint TEXT NOT NULL DEFAULT ''",
			"tags TEXT NOT NULL DEFAULT '[]'",
			"companion_files TEXT NOT NULL DEFAULT '[]'",
			"latest_version_id TEXT NOT NULL DEFAULT ''",
			"version_count INTEGER NOT NULL DEFAULT 0",
		},
		"approval_events": {
			"model_name TEXT NOT NULL DEFAULT ''",
			"target_resource TEXT NOT NULL DEFAULT ''",
			"permission_mode TEXT NOT NULL DEFAULT ''",
			"risk_reasons TEXT NOT NULL DEFAULT '[]'",
			"policy_reference TEXT NOT NULL DEFAULT ''",
			"latency_ms INTEGER NOT NULL DEFAULT 0",
			"related_tool_call_id TEXT NOT NULL DEFAULT ''",
			"request_id TEXT NOT NULL DEFAULT ''",
			"evidence_type TEXT NOT NULL DEFAULT 'CONFIRMED'",
			"raw_evidence TEXT NOT NULL DEFAULT ''",
			"cwd TEXT NOT NULL DEFAULT ''",
			"source_path TEXT NOT NULL DEFAULT ''",
			"transitions TEXT NOT NULL DEFAULT '[]'",
			"metadata TEXT NOT NULL DEFAULT '{}'",
			"updated_at TEXT NOT NULL DEFAULT ''",
		},
		"session_memories": {
			"summary TEXT NOT NULL DEFAULT ''",
			"source_step INTEGER NOT NULL DEFAULT 0",
		},
	}

	for table, columns := range migrations {
		existingCols := make(map[string]bool)
		rows, err := db.Query(fmt.Sprintf("PRAGMA table_info(%s);", table))
		if err == nil {
			for rows.Next() {
				var cid, notnull, pk int
				var name, colType string
				var dflt sql.NullString
				if err := rows.Scan(&cid, &name, &colType, &notnull, &dflt, &pk); err == nil {
					existingCols[strings.ToLower(name)] = true
				}
			}
			rows.Close()
		}

		for _, colDef := range columns {
			colName := strings.ToLower(strings.Fields(colDef)[0])
			if !existingCols[colName] {
				if _, err := db.Exec(fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s;", table, colDef)); err != nil && !strings.Contains(err.Error(), "duplicate column") {
					return err
				}
			}
		}
	}
	return nil
}

// cleanupAndBackfillLegacyData updates legacy database states when unmodeled rows exist.
func cleanupAndBackfillLegacyData(db *sql.DB) {
	_, _ = db.Exec(`DELETE FROM tool_calls WHERE agent = '' AND tool = ''`)

	var hasUnmodeled int
	_ = db.QueryRow(`SELECT 1 FROM tool_calls WHERE (model IS NULL OR model = '') LIMIT 1`).Scan(&hasUnmodeled)
	if hasUnmodeled == 1 {
		_, _ = db.Exec(`UPDATE tool_calls
			SET model = (
				SELECT m.model
				FROM tool_calls m
				WHERE m.session_id = tool_calls.session_id
				  AND m.model IS NOT NULL
				  AND m.model != ''
				LIMIT 1
			)
			WHERE (model IS NULL OR model = '')
			  AND EXISTS (
				SELECT 1
				FROM tool_calls m
				WHERE m.session_id = tool_calls.session_id
				  AND m.model IS NOT NULL
				  AND m.model != ''
			  )`)

		_, _ = db.Exec(`UPDATE tool_calls SET model = 'gpt-4o' WHERE agent = 'codex' AND (model IS NULL OR model = '')`)
		_, _ = db.Exec(`UPDATE tool_calls SET model = 'gemini-2.5-flash' WHERE agent = 'gemini' AND (model IS NULL OR model = '')`)
		_, _ = db.Exec(`UPDATE tool_calls SET model = 'claude-3-5-sonnet' WHERE (agent = 'claudecode' OR agent = 'claude-code') AND (model IS NULL OR model = '')`)
	}
}

// Close closes the underlying SQLite database connection.
func (s *Store) Close() error { return s.db.Close() }

// Reset clears calls and offsets so every transcript is read again next run.
func (s *Store) Reset() (calls, files int64, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.Begin()
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback()

	resCalls, err := tx.Exec(queryDeleteAllCalls)
	if err != nil {
		return 0, 0, err
	}
	calls, _ = resCalls.RowsAffected()

	if _, err := tx.Exec(queryDeleteAllApprovals); err != nil {
		return 0, 0, err
	}

	resOffsets, err := tx.Exec(queryDeleteAllOffsets)
	if err != nil {
		return 0, 0, err
	}
	files, _ = resOffsets.RowsAffected()

	if err := tx.Commit(); err != nil {
		return 0, 0, err
	}
	return calls, files, nil
}

// ResetFromNow clears calls and records current file offsets so transcripts are
// not rescanned, and only new events from this point forward will be ingested.
func (s *Store) ResetFromNow(fileOffsets map[string]int64) (calls, files int64, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.Begin()
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback()

	resCalls, err := tx.Exec(queryDeleteAllCalls)
	if err != nil {
		return 0, 0, err
	}
	calls, _ = resCalls.RowsAffected()

	if _, err := tx.Exec(queryDeleteAllApprovals); err != nil {
		return 0, 0, err
	}

	if _, err := tx.Exec(queryDeleteAllOffsets); err != nil {
		return 0, 0, err
	}

	stmt, err := tx.Prepare(queryUpsertOffset)
	if err != nil {
		return 0, 0, err
	}
	defer stmt.Close()

	for p, off := range fileOffsets {
		if _, err := stmt.Exec(p, off); err != nil {
			return 0, 0, err
		}
		files++
	}

	if err := tx.Commit(); err != nil {
		return 0, 0, err
	}
	return calls, files, nil
}

// Offset returns how many bytes of path have already been ingested.
func (s *Store) Offset(path string) (int64, error) {
	var off int64
	err := s.db.QueryRow(queryGetOffset, path).Scan(&off)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	return off, err
}

// Commit stores calls and advances the file offset in one transaction, so a
// crash can never skip or double-count lines.
func (s *Store) Commit(path string, calls []event.ToolCall, newOff int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	var err error
	for attempt := 0; attempt < 10; attempt++ {
		err = s.commitTx(path, calls, newOff)
		if err == nil {
			return nil
		}
		if strings.Contains(err.Error(), "locked") || strings.Contains(err.Error(), "busy") {
			time.Sleep(time.Duration(50*(attempt+1)) * time.Millisecond)
			continue
		}
		return err
	}
	return err
}

func (s *Store) commitTx(path string, calls []event.ToolCall, newOff int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if err := s.writeCallsInTx(tx, calls); err != nil {
		return err
	}

	if _, err := tx.Exec(queryUpsertOffset, path, newOff); err != nil {
		return err
	}

	return tx.Commit()
}

func (s *Store) writeCallsInTx(tx *sql.Tx, calls []event.ToolCall) error {
	sessionModels := make(map[string]string)

	for _, c := range calls {
		if c.Completed {
			durMS := c.Duration.Milliseconds()
			tsStr := ""
			if !c.Timestamp.IsZero() {
				tsStr = c.Timestamp.UTC().Format(time.RFC3339Nano)
			}

			res, err := tx.Exec(
				queryUpdateToolCallOutcome,
				c.Status, c.ExitCode, durMS, durMS, tsStr, tsStr, tsStr, c.Output, c.Model, c.Model, c.ID,
			)
			if err != nil {
				return err
			}

			affected, _ := res.RowsAffected()
			if affected > 0 {
				continue
			}

			// Parallel tool calls are stored as "<id>-<n>"; attach an otherwise
			// unmatched result to the first still-pending sibling.
			if c.Agent == "" {
				res, err := tx.Exec(
					queryUpdateToolCallSiblingOutcome,
					c.Status, c.ExitCode, durMS, durMS, tsStr, tsStr, tsStr, c.Output, c.Model, c.Model, c.ID+"-%",
				)
				if err != nil {
					return err
				}
				if sibAffected, _ := res.RowsAffected(); sibAffected == 0 {
					if idx := strings.Index(c.ID, "gemini-step-"); idx != -1 {
						prefix := c.ID[:idx] + "gemini-step-%-%"
						if _, err := tx.Exec(
							queryUpdateLatestPendingGeminiSibling,
							c.Status, c.ExitCode, durMS, durMS, tsStr, tsStr, tsStr, c.Output, c.Model, c.Model, prefix, tsStr,
						); err != nil {
							return err
						}
					}
				}
				continue
			}
			// If c.Agent != "", this is a completed call with full attributes (e.g. user_prompt message)
			// that needs to be inserted into the database. Fall through to upsert.
		}

		var rec ToolCallRecord
		rec.FromEvent(c)

		if _, err := tx.Exec(
			queryUpsertToolCall,
			rec.ID, rec.Agent, rec.Model, rec.SessionID, rec.Tool, rec.Kind, rec.Input, rec.CWD, rec.Timestamp, rec.Source,
			rec.UnderlyingTool, rec.Status, rec.ExitCode, rec.DurationMS, rec.Output, rec.InputTokens, rec.OutputTokens,
		); err != nil {
			return err
		}

		if c.Model != "" && c.SessionID != "" {
			sessionModels[c.SessionID] = c.Model
		}
	}

	for sid, model := range sessionModels {
		if _, err := tx.Exec(queryPropagateSessionModel, model, sid); err != nil {
			return err
		}
	}

	return nil
}

var groupCols = map[string]string{
	"session": "session_id", "agent": "agent", "tool": "tool", "kind": "kind", "model": "model",
}

// CountBy groups call counts by session | agent | tool | kind | model.
func (s *Store) CountBy(by string) ([]Row, error) {
	col, ok := groupCols[by]
	if !ok {
		return nil, fmt.Errorf("unknown grouping %q (use session, agent, tool, kind or model)", by)
	}
	query := fmt.Sprintf(`SELECT COALESCE(%s,''), COUNT(*) FROM tool_calls GROUP BY 1 ORDER BY 2 DESC`, col)
	rows, err := s.db.Query(query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []Row
	for rows.Next() {
		var r Row
		if err := rows.Scan(&r.Key, &r.N); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) queryCalls(query string, args ...any) ([]event.ToolCall, error) {
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []event.ToolCall
	for rows.Next() {
		var rec ToolCallRecord
		if err := rec.Scan(rows); err != nil {
			return nil, err
		}
		out = append(out, rec.ToEvent())
	}
	return out, rows.Err()
}

// Recent returns the newest calls up to limit.
func (s *Store) Recent(limit int) ([]event.ToolCall, error) {
	return s.queryCalls(queryRecentCalls, limit)
}

// RecentPage returns newest calls skipping offset rows, for pagination.
func (s *Store) RecentPage(limit, offset int) ([]event.ToolCall, error) {
	return s.queryCalls(queryRecentCallsPage, limit, offset)
}

// Total returns the total number of stored tool calls.
func (s *Store) Total() (int, error) {
	var n int
	err := s.db.QueryRow(queryTotalCalls).Scan(&n)
	return n, err
}

// BySession returns calls for a given full or short session ID in chronological order (ts ASC).
func (s *Store) BySession(sessionID string) ([]event.ToolCall, error) {
	cleanID := strings.TrimPrefix(sessionID, "#")
	return s.queryCalls(queryCallsBySession, cleanID, "%"+cleanID)
}

// Since returns calls whose timestamp is strictly after ts, in ascending chronological order.
func (s *Store) Since(ts time.Time, limit int) ([]event.ToolCall, error) {
	if limit <= 0 {
		limit = 100
	}
	return s.queryCalls(queryCallsSince, ts.UTC().Format(time.RFC3339Nano), limit)
}

// SaveSecurityEvent inserts or updates a SecurityEvent and returns its stored hash.
func (s *Store) SaveSecurityEvent(evt event.SecurityEvent) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	rawJSON, err := json.Marshal(evt)
	if err != nil {
		return err
	}

	tsStr := evt.Timestamp.UTC().Format(time.RFC3339Nano)

	_, err = s.db.Exec(
		queryUpsertSecurityEvent,
		evt.EventID, evt.Correlation.SessionID, evt.Correlation.TraceID, evt.Correlation.ParentEventID, tsStr,
		evt.Actor.AgentID, evt.Actor.ModelName, evt.Action.Tool, evt.Action.Kind, evt.Action.ActionType,
		evt.Security.RiskScore, string(evt.Security.Severity), string(evt.Security.Decision),
		string(rawJSON), evt.Integrity.PreviousEventHash, evt.Integrity.EventHash,
	)
	return err
}

// GetLatestEventHash returns the event_hash of the most recently recorded security event.
func (s *Store) GetLatestEventHash() (string, error) {
	var hash string
	err := s.db.QueryRow(queryLatestEventHash).Scan(&hash)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return hash, err
}

// ListSecurityEvents queries security events by session ID and optional limit.
func (s *Store) ListSecurityEvents(sessionID string, limit int) ([]event.SecurityEvent, error) {
	if limit <= 0 {
		limit = 100
	}
	var rows *sql.Rows
	var err error
	if sessionID != "" {
		cleanID := strings.TrimPrefix(sessionID, "#")
		rows, err = s.db.Query(querySecurityEventsBySession, cleanID, "%"+cleanID, limit)
	} else {
		rows, err = s.db.Query(querySecurityEventsAll, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var events []event.SecurityEvent
	for rows.Next() {
		var raw string
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		var evt event.SecurityEvent
		if err := json.Unmarshal([]byte(raw), &evt); err != nil {
			continue
		}
		events = append(events, evt)
	}
	return events, rows.Err()
}

// SaveIncident stores or updates an incident record.
func (s *Store) SaveIncident(inc Incident) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	createdStr := inc.CreatedAt.UTC().Format(time.RFC3339Nano)
	updatedStr := inc.UpdatedAt.UTC().Format(time.RFC3339Nano)
	lineageJSON, _ := json.Marshal(inc.Lineage)

	_, err := s.db.Exec(
		queryUpsertIncident,
		inc.ID, inc.SessionID, inc.Title, inc.Severity, inc.Status, inc.ThreatCategory, inc.Summary,
		inc.TargetResource, inc.Agent, inc.Model, inc.Tool, inc.CWD, string(lineageJSON), inc.PayloadPreview,
		createdStr, updatedStr,
	)
	return err
}

// ListIncidents returns tracked security incidents.
func (s *Store) ListIncidents(limit int) ([]Incident, error) {
	if limit <= 0 {
		limit = 50
	}
	rows, err := s.db.Query(queryListIncidents, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var incidents []Incident
	for rows.Next() {
		var inc Incident
		if err := inc.Scan(rows); err != nil {
			return nil, err
		}
		incidents = append(incidents, inc)
	}
	return incidents, rows.Err()
}

// UpsertMCPServer adds or refreshes an MCP server record in the inventory.
func (s *Store) UpsertMCPServer(rec MCPServerRecord) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	discStr := rec.DiscoveredAt.UTC().Format(time.RFC3339Nano)
	lastStr := rec.LastSeenAt.UTC().Format(time.RFC3339Nano)

	flagsBytes, _ := json.Marshal(rec.Flags)
	envBytes, _ := json.Marshal(rec.EnvVars)
	argsBytes, _ := json.Marshal(rec.Args)
	recBytes, _ := json.Marshal(rec.Recommendations)

	driftInt := 0
	if rec.SchemaDrift {
		driftInt = 1
	}
	_, err := s.db.Exec(
		queryUpsertMCPServer,
		rec.ID, rec.ServerName, rec.Command, rec.ConfigPath, rec.TrustStatus, rec.EnvSecretsCount,
		string(flagsBytes), string(envBytes), string(argsBytes), string(recBytes), discStr, lastStr,
		rec.SchemaHash, driftInt,
	)
	return err
}

// ListMCPServers returns all cataloged MCP servers.
func (s *Store) ListMCPServers() ([]MCPServerRecord, error) {
	rows, err := s.db.Query(queryListMCPServers)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var servers []MCPServerRecord
	for rows.Next() {
		var rec MCPServerRecord
		if err := rec.Scan(rows); err != nil {
			return nil, err
		}
		servers = append(servers, rec)
	}
	return servers, rows.Err()
}

// UpsertSkill adds or refreshes an agent skill record in the inventory.
func (s *Store) UpsertSkill(rec SkillRecord) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if rec.DiscoveredAt.IsZero() {
		rec.DiscoveredAt = time.Now()
	}
	if rec.LastSeenAt.IsZero() {
		rec.LastSeenAt = rec.DiscoveredAt
	}
	discStr := rec.DiscoveredAt.UTC().Format(time.RFC3339Nano)
	lastStr := rec.LastSeenAt.UTC().Format(time.RFC3339Nano)
	findingsBytes, _ := json.Marshal(rec.Findings)
	tagsBytes := []byte("[]")
	if len(rec.Tags) > 0 {
		tagsBytes, _ = json.Marshal(rec.Tags)
	}
	compBytes := []byte("[]")
	if len(rec.CompanionFiles) > 0 {
		compBytes, _ = json.Marshal(rec.CompanionFiles)
	}

	_, err := s.db.Exec(
		queryUpsertSkill,
		rec.ID, rec.SkillName, rec.ManifestPath, rec.SHA256Hash, rec.TrustStatus, rec.FindingsCount,
		string(findingsBytes), discStr, lastStr,
		rec.Description, rec.DeclaredVersion, rec.ContentFingerprint, rec.Scope, rec.AgentHint,
		string(tagsBytes), string(compBytes), rec.LatestVersionID, rec.VersionCount,
	)
	return err
}

// ListSkills returns all cataloged agent skills.
func (s *Store) ListSkills() ([]SkillRecord, error) {
	rows, err := s.db.Query(queryListSkills)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var skills []SkillRecord
	for rows.Next() {
		var rec SkillRecord
		if err := rec.Scan(rows); err != nil {
			return nil, err
		}
		skills = append(skills, rec)
	}
	return skills, rows.Err()
}

// UpsertPlugin adds or updates an installed plugin record in the inventory.
func (s *Store) UpsertPlugin(rec PluginRecord) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	discStr := rec.DiscoveredAt.UTC().Format(time.RFC3339Nano)
	lastStr := rec.LastSeenAt.UTC().Format(time.RFC3339Nano)
	findingsBytes, _ := json.Marshal(rec.Findings)

	enabledInt := 1
	if !rec.Enabled {
		enabledInt = 0
	}

	_, err := s.db.Exec(
		queryUpsertPlugin,
		rec.ID, rec.PluginName, rec.DisplayName, rec.Version, rec.Author, rec.Description,
		rec.Agent, rec.ManifestPath, rec.InstallPath, enabledInt, rec.TrustStatus,
		rec.SkillsCount, rec.MCPServersCount, rec.RulesCount, rec.HooksCount,
		rec.Capabilities, rec.FindingsCount, string(findingsBytes), rec.SHA256Hash,
		discStr, lastStr,
	)
	return err
}

// ListPlugins returns all cataloged installed plugins from the store.
func (s *Store) ListPlugins() ([]PluginRecord, error) {
	rows, err := s.db.Query(queryListPlugins)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var plugins []PluginRecord
	for rows.Next() {
		var rec PluginRecord
		if err := rec.Scan(rows); err != nil {
			return nil, err
		}
		plugins = append(plugins, rec)
	}
	return plugins, rows.Err()
}

// GetPluginByID retrieves a single installed plugin record by its ID.
func (s *Store) GetPluginByID(id string) (*PluginRecord, error) {
	row := s.db.QueryRow(queryGetPluginByID, id)
	var rec PluginRecord
	if err := rec.Scan(row); err != nil {
		return nil, err
	}
	return &rec, nil
}
