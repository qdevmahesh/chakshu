package ingest

import (
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/intel"
	"chakshu/internal/store"
)

func TestSyncCallsAndConflictDetection(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "ingest.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	now := time.Now().UTC()
	calls := []event.ToolCall{
		{
			ID:        "c1",
			Agent:     "claude-code",
			SessionID: "sess_1",
			Tool:      "Read",
			Input:     `{"file_path":"internal/auth/middleware.go"}`,
			Timestamp: now.Add(-2 * time.Minute),
			Status:    "ok",
		},
		{
			ID:        "c2",
			Agent:     "codex",
			SessionID: "sess_2",
			Tool:      "Read",
			Input:     `{"file_path":"internal/auth/middleware.go"}`,
			Timestamp: now.Add(-1 * time.Minute),
			Status:    "ok",
		},
	}
	if err := SyncCallsToGraph(st, calls, ""); err != nil {
		t.Fatalf("SyncCallsToGraph reads: %v", err)
	}

	// Concurrent reads MUST NOT trigger a conflict
	rep1, err := intel.AnalyzeAgentActivity(st, 15*time.Minute)
	if err != nil {
		t.Fatalf("AnalyzeAgentActivity 1: %v", err)
	}
	if len(rep1.Conflicts) != 0 {
		t.Fatalf("expected 0 conflicts for concurrent reads, got %+v", rep1.Conflicts)
	}

	// Now both sessions modify the same file
	modCalls := []event.ToolCall{
		{
			ID:        "c3",
			Agent:     "claude-code",
			SessionID: "sess_1",
			Tool:      "Edit",
			Input:     `{"file_path":"internal/auth/middleware.go"}`,
			Timestamp: now,
			Status:    "ok",
		},
		{
			ID:        "c4",
			Agent:     "codex",
			SessionID: "sess_2",
			Tool:      "Write",
			Input:     `{"file_path":"internal/auth/middleware.go"}`,
			Timestamp: now,
			Status:    "ok",
		},
	}
	if err := SyncCallsToGraph(st, modCalls, ""); err != nil {
		t.Fatalf("SyncCallsToGraph mods: %v", err)
	}

	rep2, err := intel.AnalyzeAgentActivity(st, 15*time.Minute)
	if err != nil {
		t.Fatalf("AnalyzeAgentActivity 2: %v", err)
	}
	if len(rep2.Conflicts) != 1 || rep2.Conflicts[0].Kind != "concurrent_modification" {
		t.Fatalf("expected 1 concurrent_modification conflict, got %+v", rep2.Conflicts)
	}
}
