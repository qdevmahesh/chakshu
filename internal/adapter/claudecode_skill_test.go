package adapter

import "testing"

func TestClaudeCodeSkillAndSlashCommandDetection(t *testing.T) {
	c := ClaudeCode{}

	// 1. Slash command wrapper (<command-name>/code-review</command-name>)
	slashLine := []byte(`{"type":"user","uuid":"u-slash-1","sessionId":"cc-1","cwd":"/repo","timestamp":"2026-12-03T00:00:00Z","message":{"role":"user","content":"<command-message>code-review</command-message>\n<command-name>/code-review</command-name>"}}`)
	calls := c.Parse(slashLine)
	if len(calls) != 1 {
		t.Fatalf("expected 1 skill call from slash command, got %d: %+v", len(calls), calls)
	}
	if calls[0].Kind != "skill" || calls[0].Tool != "code-review" || calls[0].UnderlyingTool != "slash_command" {
		t.Fatalf("unexpected slash skill call: %+v", calls[0])
	}

	// 2. Built-in /compact should still be skipped
	compactLine := []byte(`{"type":"user","uuid":"u-compact-1","sessionId":"cc-1","timestamp":"2026-12-03T00:00:01Z","message":{"role":"user","content":"<command-name>/compact</command-name>"}}`)
	if got := c.Parse(compactLine); len(got) != 0 {
		t.Fatalf("expected /compact to be skipped, got %+v", got)
	}

	// 3. Skill tool_use with command or skill field
	toolLine := []byte(`{"type":"assistant","uuid":"a-skill-1","sessionId":"cc-1","timestamp":"2026-12-03T00:00:02Z","message":{"model":"claude-sonnet-4","content":[{"type":"tool_use","id":"tu-sk-1","name":"SlashCommand","input":{"command":"/code-review"}}]}}`)
	tCalls := c.Parse(toolLine)
	if len(tCalls) != 1 || tCalls[0].Kind != "skill" || tCalls[0].Tool != "code-review" || tCalls[0].UnderlyingTool != "SlashCommand" {
		t.Fatalf("unexpected SlashCommand tool_use parse: %+v", tCalls)
	}

	// 4. Subagent path groups under parent session ID
	subPath := "/Users/dev/.claude/projects/repo/sess-parent-99/subagents/agent-abc.jsonl"
	if got := c.SessionID(subPath); got != "sess-parent-99" {
		t.Fatalf("expected parent session sess-parent-99, got %q", got)
	}

	// 5. Mixed tool_result + text preserves both
	mixedLine := []byte(`{"type":"user","uuid":"u-mix-1","sessionId":"cc-1","timestamp":"2026-12-03T00:00:03Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"tu-1","content":"ok"},{"type":"text","text":"Please also check edge cases"}]}}`)
	mCalls := c.Parse(mixedLine)
	if len(mCalls) != 2 {
		t.Fatalf("expected 2 calls (tool_result + text), got %d: %+v", len(mCalls), mCalls)
	}
}
