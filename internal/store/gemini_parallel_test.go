package store

import (
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/event"
)

func TestGeminiParallelToolCompletions(t *testing.T) {
	st, err := Open(filepath.Join(t.TempDir(), "gemini-par.db"))
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}
	defer st.Close()

	now := time.Now().UTC()
	exit0 := 0
	// Simulate PLANNER_RESPONSE at step 10 with 3 parallel tool calls,
	// followed by 3 GENERIC step results at steps 11, 12, 13 (which Gemini.Parse
	// maps to gemini-step-10, gemini-step-11, gemini-step-12).
	calls := []event.ToolCall{
		{ID: "sess1-gemini-step-10-0", Agent: "gemini", SessionID: "sess1", Tool: "read_file", Kind: "tool", Timestamp: now, Status: "pending"},
		{ID: "sess1-gemini-step-10-1", Agent: "gemini", SessionID: "sess1", Tool: "read_file", Kind: "tool", Timestamp: now, Status: "pending"},
		{ID: "sess1-gemini-step-10-2", Agent: "gemini", SessionID: "sess1", Tool: "edit_file", Kind: "tool", Timestamp: now, Status: "pending"},
		{ID: "sess1-gemini-step-10", Status: "success", ExitCode: &exit0, Output: "out0", Timestamp: now.Add(2 * time.Second), Completed: true},
		{ID: "sess1-gemini-step-11", Status: "success", ExitCode: &exit0, Output: "out1", Timestamp: now.Add(3 * time.Second), Completed: true},
		{ID: "sess1-gemini-step-12", Status: "success", ExitCode: &exit0, Output: "out2", Timestamp: now.Add(4 * time.Second), Completed: true},
	}

	if err := st.Commit("transcript.jsonl", calls, 500); err != nil {
		t.Fatalf("Commit failed: %v", err)
	}

	got, err := st.BySession("sess1")
	if err != nil {
		t.Fatalf("BySession failed: %v", err)
	}
	if len(got) != 3 {
		t.Fatalf("expected 3 calls, got %d", len(got))
	}
	for _, c := range got {
		if c.Status != "success" {
			t.Fatalf("expected call %s to be completed (success), got %q", c.ID, c.Status)
		}
	}
}
