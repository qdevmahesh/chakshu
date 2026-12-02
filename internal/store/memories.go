package store

import (
	"fmt"
	"strings"
	"time"
)

// SessionMemoryRecord represents an extracted technical decision, constraint, workaround, or dead end.
type SessionMemoryRecord struct {
	ID           string    `json:"id"`
	SessionID    string    `json:"session_id"`
	SourceCallID string    `json:"source_call_id"`
	Agent        string    `json:"agent"`
	MemoryType   string    `json:"memory_type"`
	Title        string    `json:"title"`
	Content      string    `json:"content"`
	FilePath     string    `json:"file_path"`
	Status       string    `json:"status"`
	UserState    string    `json:"user_state"`
	Confidence   float64   `json:"confidence"`
	TriggeredBy  string    `json:"triggered_by"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// MemoryEdgeRecord links an extracted memory to a session, file, or superseded memory.
type MemoryEdgeRecord struct {
	ID           string    `json:"id"`
	FromMemoryID string    `json:"from_memory_id"`
	Relation     string    `json:"relation"`
	ToTarget     string    `json:"to_target"`
	CreatedAt    time.Time `json:"created_at"`
}

// UpsertSessionMemories persists extracted session memories and provenance edges,
// preserving any user-reviewed state (pinned, verified, dismissed).
func (s *Store) UpsertSessionMemories(memories []SessionMemoryRecord, edges []MemoryEdgeRecord) error {
	if len(memories) == 0 && len(edges) == 0 {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	const upsertMem = `
INSERT INTO session_memories (
	id, session_id, source_call_id, agent, memory_type, title, content, file_path,
	status, user_state, confidence, triggered_by, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	title = excluded.title,
	content = excluded.content,
	file_path = CASE WHEN excluded.file_path != '' THEN excluded.file_path ELSE session_memories.file_path END,
	confidence = CASE WHEN excluded.confidence > session_memories.confidence THEN excluded.confidence ELSE session_memories.confidence END,
	triggered_by = excluded.triggered_by,
	updated_at = excluded.updated_at;`

	for _, m := range memories {
		if m.CreatedAt.IsZero() {
			m.CreatedAt = time.Now().UTC()
		}
		if m.UpdatedAt.IsZero() {
			m.UpdatedAt = m.CreatedAt
		}
		if m.Status == "" {
			m.Status = "active"
		}
		if m.UserState == "" {
			m.UserState = "unreviewed"
		}
		if _, err := tx.Exec(
			upsertMem,
			m.ID, m.SessionID, m.SourceCallID, m.Agent, m.MemoryType, m.Title, m.Content, m.FilePath,
			m.Status, m.UserState, m.Confidence, m.TriggeredBy,
			m.CreatedAt.UTC().Format(time.RFC3339Nano),
			m.UpdatedAt.UTC().Format(time.RFC3339Nano),
		); err != nil {
			return err
		}
	}

	const upsertEdge = `
INSERT OR IGNORE INTO memory_edges (id, from_memory_id, relation, to_target, created_at)
VALUES (?, ?, ?, ?, ?);`
	for _, e := range edges {
		if e.CreatedAt.IsZero() {
			e.CreatedAt = time.Now().UTC()
		}
		if _, err := tx.Exec(upsertEdge, e.ID, e.FromMemoryID, e.Relation, e.ToTarget, e.CreatedAt.UTC().Format(time.RFC3339Nano)); err != nil {
			return err
		}
	}

	return tx.Commit()
}

// ListSessionMemories returns extracted memories filtered optionally by session, type, and user state.
func (s *Store) ListSessionMemories(sessionID, memoryType, userState string, limit int) ([]SessionMemoryRecord, error) {
	if limit <= 0 {
		limit = 100
	}
	var where []string
	var args []any
	if sessionID != "" {
		clean := strings.TrimPrefix(sessionID, "#")
		where = append(where, "(session_id = ? OR session_id LIKE ?)")
		args = append(args, clean, "%"+clean+"%")
	}
	if memoryType != "" && memoryType != "all" {
		where = append(where, "LOWER(memory_type) = LOWER(?)")
		args = append(args, memoryType)
	}
	if userState != "" && userState != "all" {
		where = append(where, "LOWER(user_state) = LOWER(?)")
		args = append(args, userState)
	}

	q := `SELECT id, session_id, source_call_id, agent, memory_type, title, content, file_path, status, user_state, confidence, triggered_by, created_at, updated_at FROM session_memories`
	if len(where) > 0 {
		q += " WHERE " + strings.Join(where, " AND ")
	}
	q += " ORDER BY CASE user_state WHEN 'pinned' THEN 0 WHEN 'verified' THEN 1 WHEN 'unreviewed' THEN 2 ELSE 3 END, updated_at DESC LIMIT ?"
	args = append(args, limit)

	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []SessionMemoryRecord
	for rows.Next() {
		var r SessionMemoryRecord
		var createdStr, updatedStr string
		if err := rows.Scan(
			&r.ID, &r.SessionID, &r.SourceCallID, &r.Agent, &r.MemoryType,
			&r.Title, &r.Content, &r.FilePath, &r.Status, &r.UserState,
			&r.Confidence, &r.TriggeredBy, &createdStr, &updatedStr,
		); err != nil {
			return nil, err
		}
		r.CreatedAt, _ = time.Parse(time.RFC3339Nano, createdStr)
		r.UpdatedAt, _ = time.Parse(time.RFC3339Nano, updatedStr)
		out = append(out, r)
	}
	return out, rows.Err()
}

// UpdateSessionMemoryState updates user_state (pinned, verified, dismissed, unreviewed) for a memory.
func (s *Store) UpdateSessionMemoryState(id, userState string) error {
	switch strings.ToLower(strings.TrimSpace(userState)) {
	case "pinned", "verified", "dismissed", "unreviewed":
	default:
		return fmt.Errorf("invalid user_state %q", userState)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(
		`UPDATE session_memories SET user_state = ?, updated_at = ? WHERE id = ?`,
		strings.ToLower(strings.TrimSpace(userState)),
		time.Now().UTC().Format(time.RFC3339Nano),
		id,
	)
	return err
}

// UpdateSessionMemoryStatus updates lifecycle status (active, stale, superseded, contradicted).
func (s *Store) UpdateSessionMemoryStatus(id, status string) error {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "active", "stale", "superseded", "contradicted":
	default:
		return fmt.Errorf("invalid status %q", status)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(
		`UPDATE session_memories SET status = ?, updated_at = ? WHERE id = ?`,
		strings.ToLower(strings.TrimSpace(status)),
		time.Now().UTC().Format(time.RFC3339Nano),
		id,
	)
	return err
}
