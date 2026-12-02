package stats

import (
	"testing"
	"time"

	"chakshu/internal/event"
)

func TestComputeSessionsLinksSubagentsAcrossAllHarnesses(t *testing.T) {
	now := time.Now().UTC()
	calls := []event.ToolCall{
		// 1. Gemini / Antigravity
		{ID: "g-p", Agent: "gemini", SessionID: "gem-parent", Tool: "invoke_subagent", Output: `{"conversationId":"gem-child"}`, Status: "ok", Timestamp: now},
		{ID: "g-c", Agent: "gemini", SessionID: "gem-child", Tool: "read_file", Status: "ok", Timestamp: now},
		// 2. Claude Code Task
		{ID: "c-p", Agent: "claude-code", SessionID: "cc-parent", Tool: "Task", Output: `{"agentId":"cc-child"}`, Status: "ok", Timestamp: now},
		{ID: "c-c", Agent: "claude-code", SessionID: "cc-child", Tool: "Read", Status: "ok", Timestamp: now},
		// 3. Codex spawn_agent
		{ID: "x-p", Agent: "codex", SessionID: "codex-parent", Tool: "spawn_agent", Output: `{"thread_id":"codex-child"}`, Status: "ok", Timestamp: now},
		{ID: "x-c", Agent: "codex", SessionID: "codex-child", Tool: "exec", Status: "ok", Timestamp: now},
		// 4. Cursor Agent
		{ID: "u-p", Agent: "cursor", SessionID: "cur-parent", Tool: "agent", Output: `{"session_id":"cur-child"}`, Status: "ok", Timestamp: now},
		{ID: "u-c", Agent: "cursor", SessionID: "cur-child", Tool: "Edit", Status: "ok", Timestamp: now},
	}

	sessions := ComputeSessions(calls, now)
	byID := make(map[string]SessionSummary)
	for _, s := range sessions {
		byID[s.SessionID] = s
	}

	pairs := [][2]string{
		{"gem-parent", "gem-child"},
		{"cc-parent", "cc-child"},
		{"codex-parent", "codex-child"},
		{"cur-parent", "cur-child"},
	}
	for _, pair := range pairs {
		p, c := byID[pair[0]], byID[pair[1]]
		if p.SubagentCount != 1 {
			t.Fatalf("expected parent %s SubagentCount=1, got %d", pair[0], p.SubagentCount)
		}
		if c.ParentSessionID != pair[0] {
			t.Fatalf("expected child %s ParentSessionID=%s, got %q", pair[1], pair[0], c.ParentSessionID)
		}
	}
}
