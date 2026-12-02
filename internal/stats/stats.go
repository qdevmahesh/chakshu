package stats

import (
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"

	"chakshu/internal/audit"
	"chakshu/internal/event"
	"chakshu/internal/formatter"
)

// AgentStats aggregates metrics for a single agent.
type AgentStats struct {
	Name          string
	TotalCalls    int
	SuccessCalls  int
	FailedCalls   int
	TotalDuration time.Duration
}

// ToolUsage tracks usage frequency of a tool.
type ToolUsage struct {
	Name  string
	Count int
}

// Summary contains aggregated analytics across a set of calls.
type Summary struct {
	TotalCalls     int
	MessageCount   int
	CompletedCalls int
	PendingCalls   int
	StaleCalls     int
	SuccessCalls   int
	FailedCalls    int
	FailureRate    float64
	TotalDuration  time.Duration
	AvgDuration    time.Duration
	Agents         map[string]*AgentStats
	KindCounts     map[string]int
	ToolCounts     map[string]int
	RisksDetected  int
	CriticalRisks  int
	HighRisks      int
	MediumRisks    int
	LowRisks       int
	FirstCall      time.Time
	LastCall       time.Time
	Models         map[string]*ModelStat
}

// ComputeSummary aggregates telemetry metrics from tool calls.
func ComputeSummary(calls []event.ToolCall, now time.Time) Summary {
	s := Summary{
		Agents:     make(map[string]*AgentStats),
		KindCounts: make(map[string]int),
		ToolCounts: make(map[string]int),
		Models:     make(map[string]*ModelStat),
	}

	if len(calls) == 0 {
		return s
	}

	for _, c := range calls {
		if IsMessage(c) {
			s.MessageCount++
			continue
		}
		s.TotalCalls++

		// Track timestamp span
		if !c.Timestamp.IsZero() {
			if s.FirstCall.IsZero() || c.Timestamp.Before(s.FirstCall) {
				s.FirstCall = c.Timestamp
			}
			if s.LastCall.IsZero() || c.Timestamp.After(s.LastCall) {
				s.LastCall = c.Timestamp
			}
		}

		// Kinds & Tools
		kind := c.Kind
		if kind == "" {
			kind = "tool"
		}
		s.KindCounts[kind]++

		tool := c.Tool
		if tool != "" {
			s.ToolCounts[tool]++
		}

		// Agent aggregation
		agentName := c.Agent
		if agentName == "" {
			agentName = "unknown"
		}
		ast, ok := s.Agents[agentName]
		if !ok {
			ast = &AgentStats{Name: agentName}
			s.Agents[agentName] = ast
		}
		ast.TotalCalls++

		// Status resolution
		st, dur := formatter.ResolveCallStatus(c, now, 5*time.Minute)
		switch st {
		case formatter.StatusOk:
			s.CompletedCalls++
			s.SuccessCalls++
			ast.SuccessCalls++
			s.TotalDuration += dur
			ast.TotalDuration += dur
		case formatter.StatusFail:
			s.CompletedCalls++
			s.FailedCalls++
			ast.FailedCalls++
			s.TotalDuration += dur
			ast.TotalDuration += dur
		case formatter.StatusStale:
			s.StaleCalls++
		case formatter.StatusPending:
			s.PendingCalls++
		}

		// Model aggregation
		modelName := c.Model
		if modelName == "" {
			modelName = c.Agent
		}
		if modelName != "" {
			mst, ok := s.Models[modelName]
			if !ok {
				mst = &ModelStat{Model: modelName, Agent: c.Agent}
				s.Models[modelName] = mst
			}
			mst.TotalCalls++
			in, out := CallTokens(c, true)
			mst.InputTokens += in
			mst.OutputTokens += out
			mst.TotalTokens += in + out
			mst.DurationMS += dur.Milliseconds()
			mst.EstimatedCost = CostForModel(modelName, c.Agent, mst.InputTokens, mst.OutputTokens)
		}

		// Security audit
		reports := audit.AnalyzeCall(c)
		if len(reports) > 0 {
			s.RisksDetected++
			highest := audit.HighestRisk(reports)
			switch highest {
			case audit.RiskCritical:
				s.CriticalRisks++
			case audit.RiskHigh:
				s.HighRisks++
			case audit.RiskMedium:
				s.MediumRisks++
			case audit.RiskLow:
				s.LowRisks++
			}
		}
	}

	if s.CompletedCalls > 0 {
		s.FailureRate = (float64(s.FailedCalls) / float64(s.CompletedCalls)) * 100.0
		s.AvgDuration = s.TotalDuration / time.Duration(s.CompletedCalls)
	}

	return s
}

// TopTools returns the top N most called tools sorted by count descending.
func (s Summary) TopTools(n int) []ToolUsage {
	var list []ToolUsage
	for name, count := range s.ToolCounts {
		list = append(list, ToolUsage{Name: name, Count: count})
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].Count == list[j].Count {
			return list[i].Name < list[j].Name
		}
		return list[i].Count > list[j].Count
	})
	if n > 0 && len(list) > n {
		return list[:n]
	}
	return list
}

// FormatSummary formats the analytics summary into a clean terminal report.
func FormatSummary(s Summary, noEmoji bool) string {
	var sb strings.Builder

	header := "📊 CHAKSHU AGENT OBSERVABILITY SUMMARY"
	if noEmoji {
		header = "CHAKSHU AGENT OBSERVABILITY SUMMARY"
	}
	sb.WriteString(header + "\n")
	sb.WriteString(strings.Repeat("=", len(header)) + "\n\n")

	// Overview
	sb.WriteString(fmt.Sprintf("Total Tool Calls:   %d\n", s.TotalCalls))
	sb.WriteString(fmt.Sprintf("Completed:          %d (Success: %d, Failed: %d)\n", s.CompletedCalls, s.SuccessCalls, s.FailedCalls))
	if s.CompletedCalls > 0 {
		sb.WriteString(fmt.Sprintf("Failure Rate:       %.1f%%\n", s.FailureRate))
	}
	if s.PendingCalls > 0 {
		sb.WriteString(fmt.Sprintf("Pending:            %d\n", s.PendingCalls))
	}
	if s.StaleCalls > 0 {
		sb.WriteString(fmt.Sprintf("Stale:              %d\n", s.StaleCalls))
	}
	sb.WriteString(fmt.Sprintf("Total Active Time:  %s\n", formatter.FormatDuration(s.TotalDuration)))
	if s.CompletedCalls > 0 {
		sb.WriteString(fmt.Sprintf("Avg Call Latency:   %s\n", formatter.FormatDuration(s.AvgDuration)))
	}
	sb.WriteString("\n")

	// Breakdown by Agent
	sb.WriteString("Agents:\n")
	for name, ast := range s.Agents {
		rate := 0.0
		if completed := ast.SuccessCalls + ast.FailedCalls; completed > 0 {
			rate = (float64(ast.FailedCalls) / float64(completed)) * 100.0
		}
		sb.WriteString(fmt.Sprintf("  • %-16s %d calls  (fail rate: %.1f%%, time: %s)\n",
			name, ast.TotalCalls, rate, formatter.FormatDuration(ast.TotalDuration)))
	}
	sb.WriteString("\n")

	// Breakdown by Model if detected
	if len(s.Models) > 0 {
		sb.WriteString("Models:\n")
		for _, m := range s.Models {
			sb.WriteString(fmt.Sprintf("  • %-24s %d calls  (%d tokens, ~$%.4f)\n",
				m.Model, m.TotalCalls, m.TotalTokens, m.EstimatedCost))
		}
		sb.WriteString("\n")
	}

	// Top tools
	sb.WriteString("Top Tools & Skills:\n")
	top := s.TopTools(5)
	if len(top) == 0 {
		sb.WriteString("  (none)\n")
	} else {
		for _, t := range top {
			sb.WriteString(fmt.Sprintf("  • %-24s %d\n", t.Name, t.Count))
		}
	}
	sb.WriteString("\n")

	// Security Risks
	riskHeader := "Security & Safety Audit:"
	if s.RisksDetected > 0 {
		if noEmoji {
			riskHeader = "Security & Safety Audit: [WARNINGS FOUND]"
		} else {
			riskHeader = "⚠️  Security & Safety Audit: [WARNINGS FOUND]"
		}
	}
	sb.WriteString(riskHeader + "\n")
	sb.WriteString(fmt.Sprintf("  Flagged calls:    %d\n", s.RisksDetected))
	if s.RisksDetected > 0 {
		if s.CriticalRisks > 0 {
			sb.WriteString(fmt.Sprintf("    🚨 Critical:    %d\n", s.CriticalRisks))
		}
		if s.HighRisks > 0 {
			sb.WriteString(fmt.Sprintf("    ⚠️  High:        %d\n", s.HighRisks))
		}
		if s.MediumRisks > 0 {
			sb.WriteString(fmt.Sprintf("    ⚡ Medium:      %d\n", s.MediumRisks))
		}
		if s.LowRisks > 0 {
			sb.WriteString(fmt.Sprintf("    ℹ️  Low:         %d\n", s.LowRisks))
		}
	}

	return sb.String()
}

// ActiveWindow is how recently a session must have produced events to count as active.
const ActiveWindow = 5 * time.Minute

// PricePerMTok holds rough USD prices per million (input, output) tokens by agent.
// These are blended assumptions, not billing data; the UI labels the result as an estimate.
var PricePerMTok = map[string][2]float64{
	"claude-code": {3, 15},
	"codex":       {1.25, 10},
	"gemini":      {1.25, 10},
}

// IsMessage reports whether the call is a chat turn rather than a tool invocation.
func IsMessage(c event.ToolCall) bool { return c.Kind == "message" }

// EstimateTokens approximates tokens from text length (about 4 chars per token).
func EstimateTokens(s string) int {
	n := len(s) / 4
	if len(s) > 0 && n == 0 {
		n = 1
	}
	return n
}

// hasRealTokens reports whether any call carries agent-reported token counts.
func hasRealTokens(calls []event.ToolCall) bool {
	for _, c := range calls {
		if c.InputTokens > 0 || c.OutputTokens > 0 {
			return true
		}
	}
	return false
}

// CallTokens returns (input, output) tokens for a call. When useReal is true only
// agent-reported counts are used; otherwise tokens are estimated from text length.
func CallTokens(c event.ToolCall, useReal bool) (int, int) {
	if useReal {
		return c.InputTokens, c.OutputTokens
	}
	return EstimateTokens(c.Input), EstimateTokens(c.Output)
}

// ModelStat tracks usage, tokens, and cost for an individual model.
type ModelStat struct {
	Model          string  `json:"model"`
	Agent          string  `json:"agent"`
	TotalCalls     int     `json:"total_calls"`
	CallPercentage float64 `json:"call_percentage"`
	InputTokens    int     `json:"input_tokens"`
	OutputTokens   int     `json:"output_tokens"`
	TotalTokens    int     `json:"total_tokens"`
	DurationMS     int64   `json:"duration_ms"`
	EstimatedCost  float64 `json:"estimated_cost"`
}

// ModelPricePerMTok holds USD prices per million (input, output) tokens by model prefix.
var ModelPricePerMTok = map[string][2]float64{
	// Anthropic Claude
	"claude-3-5-sonnet": {3.00, 15.00},
	"claude-3-7-sonnet": {3.00, 15.00},
	"claude-3-haiku":    {0.80, 4.00},
	"claude-3-5-haiku":  {0.80, 4.00},
	"claude-3-opus":     {15.00, 75.00},
	// Google Gemini
	"gemini-1.5-flash": {0.075, 0.30},
	"gemini-2.0-flash": {0.10, 0.40},
	"gemini-3.8-flash": {0.10, 0.40},
	"gemini-1.5-pro":   {1.25, 5.00},
	"gemini-2.0-pro":   {1.25, 5.00},
	"gemini-2.5-pro":   {1.25, 5.00},
	// OpenAI
	"gpt-4o":      {2.50, 10.00},
	"gpt-4o-mini": {0.15, 0.60},
	"o1":          {15.00, 60.00},
	"o1-mini":     {1.10, 4.40},
	"o3-mini":     {1.10, 4.40},
}

// CostForModel computes USD cost using model-specific rates if matched, falling back to agent pricing.
func CostForModel(model, agent string, in, out int) float64 {
	cleanModel := strings.ToLower(model)
	if cleanModel != "" {
		for prefix, rates := range ModelPricePerMTok {
			if strings.HasPrefix(cleanModel, prefix) || strings.Contains(cleanModel, prefix) {
				return (float64(in)*rates[0] + float64(out)*rates[1]) / 1e6
			}
		}
	}
	return Cost(agent, in, out)
}

// Cost estimates USD cost for the given agent and token counts.
func Cost(agent string, in, out int) float64 {
	p, ok := PricePerMTok[agent]
	if !ok {
		p = [2]float64{3, 15}
	}
	return (float64(in)*p[0] + float64(out)*p[1]) / 1e6
}

// SessionSummary represents aggregated metrics for a single agent session.
type SessionSummary struct {
	SessionID        string   `json:"session_id"`
	ShortSessionID   string   `json:"short_session_id"`
	Title            string   `json:"title"`
	Agent            string   `json:"agent"`
	PrimaryModel     string   `json:"primary_model,omitempty"`
	Models           []string `json:"models,omitempty"`
	StartTime        string   `json:"start_time"`
	EndTime          string   `json:"end_time"`
	WallDurationMS   int64    `json:"wall_duration_ms"`
	ActiveDurationMS int64    `json:"active_duration_ms"`
	TotalCalls       int      `json:"total_calls"` // tool + skill calls only
	MessageCount     int      `json:"message_count"`
	CompletedCalls   int      `json:"completed_calls"`
	FailedCalls      int      `json:"failed_calls"`
	PendingCalls     int      `json:"pending_calls"`
	SuccessRate      float64  `json:"success_rate"`
	RisksCount       int      `json:"risks_count"`
	CWD              string   `json:"cwd"`
	LastTool         string   `json:"last_tool"`
	Status           string   `json:"status"` // "active", "completed", "failed", "risk"
	IsActive         bool     `json:"is_active"`
	InputTokens      int      `json:"input_tokens"`
	OutputTokens     int      `json:"output_tokens"`
	TotalTokens      int      `json:"total_tokens"`
	TokensEstimated  bool     `json:"tokens_estimated"`
	ReliabilityScore int      `json:"reliability_score"`
	ReliabilityLabel string   `json:"reliability_label"`
	ParentSessionID  string   `json:"parent_session_id,omitempty"`
	SubagentCount    int      `json:"subagent_count,omitempty"`
	EstimatedCost    float64  `json:"estimated_cost"`
}

// ToolStat aggregates stats for a single tool within a session.
type ToolStat struct {
	Tool         string  `json:"tool"`
	Count        int     `json:"count"`
	Failures     int     `json:"failures"`
	DurationMS   int64   `json:"duration_ms"`
	AvgMS        float64 `json:"avg_ms"`
	MaxMS        int64   `json:"max_ms"`
	InputTokens  int     `json:"input_tokens"`
	OutputTokens int     `json:"output_tokens"`
	TotalTokens  int     `json:"total_tokens"`
}

// SessionDetail holds all information for a session-level deep dive.
type SessionDetail struct {
	Summary SessionSummary   `json:"summary"`
	Models  []ModelStat      `json:"models"`
	Tools   []ToolStat       `json:"tools"`
	Calls   []event.ToolCall `json:"calls"`
	Files   []string         `json:"files"`
	Risks   []string         `json:"risks"`
}

// sessionTitle derives a one-line title from the first user prompt.
func sessionTitle(calls []event.ToolCall) string {
	for _, c := range calls {
		if c.Tool != "user_prompt" {
			continue
		}
		t := strings.Join(strings.Fields(c.Input), " ")
		if r := []rune(t); len(r) > 80 {
			t = string(r[:79]) + "…"
		}
		if t != "" {
			return t
		}
	}
	return ""
}

var subagentChildIDRe = regexp.MustCompile(`"(?:conversationId|conversation_id|agentId|agent_id|thread_id|session_id)"\s*:\s*"([^"]+)"`)

func isSubagentTool(tool, underlying string) bool {
	switch strings.ToLower(tool) {
	case "invoke_subagent", "agent", "task", "subagent", "spawn_agent", "collab_spawn":
		return true
	}
	return strings.EqualFold(underlying, "invoke_subagent") || strings.EqualFold(underlying, "spawn_agent")
}

// ComputeSessions groups a list of calls into session summaries.
func ComputeSessions(calls []event.ToolCall, now time.Time) []SessionSummary {
	grouped := make(map[string][]event.ToolCall)
	parentOf := make(map[string]string)
	for _, c := range calls {
		sid := c.SessionID
		if sid == "" {
			sid = "unknown"
		}
		grouped[sid] = append(grouped[sid], c)

		if isSubagentTool(c.Tool, c.UnderlyingTool) {
			for _, src := range []string{c.Output, c.Input} {
				if m := subagentChildIDRe.FindStringSubmatch(src); len(m) > 1 && m[1] != "" && m[1] != sid {
					parentOf[m[1]] = sid
					break
				}
			}
		}
	}

	subagentCounts := make(map[string]int)
	for child, parent := range parentOf {
		if _, exists := grouped[child]; exists {
			subagentCounts[parent]++
		}
	}

	list := []SessionSummary{}
	for sid, scalls := range grouped {
		sort.Slice(scalls, func(i, j int) bool { return scalls[i].Timestamp.Before(scalls[j].Timestamp) })

		var firstTS, lastTS time.Time
		var agent, cwd, lastTool string
		activeDuration := time.Duration(0)
		completed, failed, pending, risks, messages, toolCalls := 0, 0, 0, 0, 0, 0
		useReal := hasRealTokens(scalls)
		inputTokens, outputTokens := 0, 0

		for _, c := range scalls {
			if agent == "" && c.Agent != "" {
				agent = c.Agent
			}
			if cwd == "" && c.CWD != "" {
				cwd = c.CWD
			}
			if !c.Timestamp.IsZero() {
				if firstTS.IsZero() || c.Timestamp.Before(firstTS) {
					firstTS = c.Timestamp
				}
				if lastTS.IsZero() || c.Timestamp.After(lastTS) {
					lastTS = c.Timestamp
				}
			}
			in, out := CallTokens(c, useReal)
			inputTokens += in
			outputTokens += out

			if IsMessage(c) {
				messages++
				continue
			}
			toolCalls++
			if c.Tool != "" {
				lastTool = c.Tool
			}

			st, dur := formatter.ResolveCallStatus(c, now, 5*time.Minute)
			switch st {
			case formatter.StatusOk:
				completed++
				activeDuration += dur
			case formatter.StatusFail:
				completed++
				failed++
				activeDuration += dur
			case formatter.StatusPending:
				pending++
			case formatter.StatusStale:
				completed++
			}
			risks += len(audit.AnalyzeCall(c))
		}

		wallDur := int64(0)
		if !firstTS.IsZero() && lastTS.After(firstTS) {
			wallDur = lastTS.Sub(firstTS).Milliseconds()
		}

		rate := 100.0
		if completed > 0 {
			rate = float64(completed-failed) / float64(completed) * 100.0
			if rate < 0 {
				rate = 0
			}
		}

		isActive := !lastTS.IsZero() && now.Sub(lastTS) < ActiveWindow
		status := "completed"
		switch {
		case isActive:
			status = "active"
		case failed > 0:
			status = "failed"
		case risks > 0:
			status = "risk"
		}

		firstStr, lastStr := "", ""
		if !firstTS.IsZero() {
			firstStr = firstTS.UTC().Format(time.RFC3339Nano)
		}
		if !lastTS.IsZero() {
			lastStr = lastTS.UTC().Format(time.RFC3339Nano)
		}

		sessionModels := ComputeSessionModels(scalls, now, useReal)
		modelNames := make([]string, 0, len(sessionModels))
		primaryModel := ""
		estimatedCost := 0.0
		for idx, m := range sessionModels {
			if idx == 0 {
				primaryModel = m.Model
			}
			modelNames = append(modelNames, m.Model)
			estimatedCost += m.EstimatedCost
		}
		if estimatedCost == 0 {
			estimatedCost = Cost(agent, inputTokens, outputTokens)
		}

		relScore, relLabel := ComputeReliabilityScore(scalls, completed, failed, risks)

		list = append(list, SessionSummary{
			SessionID: sid, ShortSessionID: formatter.ShortSessionID(sid), Title: sessionTitle(scalls),
			Agent: agent, PrimaryModel: primaryModel, Models: modelNames, StartTime: firstStr, EndTime: lastStr,
			WallDurationMS: wallDur, ActiveDurationMS: activeDuration.Milliseconds(),
			TotalCalls: toolCalls, MessageCount: messages,
			CompletedCalls: completed, FailedCalls: failed, PendingCalls: pending,
			SuccessRate: rate, RisksCount: risks, CWD: formatter.CollapseHome(cwd),
			LastTool: lastTool, Status: status, IsActive: isActive,
			InputTokens: inputTokens, OutputTokens: outputTokens, TotalTokens: inputTokens + outputTokens,
			TokensEstimated: !useReal, EstimatedCost: estimatedCost,
			ReliabilityScore: relScore, ReliabilityLabel: relLabel,
			ParentSessionID: parentOf[sid], SubagentCount: subagentCounts[sid],
		})
	}

	sort.Slice(list, func(i, j int) bool { return list[i].EndTime > list[j].EndTime })
	return list
}

// ComputeSessionDetail computes deep dive stats for a single session.
func ComputeSessionDetail(sessionID string, scalls []event.ToolCall, now time.Time) *SessionDetail {
	if len(scalls) == 0 {
		return nil
	}
	sort.Slice(scalls, func(i, j int) bool { return scalls[i].Timestamp.Before(scalls[j].Timestamp) })

	summaries := ComputeSessions(scalls, now)
	if len(summaries) == 0 {
		return nil
	}
	summary := summaries[0]
	useReal := !summary.TokensEstimated

	toolMap := make(map[string]*ToolStat)
	allRisks := []string{}
	for _, c := range scalls {
		if IsMessage(c) {
			continue
		}
		name := c.Tool
		if name == "" {
			name = "unknown"
		}
		ts, ok := toolMap[name]
		if !ok {
			ts = &ToolStat{Tool: name}
			toolMap[name] = ts
		}
		ts.Count++
		st, dur := formatter.ResolveCallStatus(c, now, 5*time.Minute)
		if st == formatter.StatusFail {
			ts.Failures++
		}
		ms := dur.Milliseconds()
		ts.DurationMS += ms
		if ms > ts.MaxMS {
			ts.MaxMS = ms
		}
		in, out := CallTokens(c, useReal)
		ts.InputTokens += in
		ts.OutputTokens += out
		ts.TotalTokens += in + out

		for _, r := range audit.AnalyzeCall(c) {
			allRisks = append(allRisks, fmt.Sprintf("[%s] %s (%s)", r.Level, r.Description, c.Tool))
		}
	}

	tools := []ToolStat{}
	for _, ts := range toolMap {
		if ts.Count > 0 {
			ts.AvgMS = float64(ts.DurationMS) / float64(ts.Count)
		}
		tools = append(tools, *ts)
	}
	sort.Slice(tools, func(i, j int) bool {
		if tools[i].Count == tools[j].Count {
			return tools[i].Tool < tools[j].Tool
		}
		return tools[i].Count > tools[j].Count
	})

	sessionModels := ComputeSessionModels(scalls, now, useReal)

	// Attribute model to every call in the session if missing
	for i := range scalls {
		if scalls[i].Model == "" {
			if summary.PrimaryModel != "" {
				scalls[i].Model = summary.PrimaryModel
			} else if len(sessionModels) > 0 && sessionModels[0].Model != "" {
				scalls[i].Model = sessionModels[0].Model
			} else {
				switch strings.ToLower(scalls[i].Agent) {
				case "codex":
					scalls[i].Model = "gpt-4o"
				case "gemini":
					scalls[i].Model = "gemini-2.5-flash"
				case "claudecode", "claude-code":
					scalls[i].Model = "claude-3-5-sonnet"
				}
			}
		}
	}

	return &SessionDetail{
		Summary: summary, Models: sessionModels, Tools: tools, Calls: scalls,
		Files: ExtractTouchedFiles(scalls), Risks: allRisks,
	}
}

// ComputeSessionModels aggregates model-wise telemetry for a specific session.
func ComputeSessionModels(scalls []event.ToolCall, now time.Time, useReal bool) []ModelStat {
	if len(scalls) == 0 {
		return nil
	}
	modelMap := make(map[string]*ModelStat)
	totalCalls := 0

	for _, c := range scalls {
		name := c.Model
		if name == "" {
			name = c.Agent
		}
		if name == "" {
			name = "unknown"
		}
		ms, ok := modelMap[name]
		if !ok {
			ms = &ModelStat{Model: name, Agent: c.Agent}
			modelMap[name] = ms
		}

		in, out := CallTokens(c, useReal)
		ms.InputTokens += in
		ms.OutputTokens += out
		ms.TotalTokens += in + out

		if !IsMessage(c) {
			ms.TotalCalls++
			totalCalls++
			_, dur := formatter.ResolveCallStatus(c, now, 5*time.Minute)
			ms.DurationMS += dur.Milliseconds()
		}
	}

	result := make([]ModelStat, 0, len(modelMap))
	for _, ms := range modelMap {
		if totalCalls > 0 {
			ms.CallPercentage = (float64(ms.TotalCalls) / float64(totalCalls)) * 100.0
		} else if len(scalls) > 0 {
			ms.CallPercentage = 100.0
		}
		ms.EstimatedCost = CostForModel(ms.Model, ms.Agent, ms.InputTokens, ms.OutputTokens)
		result = append(result, *ms)
	}

	sort.Slice(result, func(i, j int) bool {
		if result[i].TotalCalls == result[j].TotalCalls {
			return result[i].TotalTokens > result[j].TotalTokens
		}
		return result[i].TotalCalls > result[j].TotalCalls
	})
	return result
}

// ExtractTouchedFiles attempts to identify file paths referenced in tool calls.
// It is a heuristic and ignores chat messages.
func ExtractTouchedFiles(calls []event.ToolCall) []string {
	seen := make(map[string]bool)
	files := []string{}

	for _, c := range calls {
		if IsMessage(c) {
			continue
		}
		text := c.Input + " " + c.Output
		words := strings.FieldsFunc(text, func(r rune) bool {
			return r == ' ' || r == '\t' || r == '\n' || r == '"' || r == '\'' || r == '`' || r == ',' || r == '{' || r == '}' || r == ':'
		})
		for _, w := range words {
			w = strings.Trim(strings.TrimSpace(w), ",;()[]{}*`'\"")
			if (strings.Contains(w, "/") || strings.Contains(w, "\\")) && (strings.Contains(w, ".") || strings.HasPrefix(w, "/") || strings.HasPrefix(w, "~")) {
				if len(w) > 3 && !seen[w] && !strings.Contains(w, "http://") && !strings.Contains(w, "https://") && !strings.Contains(w, "<") {
					seen[w] = true
					files = append(files, formatter.CollapseHome(w))
				}
			}
		}
	}
	sort.Strings(files)
	if len(files) > 40 {
		files = files[:40]
	}
	return files
}

// ComputeReliabilityScore computes a 0-100 session reliability score ("clean", "moderate", "fragile")
// based on tool failure rate, consecutive retry streaks, security risks, and context compactions.
func ComputeReliabilityScore(scalls []event.ToolCall, completed, failed, risks int) (int, string) {
	score := 100

	if completed > 0 && failed > 0 {
		failPct := (float64(failed) / float64(completed)) * 100.0
		pen := int(failPct * 0.6)
		if pen > 45 {
			pen = 45
		}
		score -= pen
	}

	retryStreaks := 0
	compactions := 0
	lastFailTool := ""
	consecFails := 0
	lastInputTokens := 0

	for _, c := range scalls {
		if c.InputTokens > 0 {
			if lastInputTokens > 0 && c.InputTokens < (lastInputTokens*8)/10 {
				compactions++
			}
			lastInputTokens = c.InputTokens
		}
		if IsMessage(c) {
			continue
		}
		isFail := strings.EqualFold(c.Status, "fail") || strings.EqualFold(c.Status, "error") || (c.ExitCode != nil && *c.ExitCode != 0)
		if isFail {
			tName := strings.ToLower(c.Tool)
			if tName == lastFailTool {
				consecFails++
				if consecFails == 2 {
					retryStreaks++
				}
			} else {
				lastFailTool = tName
				consecFails = 1
			}
		} else {
			lastFailTool = ""
			consecFails = 0
		}
	}

	retryPen := retryStreaks * 8
	if retryPen > 24 {
		retryPen = 24
	}
	score -= retryPen

	riskPen := risks * 10
	if riskPen > 30 {
		riskPen = 30
	}
	score -= riskPen

	compPen := compactions * 5
	if compPen > 15 {
		compPen = 15
	}
	score -= compPen

	if score < 0 {
		score = 0
	}
	if score > 100 {
		score = 100
	}

	label := "clean"
	switch {
	case score < 50:
		label = "fragile"
	case score < 80:
		label = "moderate"
	}
	return score, label
}
