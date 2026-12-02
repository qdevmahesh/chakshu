package stats

import (
	"testing"
	"time"

	"chakshu/internal/event"
)

func TestComputeReliabilityScore(t *testing.T) {
	now := time.Now().UTC()
	exit1 := 1
	exit0 := 0

	cleanCalls := []event.ToolCall{
		{ID: "1", Tool: "Read", Status: "ok", ExitCode: &exit0, InputTokens: 1000, Timestamp: now},
		{ID: "2", Tool: "Edit", Status: "ok", ExitCode: &exit0, InputTokens: 1200, Timestamp: now.Add(time.Second)},
	}
	score, label := ComputeReliabilityScore(cleanCalls, 2, 0, 0)
	if score != 100 || label != "clean" {
		t.Fatalf("expected 100/clean, got %d/%s", score, label)
	}

	fragileCalls := []event.ToolCall{
		{ID: "1", Tool: "Bash", Status: "fail", ExitCode: &exit1, InputTokens: 10000, Timestamp: now},
		{ID: "2", Tool: "Bash", Status: "fail", ExitCode: &exit1, InputTokens: 3000, Timestamp: now.Add(time.Second)},
		{ID: "3", Tool: "Bash", Status: "fail", ExitCode: &exit1, InputTokens: 3500, Timestamp: now.Add(2 * time.Second)},
	}
	fScore, fLabel := ComputeReliabilityScore(fragileCalls, 3, 3, 2)
	if fScore >= 50 || fLabel != "fragile" {
		t.Fatalf("expected fragile (<50), got %d/%s", fScore, fLabel)
	}
}
