package store

import (
	"fmt"
	"strings"
	"unicode"

	"chakshu/internal/event"
)

// SearchOptions configures full-text search across stored tool calls.
type SearchOptions struct {
	Query     string
	Agent     string
	SessionID string
	Kind      string
	Limit     int
	Offset    int
}

// SearchResult represents a single FTS5-matched tool call with snippet and BM25 rank.
type SearchResult struct {
	Call    event.ToolCall `json:"call"`
	Snippet string         `json:"snippet"`
	Rank    float64        `json:"rank"`
}

// SearchCalls executes a full-text search over tool_calls_fts with optional filters.
func (s *Store) SearchCalls(opts SearchOptions) ([]SearchResult, int, error) {
	ftsQuery := sanitizeFTSQuery(opts.Query)
	if ftsQuery == "" {
		return nil, 0, nil
	}

	limit := opts.Limit
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	offset := opts.Offset
	if offset < 0 {
		offset = 0
	}

	whereParts := []string{"tool_calls_fts MATCH ?"}
	args := []any{ftsQuery}

	if opts.Agent != "" {
		whereParts = append(whereParts, "LOWER(tc.agent) = LOWER(?)")
		args = append(args, opts.Agent)
	}
	if opts.SessionID != "" {
		cleanID := strings.TrimPrefix(opts.SessionID, "#")
		whereParts = append(whereParts, "(tc.session_id = ? OR tc.session_id LIKE ?)")
		args = append(args, cleanID, "%"+cleanID+"%")
	}
	if opts.Kind != "" {
		whereParts = append(whereParts, "LOWER(tc.kind) = LOWER(?)")
		args = append(args, opts.Kind)
	}

	whereClause := strings.Join(whereParts, " AND ")

	var total int
	countSQL := fmt.Sprintf(`
SELECT COUNT(*)
FROM tool_calls_fts
JOIN tool_calls tc ON tc.rowid = tool_calls_fts.rowid
WHERE %s`, whereClause)
	if err := s.db.QueryRow(countSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	if total == 0 {
		return nil, 0, nil
	}

	selectSQL := fmt.Sprintf(`
SELECT
  tc.id, tc.agent, COALESCE(tc.model,''), COALESCE(tc.session_id,''), tc.tool, tc.kind,
  COALESCE(tc.input,''), COALESCE(tc.cwd,''), COALESCE(tc.ts,''), COALESCE(tc.status,''),
  tc.exit_code, COALESCE(tc.duration_ms,0), COALESCE(tc.output,''),
  COALESCE(tc.underlying_tool,''), COALESCE(tc.input_tokens,0), COALESCE(tc.output_tokens,0),
  COALESCE(NULLIF(snippet(tool_calls_fts, 4, '[[', ']]', '...', 20), ''),
           NULLIF(snippet(tool_calls_fts, 5, '[[', ']]', '...', 20), ''),
           snippet(tool_calls_fts, -1, '[[', ']]', '...', 20)),
  bm25(tool_calls_fts)
FROM tool_calls_fts
JOIN tool_calls tc ON tc.rowid = tool_calls_fts.rowid
WHERE %s
ORDER BY bm25(tool_calls_fts), tc.ts DESC
LIMIT ? OFFSET ?`, whereClause)

	queryArgs := append(append([]any{}, args...), limit, offset)
	rows, err := s.db.Query(selectSQL, queryArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var results []SearchResult
	for rows.Next() {
		var rec ToolCallRecord
		var snippet string
		var rank float64
		if err := rows.Scan(
			&rec.ID, &rec.Agent, &rec.Model, &rec.SessionID, &rec.Tool, &rec.Kind,
			&rec.Input, &rec.CWD, &rec.Timestamp, &rec.Status, &rec.ExitCode,
			&rec.DurationMS, &rec.Output, &rec.UnderlyingTool, &rec.InputTokens, &rec.OutputTokens,
			&snippet, &rank,
		); err != nil {
			return nil, 0, err
		}
		results = append(results, SearchResult{
			Call:    rec.ToEvent(),
			Snippet: snippet,
			Rank:    rank,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return results, total, nil
}

// sanitizeFTSQuery converts arbitrary developer search input (paths, symbols, phrases)
// into safe FTS5 MATCH tokens so punctuation never causes syntax errors.
func sanitizeFTSQuery(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}

	var tokens []string
	var cur strings.Builder
	inQuotes := false

	flush := func() {
		tok := strings.TrimSpace(cur.String())
		cur.Reset()
		if tok == "" {
			return
		}
		escaped := strings.ReplaceAll(tok, `"`, `""`)
		tokens = append(tokens, `"`+escaped+`"`)
	}

	for _, r := range raw {
		switch {
		case r == '"':
			if inQuotes {
				flush()
				inQuotes = false
			} else {
				flush()
				inQuotes = true
			}
		case unicode.IsSpace(r) && !inQuotes:
			flush()
		default:
			cur.WriteRune(r)
		}
	}
	flush()

	return strings.Join(tokens, " ")
}
