package watcher

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/stats"
	"chakshu/internal/store"
)

const (
	loopWindow         = 2 * time.Minute
	loopMinRepeats     = 4
	loopCriticalRepeat = 7
	spikeMinTokens     = 50000
	spikeMultiplier    = 3.0
)

// LoopAlert describes a detected runaway retry loop or token-burn spike.
type LoopAlert struct {
	ID           string    `json:"id"`
	SessionID    string    `json:"session_id"`
	Agent        string    `json:"agent"`
	Model        string    `json:"model"`
	AlertType    string    `json:"alert_type"`
	Severity     string    `json:"severity"`
	Summary      string    `json:"summary"`
	Tool         string    `json:"tool"`
	RepeatCount  int       `json:"repeat_count"`
	TokensBurned int       `json:"tokens_burned"`
	DetectedAt   time.Time `json:"detected_at"`
}

// DetectRunawayGuardrails inspects a session's chronological calls for retry loops
// and abnormal token-burn spikes within a 2-minute sliding window.
func DetectRunawayGuardrails(sessionCalls []event.ToolCall, now time.Time) []LoopAlert {
	if len(sessionCalls) < loopMinRepeats {
		return nil
	}

	sorted := make([]event.ToolCall, len(sessionCalls))
	copy(sorted, sessionCalls)
	sort.Slice(sorted, func(i, j int) bool {
		return sorted[i].Timestamp.Before(sorted[j].Timestamp)
	})

	latest := sorted[len(sorted)-1]
	refTime := latest.Timestamp
	if refTime.IsZero() {
		refTime = now
	}
	cutoff := refTime.Add(-loopWindow)

	var windowCalls []event.ToolCall
	var priorCalls []event.ToolCall
	for _, c := range sorted {
		if c.Timestamp.IsZero() || !c.Timestamp.Before(cutoff) {
			windowCalls = append(windowCalls, c)
		} else {
			priorCalls = append(priorCalls, c)
		}
	}

	var alerts []LoopAlert

	// 1. Retry Loop Detection: >= 4 failing calls with the same tool + normalized input prefix.
	type sigKey struct {
		tool  string
		input string
	}
	failCounts := make(map[sigKey]int)
	failTokens := make(map[sigKey]int)
	for _, c := range windowCalls {
		if !isFailedCall(c) {
			continue
		}
		k := sigKey{
			tool:  strings.ToLower(strings.TrimSpace(c.Tool)),
			input: normalizePrefix(c.Input, 120),
		}
		failCounts[k]++
		failTokens[k] += callTotalTokens(c)
	}

	for k, count := range failCounts {
		if count >= loopMinRepeats {
			sev := "HIGH"
			if count >= loopCriticalRepeat {
				sev = "CRITICAL"
			}
			alerts = append(alerts, LoopAlert{
				ID:           fmt.Sprintf("guard_loop_%s", latest.SessionID),
				SessionID:    latest.SessionID,
				Agent:        latest.Agent,
				Model:        latest.Model,
				AlertType:    "runaway_loop",
				Severity:     sev,
				Tool:         k.tool,
				RepeatCount:  count,
				TokensBurned: failTokens[k],
				Summary:      fmt.Sprintf("Runaway retry loop: %s failed %d times in 2m (%d tokens)", k.tool, count, failTokens[k]),
				DetectedAt:   now.UTC(),
			})
			break
		}
	}

	// 2. Token Burn Spike Detection: >= 50k tokens in 2m AND > 3x prior per-call baseline.
	windowTokens := 0
	for _, c := range windowCalls {
		windowTokens += callTotalTokens(c)
	}
	if windowTokens >= spikeMinTokens && len(priorCalls) >= 3 {
		priorTotal := 0
		for _, c := range priorCalls {
			priorTotal += callTotalTokens(c)
		}
		priorAvg := float64(priorTotal) / float64(len(priorCalls))
		windowAvg := float64(windowTokens) / float64(len(windowCalls))
		if priorAvg > 0 && windowAvg >= priorAvg*spikeMultiplier {
			alerts = append(alerts, LoopAlert{
				ID:           fmt.Sprintf("guard_spike_%s", latest.SessionID),
				SessionID:    latest.SessionID,
				Agent:        latest.Agent,
				Model:        latest.Model,
				AlertType:    "token_spike",
				Severity:     "HIGH",
				Tool:         latest.Tool,
				RepeatCount:  len(windowCalls),
				TokensBurned: windowTokens,
				Summary:      fmt.Sprintf("Token burn spike: %d tokens in 2m (%.1fx session baseline)", windowTokens, windowAvg/priorAvg),
				DetectedAt:   now.UTC(),
			})
		}
	}

	return alerts
}

// PersistLoopAlerts records detected guardrail alerts into the incidents table.
func PersistLoopAlerts(st *store.Store, alerts []LoopAlert) {
	if len(alerts) == 0 {
		return
	}
	existing, _ := st.ListIncidents(100)
	resolved := make(map[string]bool)
	for _, inc := range existing {
		if strings.EqualFold(inc.Status, "resolved") {
			resolved[inc.ID] = true
		}
	}

	for _, a := range alerts {
		if resolved[a.ID] {
			continue
		}
		_ = st.SaveIncident(store.Incident{
			ID:             a.ID,
			SessionID:      a.SessionID,
			Title:          a.Summary,
			Severity:       a.Severity,
			Status:         "OPEN",
			ThreatCategory: a.AlertType,
			Summary:        a.Summary,
			TargetResource: a.Tool,
			Agent:          a.Agent,
			Model:          a.Model,
			Tool:           a.Tool,
			PayloadPreview: fmt.Sprintf("repeats=%d tokens=%d", a.RepeatCount, a.TokensBurned),
			CreatedAt:      a.DetectedAt,
			UpdatedAt:      a.DetectedAt,
		})
	}
}

func isFailedCall(c event.ToolCall) bool {
	if strings.EqualFold(c.Status, "fail") || strings.EqualFold(c.Status, "error") {
		return true
	}
	return c.ExitCode != nil && *c.ExitCode != 0
}

func callTotalTokens(c event.ToolCall) int {
	if c.InputTokens > 0 || c.OutputTokens > 0 {
		return c.InputTokens + c.OutputTokens
	}
	return stats.EstimateTokens(c.Input) + stats.EstimateTokens(c.Output)
}

func normalizePrefix(s string, max int) string {
	s = strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
	if len(s) > max {
		return s[:max]
	}
	return s
}
