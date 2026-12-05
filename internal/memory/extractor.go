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
	lastDeadEnd := make(map[string]string)
	var lastPromptID string

	addMemory := func(c event.ToolCall, stepIdx int, memType, rawTitle, rawSummary, content, filePath string, conf float64) string {
		content = strings.TrimSpace(formatter.RedactSecrets(content))
		title := shortTitle(formatter.RedactSecrets(rawTitle))
		summary := oneLineSummary(formatter.RedactSecrets(rawSummary))
		if content == "" || title == "" {
			return ""
		}
		if len(content) > 600 {
			content = content[:597] + "..."
		}
		id := memoryID(c.SessionID, c.ID, memType, title)
		if seenIDs[id] {
			return id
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
			SourceStep:   stepIdx,
			Agent:        c.Agent,
			MemoryType:   memType,
			Title:        title,
			Summary:      summary,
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
				ID:           edgeID(id, "touches_file", filePath),
				FromMemoryID: id,
				Relation:     "touches_file",
				ToTarget:     filePath,
				CreatedAt:    ts,
			})
		}
		return id
	}

	addEdge := func(fromID, rel, toID string, ts time.Time) {
		if fromID == "" || toID == "" || fromID == toID {
			return
		}
		if ts.IsZero() {
			ts = time.Now().UTC()
		}
		edges = append(edges, store.MemoryEdgeRecord{
			ID:           edgeID(fromID, rel, toID),
			FromMemoryID: fromID,
			Relation:     rel,
			ToTarget:     toID,
			CreatedAt:    ts,
		})
	}

	for i, c := range sorted {
		stepIdx := i + 1
		text := strings.TrimSpace(c.Input)
		target := extractCallTarget(c)

		// 1. User prompts/tasks vs short explicit constraints & architectural decisions
		if isPromptOrChat(c) && text != "" {
			isUserPrompt := strings.EqualFold(c.Tool, "user_prompt")
			isLongTask := isUserPrompt && (len(text) > 160 || strings.HasPrefix(text, "#") || strings.Contains(text, "\n") || strings.HasPrefix(text, "/"))
			if isLongTask {
				if pid := addMemory(c, stepIdx, "prompt_task", text, text, text, target, 0.86); pid != "" {
					if lastPromptID != "" {
						addEdge(lastPromptID, "led_to", pid, c.Timestamp)
					}
					lastPromptID = pid
				}
			} else if constraintRegex.MatchString(text) && len(text) <= 220 {
				if cid := addMemory(c, stepIdx, "constraint", text, text, text, target, 0.88); cid != "" && lastPromptID != "" {
					addEdge(lastPromptID, "led_to", cid, c.Timestamp)
				}
			} else if decisionRegex.MatchString(text) && len(text) <= 220 {
				if did := addMemory(c, stepIdx, "decision", text, text, text, target, 0.85); did != "" && lastPromptID != "" {
					addEdge(lastPromptID, "led_to", did, c.Timestamp)
				}
			} else if isUserPrompt && len(text) >= 16 {
				if pid := addMemory(c, stepIdx, "prompt_task", text, text, text, target, 0.80); pid != "" {
					if lastPromptID != "" {
						addEdge(lastPromptID, "led_to", pid, c.Timestamp)
					}
					lastPromptID = pid
				}
			}
			continue
		}

		// 2. Dead ends & workarounds from failing tool/command sequences
		if isFailedTool(c) {
			deKey := strings.ToLower(c.Tool) + "|" + target
			// Check if the same tool+target failed >= 2 times consecutively -> dead_end
			if i+1 < len(sorted) && isFailedTool(sorted[i+1]) &&
				strings.EqualFold(c.Tool, sorted[i+1].Tool) &&
				extractCallTarget(sorted[i+1]) == target {
				deTitle := fmt.Sprintf("Failed %s on %s", c.Tool, fallbackTarget(target))
				deSummary := fmt.Sprintf("Repeated failure on %s: %s", c.Tool, firstSentence(text))
				if deID := addMemory(c, stepIdx, "dead_end", deTitle, deSummary, deSummary, target, 0.82); deID != "" {
					lastDeadEnd[deKey] = deID
					if lastPromptID != "" {
						addEdge(lastPromptID, "blocked_by", deID, c.Timestamp)
					}
				}
			}

			// Check if a succeeding call within the next 3 steps resolved it -> workaround
			for j := i + 1; j < len(sorted) && j <= i+3; j++ {
				next := sorted[j]
				if !isFailedTool(next) && strings.EqualFold(next.Status, "ok") &&
					(next.Tool == c.Tool || (target != "" && extractCallTarget(next) == target)) {
					waTitle := fmt.Sprintf("Resolved via %s", next.Tool)
					waSummary := fmt.Sprintf("After %s failed, succeeded with: %s", c.Tool, firstSentence(next.Input))
					waContent := fmt.Sprintf("After %s failed (%s), succeeded with: %s", c.Tool, firstSentence(text), firstSentence(next.Input))
					if waID := addMemory(next, j+1, "workaround", waTitle, waSummary, waContent,
						fallbackStr(extractCallTarget(next), target), 0.80); waID != "" {
						if deID := lastDeadEnd[deKey]; deID != "" {
							addEdge(deID, "replaced_by", waID, next.Timestamp)
							addEdge(waID, "resolves", deID, next.Timestamp)
						}
					}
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

func shortTitle(s string) string {
	s = strings.TrimSpace(s)
	if idx := strings.IndexByte(s, '\n'); idx >= 0 {
		s = s[:idx]
	}
	s = strings.TrimLeft(s, "#*-•> ")
	s = strings.Join(strings.Fields(s), " ")
	words := strings.Fields(s)
	if len(words) == 0 {
		return ""
	}
	if len(words) > 7 {
		words = words[:7]
	}
	return strings.TrimRight(strings.Join(words, " "), ".,:;!?")
}

func oneLineSummary(s string) string {
	s = strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
	for _, sep := range []string{". ", "\n"} {
		if idx := strings.Index(s, sep); idx > 0 && idx < 140 {
			return s[:idx]
		}
	}
	if len(s) > 140 {
		return s[:137] + "..."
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
