package adapter

import (
	"testing"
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

	// 5. Malformed line returns nil safely
	if bad := c.Parse([]byte(`{not json`)); bad != nil {
		t.Fatalf("expected nil on malformed json, got %+v", bad)
	}
}
