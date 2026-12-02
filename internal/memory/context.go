package memory

import (
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"

	"chakshu/internal/event"
	"chakshu/internal/stats"
)

// GetModelContextLimit returns the maximum context window tokens for the given model or agent.
func GetModelContextLimit(model, agent string) int {
	cleanModel := strings.ToLower(strings.TrimSpace(model))
	cleanAgent := strings.ToLower(strings.TrimSpace(agent))

	// Exact match first
	if val, ok := ModelContextLimits[cleanModel]; ok {
		return val
	}

	// Sort keys by length descending so longer/more specific prefixes (e.g. "gemini-1.5-pro", "o1-mini")
	// match before shorter generic prefixes (e.g. "gemini", "o1")
	var keys []string
	for k := range ModelContextLimits {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		return len(keys[i]) > len(keys[j])
	})

	if cleanModel != "" {
		for _, key := range keys {
			if strings.HasPrefix(cleanModel, key) || strings.Contains(cleanModel, key) {
				return ModelContextLimits[key]
			}
		}
	}

	if cleanAgent != "" {
		for _, key := range keys {
			if strings.Contains(cleanAgent, key) {
				return ModelContextLimits[key]
			}
		}
	}

	return ModelContextLimits["default"]
}

// AnalyzeSessionContext computes context saturation, trajectory points, composition breakdown,
// and memory bloat hotspots for a chronological slice of tool calls.
func AnalyzeSessionContext(calls []event.ToolCall, persistentRuleTokens int) (
	ContextSaturationReport,
	[]MemoryTrajectoryPoint,
	MemoryComposition,
	[]MemoryTrajectoryPoint,
) {
	detail := AnalyzeSessionWorkingContext(calls, persistentRuleTokens)
	return detail.ContextReport, detail.Trajectory, detail.Composition, detail.BloatHotspots
}

// AnalyzeSessionWorkingContext computes full working-context intelligence including
// files in context, redundant re-reads, memory mutations, compaction events, and recommendations.
func AnalyzeSessionWorkingContext(calls []event.ToolCall, persistentRuleTokens int) SessionMemoryDetail {
	if len(calls) == 0 {
		capTokens := ModelContextLimits["default"]
		return SessionMemoryDetail{
			ContextReport: ContextSaturationReport{
				Model:                 "unknown",
				ContextCapacityTokens: capTokens,
				CurrentContextTokens:  persistentRuleTokens,
				PeakContextTokens:     persistentRuleTokens,
				UtilizationPercent:    0,
				Status:                "optimal",
				TurnsToExhaustion:     -1,
				EstimatedTokens:       true,
			},
			Trajectory:    []MemoryTrajectoryPoint{},
			BloatHotspots: []MemoryTrajectoryPoint{},
		}
	}

	// Sort calls chronologically
	sortedCalls := make([]event.ToolCall, len(calls))
	copy(sortedCalls, calls)
	sort.Slice(sortedCalls, func(i, j int) bool {
		return sortedCalls[i].Timestamp.Before(sortedCalls[j].Timestamp)
	})

	// Detect primary model and whether real token counts exist
	primaryModel := ""
	agent := ""
	hasReal := false
	for _, c := range sortedCalls {
		if c.Model != "" && primaryModel == "" {
			primaryModel = c.Model
		}
		if c.Agent != "" && agent == "" {
			agent = c.Agent
		}
		if c.InputTokens > 0 || c.OutputTokens > 0 {
			hasReal = true
		}
	}

	capacity := GetModelContextLimit(primaryModel, agent)

	trajectory := []MemoryTrajectoryPoint{}
	bloatHotspots := []MemoryTrajectoryPoint{}
	compactionList := []CompactionEvent{}
	mutations := []MemoryMutation{}
	fileMap := make(map[string]*ContextFileEntry)
	dirtyFiles := make(map[string]bool)

	totalTurnTokens := 0
	currentCumulative := persistentRuleTokens
	peakTokens := persistentRuleTokens
	compactionEvents := 0
	lastReportedInput := 0

	toolOutputTokens := 0
	userPromptTokens := 0
	agentOutputTokens := 0

	for idx, c := range sortedCalls {
		inTok, outTok := c.InputTokens, c.OutputTokens
		if !hasReal {
			inTok = stats.EstimateTokens(c.Input)
			outTok = stats.EstimateTokens(c.Output)
		}

		turnDelta := 0
		if hasReal && c.InputTokens > 0 {
			// In transcript models that record full prompt input tokens per turn (e.g. Claude Code):
			// If input tokens decreased significantly, a context compaction / truncation event occurred.
			if lastReportedInput > 0 && c.InputTokens < (lastReportedInput*8)/10 {
				compactionEvents++
				compactionList = append(compactionList, CompactionEvent{
					StepIndex:     idx + 1,
					Timestamp:     c.Timestamp,
					BeforeTokens:  lastReportedInput,
					AfterTokens:   c.InputTokens,
					DroppedTokens: lastReportedInput - c.InputTokens,
				})
			}
			lastReportedInput = c.InputTokens
			currentCumulative = c.InputTokens + c.OutputTokens
			turnDelta = c.OutputTokens
		} else {
			// Accumulate delta tokens
			turnDelta = inTok + outTok
			currentCumulative += turnDelta
		}

		if currentCumulative > peakTokens {
			peakTokens = currentCumulative
		}
		totalTurnTokens += turnDelta

		// Categorize for composition
		if c.Tool == "user_prompt" || (c.Kind == "message" && strings.Contains(strings.ToLower(c.Tool), "user")) {
			userPromptTokens += inTok + outTok
		} else if c.Kind == "message" {
			agentOutputTokens += outTok
			if inTok > 0 && !hasReal {
				userPromptTokens += inTok
			}
		} else {
			// Tool invocation
			toolOutputTokens += inTok + outTok
		}

		target := extractCallTarget(c)
		stepNum := idx + 1

		// Track files read into working context & redundant re-reads
		if isFileReadTool(c.Tool) && target != "" {
			fileTok := stats.EstimateTokens(c.Output)
			if fileTok == 0 {
				fileTok = outTok
			}
			entry, exists := fileMap[target]
			if !exists {
				fileMap[target] = &ContextFileEntry{
					Path:      target,
					Tokens:    fileTok,
					ReadCount: 1,
					FirstTurn: stepNum,
					LastTurn:  stepNum,
				}
			} else {
				entry.ReadCount++
				entry.LastTurn = stepNum
				if !dirtyFiles[target] {
					entry.RedundantTokens += fileTok
				}
				entry.Tokens += fileTok
				dirtyFiles[target] = false
			}
		} else if isFileWriteTool(c.Tool) && target != "" {
			dirtyFiles[target] = true
			if isMemoryFile(target) || isMemoryTool(c.Tool) {
				action := "updated"
				if strings.Contains(strings.ToLower(c.Tool), "write") {
					action = "created"
				}
				mutations = append(mutations, MemoryMutation{
					StepIndex:  stepNum,
					CallID:     c.ID,
					Timestamp:  c.Timestamp,
					Tool:       c.Tool,
					TargetPath: target,
					Action:     action,
				})
			}
		} else if isMemoryTool(c.Tool) {
			mutations = append(mutations, MemoryMutation{
				StepIndex:  stepNum,
				CallID:     c.ID,
				Timestamp:  c.Timestamp,
				Tool:       c.Tool,
				TargetPath: target,
				Action:     "updated",
			})
		}

		// Detect memory spike: turn adding > 8,000 tokens or > 3x average
		isSpike := false
		reason := ""
		if turnDelta > 8000 {
			isSpike = true
			reason = "High payload injection (>8k tokens)"
		} else if idx > 2 && turnDelta > 4000 && turnDelta > (totalTurnTokens/(idx+1))*3 {
			isSpike = true
			reason = "Sudden memory spike (>3x turn average)"
		}

		pt := MemoryTrajectoryPoint{
			StepIndex:        stepNum,
			CallID:           c.ID,
			Timestamp:        c.Timestamp,
			Tool:             c.Tool,
			Target:           target,
			TurnTokens:       turnDelta,
			CumulativeTokens: currentCumulative,
			IsSpike:          isSpike,
			SpikeReason:      reason,
		}
		trajectory = append(trajectory, pt)
		if isSpike {
			bloatHotspots = append(bloatHotspots, pt)
		}
	}

	// Sort hotspots by TurnTokens descending and keep top 5
	sort.Slice(bloatHotspots, func(i, j int) bool {
		return bloatHotspots[i].TurnTokens > bloatHotspots[j].TurnTokens
	})
	if len(bloatHotspots) > 5 {
		bloatHotspots = bloatHotspots[:5]
	}

	// Collect files in context sorted by total tokens descending
	filesInContext := make([]ContextFileEntry, 0, len(fileMap))
	redundantTotal := 0
	for _, f := range fileMap {
		filesInContext = append(filesInContext, *f)
		redundantTotal += f.RedundantTokens
	}
	sort.Slice(filesInContext, func(i, j int) bool {
		return filesInContext[i].Tokens > filesInContext[j].Tokens
	})

	// Utilization
	utilization := (float64(currentCumulative) / float64(capacity)) * 100.0
	if utilization > 100.0 {
		utilization = 100.0
	}

	status := "optimal"
	if utilization >= 75.0 {
		status = "critical"
	} else if utilization >= 50.0 {
		status = "elevated"
	}

	// Turns to exhaustion
	turnsToExhaustion := -1
	numTurns := len(sortedCalls)
	if numTurns > 0 && currentCumulative < capacity {
		avgPerTurn := float64(totalTurnTokens) / float64(numTurns)
		if avgPerTurn > 0 {
			rem := float64(capacity - currentCumulative)
			turnsToExhaustion = int(math.Ceil(rem / avgPerTurn))
		}
	} else if currentCumulative >= capacity {
		turnsToExhaustion = 0
	}

	report := ContextSaturationReport{
		Model:                 primaryModel,
		ContextCapacityTokens: capacity,
		CurrentContextTokens:  currentCumulative,
		PeakContextTokens:     peakTokens,
		UtilizationPercent:    math.Round(utilization*10) / 10,
		Status:                status,
		TurnsToExhaustion:     turnsToExhaustion,
		CompactionEventsCount: compactionEvents,
		EstimatedTokens:       !hasReal,
	}

	// Composition percentages
	compTotal := toolOutputTokens + persistentRuleTokens + userPromptTokens + agentOutputTokens
	if compTotal == 0 {
		compTotal = 1
	}

	composition := MemoryComposition{
		ToolOutputTokens:     toolOutputTokens,
		ToolOutputPercent:    math.Round((float64(toolOutputTokens)/float64(compTotal))*1000) / 10,
		RulesAndSystemTokens: persistentRuleTokens,
		RulesSystemPercent:   math.Round((float64(persistentRuleTokens)/float64(compTotal))*1000) / 10,
		UserPromptTokens:     userPromptTokens,
		UserPromptPercent:    math.Round((float64(userPromptTokens)/float64(compTotal))*1000) / 10,
		AgentOutputTokens:    agentOutputTokens,
		AgentOutputPercent:   math.Round((float64(agentOutputTokens)/float64(compTotal))*1000) / 10,
		TotalTokens:          compTotal,
	}

	recommendations := buildRecommendations(report, persistentRuleTokens, redundantTotal, filesInContext, bloatHotspots, compactionList)

	return SessionMemoryDetail{
		ContextReport:       report,
		Trajectory:          trajectory,
		Composition:         composition,
		BloatHotspots:       bloatHotspots,
		FilesInContext:      filesInContext,
		RedundantReadTokens: redundantTotal,
		MemoryMutations:     mutations,
		CompactionEvents:    compactionList,
		Recommendations:     recommendations,
	}
}

func extractCallTarget(c event.ToolCall) string {
	raw := strings.TrimSpace(c.Input)
	if raw == "" {
		return ""
	}
	var m map[string]interface{}
	if err := json.Unmarshal([]byte(raw), &m); err == nil {
		keys := []string{"path", "file_path", "Path", "TargetFile", "FilePath", "command", "CommandLine", "cmd", "query", "url", "SearchPath"}
		for _, k := range keys {
			if v, ok := m[k]; ok {
				if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
					s = strings.TrimSpace(s)
					if len(s) > 100 {
						return s[:97] + "..."
					}
					return s
				}
			}
		}
	}
	return ""
}

func isFileReadTool(tool string) bool {
	t := strings.ToLower(tool)
	return t == "read" || t == "read_file" || t == "view_file" || t == "cat"
}

func isFileWriteTool(tool string) bool {
	t := strings.ToLower(tool)
	return t == "write" || t == "edit" || t == "multiedit" ||
		t == "write_file" || t == "edit_file" || t == "write_to_file" ||
		t == "replace_file_content" || t == "multi_replace_file_content"
}

func isMemoryTool(tool string) bool {
	t := strings.ToLower(tool)
	return strings.Contains(t, "memory") || strings.Contains(t, "remember")
}

func buildRecommendations(
	report ContextSaturationReport,
	ruleTokens int,
	redundantTokens int,
	files []ContextFileEntry,
	hotspots []MemoryTrajectoryPoint,
	compactions []CompactionEvent,
) []string {
	var recs []string
	if redundantTokens > 2000 {
		recs = append(recs, fmt.Sprintf("Redundant file re-reads consumed ~%d extra tokens. Consider summarizing or caching unchanged files.", redundantTokens))
	}
	if len(hotspots) > 0 && hotspots[0].Target != "" {
		recs = append(recs, fmt.Sprintf("Largest single context spike (+%d tokens) came from %s (%s).", hotspots[0].TurnTokens, hotspots[0].Tool, hotspots[0].Target))
	}
	if ruleTokens > 6000 {
		recs = append(recs, fmt.Sprintf("Persistent rules add %d tokens on every turn. Consider moving rarely-used rules to conditional globs.", ruleTokens))
	}
	if len(compactions) > 0 {
		recs = append(recs, fmt.Sprintf("%d context compaction event(s) occurred; earlier tool outputs and instructions may have been summarized or dropped.", len(compactions)))
	}
	if report.Status == "critical" {
		recs = append(recs, "Context window is at critical saturation (>=75%). Starting a fresh session or compacting history is recommended.")
	}
	return recs
}
