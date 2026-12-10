package adapter

import "testing"

func TestGenericParse(t *testing.T) {
	g := Generic{}

	// 1. User prompt
	uCalls := g.Parse([]byte(`{"role":"user","session_id":"sess-42","timestamp":"2026-12-01T10:00:00Z","content":"Fix the auth bug"}`))
	if len(uCalls) != 1 || uCalls[0].Kind != "message" || uCalls[0].Tool != "user_prompt" || uCalls[0].SessionID != "sess-42" {
		t.Fatalf("unexpected user prompt parse: %+v", uCalls)
	}

	// 2. OpenAI-style assistant tool_calls
	aCalls := g.Parse([]byte(`{"role":"assistant","model":"gpt-5","session_id":"sess-42","timestamp":"2026-12-01T10:00:02Z","usage":{"prompt_tokens":500,"completion_tokens":80},"tool_calls":[{"id":"tc-1","function":{"name":"bash","arguments":"{\"cmd\":\"go test ./...\"}"}}]}`))
	if len(aCalls) != 1 || aCalls[0].Tool != "bash" || aCalls[0].ID != "tc-1" || aCalls[0].InputTokens != 500 || aCalls[0].OutputTokens != 80 {
		t.Fatalf("unexpected tool_calls parse: %+v", aCalls)
	}

	// 3. Tool result
	rCalls := g.Parse([]byte(`{"role":"tool","tool_call_id":"tc-1","session_id":"sess-42","timestamp":"2026-12-01T10:00:05Z","content":"PASS","exit_code":0}`))
	if len(rCalls) != 1 || !rCalls[0].Completed || rCalls[0].Status != "success" || rCalls[0].ID != "tc-1" {
		t.Fatalf("unexpected tool result parse: %+v", rCalls)
	}

	// 4. Flat single-record tool call with failure
	fCalls := g.Parse([]byte(`{"tool":"read_file","input":{"path":"main.go"},"error":"not found","exit_code":1,"ts":1764583200,"harness":"opencode"}`))
	if len(fCalls) != 1 || fCalls[0].Agent != "opencode" || fCalls[0].Status != "failed" || !fCalls[0].Completed {
		t.Fatalf("unexpected flat tool call parse: %+v", fCalls)
	}
}
