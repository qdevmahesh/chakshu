package memory

import (
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/store"
)

func TestExtractSessionMemoriesAndPersistence(t *testing.T) {
	now := time.Now().UTC()
	exit1 := 1
	exit0 := 0

	calls := []event.ToolCall{
		{
			ID:           "m1",
			Agent:        "claude-code",
			SessionID:    "sess-mem-1",
			Tool:         "user_prompt",
			Kind:         "chat",
			Input:        "Never use CGO dependencies in this Go repository.",
			InputTokens:  10000,
			OutputTokens: 200,
			Timestamp:    now.Add(-4 * time.Minute),
		},
		{
			ID:           "m2",
			Agent:        "claude-code",
			SessionID:    "sess-mem-1",
			Tool:         "agent_chat",
			Kind:         "chat",
			Input:        "We decided to use modernc.org/sqlite for zero-CGO persistence.",
			InputTokens:  12000,
			OutputTokens: 300,
			Timestamp:    now.Add(-3 * time.Minute),
		},
		{
			ID:           "m3",
			Agent:        "claude-code",
			SessionID:    "sess-mem-1",
			Tool:         "Bash",
			Kind:         "command",
			Input:        "go test ./internal/store",
			Status:       "fail",
			ExitCode:     &exit1,
			InputTokens:  4000, // < 80% of 12000 -> compaction detected!
			OutputTokens: 200,
			Timestamp:    now.Add(-2 * time.Minute),
		},
		{
			ID:           "m4",
			Agent:        "claude-code",
			SessionID:    "sess-mem-1",
			Tool:         "Bash",
			Kind:         "command",
			Input:        "go test -race ./internal/store",
			Status:       "ok",
			ExitCode:     &exit0,
			InputTokens:  4500,
			OutputTokens: 150,
			Timestamp:    now.Add(-1 * time.Minute),
		},
	}

	mems, edges := ExtractSessionMemories(calls)
	if len(mems) < 3 {
		t.Fatalf("expected at least 3 extracted memories (constraint, decision, workaround), got %d: %+v", len(mems), mems)
	}
	if len(edges) == 0 {
		t.Fatalf("expected provenance edges, got 0")
	}
	if mems[0].TriggeredBy != "compaction" {
		t.Fatalf("expected triggered_by=compaction, got %q", mems[0].TriggeredBy)
	}

	st, err := store.Open(filepath.Join(t.TempDir(), "mem.db"))
	if err != nil {
		t.Fatalf("store.Open failed: %v", err)
	}
	defer st.Close()

	if err := st.UpsertSessionMemories(mems, edges); err != nil {
		t.Fatalf("UpsertSessionMemories failed: %v", err)
	}
	if err := st.UpdateSessionMemoryState(mems[0].ID, "pinned"); err != nil {
		t.Fatalf("UpdateSessionMemoryState failed: %v", err)
	}
	// Re-upserting must preserve user_state='pinned'
	if err := st.UpsertSessionMemories(mems, edges); err != nil {
		t.Fatalf("re-upsert failed: %v", err)
	}

	listed, err := st.ListSessionMemories("sess-mem-1", "all", "pinned", 10)
	if err != nil {
		t.Fatalf("ListSessionMemories failed: %v", err)
	}
	if len(listed) != 1 || listed[0].ID != mems[0].ID {
		t.Fatalf("expected pinned memory to survive re-upsert, got %+v", listed)
	}
}

func TestExtractPromptTaskAndTypedEdges(t *testing.T) {
	now := time.Now().UTC()
	exit1 := 1
	exit0 := 0

	longPrompt := "# Task: Refactor memory graph\nWe must always ensure the UI never freezes and should keep the layout responsive across all sessions and files when rendering large traces."
	calls := []event.ToolCall{
		{
			ID:        "c1",
			Agent:     "gemini",
			SessionID: "sess-p0",
			Tool:      "user_prompt",
			Kind:      "chat",
			Input:     longPrompt,
			Timestamp: now.Add(-5 * time.Minute),
		},
		{
			ID:        "c2",
			Agent:     "gemini",
			SessionID: "sess-p0",
			Tool:      "edit_file",
			Kind:      "tool",
			Input:     `{"file_path":"internal/store/memories.go"}`,
			Status:    "fail",
			ExitCode:  &exit1,
			Timestamp: now.Add(-4 * time.Minute),
		},
		{
			ID:        "c3",
			Agent:     "gemini",
			SessionID: "sess-p0",
			Tool:      "edit_file",
			Kind:      "tool",
			Input:     `{"file_path":"internal/store/memories.go"}`,
			Status:    "fail",
			ExitCode:  &exit1,
			Timestamp: now.Add(-3 * time.Minute),
		},
		{
			ID:        "c4",
			Agent:     "gemini",
			SessionID: "sess-p0",
			Tool:      "edit_file",
			Kind:      "tool",
			Input:     `{"file_path":"internal/store/memories.go"}`,
			Status:    "ok",
			ExitCode:  &exit0,
			Timestamp: now.Add(-2 * time.Minute),
		},
	}

	mems, edges := ExtractSessionMemories(calls)
	hasPromptTask := false
	for _, m := range mems {
		if m.SourceStep <= 0 {
			t.Fatalf("expected source_step > 0 on %s", m.ID)
		}
		if m.Summary == "" {
			t.Fatalf("expected non-empty summary on %s", m.ID)
		}
		if m.MemoryType == "prompt_task" {
			hasPromptTask = true
		}
	}
	if !hasPromptTask {
		t.Fatalf("expected prompt_task memory for long prompt, got %+v", mems)
	}

	rels := map[string]bool{}
	for _, e := range edges {
		rels[e.Relation] = true
	}
	for _, want := range []string{"blocked_by", "replaced_by", "touches_file"} {
		if !rels[want] {
			t.Fatalf("expected %q edge in %+v", want, edges)
		}
	}
}
