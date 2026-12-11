package adapter

import (
	"crypto/sha256"
	"database/sql"
	"encoding/binary"
	"encoding/hex"
	"os"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"
)

func TestCursorMatchAndSessionID(t *testing.T) {
	c := Cursor{}
	if c.Name() != "cursor" {
		t.Fatalf("expected name 'cursor', got %q", c.Name())
	}
	if len(c.Roots()) == 0 {
		t.Fatalf("expected non-empty Roots()")
	}

	cursorPath := "/Users/dev/.cursor/projects/my-repo/agent-transcripts/sess-123.jsonl"
	if !c.Match(cursorPath) {
		t.Fatalf("expected Cursor.Match to match %s", cursorPath)
	}
	if (ClaudeCode{}).Match(cursorPath) {
		t.Fatalf("expected ClaudeCode.Match to reject Cursor path %s", cursorPath)
	}
	if c.Match("/Users/dev/.claude/projects/repo/sess-123.jsonl") {
		t.Fatalf("expected Cursor.Match to reject Claude Code path")
	}

	if got := c.SessionID(cursorPath); got != "sess-123" {
		t.Fatalf("expected SessionID sess-123, got %q", got)
	}
	if got := c.SessionID("/Users/dev/.cursor/chats/abc-999/transcript.jsonl"); got != "abc-999" {
		t.Fatalf("expected parent dir SessionID abc-999, got %q", got)
	}
	if got := c.SessionID("/Users/dev/.cursor/projects/repo/agent-transcripts/parent-777/subagents/sub-1.jsonl"); got != "parent-777" {
		t.Fatalf("expected parent dir SessionID parent-777 for subagent, got %q", got)
	}

	storePath := "/tmp/home/.cursor/chats/projhash/sess-cli-42/store.db"
	if !c.Match(storePath) {
		t.Fatalf("expected Cursor.Match to match %s", storePath)
	}
	if !c.Match("/tmp/home/.config/cursor/chats/projhash/sess-cli-42/store.db") {
		t.Fatalf("expected Cursor.Match to match XDG cursor chats store.db")
	}
	if c.Match("/tmp/home/.chakshu/chakshu.db") {
		t.Fatalf("expected Cursor.Match to reject non-cursor db")
	}
	if got := c.SessionID(storePath); got != "sess-cli-42" {
		t.Fatalf("expected SessionID sess-cli-42 for store.db, got %q", got)
	}
}

func TestCursorParseFormats(t *testing.T) {
	c := Cursor{}

	// 1. User prompt string content
	uCalls := c.Parse([]byte(`{"uuid":"u1","role":"user","sessionId":"cur-1","cwd":"/repo","timestamp":"2026-12-02T10:00:00Z","content":"Fix the redis timeout"}`))
	if len(uCalls) != 1 || uCalls[0].Agent != "cursor" || uCalls[0].Tool != "user_prompt" || uCalls[0].Kind != "message" {
		t.Fatalf("unexpected user prompt parse: %+v", uCalls)
	}

	// 2. Assistant message with tool_use block and usage tokens
	aCalls := c.Parse([]byte(`{"uuid":"a1","type":"assistant","sessionId":"cur-1","timestamp":"2026-12-02T10:00:05Z","message":{"model":"claude-3-5-sonnet","usage":{"input_tokens":1200,"output_tokens":300},"content":[{"type":"tool_use","id":"tu-1","name":"Edit","input":{"path":"main.go"}}]}}`))
	if len(aCalls) != 1 || aCalls[0].ID != "tu-1" || aCalls[0].Tool != "Edit" || aCalls[0].InputTokens != 1200 || aCalls[0].Status != "pending" {
		t.Fatalf("unexpected tool_use parse: %+v", aCalls)
	}

	// 3. Tool result block
	rCalls := c.Parse([]byte(`{"uuid":"u2","type":"user","sessionId":"cur-1","timestamp":"2026-12-02T10:00:06Z","content":[{"type":"tool_result","tool_use_id":"tu-1","content":"ok","is_error":false}]}`))
	if len(rCalls) != 1 || !rCalls[0].Completed || rCalls[0].ID != "tu-1" || rCalls[0].Status != "ok" {
		t.Fatalf("unexpected tool_result parse: %+v", rCalls)
	}

	// 4. Flat tool call line
	fCalls := c.Parse([]byte(`{"id":"f1","session_id":"cur-2","tool":"run_terminal_cmd","input":{"command":"go test ./..."},"output":"FAIL","exit_code":1,"ts":"2026-12-02T10:01:00Z"}`))
	if len(fCalls) != 1 || fCalls[0].Status != "fail" || fCalls[0].Tool != "run_terminal_cmd" || fCalls[0].SessionID != "cur-2" {
		t.Fatalf("unexpected flat tool call parse: %+v", fCalls)
	}

	// 5. Vercel AI SDK tool-call / tool-result blocks and system prompt skip
	sysCalls := c.Parse([]byte(`{"role":"system","content":"You are a helpful assistant."}`))
	if len(sysCalls) != 0 {
		t.Fatalf("expected system prompt to be skipped, got %+v", sysCalls)
	}
	vcCalls := c.Parse([]byte(`{"id":"b1","role":"assistant","sessionId":"cur-cli","model":"claude-4-sonnet","content":[{"type":"tool-call","toolCallId":"call-9","toolName":"read_file","args":{"path":"go.mod"}}]}`))
	if len(vcCalls) != 1 || vcCalls[0].ID != "call-9" || vcCalls[0].Tool != "read_file" || vcCalls[0].Model != "claude-4-sonnet" || vcCalls[0].Status != "pending" {
		t.Fatalf("unexpected tool-call parse: %+v", vcCalls)
	}
	vrCalls := c.Parse([]byte(`{"id":"b2","role":"tool","sessionId":"cur-cli","content":[{"type":"tool-result","toolCallId":"call-9","toolName":"read_file","result":"module chakshu","isError":false}]}`))
	if len(vrCalls) != 1 || !vrCalls[0].Completed || vrCalls[0].ID != "call-9" || vrCalls[0].Output != "module chakshu" || vrCalls[0].Status != "ok" {
		t.Fatalf("unexpected tool-result parse: %+v", vrCalls)
	}

	// 6. Malformed line returns nil safely
	if bad := c.Parse([]byte(`{not json`)); bad != nil {
		t.Fatalf("expected nil on malformed json, got %+v", bad)
	}
}

func TestCursorExtractStoreDB(t *testing.T) {
	tmp := t.TempDir()
	sessDir := filepath.Join(tmp, ".cursor", "chats", "projhash", "cli-sess-001")
	if err := os.MkdirAll(sessDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(sessDir, "meta.json"), []byte(`{"cwd":"/workspace/demo","createdAtMs":1764669600000}`), 0o644); err != nil {
		t.Fatal(err)
	}

	dbPath := filepath.Join(sessDir, "store.db")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	if _, err := db.Exec(`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE blobs (id TEXT PRIMARY KEY, data BLOB);`); err != nil {
		t.Fatal(err)
	}

	leaves := [][]byte{
		[]byte(`{"role":"system","content":"System instructions"}`),
		[]byte(`{"role":"user","content":[{"type":"text","text":"Check go.mod"}]}`),
		[]byte(`{"role":"assistant","content":[{"type":"tool-call","toolCallId":"tc-1","toolName":"read_file","args":{"path":"go.mod"}}]}`),
		[]byte(`{"role":"tool","content":[{"type":"tool-result","toolCallId":"tc-1","toolName":"read_file","result":"module chakshu","isError":false}]}`),
	}

	var rootProto []byte
	for _, leaf := range leaves {
		sum := sha256.Sum256(leaf)
		id := hex.EncodeToString(sum[:])
		if _, err := db.Exec(`INSERT INTO blobs (id, data) VALUES (?, ?)`, id, leaf); err != nil {
			t.Fatal(err)
		}
		// Protobuf field 1, wire type 2 (tag = 0x0a), length-delimited 32-byte digest
		rootProto = append(rootProto, 0x0a)
		rootProto = binary.AppendUvarint(rootProto, uint64(len(sum)))
		rootProto = append(rootProto, sum[:]...)
	}

	rootSum := sha256.Sum256(rootProto)
	rootID := hex.EncodeToString(rootSum[:])
	if _, err := db.Exec(`INSERT INTO blobs (id, data) VALUES (?, ?)`, rootID, rootProto); err != nil {
		t.Fatal(err)
	}

	metaJSON := `{"agentId":"cli-sess-001","latestRootBlobId":"` + rootID + `","lastUsedModel":"gpt-5.2","createdAt":1764669600000}`
	if _, err := db.Exec(`INSERT INTO meta (key, value) VALUES ('0', ?)`, hex.EncodeToString([]byte(metaJSON))); err != nil {
		t.Fatal(err)
	}

	c := Cursor{}
	lines, sid, ver, err := c.ExtractTranscriptLines(dbPath)
	if err != nil {
		t.Fatalf("ExtractTranscriptLines failed: %v", err)
	}
	if sid != "cli-sess-001" {
		t.Fatalf("expected sessionID cli-sess-001, got %q", sid)
	}
	if ver == 0 {
		t.Fatalf("expected non-zero version")
	}
	if len(lines) != len(leaves) {
		t.Fatalf("expected %d lines, got %d", len(leaves), len(lines))
	}

	var calls int
	var completed bool
	for _, l := range lines {
		for _, tc := range c.Parse(l) {
			calls++
			if tc.SessionID != "cli-sess-001" {
				t.Fatalf("expected SessionID cli-sess-001, got %q", tc.SessionID)
			}
			if tc.Model != "gpt-5.2" {
				t.Fatalf("expected Model gpt-5.2, got %q", tc.Model)
			}
			if !tc.Completed && tc.CWD != "/workspace/demo" {
				t.Fatalf("expected CWD /workspace/demo, got %q", tc.CWD)
			}
			if tc.Completed {
				completed = true
			}
		}
	}
	if calls != 3 || !completed {
		t.Fatalf("expected 3 parsed calls (prompt + tool-call + tool-result) with completion, got calls=%d completed=%v", calls, completed)
	}
}
