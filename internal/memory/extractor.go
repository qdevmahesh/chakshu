package memory

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/formatter"
	"chakshu/internal/store"
)

var (
	constraintRegex = regexp.MustCompile(`(?i)\b(never|do not|don't|must not|always|avoid|strictly|ban)\b`)
	decisionRegex   = regexp.MustCompile(`(?i)\b(decided to|we will use|we'll use|chose|chosen|switching to|instead of|architecture:|keep .* at)\b`)
)

// ExtractSessionMemories deterministically extracts typed memories (constraint, decision,
// workaround, dead_end) and provenance edges from a session's chronological tool calls.
func ExtractSessionMemories(calls []event.ToolCall) ([]store.SessionMemoryRecord, []store.MemoryEdgeRecord) {
	if len(calls) == 0 {
		return nil, nil
	}

	sorted := make([]event.ToolCall, len(calls))
	copy(sorted, calls)
	sort.Slice(sorted, func(i, j int) bool {
		return sorted[i].Timestamp.Before(sorted[j].Timestamp)
	})

	detail := AnalyzeSessionWorkingContext(sorted, 0)
	triggeredBy := "session"
	if len(detail.CompactionEvents) > 0 {
		triggeredBy = "compaction"
	}

	var memories []store.SessionMemoryRecord
	var edges []store.MemoryEdgeRecord
	seenIDs := make(map[string]bool)

	addMemory := func(c event.ToolCall, memType, title, content, filePath string, conf float64) {
		content = strings.TrimSpace(formatter.RedactSecrets(content))
		title = strings.TrimSpace(formatter.RedactSecrets(title))
		if content == "" || title == "" {
			return
		}
		if len(title) > 120 {
			title = title[:117] + "..."
		}
		if len(content) > 600 {
			content = content[:597] + "..."
		}
		id := memoryID(c.SessionID, c.ID, memType, title)
		if seenIDs[id] {
			return
		}
		seenIDs[id] = true

		ts := c.Timestamp
		if ts.IsZero() {
			ts = time.Now().UTC()
		}
		memories = append(memories, store.SessionMemoryRecord{
			ID:           id,
			SessionID:    c.SessionID,
			SourceCallID: c.ID,
			Agent:        c.Agent,
			MemoryType:   memType,
			Title:        title,
			Content:      content,
			FilePath:     filePath,
			Status:       "active",
			UserState:    "unreviewed",
			Confidence:   conf,
			TriggeredBy:  triggeredBy,
			CreatedAt:    ts,
			UpdatedAt:    ts,
		})

		if c.SessionID != "" {
			edges = append(edges, store.MemoryEdgeRecord{
				ID:           edgeID(id, "originated_in", c.SessionID),
				FromMemoryID: id,
				Relation:     "originated_in",
				ToTarget:     c.SessionID,
				CreatedAt:    ts,
			})
		}
		if filePath != "" {
			edges = append(edges, store.MemoryEdgeRecord{
				ID:           edgeID(id, "touches", filePath),
				FromMemoryID: id,
				Relation:     "touches",
				ToTarget:     filePath,
				CreatedAt:    ts,
			})
		}
	}

	for i, c := range sorted {
		text := strings.TrimSpace(c.Input)
		target := extractCallTarget(c)

		// 1. User constraints & architectural decisions from chat/prompts
		if isPromptOrChat(c) && text != "" {
			if constraintRegex.MatchString(text) {
				addMemory(c, "constraint", "Constraint: "+firstSentence(text), text, target, 0.88)
			} else if decisionRegex.MatchString(text) {
				addMemory(c, "decision", "Decision: "+firstSentence(text), text, target, 0.85)
			}
			continue
		}

		// 2. Dead ends & workarounds from failing tool/command sequences
		if isFailedTool(c) {
			// Check if the same tool+target failed >= 2 times consecutively -> dead_end
			if i+1 < len(sorted) && isFailedTool(sorted[i+1]) &&
				strings.EqualFold(c.Tool, sorted[i+1].Tool) &&
				extractCallTarget(sorted[i+1]) == target {
				addMemory(c, "dead_end", fmt.Sprintf("Dead end in %s (%s)", c.Tool, fallbackTarget(target)),
					fmt.Sprintf("Repeated failure on %s: %s", c.Tool, firstSentence(text)), target, 0.82)
			}

			// Check if a succeeding call within the next 3 steps resolved it -> workaround
			for j := i + 1; j < len(sorted) && j <= i+3; j++ {
				next := sorted[j]
				if !isFailedTool(next) && strings.EqualFold(next.Status, "ok") &&
					(next.Tool == c.Tool || (target != "" && extractCallTarget(next) == target)) {
					addMemory(next, "workaround", fmt.Sprintf("Fix/workaround via %s (%s)", next.Tool, fallbackTarget(target)),
						fmt.Sprintf("After %s failed (%s), succeeded with: %s", c.Tool, firstSentence(text), firstSentence(next.Input)),
						fallbackStr(extractCallTarget(next), target), 0.80)
					break
				}
			}
		}
	}

	return memories, edges
}

func isPromptOrChat(c event.ToolCall) bool {
	k := strings.ToLower(c.Kind)
	t := strings.ToLower(c.Tool)
	return k == "message" || k == "chat" || t == "user_prompt" || t == "agent_chat"
}

func isFailedTool(c event.ToolCall) bool {
	if strings.EqualFold(c.Status, "fail") || strings.EqualFold(c.Status, "error") {
		return true
	}
	return c.ExitCode != nil && *c.ExitCode != 0
}

func firstSentence(s string) string {
	s = strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
	for _, sep := range []string{". ", "\n", "; "} {
		if idx := strings.Index(s, sep); idx > 0 && idx < 110 {
			return s[:idx]
		}
	}
	if len(s) > 100 {
		return s[:97] + "..."
	}
	return s
}

func fallbackTarget(t string) string {
	if t == "" {
		return "workspace"
	}
	return t
}

func fallbackStr(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func memoryID(sessionID, callID, memType, title string) string {
	sum := sha256.Sum256([]byte(sessionID + "|" + callID + "|" + memType + "|" + title))
	return "mem_" + hex.EncodeToString(sum[:8])
}

func edgeID(fromID, rel, to string) string {
	sum := sha256.Sum256([]byte(fromID + "|" + rel + "|" + to))
	return "edge_" + hex.EncodeToString(sum[:8])
}
