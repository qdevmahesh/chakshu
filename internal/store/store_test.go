package store

import (
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	_ "modernc.org/sqlite"

	"chakshu/internal/event"
)

func TestCommitUpdatesToolCallOutcome(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "calls.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	started := time.Date(2026, 11, 29, 10, 20, 30, 0, time.UTC)
	if err := s.Commit("transcript", []event.ToolCall{{ID: "call-1", Agent: "codex", SessionID: "session-1", Tool: "exec_command", Kind: "tool", Input: `{"cmd":"go test"}`, Timestamp: started}}, 10); err != nil {
		t.Fatal(err)
	}
	exitCode := 2
	if err := s.Commit("transcript", []event.ToolCall{{ID: "call-1", Completed: true, Status: "failed", ExitCode: &exitCode, Output: "test failed", Timestamp: started.Add(1250 * time.Millisecond)}}, 20); err != nil {
		t.Fatal(err)
	}
	calls, err := s.Recent(10)
	if err != nil {
		t.Fatal(err)
	}
	if len(calls) != 1 || calls[0].Status != "failed" || calls[0].ExitCode == nil || *calls[0].ExitCode != 2 || calls[0].Duration != 1250*time.Millisecond || calls[0].Output != "test failed" {
		t.Fatalf("Recent() = %+v, want outcome and 1.25s duration", calls)
	}

	// Test Since
	newCalls, err := s.Since(started.Add(-time.Second), 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(newCalls) != 1 {
		t.Errorf("Since returned %d calls, want 1", len(newCalls))
	}

	futureCalls, err := s.Since(started.Add(time.Hour), 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(futureCalls) != 0 {
		t.Errorf("Since returned %d calls for future time, want 0", len(futureCalls))
	}
}

func TestStoreModelPersistence(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "model_test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	now := time.Now()
	call := event.ToolCall{
		ID:        "call-m1",
		Agent:     "gemini",
		Model:     "gemini-3.8-flash-medium",
		SessionID: "sess-m1",
		Tool:      "run_command",
		Kind:      "tool",
		Input:     "ls",
		Timestamp: now,
	}

	if err := s.Commit("path", []event.ToolCall{call}, 100); err != nil {
		t.Fatal(err)
	}

	recent, err := s.Recent(5)
	if err != nil {
		t.Fatal(err)
	}
	if len(recent) != 1 || recent[0].Model != "gemini-3.8-flash-medium" {
		t.Fatalf("expected model 'gemini-3.8-flash-medium', got: %+v", recent)
	}

	// Test grouping by model
	counts, err := s.CountBy("model")
	if err != nil {
		t.Fatal(err)
	}
	if len(counts) != 1 || counts[0].Key != "gemini-3.8-flash-medium" || counts[0].N != 1 {
		t.Fatalf("expected count grouping by model, got: %+v", counts)
	}
}

func TestMigrationFromLegacyDBSucceeds(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "legacy.db")
	dsn := dbPath + "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)"
	rawDB, err := sql.Open("sqlite", dsn)
	if err != nil {
		t.Fatal(err)
	}
	// Create legacy table without model column
	legacySQL := `
CREATE TABLE tool_calls (
  id TEXT PRIMARY KEY, agent TEXT NOT NULL DEFAULT '', session_id TEXT,
  tool TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT '', input TEXT, cwd TEXT, ts TEXT, source TEXT,
  status TEXT, exit_code INTEGER, duration_ms INTEGER, output TEXT, underlying_tool TEXT NOT NULL DEFAULT '',
  input_tokens INTEGER, output_tokens INTEGER
);
CREATE TABLE offsets (path TEXT PRIMARY KEY, off INTEGER NOT NULL);
`
	if _, err := rawDB.Exec(legacySQL); err != nil {
		rawDB.Close()
		t.Fatal(err)
	}
	rawDB.Close()

	// Now Open with store.Open, which must migrate model column and create index without error
	s, err := Open(dbPath)
	if err != nil {
		t.Fatalf("Open failed on legacy DB migration: %v", err)
	}
	defer s.Close()

	// Verify we can query and insert with model
	c := event.ToolCall{
		ID:        "migrated-1",
		Agent:     "gemini",
		Model:     "gemini-3.8-flash-medium",
		SessionID: "s-mig",
		Tool:      "test",
		Timestamp: time.Now(),
	}
	if err := s.Commit("path", []event.ToolCall{c}, 50); err != nil {
		t.Fatalf("Commit failed on migrated DB: %v", err)
	}
	recent, err := s.Recent(1)
	if err != nil || len(recent) != 1 || recent[0].Model != "gemini-3.8-flash-medium" {
		t.Fatalf("unexpected query on migrated DB: %+v (err: %v)", recent, err)
	}
}

func TestResetAndResetFromNow(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "reset_test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	// Insert calls and offsets
	c1 := event.ToolCall{ID: "c1", Agent: "codex", SessionID: "s1", Tool: "bash", Timestamp: time.Now()}
	c2 := event.ToolCall{ID: "c2", Agent: "gemini", SessionID: "s2", Tool: "bash", Timestamp: time.Now()}
	if err := s.Commit("path/1", []event.ToolCall{c1}, 100); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("path/2", []event.ToolCall{c2}, 200); err != nil {
		t.Fatal(err)
	}

	// Test ResetFromNow
	newOffsets := map[string]int64{
		"path/1": 500,
		"path/2": 600,
		"path/3": 700,
	}
	clearedCalls, updatedFiles, err := s.ResetFromNow(newOffsets)
	if err != nil {
		t.Fatalf("ResetFromNow error: %v", err)
	}
	if clearedCalls != 2 {
		t.Errorf("ResetFromNow clearedCalls = %d, want 2", clearedCalls)
	}
	if updatedFiles != 3 {
		t.Errorf("ResetFromNow updatedFiles = %d, want 3", updatedFiles)
	}

	// Verify tool_calls is empty
	calls, err := s.Recent(10)
	if err != nil {
		t.Fatal(err)
	}
	if len(calls) != 0 {
		t.Errorf("expected 0 calls after ResetFromNow, got %d", len(calls))
	}

	// Verify offsets were recorded to new positions
	off1, _ := s.Offset("path/1")
	off2, _ := s.Offset("path/2")
	off3, _ := s.Offset("path/3")
	if off1 != 500 || off2 != 600 || off3 != 700 {
		t.Errorf("offsets = %d, %d, %d; want 500, 600, 700", off1, off2, off3)
	}

	// Test regular Reset
	c3 := event.ToolCall{ID: "c3", Agent: "codex", SessionID: "s3", Tool: "bash", Timestamp: time.Now()}
	_ = s.Commit("path/1", []event.ToolCall{c3}, 800)
	clearedCalls2, clearedFiles2, err := s.Reset()
	if err != nil {
		t.Fatalf("Reset error: %v", err)
	}
	if clearedCalls2 != 1 {
		t.Errorf("Reset clearedCalls = %d, want 1", clearedCalls2)
	}
	if clearedFiles2 != 3 {
		t.Errorf("Reset clearedFiles = %d, want 3", clearedFiles2)
	}
	offAfter, _ := s.Offset("path/1")
	if offAfter != 0 {
		t.Errorf("offset after Reset = %d, want 0", offAfter)
	}
}

func TestPluginStoreOperations(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "plugins_test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	now := time.Now()
	p1 := PluginRecord{
		ID:              "antigravity:test-plugin",
		PluginName:      "test-plugin",
		DisplayName:     "Test Plugin",
		Version:         "1.0.0",
		Author:          "Chakshu Team",
		Description:     "A test plugin for store operations",
		Agent:           "antigravity",
		ManifestPath:    "/path/to/plugin.json",
		InstallPath:     "/path/to",
		Enabled:         true,
		TrustStatus:     "verified",
		SkillsCount:     2,
		MCPServersCount: 1,
		RulesCount:      1,
		HooksCount:      1,
		Capabilities:    `{"skills":["s1","s2"],"rules":["r1"],"mcp_servers":["m1"],"hooks":["h1"]}`,
		FindingsCount:   0,
		Findings:        []string{},
		SHA256Hash:      "abcdef123456",
		DiscoveredAt:    now,
		LastSeenAt:      now,
	}

	if err := s.UpsertPlugin(p1); err != nil {
		t.Fatalf("UpsertPlugin failed: %v", err)
	}

	// 1. List plugins
	list, err := s.ListPlugins()
	if err != nil {
		t.Fatalf("ListPlugins failed: %v", err)
	}
	if len(list) != 1 {
		t.Fatalf("expected 1 plugin, got %d", len(list))
	}
	if list[0].PluginName != "test-plugin" || !list[0].Enabled || list[0].TrustStatus != "verified" {
		t.Errorf("unexpected plugin record: %+v", list[0])
	}

	// 2. Get by ID
	single, err := s.GetPluginByID(p1.ID)
	if err != nil {
		t.Fatalf("GetPluginByID failed: %v", err)
	}
	if single.DisplayName != "Test Plugin" {
		t.Errorf("expected DisplayName 'Test Plugin', got %q", single.DisplayName)
	}

	// 3. Upsert update (disable plugin and change trust)
	p1.Enabled = false
	p1.TrustStatus = "flagged"
	p1.FindingsCount = 1
	p1.Findings = []string{"Suspicious script"}
	if err := s.UpsertPlugin(p1); err != nil {
		t.Fatalf("UpsertPlugin update failed: %v", err)
	}

	updated, err := s.GetPluginByID(p1.ID)
	if err != nil {
		t.Fatalf("GetPluginByID after update failed: %v", err)
	}
	if updated.Enabled {
		t.Errorf("expected plugin to be disabled")
	}
	if updated.TrustStatus != "flagged" {
		t.Errorf("expected trust_status 'flagged', got %q", updated.TrustStatus)
	}
	if len(updated.Findings) != 1 || updated.Findings[0] != "Suspicious script" {
		t.Errorf("unexpected findings: %v", updated.Findings)
	}
}
