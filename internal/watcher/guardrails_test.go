package watcher

import (
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/store"
)

func TestDetectRunawayLoop(t *testing.T) {
	now := time.Now().UTC()
	exit1 := 1
	var calls []event.ToolCall
	for i := 0; i < 4; i++ {
		calls = append(calls, event.ToolCall{
			ID:           "loop-" + string(rune('a'+i)),
			Agent:        "claude-code",
			Model:        "claude-3-5-sonnet",
			SessionID:    "sess-loop-1",
			Tool:         "Bash",
			Input:        "go test ./internal/store",
			Status:       "fail",
			ExitCode:     &exit1,
			InputTokens:  3000,
			OutputTokens: 500,
			Timestamp:    now.Add(-time.Duration(4-i) * 15 * time.Second),
		})
	}

	alerts := DetectRunawayGuardrails(calls, now)
	if len(alerts) != 1 {
		t.Fatalf("expected 1 loop alert, got %d (%+v)", len(alerts), alerts)
	}
	if alerts[0].AlertType != "runaway_loop" || alerts[0].Severity != "HIGH" {
		t.Fatalf("unexpected alert: %+v", alerts[0])
	}
	if alerts[0].RepeatCount != 4 || alerts[0].TokensBurned != 14000 {
		t.Fatalf("unexpected counts: %+v", alerts[0])
	}
}

func TestDetectTokenSpikeAndPersist(t *testing.T) {
	now := time.Now().UTC()
	var calls []event.ToolCall
	// 4 small prior calls (>2m ago)
	for i := 0; i < 4; i++ {
		calls = append(calls, event.ToolCall{
			ID:           "prior-" + string(rune('a'+i)),
			Agent:        "codex",
			SessionID:    "sess-spike-1",
			Tool:         "Read",
			Status:       "ok",
			InputTokens:  500,
			OutputTokens: 200,
			Timestamp:    now.Add(-10 * time.Minute).Add(time.Duration(i) * time.Minute),
		})
	}
	// 2 massive recent calls in last 2m
	for i := 0; i < 2; i++ {
		calls = append(calls, event.ToolCall{
			ID:           "spike-" + string(rune('a'+i)),
			Agent:        "codex",
			SessionID:    "sess-spike-1",
			Tool:         "Bash",
			Status:       "ok",
			InputTokens:  30000,
			OutputTokens: 5000,
			Timestamp:    now.Add(-time.Duration(2-i) * 30 * time.Second),
		})
	}

	alerts := DetectRunawayGuardrails(calls, now)
	if len(alerts) != 1 || alerts[0].AlertType != "token_spike" {
		t.Fatalf("expected 1 token_spike alert, got %+v", alerts)
	}

	st, err := store.Open(filepath.Join(t.TempDir(), "guard.db"))
	if err != nil {
		t.Fatalf("store.Open failed: %v", err)
	}
	defer st.Close()

	PersistLoopAlerts(st, alerts)
	incidents, err := st.ListIncidents(10)
	if err != nil {
		t.Fatalf("ListIncidents failed: %v", err)
	}
	if len(incidents) != 1 || incidents[0].ThreatCategory != "token_spike" {
		t.Fatalf("expected persisted token_spike incident, got %+v", incidents)
	}
}
