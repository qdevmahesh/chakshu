// Package snapshot provides lightweight content-addressed pre-execution file snapshots
// and one-click rollback for AI coding agent file edits.
package snapshot

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/formatter"
	"chakshu/internal/store"
)

// DefaultDir returns ~/.chakshu/snapshots (or CHAKSHU_SNAPSHOT_DIR if set).
func DefaultDir() (string, error) {
	if p := os.Getenv("CHAKSHU_SNAPSHOT_DIR"); p != "" {
		return p, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".chakshu", "snapshots"), nil
}

// Capture saves a content-addressed backup of filePath before an agent modifies it.
func Capture(st *store.Store, snapDir, callID, sessionID, filePath string) (*store.FileSnapshotRecord, error) {
	if st == nil {
		return nil, fmt.Errorf("store is required")
	}
	filePath = strings.TrimSpace(filePath)
	if filePath == "" {
		return nil, fmt.Errorf("file_path is required")
	}
	absPath, err := filepath.Abs(filePath)
	if err != nil {
		absPath = filePath
	}
	if snapDir == "" {
		snapDir, err = DefaultDir()
		if err != nil {
			return nil, err
		}
	}
	if err := os.MkdirAll(snapDir, 0o700); err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	rec := store.FileSnapshotRecord{
		ID:        snapshotID(callID, absPath),
		CallID:    callID,
		SessionID: sessionID,
		FilePath:  absPath,
		CreatedAt: now,
	}

	data, err := os.ReadFile(absPath)
	if err != nil {
		if os.IsNotExist(err) {
			rec.Existed = false
			if err := st.SaveFileSnapshot(rec); err != nil {
				return nil, err
			}
			return &rec, nil
		}
		return nil, err
	}

	sum := sha256.Sum256(data)
	hashHex := hex.EncodeToString(sum[:])
	blobPath := filepath.Join(snapDir, hashHex)
	if _, statErr := os.Stat(blobPath); os.IsNotExist(statErr) {
		if err := os.WriteFile(blobPath, data, 0o600); err != nil {
			return nil, err
		}
	}

	rec.Existed = true
	rec.SHA256Before = hashHex
	rec.SnapshotPath = blobPath
	if err := st.SaveFileSnapshot(rec); err != nil {
		return nil, err
	}
	return &rec, nil
}

// Rollback restores the file captured for callID (or snapshot ID).
func Rollback(st *store.Store, callID string) (*store.FileSnapshotRecord, error) {
	if st == nil {
		return nil, fmt.Errorf("store is required")
	}
	rec, err := st.GetFileSnapshotByCall(callID)
	if err != nil {
		return nil, err
	}
	if rec == nil {
		return nil, fmt.Errorf("no snapshot found for %q", callID)
	}

	if !rec.Existed {
		if err := os.Remove(rec.FilePath); err != nil && !os.IsNotExist(err) {
			return nil, err
		}
	} else {
		data, err := os.ReadFile(rec.SnapshotPath)
		if err != nil {
			return nil, fmt.Errorf("read snapshot blob: %w", err)
		}
		if err := os.MkdirAll(filepath.Dir(rec.FilePath), 0o755); err != nil {
			return nil, err
		}
		if err := os.WriteFile(rec.FilePath, data, 0o644); err != nil {
			return nil, err
		}
	}

	if err := st.MarkFileSnapshotRolledBack(rec.ID); err != nil {
		return nil, err
	}
	rec.RolledBack = true
	return rec, nil
}

// SnapshotDiff holds pre-execution ("before") and current workspace ("after") file contents.
type SnapshotDiff struct {
	ID         string `json:"id"`
	CallID     string `json:"call_id"`
	FilePath   string `json:"file_path"`
	Existed    bool   `json:"existed"`
	RolledBack bool   `json:"rolled_back"`
	Before     string `json:"before"`
	After      string `json:"after"`
	Truncated  bool   `json:"truncated,omitempty"`
}

const maxDiffBytes = 64 * 1024

// Diff returns the pre-execution snapshot content alongside the current file on disk.
func Diff(st *store.Store, idOrCallID string) (*SnapshotDiff, error) {
	if st == nil {
		return nil, fmt.Errorf("store is required")
	}
	rec, err := st.GetFileSnapshotByCall(idOrCallID)
	if err != nil {
		return nil, err
	}
	if rec == nil {
		return nil, fmt.Errorf("no snapshot found for %q", idOrCallID)
	}

	out := &SnapshotDiff{
		ID:         rec.ID,
		CallID:     rec.CallID,
		FilePath:   rec.FilePath,
		Existed:    rec.Existed,
		RolledBack: rec.RolledBack,
	}

	readCapped := func(path string) (string, bool) {
		data, err := os.ReadFile(path)
		if err != nil {
			return "", false
		}
		trunc := false
		if len(data) > maxDiffBytes {
			data = data[:maxDiffBytes]
			trunc = true
		}
		return formatter.RedactSecrets(string(data)), trunc
	}

	if rec.Existed && rec.SnapshotPath != "" {
		var t bool
		out.Before, t = readCapped(rec.SnapshotPath)
		if t {
			out.Truncated = true
		}
	}
	if rec.FilePath != "" {
		var t bool
		out.After, t = readCapped(rec.FilePath)
		if t {
			out.Truncated = true
		}
	}

	return out, nil
}

// CaptureFromHook parses a PreToolUse JSON payload (e.g. from Claude Code or Cursor hooks)
// and captures a pre-edit snapshot if the tool targets a file.
func CaptureFromHook(st *store.Store, snapDir string, raw []byte) (*store.FileSnapshotRecord, error) {
	var payload struct {
		SessionID string         `json:"session_id"`
		ToolUseID string         `json:"tool_use_id"`
		CallID    string         `json:"call_id"`
		ToolName  string         `json:"tool_name"`
		ToolInput map[string]any `json:"tool_input"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, err
	}
	filePath := ""
	for _, k := range []string{"file_path", "path", "target_file", "filePath"} {
		if v, ok := payload.ToolInput[k].(string); ok && strings.TrimSpace(v) != "" {
			filePath = strings.TrimSpace(v)
			break
		}
	}
	if filePath == "" {
		return nil, nil
	}
	callID := payload.ToolUseID
	if callID == "" {
		callID = payload.CallID
	}
	if callID == "" {
		callID = fmt.Sprintf("hook_%d", time.Now().UTC().UnixNano())
	}
	return Capture(st, snapDir, callID, payload.SessionID, filePath)
}

func snapshotID(callID, absPath string) string {
	sum := sha256.Sum256([]byte(callID + "|" + absPath))
	return "snap_" + hex.EncodeToString(sum[:8])
}
