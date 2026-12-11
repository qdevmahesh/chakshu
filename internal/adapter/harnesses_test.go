package adapter

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"

	"chakshu/internal/event"
)

func TestAllHarnessesRegistered(t *testing.T) {
	want := []string{
		"codex", "gemini", "claude-code", "cursor",
		"copilot", "kiro", "vibe", "auggie", "gitlab-duo", "warp",
		"opencode", "aider", "goose", "cline", "kilocode",
		"openhands", "pi", "crush", "continue",
	}
	got := map[string]bool{}
	for _, ad := range All() {
		got[ad.Name()] = true
	}
	for _, w := range want {
		if !got[w] {
			t.Fatalf("expected adapter %q to be registered in All()", w)
		}
	}
}

func TestCopilotAdapter(t *testing.T) {
	c := Copilot{}
	p := "/tmp/home/.copilot/session-state/sess-cop-1/events.jsonl"
	if !c.Match(p) || c.SessionID(p) != "sess-cop-1" {
		t.Fatalf("Match/SessionID failed for Copilot")
	}

	u := c.Parse([]byte(`{"id":"e1","type":"user.message","timestamp":"2026-12-11T10:00:00Z","data":{"content":"Fix build"}}`))
	if len(u) != 1 || u[0].Tool != "user_prompt" || u[0].Agent != "copilot" {
		t.Fatalf("unexpected user.message: %+v", u)
	}
	ts := c.Parse([]byte(`{"id":"e2","type":"tool.execution_start","timestamp":"2026-12-11T10:00:01Z","data":{"toolCallId":"tc-1","toolName":"bash","arguments":{"cmd":"go test"}}}`))
	if len(ts) != 1 || ts[0].ID != "tc-1" || ts[0].Tool != "bash" || ts[0].Status != "pending" {
		t.Fatalf("unexpected tool.execution_start: %+v", ts)
	}
	tc := c.Parse([]byte(`{"id":"e3","type":"tool.execution_complete","timestamp":"2026-12-11T10:00:02Z","data":{"toolCallId":"tc-1","result":"ok","success":true}}`))
	if len(tc) != 1 || !tc[0].Completed || tc[0].ID != "tc-1" || tc[0].Status != "ok" {
		t.Fatalf("unexpected tool.execution_complete: %+v", tc)
	}
}

func TestVibePiAuggieAdapters(t *testing.T) {
	v := Vibe{}
	if !v.Match("/tmp/home/.vibe/logs/session/s1/messages.jsonl") || v.SessionID("/tmp/home/.vibe/logs/session/s1/messages.jsonl") != "s1" {
		t.Fatalf("Vibe Match/SessionID failed")
	}
	if calls := v.Parse([]byte(`{"role":"assistant","tool_calls":[{"id":"v1","function":{"name":"bash","arguments":"{\"cmd\":\"ls\"}"}}]}`)); len(calls) != 1 || calls[0].Agent != "vibe" || calls[0].Tool != "bash" {
		t.Fatalf("Vibe parse failed: %+v", calls)
	}

	p := Pi{}
	if !p.Match("/tmp/home/.pi/agent/sessions/proj/2026_s1.jsonl") {
		t.Fatalf("Pi Match failed")
	}
	if calls := p.Parse([]byte(`{"id":"n1","type":"message","timestamp":"2026-12-11T10:00:00Z","message":{"role":"user","content":"Hello Pi"}}`)); len(calls) != 1 || calls[0].Agent != "pi" || calls[0].Tool != "user_prompt" {
		t.Fatalf("Pi parse failed: %+v", calls)
	}

	a := Auggie{}
	if !a.Match("/tmp/home/.augment/audit-api.jsonl") {
		t.Fatalf("Auggie Match failed")
	}
	if calls := a.Parse([]byte(`{"id":"au1","tool":"codebase-retrieval","input":{"query":"auth"},"output":"found","ts":"2026-12-11T10:00:00Z"}`)); len(calls) != 1 || calls[0].Agent != "auggie" {
		t.Fatalf("Auggie parse failed: %+v", calls)
	}
}

func TestKiroSQLiteAdapter(t *testing.T) {
	tmp := t.TempDir()
	dir := filepath.Join(tmp, "kiro-cli")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	dbPath := filepath.Join(dir, "data.sqlite3")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = db.Exec(`CREATE TABLE conversations_v2 (key TEXT PRIMARY KEY, value TEXT);`)
	_, _ = db.Exec(`INSERT INTO conversations_v2 (key, value) VALUES ('k1', '{"conversation_id":"kiro-1","cwd":"/repo","history":[{"role":"user","content":"List files"}]}')`)
	db.Close()

	k := Kiro{}
	if !k.Match(dbPath) || !k.HandlesFile(dbPath) {
		t.Fatalf("Kiro Match/HandlesFile failed")
	}
	lines, _, _, err := k.ExtractTranscriptLines(dbPath)
	if err != nil || len(lines) != 1 {
		t.Fatalf("Kiro ExtractTranscriptLines failed: len=%d err=%v", len(lines), err)
	}
	if calls := k.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "kiro" || calls[0].SessionID != "kiro-1" {
		t.Fatalf("Kiro Parse failed: %+v", calls)
	}
}

func TestOpenCodeAndKiloSQLiteAdapters(t *testing.T) {
	tmp := t.TempDir()
	for _, tc := range []struct {
		name   string
		sub    string
		file   string
		ad     FileTranscriptReader
		expect string
	}{
		{"opencode", "opencode", "opencode.db", OpenCode{}, "opencode"},
		{"kilocode", "kilo", "kilo.db", KiloCode{}, "kilocode"},
	} {
		dir := filepath.Join(tmp, tc.sub)
		_ = os.MkdirAll(dir, 0o755)
		dbPath := filepath.Join(dir, tc.file)
		db, err := sql.Open("sqlite", dbPath)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = db.Exec(`CREATE TABLE session (id TEXT PRIMARY KEY, directory TEXT);
			CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, data TEXT);
			CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT, data TEXT);`)
		_, _ = db.Exec(`INSERT INTO session VALUES ('s1', '/repo')`)
		_, _ = db.Exec(`INSERT INTO message VALUES ('m1', 's1', 1764669600000, '{"role":"assistant","modelID":"claude-4"}')`)
		_, _ = db.Exec(`INSERT INTO part VALUES ('p1', 'm1', 's1', '{"type":"tool","tool":"bash","callID":"c1","state":{"input":{"cmd":"ls"},"output":"ok","status":"ok"}}')`)
		db.Close()

		lines, _, _, err := tc.ad.ExtractTranscriptLines(dbPath)
		if err != nil || len(lines) != 1 {
			t.Fatalf("%s ExtractTranscriptLines failed: len=%d err=%v", tc.name, len(lines), err)
		}
		parsed := tc.ad.(interface{ Parse([]byte) []event.ToolCall }).Parse(lines[0])
		if len(parsed) != 1 || parsed[0].Agent != tc.expect || parsed[0].Tool != "bash" {
			t.Fatalf("%s Parse failed: %+v", tc.name, parsed)
		}
	}
}

func TestCrushGooseWarpAdapters(t *testing.T) {
	tmp := t.TempDir()

	// Crush
	crushDB := filepath.Join(tmp, "crush", "crush.db")
	_ = os.MkdirAll(filepath.Dir(crushDB), 0o755)
	db, _ := sql.Open("sqlite", crushDB)
	_, _ = db.Exec(`CREATE TABLE messages (id TEXT, session_id TEXT, role TEXT, parts TEXT, model TEXT, created_at INTEGER);`)
	_, _ = db.Exec(`INSERT INTO messages VALUES ('cm1', 'cs1', 'assistant', '[{"type":"tool_use","id":"cu1","name":"bash","input":{"cmd":"pwd"}}]', 'gpt-5', 1764669600)`)
	db.Close()
	c := Crush{}
	lines, _, _, err := c.ExtractTranscriptLines(crushDB)
	if err != nil || len(lines) != 1 {
		t.Fatalf("Crush failed: %d %v", len(lines), err)
	}
	if calls := c.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "crush" || calls[0].Tool != "bash" {
		t.Fatalf("Crush parse failed: %+v", calls)
	}

	// Goose
	gooseDB := filepath.Join(tmp, "goose", "sessions", "sessions.db")
	_ = os.MkdirAll(filepath.Dir(gooseDB), 0o755)
	db, _ = sql.Open("sqlite", gooseDB)
	_, _ = db.Exec(`CREATE TABLE sessions (id TEXT, working_dir TEXT); CREATE TABLE messages (session_id TEXT, role TEXT, content_json TEXT, created_timestamp INTEGER);`)
	_, _ = db.Exec(`INSERT INTO sessions VALUES ('gs1', '/repo')`)
	_, _ = db.Exec(`INSERT INTO messages VALUES ('gs1', 'user', '[{"type":"text","text":"Check status"}]', 1764669600)`)
	db.Close()
	g := Goose{}
	lines, _, _, err = g.ExtractTranscriptLines(gooseDB)
	if err != nil || len(lines) != 1 {
		t.Fatalf("Goose failed: %d %v", len(lines), err)
	}
	if calls := g.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "goose" || calls[0].CWD != "/repo" {
		t.Fatalf("Goose parse failed: %+v", calls)
	}

	// Warp
	warpDB := filepath.Join(tmp, "warp-terminal", "warp.sqlite")
	_ = os.MkdirAll(filepath.Dir(warpDB), 0o755)
	db, _ = sql.Open("sqlite", warpDB)
	_, _ = db.Exec(`CREATE TABLE agent_conversations (conversation_id TEXT, conversation_data TEXT, last_modified_at TEXT);`)
	_, _ = db.Exec(`INSERT INTO agent_conversations VALUES ('wc1', '{"messages":[{"role":"user","content":"Run tests"}]}', '2026-12-11T10:00:00Z')`)
	db.Close()
	w := Warp{}
	lines, _, _, err = w.ExtractTranscriptLines(warpDB)
	if err != nil || len(lines) != 1 {
		t.Fatalf("Warp failed: %d %v", len(lines), err)
	}
	if calls := w.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "warp" || calls[0].SessionID != "wc1" {
		t.Fatalf("Warp parse failed: %+v", calls)
	}
}

func TestClineContinueOpenHandsAiderGitLabDuo(t *testing.T) {
	tmp := t.TempDir()

	// Cline
	clinePath := filepath.Join(tmp, ".cline", "data", "sessions", "cl-1", "cl-1.messages.json")
	_ = os.MkdirAll(filepath.Dir(clinePath), 0o755)
	_ = os.WriteFile(clinePath, []byte(`[{"role":"user","content":"Add endpoint"}]`), 0o644)
	cl := Cline{}
	lines, sid, _, err := cl.ExtractTranscriptLines(clinePath)
	if err != nil || sid != "cl-1" || len(lines) != 1 {
		t.Fatalf("Cline failed: sid=%q len=%d err=%v", sid, len(lines), err)
	}
	if calls := cl.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "cline" {
		t.Fatalf("Cline parse failed: %+v", calls)
	}

	// Continue
	contPath := filepath.Join(tmp, ".continue", "sessions", "cn-1.json")
	_ = os.MkdirAll(filepath.Dir(contPath), 0o755)
	_ = os.WriteFile(contPath, []byte(`{"sessionId":"cn-1","workspaceDirectory":"/repo","history":[{"message":{"role":"user","content":"Explain"}} ]}`), 0o644)
	cn := Continue{}
	lines, sid, _, err = cn.ExtractTranscriptLines(contPath)
	if err != nil || sid != "cn-1" || len(lines) != 1 {
		t.Fatalf("Continue failed: sid=%q len=%d err=%v", sid, len(lines), err)
	}
	if calls := cn.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "continue" || calls[0].CWD != "/repo" {
		t.Fatalf("Continue parse failed: %+v", calls)
	}

	// OpenHands
	ohBase := filepath.Join(tmp, ".openhands", "conversations", "oh-1", "base_state.json")
	ohEvDir := filepath.Join(filepath.Dir(ohBase), "events")
	_ = os.MkdirAll(ohEvDir, 0o755)
	_ = os.WriteFile(ohBase, []byte(`{"id":"oh-1","workspace_dir":"/repo"}`), 0o644)
	_ = os.WriteFile(filepath.Join(ohEvDir, "event-00000.json"), []byte(`{"action":"run","source":"agent","args":{"command":"pytest"},"timestamp":"2026-12-11T10:00:00Z"}`), 0o644)
	oh := OpenHands{}
	lines, sid, _, err = oh.ExtractTranscriptLines(ohBase)
	if err != nil || sid != "oh-1" || len(lines) != 1 {
		t.Fatalf("OpenHands failed: sid=%q len=%d err=%v", sid, len(lines), err)
	}
	if calls := oh.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "openhands" || calls[0].Tool != "run" {
		t.Fatalf("OpenHands parse failed: %+v", calls)
	}

	// Aider
	aiderPath := filepath.Join(tmp, "repo", ".aider.chat.history.md")
	_ = os.MkdirAll(filepath.Dir(aiderPath), 0o755)
	_ = os.WriteFile(aiderPath, []byte("# aider chat started at 2026-12-11 10:00:00\n\n#### Refactor main.go\n\nSure!\n> Applied edit to main.go\n"), 0o644)
	ai := Aider{}
	lines, _, _, err = ai.ExtractTranscriptLines(aiderPath)
	if err != nil || len(lines) < 3 {
		t.Fatalf("Aider failed: len=%d err=%v", len(lines), err)
	}
	if calls := ai.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "aider" || calls[0].Tool != "user_prompt" {
		t.Fatalf("Aider parse failed: %+v", calls)
	}

	// GitLab Duo
	duoPath := filepath.Join(tmp, ".gitlab", "duo", "duo-export-1.json")
	_ = os.MkdirAll(filepath.Dir(duoPath), 0o755)
	_ = os.WriteFile(duoPath, []byte(`{"sessionId":"duo-1","messages":[{"role":"user","content":"Review MR"}]}`), 0o644)
	gd := GitLabDuo{}
	lines, sid, _, err = gd.ExtractTranscriptLines(duoPath)
	if err != nil || sid != "duo-1" || len(lines) != 1 {
		t.Fatalf("GitLabDuo failed: sid=%q len=%d err=%v", sid, len(lines), err)
	}
	if calls := gd.Parse(lines[0]); len(calls) != 1 || calls[0].Agent != "gitlab-duo" {
		t.Fatalf("GitLabDuo parse failed: %+v", calls)
	}
}
