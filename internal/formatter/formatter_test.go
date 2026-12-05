package formatter

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"chakshu/internal/event"
)

func TestUnwrapPayload(t *testing.T) {
	tests := []struct {
		name     string
		input    string
		expected string
	}{
		{
			name:     "codex js wrapper with exec_command",
			input:    `const r = await tools.exec_command({cmd:"sed -n '1,24p' /Users/test/.codex/skills/.system/skill-creator/SKILL.md",max_output_tokens:1000}); text(r.output);`,
			expected: `sed -n '1,24p' /Users/test/.codex/skills/.system/skill-creator/SKILL.md`,
		},
		{
			name:     "await tools.exec_command with double quotes",
			input:    `await tools.exec_command({cmd:"ls -la /tmp"})`,
			expected: `ls -la /tmp`,
		},
		{
			name:     "await tools.exec_command with single quotes",
			input:    `await tools.exec_command({cmd:'echo "hello world"'})`,
			expected: `echo "hello world"`,
		},
		{
			name:     "tools.exec_command with escaped quotes inside",
			input:    `tools.exec_command({cmd: "echo \"nested \\\"quotes\\\"\""})`,
			expected: `echo "nested \"quotes\""`,
		},
		{
			name:     "tools.bash with command key",
			input:    `await tools.bash({command: "git status --short"})`,
			expected: `git status --short`,
		},
		{
			name:     "json encoded string wrapper",
			input:    `"const r = await tools.exec_command({cmd:\"pwd\"}); text(r.output);"`,
			expected: `pwd`,
		},
		{
			name:     "json object with cmd",
			input:    `{"cmd":"cat file.txt","workdir":"/workspace"}`,
			expected: `cat file.txt`,
		},
		{
			name:     "json object with command",
			input:    `{"command":"npm run build"}`,
			expected: `npm run build`,
		},
		{
			name:     "plain string without wrapper",
			input:    `git diff HEAD~1`,
			expected: `git diff HEAD~1`,
		},
		{
			name:     "malformed input - unclosed bracket falls back to raw payload",
			input:    `await tools.exec_command({cmd:"cat unclosed`,
			expected: `await tools.exec_command({cmd:"cat unclosed`,
		},
		{
			name:     "malformed input - no cmd key",
			input:    `tools.exec_command({other: 123})`,
			expected: `tools.exec_command({other: 123})`,
		},
		{
			name:     "empty input",
			input:    ``,
			expected: ``,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := UnwrapPayload(tc.input)
			if got != tc.expected {
				t.Errorf("UnwrapPayload(%q) = %q, want %q", tc.input, got, tc.expected)
			}
		})
	}
}

func TestCollapseHome(t *testing.T) {
	mockHome := "/Users/test"

	tests := []struct {
		name     string
		input    string
		expected string
	}{
		{
			name:     "path with home dir prefix",
			input:    "sed -n '1,24p' /Users/test/.codex/skills/.system/skill-creator/SKILL.md",
			expected: "sed -n '1,24p' ~/.codex/skills/.system/skill-creator/SKILL.md",
		},
		{
			name:     "exact home dir",
			input:    "/Users/test",
			expected: "~",
		},
		{
			name:     "home dir with trailing slash",
			input:    "cd /Users/test/Workspace/chakshu",
			expected: "cd ~/Workspace/chakshu",
		},
		{
			name:     "boundary check: username prefix should not collapse",
			input:    "/Users/test-backup/foo",
			expected: "/Users/test-backup/foo",
		},
		{
			name:     "multiple occurrences",
			input:    "cp /Users/test/a.txt /Users/test/b.txt",
			expected: "cp ~/a.txt ~/b.txt",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := CollapseHomeWith(tc.input, mockHome)
			if got != tc.expected {
				t.Errorf("CollapseHomeWith(%q) = %q, want %q", tc.input, got, tc.expected)
			}
		})
	}
}

func TestShortSessionID(t *testing.T) {
	// UUIDv7: 01936b8e-71a2-73a5-92db-ab12cd345678
	// Last 8 hex chars: 345678 -> wait, in 32 hex chars, last 8 are cd345678
	fullUUID := "01a223bf-0000-0000-0000-0000ab12cd34"
	got := ShortSessionID(fullUUID)
	want := "#ab12cd34"
	if got != want {
		t.Errorf("ShortSessionID(%q) = %q, want %q", fullUUID, got, want)
	}

	// Short ID with # prefix already
	if got := ShortSessionID("#01a223bf-0000-0000-0000-0000ab12cd34"); got != "#ab12cd34" {
		t.Errorf("ShortSessionID with # prefix = %q, want %q", got, "#ab12cd34")
	}

	// Clean hex shorter than 8 chars
	if got := ShortSessionID("1234"); got != "#1234" {
		t.Errorf("ShortSessionID for short id = %q, want %q", got, "#1234")
	}
}

func TestShortSessionIDsCollisionHandling(t *testing.T) {
	// Two distinct UUIDs whose last 8 hex chars are identical: "ab12cd34"
	id1 := "01936b8e-0000-0000-0000-1111ab12cd34"
	id2 := "01936b8e-0000-0000-0000-2222ab12cd34"
	id3 := "01936b8e-0000-0000-0000-333399999999"

	shortIDs := ShortSessionIDs([]string{id1, id2, id3})

	s1 := shortIDs[id1]
	s2 := shortIDs[id2]
	s3 := shortIDs[id3]

	if s1 == s2 {
		t.Fatalf("expected collision resolution between %q and %q, but both got %q", id1, id2, s1)
	}
	if s1 != "#1ab12cd34" {
		t.Errorf("id1 short = %q, want #1ab12cd34", s1)
	}
	if s2 != "#2ab12cd34" {
		t.Errorf("id2 short = %q, want #2ab12cd34", s2)
	}
	if s3 != "#99999999" {
		t.Errorf("id3 short = %q, want #99999999", s3)
	}
}

func TestMatchSessionID(t *testing.T) {
	fullUUID := "01a223bf-1234-5678-9abc-0000ab12cd34"

	// Match by short ID with #
	if !MatchSessionID("#ab12cd34", fullUUID) {
		t.Error("expected #ab12cd34 to match fullUUID")
	}
	// Match by short ID without #
	if !MatchSessionID("ab12cd34", fullUUID) {
		t.Error("expected ab12cd34 to match fullUUID")
	}
	// Match by prefix
	if !MatchSessionID("01a223bf", fullUUID) {
		t.Error("expected 01a223bf prefix to match fullUUID")
	}
	// Match by full UUID
	if !MatchSessionID(fullUUID, fullUUID) {
		t.Error("expected exact fullUUID match")
	}
	// Non-matching query
	if MatchSessionID("ffffffff", fullUUID) {
		t.Error("expected ffffffff to NOT match fullUUID")
	}
}

func TestPairEventsAndDuration(t *testing.T) {
	startTS := time.Date(2026, 11, 29, 1, 45, 6, 0, time.UTC)
	endTS := startTS.Add(200 * time.Millisecond)
	exitCode := 0

	calls := []event.ToolCall{
		{
			ID:        "call-1",
			Agent:     "codex",
			Tool:      "exec_command",
			Kind:      "tool",
			Input:     `{"cmd":"ls"}`,
			Timestamp: startTS,
			Completed: false,
		},
		{
			ID:        "call-1",
			Status:    "success",
			ExitCode:  &exitCode,
			Output:    "file.txt\n",
			Timestamp: endTS,
			Completed: true,
		},
	}

	paired := PairEvents(calls, endTS, 5*time.Minute)
	if len(paired) != 1 {
		t.Fatalf("PairEvents returned %d calls, want 1", len(paired))
	}
	p := paired[0]
	if p.Status != "success" {
		t.Errorf("Status = %q, want success", p.Status)
	}
	if p.Duration != 200*time.Millisecond {
		t.Errorf("Duration = %v, want 200ms", p.Duration)
	}
	if p.ExitCode == nil || *p.ExitCode != 0 {
		t.Errorf("ExitCode = %v, want 0", p.ExitCode)
	}

	// Format duration check
	if got := FormatDuration(p.Duration); got != "0.2s" {
		t.Errorf("FormatDuration(200ms) = %q, want 0.2s", got)
	}
}

func TestStaleDetection(t *testing.T) {
	now := time.Date(2026, 11, 29, 2, 0, 0, 0, time.UTC)

	// Call started 10 minutes ago, no end event
	oldCall := event.ToolCall{
		ID:        "call-old",
		Timestamp: now.Add(-10 * time.Minute),
		Completed: false,
	}

	status, _ := ResolveCallStatus(oldCall, now, 5*time.Minute)
	if status != StatusStale {
		t.Errorf("ResolveCallStatus for old call = %v, want StatusStale", status)
	}

	// Call started 2 minutes ago, no end event
	recentCall := event.ToolCall{
		ID:        "call-recent",
		Timestamp: now.Add(-2 * time.Minute),
		Completed: false,
	}

	statusRecent, _ := ResolveCallStatus(recentCall, now, 5*time.Minute)
	if statusRecent != StatusPending {
		t.Errorf("ResolveCallStatus for recent call = %v, want StatusPending", statusRecent)
	}
}

func TestTruncation(t *testing.T) {
	payload := "sed -n '1,24p' ~/.codex/skills/.system/skill-creator/SKILL.md"

	// Truncate to 30 runes
	truncated := TruncateString(payload, 30)
	if !strings.HasSuffix(truncated, "…") {
		t.Errorf("truncated string %q does not end with ellipsis", truncated)
	}
	if len([]rune(truncated)) != 30 {
		t.Errorf("rune count = %d, want 30", len([]rune(truncated)))
	}

	// Truncation disabled with FullWidth
	c := event.ToolCall{
		ID:        "call-1",
		Agent:     "codex",
		Tool:      "exec_command",
		Kind:      "tool",
		Input:     payload,
		Timestamp: time.Date(2026, 11, 29, 1, 45, 6, 0, time.UTC),
		Status:    "pending",
		SessionID: "01a223bf-0000-0000-0000-0000ab12cd34",
	}

	opts := FormatOptions{
		TermWidth: 80,
		FullWidth: true,
		NoEmoji:   true,
		HomeDir:   "/Users/test",
	}
	row := FormatRow(c, opts)
	if !strings.Contains(row, payload) {
		t.Errorf("FullWidth row does not contain full payload, got %q", row)
	}
}

func TestSkillUnderlyingToolRelationship(t *testing.T) {
	skillCall := event.ToolCall{
		Tool:           "skill-creator",
		Kind:           "skill",
		UnderlyingTool: "exec_command",
	}

	name := DisplayName(skillCall)
	if want := "skill-creator via exec_command"; name != want {
		t.Errorf("DisplayName() = %q, want %q", name, want)
	}

	// When underlying tool is not known
	plainSkill := event.ToolCall{
		Tool: "skill-creator",
		Kind: "skill",
	}
	if got := DisplayName(plainSkill); got != "skill-creator" {
		t.Errorf("DisplayName() = %q, want skill-creator", got)
	}
}

func TestColumnAlignmentAndNoEmoji(t *testing.T) {
	ts := time.Date(2026, 11, 29, 1, 45, 6, 0, time.Local)
	exit0 := 0
	exit1 := 1

	calls := []event.ToolCall{
		{
			ID:        "call-1",
			Agent:     "codex",
			Kind:      "skill",
			Tool:      "skill-creator",
			Input:     "sed -n '1,24p' ~/.codex/SKILL.md",
			Timestamp: ts,
			Status:    "",
			SessionID: "session-1-00000001",
		},
		{
			ID:        "call-2",
			Agent:     "claude-code",
			Kind:      "tool",
			Tool:      "bash",
			Input:     "git status",
			Timestamp: ts.Add(time.Second),
			Status:    "success",
			Duration:  200 * time.Millisecond,
			ExitCode:  &exit0,
			SessionID: "session-2-00000002",
		},
		{
			ID:        "call-3",
			Agent:     "codex",
			Kind:      "tool",
			Tool:      "exec_command",
			Input:     "rm -rf /tmp/test",
			Timestamp: ts.Add(2 * time.Second),
			Status:    "failed",
			Duration:  1200 * time.Millisecond,
			ExitCode:  &exit1,
			SessionID: "session-3-00000003",
		},
	}

	// Test with NoEmoji: true
	opts := FormatOptions{
		TermWidth: 160,
		NoEmoji:   true,
		FullWidth: true,
		Now:       ts.Add(5 * time.Second),
		HomeDir:   "/Users/test",
	}

	lines := FormatTable(calls, opts)
	if len(lines) != 3 {
		t.Fatalf("FormatTable returned %d lines, want 3", len(lines))
	}

	// Verify plain text statuses
	if !strings.Contains(lines[0], "pending") || strings.Contains(lines[0], "⏳") {
		t.Errorf("line 0 should have plain 'pending', got: %q", lines[0])
	}
	if !strings.Contains(lines[1], "ok 0.2s") || strings.Contains(lines[1], "✓") {
		t.Errorf("line 1 should have plain 'ok 0.2s', got: %q", lines[1])
	}
	if !strings.Contains(lines[2], "fail 1.2s") || strings.Contains(lines[2], "✗") {
		t.Errorf("line 2 should have plain 'fail 1.2s', got: %q", lines[2])
	}

	// Test with emoji (default)
	optsEmoji := opts
	optsEmoji.NoEmoji = false
	linesEmoji := FormatTable(calls, optsEmoji)
	if !strings.Contains(linesEmoji[0], "⏳ pending") {
		t.Errorf("line 0 with emoji should have '⏳ pending', got: %q", linesEmoji[0])
	}
	if !strings.Contains(linesEmoji[1], "✓ ok 0.2s") {
		t.Errorf("line 1 with emoji should have '✓ ok 0.2s', got: %q", linesEmoji[1])
	}
	if !strings.Contains(linesEmoji[2], "✗ fail 1.2s") {
		t.Errorf("line 2 with emoji should have '✗ fail 1.2s', got: %q", linesEmoji[2])
	}
}

func TestCurrentOutputToTargetOutputPending(t *testing.T) {
	// Exact example from "CURRENT OUTPUT":
	// 2026-11-29 01:45:06 IST  codex  skill  skill-creator  pending      const r = await tools.exec_command({cmd:"sed -n '1,24p' /Users/test/.codex/skills/.system/skill-creator/SKILL.md",max_output_tokens:1000}); text(r.ou...  01a223bf
	//
	// Target output pending line:
	// 2026-11-29 01:45:06 IST  codex  skill  skill-creator  ⏳ pending  sed -n '1,24p' ~/.codex/skills/.system/skill-creator/SKILL.md  #ab12cd34

	// Fixed timestamp in IST (+05:30)
	ist := time.FixedZone("IST", 5*3600+30*60)
	ts := time.Date(2026, 11, 29, 1, 45, 6, 0, ist)

	call := event.ToolCall{
		ID:        "item-1",
		Agent:     "codex",
		Kind:      "skill",
		Tool:      "skill-creator",
		Input:     `const r = await tools.exec_command({cmd:"sed -n '1,24p' /Users/test/.codex/skills/.system/skill-creator/SKILL.md",max_output_tokens:1000}); text(r.output);`,
		Timestamp: ts,
		Status:    "", // pending
		SessionID: "01a223bf-0000-0000-0000-0000ab12cd34",
	}

	opts := FormatOptions{
		TermWidth: 160,
		FullWidth: true,
		NoEmoji:   false,
		Now:       ts.Add(10 * time.Second),
		HomeDir:   "/Users/test",
	}

	got := FormatRow(call, opts)
	want := fmt.Sprintf("%s  codex  skill  skill-creator  ⏳ pending  sed -n '1,24p' ~/.codex/skills/.system/skill-creator/SKILL.md  #ab12cd34", ts.Local().Format("2006-01-02 15:04:05 MST"))

	if got != want {
		t.Errorf("\nGot:  %q\nWant: %q", got, want)
	}
}

func TestTargetOutputCompletedLine(t *testing.T) {
	// Completed:
	// 2026-11-29 01:45:06 IST  codex  skill  skill-creator  ✓ ok 0.2s  exit=0  sed -n '1,24p' ~/.codex/...  #ab12cd34

	ist := time.FixedZone("IST", 5*3600+30*60)
	ts := time.Date(2026, 11, 29, 1, 45, 6, 0, ist)
	exit0 := 0

	call := event.ToolCall{
		ID:        "item-1",
		Agent:     "codex",
		Kind:      "skill",
		Tool:      "skill-creator",
		Input:     `const r = await tools.exec_command({cmd:"sed -n '1,24p' /Users/test/.codex/skills/.system/skill-creator/SKILL.md",max_output_tokens:1000}); text(r.output);`,
		Timestamp: ts,
		Status:    "success",
		Duration:  200 * time.Millisecond,
		ExitCode:  &exit0,
		SessionID: "01a223bf-0000-0000-0000-0000ab12cd34",
	}

	opts := FormatOptions{
		TermWidth: 160,
		FullWidth: true,
		NoEmoji:   false,
		Now:       ts.Add(10 * time.Second),
		HomeDir:   "/Users/test",
	}

	got := FormatRow(call, opts)
	want := fmt.Sprintf("%s  codex  skill  skill-creator  ✓ ok 0.2s  exit=0  sed -n '1,24p' ~/.codex/skills/.system/skill-creator/SKILL.md  #ab12cd34", ts.Local().Format("2006-01-02 15:04:05 MST"))

	if got != want {
		t.Errorf("\nGot:  %q\nWant: %q", got, want)
	}
}
