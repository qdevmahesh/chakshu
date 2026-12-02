package store

import (
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/event"
)

func TestSearchCallsFTS5(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test.db")
	st, err := Open(dbPath)
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}
	defer st.Close()

	now := time.Now().UTC()
	calls := []event.ToolCall{
		{
			ID:        "c1",
			Agent:     "claude-code",
			Model:     "claude-3-5-sonnet",
			SessionID: "sess-alpha-111",
			Tool:      "Bash",
			Kind:      "command",
			Input:     "go test ./internal/store -run TestRedisPoolTimeout",
			Output:    "PASS ok chakshu/internal/store",
			CWD:       "/repo/chakshu",
			Timestamp: now.Add(-2 * time.Minute),
			Status:    "ok",
		},
		{
			ID:        "c2",
			Agent:     "codex",
			Model:     "gpt-4o",
			SessionID: "sess-beta-222",
			Tool:      "Edit",
			Kind:      "file",
			Input:     "Update connection pool max idle to 16 in internal/store/store.go",
			Output:    "updated",
			CWD:       "/repo/chakshu",
			Timestamp: now.Add(-1 * time.Minute),
			Status:    "ok",
		},
		{
			ID:        "c3",
			Agent:     "gemini",
			Model:     "gemini-2.5-pro",
			SessionID: "sess-gamma-333",
			Tool:      "user_prompt",
			Kind:      "chat",
			Input:     "Why did we set connection pool timeout?",
			Timestamp: now,
			Status:    "ok",
		},
	}

	if err := st.Commit("transcript.jsonl", calls, 100); err != nil {
		t.Fatalf("Commit failed: %v", err)
	}

	// 1. Basic keyword search across agents
	res, total, err := st.SearchCalls(SearchOptions{Query: "connection pool"})
	if err != nil {
		t.Fatalf("SearchCalls failed: %v", err)
	}
	if total != 2 || len(res) != 2 {
		t.Fatalf("expected 2 results for 'connection pool', got total=%d len=%d", total, len(res))
	}

	// 2. Agent filter
	res, total, err = st.SearchCalls(SearchOptions{Query: "connection pool", Agent: "codex"})
	if err != nil {
		t.Fatalf("SearchCalls with agent filter failed: %v", err)
	}
	if total != 1 || res[0].Call.ID != "c2" {
		t.Fatalf("expected c2 for codex filter, got total=%d res=%+v", total, res)
	}

	// 3. Punctuation-heavy path query (must not trigger FTS5 syntax error)
	res, total, err = st.SearchCalls(SearchOptions{Query: "internal/store/store.go"})
	if err != nil {
		t.Fatalf("SearchCalls path query failed: %v", err)
	}
	if total != 1 || res[0].Call.ID != "c2" {
		t.Fatalf("expected c2 for path query, got total=%d", total)
	}

	// 4. Update existing call triggers FTS5 update
	if err := st.Commit("transcript.jsonl", []event.ToolCall{
		{
			ID:        "c3",
			Completed: true,
			Status:    "ok",
			Output:    "Because postgres_max_conns was exhausted under load",
			Timestamp: now.Add(time.Second),
		},
	}, 200); err != nil {
		t.Fatalf("Commit update failed: %v", err)
	}

	res, total, err = st.SearchCalls(SearchOptions{Query: "postgres_max_conns"})
	if err != nil {
		t.Fatalf("SearchCalls post-update failed: %v", err)
	}
	if total != 1 || res[0].Call.ID != "c3" {
		t.Fatalf("expected c3 after output update, got total=%d", total)
	}
}
