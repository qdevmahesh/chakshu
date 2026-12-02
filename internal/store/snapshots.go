package store

import (
	"database/sql"
	"strings"
	"time"
)

// FileSnapshotRecord stores pre-execution file snapshot metadata for rollback.
type FileSnapshotRecord struct {
	ID           string    `json:"id"`
	CallID       string    `json:"call_id"`
	SessionID    string    `json:"session_id"`
	FilePath     string    `json:"file_path"`
	SHA256Before string    `json:"sha256_before"`
	SnapshotPath string    `json:"snapshot_path"`
	Existed      bool      `json:"existed"`
	RolledBack   bool      `json:"rolled_back"`
	CreatedAt    time.Time `json:"created_at"`
}

// SaveFileSnapshot inserts or updates a pre-execution file snapshot record.
func (s *Store) SaveFileSnapshot(rec FileSnapshotRecord) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if rec.CreatedAt.IsZero() {
		rec.CreatedAt = time.Now().UTC()
	}
	existedInt, rolledInt := 0, 0
	if rec.Existed {
		existedInt = 1
	}
	if rec.RolledBack {
		rolledInt = 1
	}
	_, err := s.db.Exec(`
INSERT INTO file_snapshots (id, call_id, session_id, file_path, sha256_before, snapshot_path, existed, rolled_back, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	sha256_before = excluded.sha256_before,
	snapshot_path = excluded.snapshot_path,
	existed = excluded.existed;`,
		rec.ID, rec.CallID, rec.SessionID, rec.FilePath, rec.SHA256Before, rec.SnapshotPath,
		existedInt, rolledInt, rec.CreatedAt.UTC().Format(time.RFC3339Nano),
	)
	return err
}

// GetFileSnapshotByCall returns the snapshot associated with a call ID (or snapshot ID).
func (s *Store) GetFileSnapshotByCall(callID string) (*FileSnapshotRecord, error) {
	row := s.db.QueryRow(`
SELECT id, call_id, session_id, file_path, sha256_before, snapshot_path, existed, rolled_back, created_at
FROM file_snapshots
WHERE call_id = ? OR id = ?
ORDER BY created_at DESC LIMIT 1`, callID, callID)

	var r FileSnapshotRecord
	var existedInt, rolledInt int
	var createdStr string
	err := row.Scan(&r.ID, &r.CallID, &r.SessionID, &r.FilePath, &r.SHA256Before, &r.SnapshotPath, &existedInt, &rolledInt, &createdStr)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	r.Existed = existedInt != 0
	r.RolledBack = rolledInt != 0
	r.CreatedAt, _ = time.Parse(time.RFC3339Nano, createdStr)
	return &r, nil
}

// ListFileSnapshots returns snapshots, optionally filtered by session ID.
func (s *Store) ListFileSnapshots(sessionID string, limit int) ([]FileSnapshotRecord, error) {
	if limit <= 0 {
		limit = 50
	}
	q := `SELECT id, call_id, session_id, file_path, sha256_before, snapshot_path, existed, rolled_back, created_at FROM file_snapshots`
	var args []any
	if sessionID != "" {
		clean := strings.TrimPrefix(sessionID, "#")
		q += ` WHERE session_id = ? OR session_id LIKE ?`
		args = append(args, clean, "%"+clean+"%")
	}
	q += ` ORDER BY created_at DESC LIMIT ?`
	args = append(args, limit)

	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []FileSnapshotRecord
	for rows.Next() {
		var r FileSnapshotRecord
		var existedInt, rolledInt int
		var createdStr string
		if err := rows.Scan(&r.ID, &r.CallID, &r.SessionID, &r.FilePath, &r.SHA256Before, &r.SnapshotPath, &existedInt, &rolledInt, &createdStr); err != nil {
			return nil, err
		}
		r.Existed = existedInt != 0
		r.RolledBack = rolledInt != 0
		r.CreatedAt, _ = time.Parse(time.RFC3339Nano, createdStr)
		out = append(out, r)
	}
	return out, rows.Err()
}

// MarkFileSnapshotRolledBack marks a snapshot as rolled back.
func (s *Store) MarkFileSnapshotRolledBack(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`UPDATE file_snapshots SET rolled_back = 1 WHERE id = ?`, id)
	return err
}
