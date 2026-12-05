package store

import (
	"fmt"
	"path/filepath"
	"strings"
	"time"
)

// SessionMemoryRecord represents an extracted technical decision, constraint, workaround, or dead end.
type SessionMemoryRecord struct {
	ID           string    `json:"id"`
	SessionID    string    `json:"session_id"`
	SourceCallID string    `json:"source_call_id"`
	SourceStep   int       `json:"source_step,omitempty"`
	Agent        string    `json:"agent"`
	MemoryType   string    `json:"memory_type"`
	Title        string    `json:"title"`
	Summary      string    `json:"summary,omitempty"`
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
	id, session_id, source_call_id, source_step, agent, memory_type, title, summary, content, file_path,
	status, user_state, confidence, triggered_by, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	source_step = CASE WHEN excluded.source_step > 0 THEN excluded.source_step ELSE session_memories.source_step END,
	title = excluded.title,
	summary = CASE WHEN excluded.summary != '' THEN excluded.summary ELSE session_memories.summary END,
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
			m.ID, m.SessionID, m.SourceCallID, m.SourceStep, m.Agent, m.MemoryType, m.Title, m.Summary, m.Content, m.FilePath,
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

	q := `SELECT id, session_id, source_call_id, source_step, agent, memory_type, title, summary, content, file_path, status, user_state, confidence, triggered_by, created_at, updated_at FROM session_memories`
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
			&r.ID, &r.SessionID, &r.SourceCallID, &r.SourceStep, &r.Agent, &r.MemoryType,
			&r.Title, &r.Summary, &r.Content, &r.FilePath, &r.Status, &r.UserState,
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

// MemoryGraphNode represents a node in the neural mind map (session, memory, or file).
type MemoryGraphNode struct {
	ID           string    `json:"id"`
	Kind         string    `json:"kind"` // "session", "constraint", "decision", "prompt_task", "workaround", "dead_end", "file"
	Label        string    `json:"label"`
	Summary      string    `json:"summary,omitempty"`
	Content      string    `json:"content,omitempty"`
	Status       string    `json:"status,omitempty"`
	UserState    string    `json:"user_state,omitempty"`
	Agent        string    `json:"agent,omitempty"`
	SessionID    string    `json:"session_id,omitempty"`
	FilePath     string    `json:"file_path,omitempty"`
	SourceCallID string    `json:"source_call_id,omitempty"`
	SourceStep   int       `json:"source_step,omitempty"`
	Confidence   float64   `json:"confidence,omitempty"`
	CreatedAt    time.Time `json:"created_at,omitempty"`
}

// MemoryGraphEdge represents a directed relationship between two nodes in the memory graph.
type MemoryGraphEdge struct {
	ID       string `json:"id"`
	Source   string `json:"source"`
	Target   string `json:"target"`
	Relation string `json:"relation"` // "originated_in", "touches", "supersedes", "contradicts", "resolves"
}

// MemoryGraph holds nodes and edges for the interactive Mind Map UI.
type MemoryGraph struct {
	Nodes []MemoryGraphNode `json:"nodes"`
	Edges []MemoryGraphEdge `json:"edges"`
}

// UpsertMemoryEdges persists memory edges idempotently.
func (s *Store) UpsertMemoryEdges(edges []MemoryEdgeRecord) error {
	if len(edges) == 0 {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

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

// GetMemoryGraph builds a node-edge graph of session memories, sessions, and touched files.
func (s *Store) GetMemoryGraph(sessionID string, limit int) (*MemoryGraph, error) {
	memories, err := s.ListSessionMemories(sessionID, "", "", limit)
	if err != nil {
		return nil, err
	}

	nodes := []MemoryGraphNode{}
	edges := []MemoryGraphEdge{}
	nodeSeen := make(map[string]bool)

	addNode := func(n MemoryGraphNode) {
		if n.ID == "" || nodeSeen[n.ID] {
			return
		}
		nodeSeen[n.ID] = true
		nodes = append(nodes, n)
	}

	memIDs := make([]string, 0, len(memories))
	for _, m := range memories {
		memIDs = append(memIDs, m.ID)
		addNode(MemoryGraphNode{
			ID:           m.ID,
			Kind:         m.MemoryType,
			Label:        m.Title,
			Summary:      m.Summary,
			Content:      m.Content,
			Status:       m.Status,
			UserState:    m.UserState,
			Agent:        m.Agent,
			SessionID:    m.SessionID,
			FilePath:     m.FilePath,
			SourceCallID: m.SourceCallID,
			SourceStep:   m.SourceStep,
			Confidence:   m.Confidence,
			CreatedAt:    m.CreatedAt,
		})
		if m.SessionID != "" {
			sessLabel := m.SessionID
			if len(sessLabel) > 10 {
				sessLabel = sessLabel[:8]
			}
			addNode(MemoryGraphNode{
				ID:        "session:" + m.SessionID,
				Kind:      "session",
				Label:     "Session " + sessLabel,
				SessionID: m.SessionID,
				Agent:     m.Agent,
			})
		}
		if m.FilePath != "" {
			addNode(MemoryGraphNode{
				ID:       "file:" + m.FilePath,
				Kind:     "file",
				Label:    filepath.Base(m.FilePath),
				FilePath: m.FilePath,
			})
		}
	}

	if len(memIDs) > 0 {
		placeholders := strings.Repeat("?,", len(memIDs))
		placeholders = placeholders[:len(placeholders)-1]
		args := make([]any, len(memIDs))
		for i, id := range memIDs {
			args[i] = id
		}
		q := fmt.Sprintf(`SELECT id, from_memory_id, relation, to_target FROM memory_edges WHERE from_memory_id IN (%s)`, placeholders)
		rows, err := s.db.Query(q, args...)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		for rows.Next() {
			var id, fromID, rel, toTarget string
			if err := rows.Scan(&id, &fromID, &rel, &toTarget); err != nil {
				return nil, err
			}
			targetNodeID := toTarget
			switch rel {
			case "originated_in":
				targetNodeID = "session:" + toTarget
			case "touches", "touches_file":
				targetNodeID = "file:" + toTarget
			}
			if nodeSeen[fromID] && nodeSeen[targetNodeID] {
				edges = append(edges, MemoryGraphEdge{
					ID:       id,
					Source:   fromID,
					Target:   targetNodeID,
					Relation: rel,
				})
			}
		}
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	return &MemoryGraph{Nodes: nodes, Edges: edges}, nil
}
