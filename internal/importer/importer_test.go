package importer

import (
	"os"
	"path/filepath"
	"testing"

	"chakshu/internal/store"
)

func TestImportPath(t *testing.T) {
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	// Create sample codex rollout file
	rolloutDir := filepath.Join(tempDir, "sessions", "2026", "11")
	if err := os.MkdirAll(rolloutDir, 0o755); err != nil {
		t.Fatal(err)
	}
	rolloutPath := filepath.Join(rolloutDir, "rollout-2026-11-29T10-00-00-01936b8e-0000-0000-0000-0000ab12cd34.jsonl")

	content := `{"type":"response_item","timestamp":"2026-11-29T10:00:00.100Z","payload":{"type":"custom_tool_call","id":"item-1","call_id":"call-1","name":"exec","input":"git status"}}
{"type":"response_item","timestamp":"2026-11-29T10:00:00.300Z","payload":{"type":"custom_tool_call_output","call_id":"call-1","output":"On branch main","exit_code":0}}
`
	if err := os.WriteFile(rolloutPath, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}

	stats, err := ImportPath(st, rolloutDir, "")
	if err != nil {
		t.Fatal(err)
	}
	if stats.FilesProcessed != 1 {
		t.Errorf("FilesProcessed = %d, want 1", stats.FilesProcessed)
	}
	if stats.CallsImported != 2 {
		t.Errorf("CallsImported = %d, want 2 (1 call + 1 output)", stats.CallsImported)
	}
	if len(stats.SessionIDs) != 1 || stats.SessionIDs[0] != "01936b8e-0000-0000-0000-0000ab12cd34" {
		t.Errorf("SessionIDs = %+v, want [01936b8e-0000-0000-0000-0000ab12cd34]", stats.SessionIDs)
	}

	recent, err := st.Recent(10)
	if err != nil {
		t.Fatal(err)
	}
	if len(recent) != 1 {
		t.Fatalf("Recent() returned %d calls, want 1 paired call", len(recent))
	}
	if recent[0].Tool != "exec" || recent[0].Status != "success" {
		t.Errorf("unexpected imported call: %+v", recent[0])
	}
}

func TestImportArbitraryPathContentAutoDetection(t *testing.T) {
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	// Codex file saved with an arbitrary filename outside ~/.codex
	codexRandom := filepath.Join(tempDir, "exported-run.jsonl")
	codexData := `{"type":"response_item","timestamp":"2026-12-01T10:00:00.100Z","payload":{"type":"custom_tool_call","id":"c-1","call_id":"call-99","name":"exec","input":"ls -la"}}
{"type":"response_item","timestamp":"2026-12-01T10:00:00.200Z","payload":{"type":"custom_tool_call_output","call_id":"call-99","output":"ok","exit_code":0}}
`
	if err := os.WriteFile(codexRandom, []byte(codexData), 0o644); err != nil {
		t.Fatal(err)
	}

	res, err := ImportPath(st, codexRandom, "")
	if err != nil {
		t.Fatal(err)
	}
	if res.FilesProcessed != 1 || res.CallsImported != 2 {
		t.Fatalf("unexpected auto-detect import stats: %+v", res)
	}
	if len(res.DetectedAgents) != 1 || res.DetectedAgents[0] != "codex" {
		t.Fatalf("DetectedAgents = %+v, want [codex]", res.DetectedAgents)
	}
	if len(res.SessionIDs) != 1 || res.SessionIDs[0] == "" {
		t.Fatalf("expected deterministic fallback SessionID, got %+v", res.SessionIDs)
	}
}

func TestImportGenericJSONArrayAndBytes(t *testing.T) {
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	jsonDoc := `[
		{"role":"user","timestamp":"2026-12-01T12:00:00Z","content":"Run tests"},
		{"tool":"bash","input":{"cmd":"go test ./..."},"output":"ok","exit_code":0,"timestamp":"2026-12-01T12:00:02Z","harness":"opencode"}
	]`

	res, err := ImportBytes(st, "opencode-session.json", []byte(jsonDoc), "")
	if err != nil {
		t.Fatal(err)
	}
	if res.FilesProcessed != 1 || res.CallsImported != 2 {
		t.Fatalf("unexpected ImportBytes stats: %+v", res)
	}
	if len(res.SessionIDs) != 1 {
		t.Fatalf("expected 1 session ID, got %+v", res.SessionIDs)
	}
	calls, err := st.BySession(res.SessionIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	if len(calls) != 2 {
		t.Fatalf("expected 2 stored calls, got %d", len(calls))
	}
}

func TestExpandHome(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		t.Skip("no home dir")
	}
	if got := expandHome("~/foo/bar.jsonl"); got != filepath.Join(home, "foo", "bar.jsonl") {
		t.Fatalf("expandHome(~/foo/bar.jsonl) = %q", got)
	}
	if got := expandHome("/tmp/bar.jsonl"); got != "/tmp/bar.jsonl" {
		t.Fatalf("expandHome(/tmp/bar.jsonl) = %q", got)
	}
}
