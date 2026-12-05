package approval

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"chakshu/internal/event"
	"chakshu/internal/formatter"
)

// GeminiExtractor parses human approval and tool confirmation events from
// Gemini CLI and Antigravity JSONL transcripts.
type GeminiExtractor struct{}

func (GeminiExtractor) AgentName() string { return "gemini" }

var geminiExitCodeRx = regexp.MustCompile(`Command exited with code\s+(\d+)`)
var geminiCompletedAtRx = regexp.MustCompile(`(?m)^Completed At:\s*(\S+)`)

type geminiApprovalLine struct {
	StepIndex       int                      `json:"step_index"`
	Source          string                   `json:"source"`
	Type            string                   `json:"type"`
	Status          string                   `json:"status"`
	CreatedAt       string                   `json:"created_at"`
	Timestamp       string                   `json:"timestamp"`
	SessionID       string                   `json:"session_id"`
	Model           string                   `json:"model"`
	ApprovalMode    string                   `json:"approval_mode"`
	ApprovalModeAlt string                   `json:"approvalMode"`
	Content         string                   `json:"content"`
	RequestID       string                   `json:"request_id"`
	ToolCallID      string                   `json:"tool_call_id"`
	ToolName        string                   `json:"tool_name"`
	Decision        string                   `json:"decision"`
	Outcome         string                   `json:"outcome"`
	Reason          string                   `json:"reason"`
	ToolCalls       []geminiApprovalToolCall `json:"tool_calls"`
	ToolCallsAlt    []geminiApprovalToolCall `json:"toolCalls"`
	Confirmation    *geminiConfirmation      `json:"confirmation"`
}

type geminiApprovalToolCall struct {
	ID                  string              `json:"id"`
	Name                string              `json:"name"`
	Args                json.RawMessage     `json:"args"`
	Status              string              `json:"status"`
	Result              json.RawMessage     `json:"result"`
	ConfirmationDetails *geminiConfirmation `json:"confirmationDetails"`
}

type geminiConfirmation struct {
	Type     string `json:"type"`
	Title    string `json:"title"`
	Prompt   string `json:"prompt"`
	Command  string `json:"command"`
	FileName string `json:"fileName"`
	Server   string `json:"serverName"`
	ToolName string `json:"toolName"`
	Decision string `json:"decision"`
	Outcome  string `json:"outcome"`
	Reason   string `json:"reason"`
}

func (GeminiExtractor) ExtractLine(line []byte, ctx ExtractContext) []ApprovalSignal {
	var l geminiApprovalLine
	if err := json.Unmarshal(line, &l); err != nil {
		return nil
	}
	ts := parseTimestamp(firstNonEmpty(l.CreatedAt, l.Timestamp))
	sid := firstNonEmpty(l.SessionID, ctx.SessionID)
	rawEvidence := RedactText(string(line), 600)
	permMode := firstNonEmpty(l.ApprovalMode, l.ApprovalModeAlt)

	var signals []ApprovalSignal

	if permMode != "" {
		signals = append(signals, ApprovalSignal{
			Kind:           SignalModeChange,
			AgentName:      "gemini",
			SessionID:      sid,
			ModelName:      l.Model,
			PermissionMode: permMode,
			Timestamp:      ts,
			EvidenceSource: "gemini.approvalMode",
			EvidenceType:   event.EvidenceConfirmed,
		})
	}

	upperType := strings.ToUpper(strings.TrimSpace(l.Type))

	// 1. Explicit confirmation / approval request lines
	switch upperType {
	case "TOOL_CONFIRMATION", "APPROVAL_REQUEST", "CONFIRMATION_REQUEST", "PERMISSION_REQUEST":
		toolName := l.ToolName
		action := l.Content
		target := ""
		reason := l.Reason
		if l.Confirmation != nil {
			toolName = firstNonEmpty(l.Confirmation.ToolName, toolName)
			if l.Confirmation.Server != "" && toolName != "" && !strings.HasPrefix(toolName, "mcp__") {
				toolName = "mcp__" + l.Confirmation.Server + "__" + toolName
			}
			action = firstNonEmpty(l.Confirmation.Command, l.Confirmation.FileName, l.Confirmation.Prompt, l.Confirmation.Title, action)
			target = l.Confirmation.FileName
			reason = firstNonEmpty(l.Confirmation.Reason, l.Confirmation.Title, reason)
		}
		callID := firstNonEmpty(l.ToolCallID, geminiStepCallID(sid, l.StepIndex, 0, 1))
		reqID := firstNonEmpty(l.RequestID, callID)

		signals = append(signals, ApprovalSignal{
			Kind:            SignalRequest,
			AgentName:       "gemini",
			SessionID:       sid,
			ModelName:       l.Model,
			RequestID:       reqID,
			ToolCallID:      callID,
			ToolName:        firstNonEmpty(toolName, "tool_confirmation"),
			RequestedAction: firstNonEmpty(action, toolName),
			TargetResource:  target,
			PermissionMode:  permMode,
			ApprovalReason:  firstNonEmpty(reason, "Gemini CLI requested tool confirmation"),
			LifecycleStatus: event.ApprovalStatusRequested,
			Decision:        event.HumanDecisionPending,
			DecisionSource:  event.DecisionSourceUnavailable,
			ExecutionStatus: event.ExecutionStatusPending,
			Timestamp:       ts,
			EvidenceSource:  "gemini." + upperType,
			EvidenceType:    event.EvidenceConfirmed,
			RawEvidence:     rawEvidence,
		})
		// If the confirmation record already embeds a decision, emit it too.
		decText := firstNonEmpty(l.Decision, l.Outcome)
		if decText == "" && l.Confirmation != nil {
			decText = firstNonEmpty(l.Confirmation.Decision, l.Confirmation.Outcome)
		}
		if decText != "" {
			st, dec, src := normalizeDecisionText(decText)
			signals = append(signals, ApprovalSignal{
				Kind:            SignalDecision,
				AgentName:       "gemini",
				SessionID:       sid,
				ModelName:       l.Model,
				RequestID:       reqID,
				ToolCallID:      callID,
				ToolName:        toolName,
				LifecycleStatus: st,
				Decision:        dec,
				DecisionSource:  src,
				Timestamp:       ts,
				EvidenceSource:  "gemini." + upperType + ".decision",
				EvidenceType:    event.EvidenceConfirmed,
				RawEvidence:     rawEvidence,
				Note:            decText,
			})
		}
		return signals

	case "TOOL_CONFIRMATION_RESPONSE", "APPROVAL_RESPONSE", "CONFIRMATION_RESPONSE", "USER_DECISION":
		decText := firstNonEmpty(l.Decision, l.Outcome, l.Content)
		if decText == "" && l.Confirmation != nil {
			decText = firstNonEmpty(l.Confirmation.Decision, l.Confirmation.Outcome)
		}
		st, dec, src := normalizeDecisionText(decText)
		callID := l.ToolCallID
		if callID == "" && l.StepIndex > 0 {
			callID = geminiStepCallID(sid, l.StepIndex-1, 0, 1)
		}
		reqID := firstNonEmpty(l.RequestID, callID)
		signals = append(signals, ApprovalSignal{
			Kind:            SignalDecision,
			AgentName:       "gemini",
			SessionID:       sid,
			ModelName:       l.Model,
			RequestID:       reqID,
			ToolCallID:      callID,
			ToolName:        l.ToolName,
			LifecycleStatus: st,
			Decision:        dec,
			DecisionSource:  src,
			Timestamp:       ts,
			EvidenceSource:  "gemini." + upperType,
			EvidenceType:    event.EvidenceConfirmed,
			RawEvidence:     rawEvidence,
			Note:            firstNonEmpty(l.Reason, decText),
		})
		return signals
	}

	// 2. PLANNER_RESPONSE / Gemini CLI message with tool_calls or toolCalls
	allCalls := append([]geminiApprovalToolCall{}, l.ToolCalls...)
	allCalls = append(allCalls, l.ToolCallsAlt...)
	if len(allCalls) > 0 {
		for i, tc := range allCalls {
			if tc.Name == "" {
				continue
			}
			callID := tc.ID
			if callID == "" {
				callID = geminiStepCallID(sid, l.StepIndex, i, len(allCalls))
			}
			argsMap := map[string]any{}
			_ = json.Unmarshal(tc.Args, &argsMap)
			cwd := extractStringMapField(argsMap, "Cwd", "cwd", "workdir")
			action := extractGeminiAction(tc.Name, argsMap, tc.Args)
			target := extractStringMapField(argsMap, "Path", "TargetFile", "file_path", "fileName", "Url")

			// Always emit tool context for later correlation.
			signals = append(signals, ApprovalSignal{
				Kind:            SignalToolContext,
				AgentName:       "gemini",
				SessionID:       sid,
				ModelName:       l.Model,
				ToolCallID:      callID,
				ToolName:        tc.Name,
				RequestedAction: action,
				RawArguments:    string(tc.Args),
				TargetResource:  target,
				PermissionMode:  permMode,
				Timestamp:       ts,
				CWD:             cwd,
			})

			// Case A: Explicit confirmationDetails in Gemini CLI transcripts
			if tc.ConfirmationDetails != nil {
				cd := tc.ConfirmationDetails
				reqAction := firstNonEmpty(cd.Command, cd.FileName, cd.Prompt, cd.Title, action)
				reason := firstNonEmpty(cd.Reason, cd.Title, "Tool confirmation required by Gemini CLI")
				signals = append(signals, ApprovalSignal{
					Kind:            SignalRequest,
					AgentName:       "gemini",
					SessionID:       sid,
					ModelName:       l.Model,
					RequestID:       callID,
					ToolCallID:      callID,
					ToolName:        firstNonEmpty(cd.ToolName, tc.Name),
					RequestedAction: reqAction,
					RawArguments:    string(tc.Args),
					TargetResource:  firstNonEmpty(cd.FileName, target),
					PermissionMode:  permMode,
					ApprovalReason:  reason,
					LifecycleStatus: event.ApprovalStatusRequested,
					Decision:        event.HumanDecisionPending,
					DecisionSource:  event.DecisionSourceUnavailable,
					ExecutionStatus: event.ExecutionStatusPending,
					Timestamp:       ts,
					EvidenceSource:  "gemini.toolCalls.confirmationDetails",
					EvidenceType:    event.EvidenceConfirmed,
					RawEvidence:     rawEvidence,
					CWD:             cwd,
				})
				if decText := firstNonEmpty(cd.Decision, cd.Outcome); decText != "" {
					st, dec, src := normalizeDecisionText(decText)
					signals = append(signals, ApprovalSignal{
						Kind:            SignalDecision,
						AgentName:       "gemini",
						SessionID:       sid,
						ModelName:       l.Model,
						RequestID:       callID,
						ToolCallID:      callID,
						ToolName:        tc.Name,
						LifecycleStatus: st,
						Decision:        dec,
						DecisionSource:  src,
						Timestamp:       ts,
						EvidenceSource:  "gemini.toolCalls.confirmationDetails.decision",
						EvidenceType:    event.EvidenceConfirmed,
						RawEvidence:     rawEvidence,
						Note:            decText,
					})
				} else if tc.Status != "" {
					switch strings.ToLower(tc.Status) {
					case "cancelled", "canceled":
						signals = append(signals, ApprovalSignal{
							Kind:            SignalDecision,
							AgentName:       "gemini",
							SessionID:       sid,
							RequestID:       callID,
							ToolCallID:      callID,
							ToolName:        tc.Name,
							LifecycleStatus: event.ApprovalStatusCancelled,
							Decision:        event.HumanDecisionCancelled,
							DecisionSource:  event.DecisionSourceUserExplicit,
							ExecutionStatus: event.ExecutionStatusSkipped,
							Timestamp:       ts,
							EvidenceSource:  "gemini.toolCalls.status",
							EvidenceType:    event.EvidenceConfirmed,
							RawEvidence:     rawEvidence,
						})
					case "success":
						signals = append(signals, ApprovalSignal{
							Kind:            SignalExecution,
							AgentName:       "gemini",
							SessionID:       sid,
							ToolCallID:      callID,
							ExecutionStatus: event.ExecutionStatusExecutedSuccess,
							Timestamp:       ts,
							EvidenceSource:  "gemini.toolCalls.status",
							EvidenceType:    event.EvidenceConfirmed,
						})
					case "error", "failed":
						signals = append(signals, ApprovalSignal{
							Kind:            SignalExecution,
							AgentName:       "gemini",
							SessionID:       sid,
							ToolCallID:      callID,
							ExecutionStatus: event.ExecutionStatusExecutedFailed,
							Timestamp:       ts,
							EvidenceSource:  "gemini.toolCalls.status",
							EvidenceType:    event.EvidenceConfirmed,
						})
					}
				}
				continue
			}

			// Case B: Antigravity / Gemini explicit elevated permission flags
			if extractBoolMapField(argsMap, "BypassSandbox") {
				signals = append(signals, ApprovalSignal{
					Kind:            SignalRequest,
					AgentName:       "gemini",
					SessionID:       sid,
					ModelName:       l.Model,
					RequestID:       "bypass-" + callID,
					ToolCallID:      callID,
					ToolName:        tc.Name,
					RequestedAction: action,
					RawArguments:    string(tc.Args),
					TargetResource:  target,
					PermissionMode:  "bypass_sandbox",
					ApprovalReason:  "Command requested BypassSandbox elevated user approval",
					LifecycleStatus: event.ApprovalStatusRequested,
					Decision:        event.HumanDecisionPending,
					DecisionSource:  event.DecisionSourceUnavailable,
					ExecutionStatus: event.ExecutionStatusPending,
					Timestamp:       ts,
					EvidenceSource:  "gemini.PLANNER_RESPONSE.BypassSandbox",
					EvidenceType:    event.EvidenceConfirmed,
					RawEvidence:     rawEvidence,
					CWD:             cwd,
				})
				continue
			}
			if safe, ok := extractOptionalBoolMapField(argsMap, "SafeToAutoRun"); ok && !safe {
				signals = append(signals, ApprovalSignal{
					Kind:            SignalRequest,
					AgentName:       "gemini",
					SessionID:       sid,
					ModelName:       l.Model,
					RequestID:       "confirm-" + callID,
					ToolCallID:      callID,
					ToolName:        tc.Name,
					RequestedAction: action,
					RawArguments:    string(tc.Args),
					TargetResource:  target,
					PermissionMode:  "manual_confirmation",
					ApprovalReason:  "Tool call marked SafeToAutoRun=false requiring human confirmation",
					LifecycleStatus: event.ApprovalStatusRequested,
					Decision:        event.HumanDecisionPending,
					DecisionSource:  event.DecisionSourceUnavailable,
					ExecutionStatus: event.ExecutionStatusPending,
					Timestamp:       ts,
					EvidenceSource:  "gemini.PLANNER_RESPONSE.SafeToAutoRun",
					EvidenceType:    event.EvidenceConfirmed,
					RawEvidence:     rawEvidence,
					CWD:             cwd,
				})
				continue
			}
			if extractBoolMapField(argsMap, "BlockedOnUser") {
				signals = append(signals, ApprovalSignal{
					Kind:            SignalRequest,
					AgentName:       "gemini",
					SessionID:       sid,
					ModelName:       l.Model,
					RequestID:       "review-" + callID,
					ToolCallID:      callID,
					ToolName:        tc.Name,
					RequestedAction: firstNonEmpty(extractStringMapField(argsMap, "Message"), action),
					RawArguments:    string(tc.Args),
					TargetResource:  target,
					PermissionMode:  "blocked_on_user",
					ApprovalType:    event.ApprovalTypePlanApproval,
					ActionCategory:  event.ActionCategoryAgentPermissions,
					ApprovalReason:  "Agent paused execution waiting for human review/approval",
					LifecycleStatus: event.ApprovalStatusRequested,
					Decision:        event.HumanDecisionPending,
					DecisionSource:  event.DecisionSourceUnavailable,
					ExecutionStatus: event.ExecutionStatusPending,
					Timestamp:       ts,
					EvidenceSource:  "gemini.PLANNER_RESPONSE.BlockedOnUser",
					EvidenceType:    event.EvidenceConfirmed,
					RawEvidence:     rawEvidence,
					CWD:             cwd,
				})
				continue
			}
			if strings.EqualFold(tc.Name, "ask_question") {
				qAction := extractAskQuestionAction(argsMap, action)
				signals = append(signals, ApprovalSignal{
					Kind:            SignalRequest,
					AgentName:       "gemini",
					SessionID:       sid,
					ModelName:       l.Model,
					RequestID:       "ask-" + callID,
					ToolCallID:      callID,
					ToolName:        tc.Name,
					RequestedAction: qAction,
					RawArguments:    string(tc.Args),
					TargetResource:  target,
					PermissionMode:  "human_prompt",
					ApprovalType:    event.ApprovalTypeToolConfirmation,
					ActionCategory:  event.ActionCategoryAgentPermissions,
					ApprovalReason:  "Agent requested human-in-the-loop input via ask_question",
					LifecycleStatus: event.ApprovalStatusRequested,
					Decision:        event.HumanDecisionPending,
					DecisionSource:  event.DecisionSourceUnavailable,
					ExecutionStatus: event.ExecutionStatusPending,
					Timestamp:       ts,
					EvidenceSource:  "gemini.PLANNER_RESPONSE.ask_question",
					EvidenceType:    event.EvidenceConfirmed,
					RawEvidence:     rawEvidence,
					CWD:             cwd,
				})
			}
		}
		return signals
	}

	// 3. GENERIC step result lines (approval/rejection evidence or execution outcome)
	if upperType == "GENERIC" && l.StepIndex > 0 {
		callID := geminiStepCallID(sid, l.StepIndex-1, 0, 1)
		if cm := geminiCompletedAtRx.FindStringSubmatch(l.Content); len(cm) == 2 {
			if parsed := parseTimestamp(cm[1]); !parsed.IsZero() {
				ts = parsed
			}
		}
		lower := strings.ToLower(l.Content)

		if status, decision, src, matched := detectRejectionInOutput(lower); matched {
			signals = append(signals, ApprovalSignal{
				Kind:            SignalDecision,
				AgentName:       "gemini",
				SessionID:       sid,
				ToolCallID:      callID,
				LifecycleStatus: status,
				Decision:        decision,
				DecisionSource:  src,
				ExecutionStatus: event.ExecutionStatusSkipped,
				Timestamp:       ts,
				EvidenceSource:  "gemini.GENERIC.output",
				EvidenceType:    event.EvidenceConfirmed,
				RawEvidence:     rawEvidence,
				Note:            RedactText(strings.TrimSpace(l.Content), 240),
			})
			return signals
		}

		// Explicit approval acknowledgement or ask_question user answer in step output
		if strings.Contains(lower, "approved by user") || strings.Contains(lower, "permission granted by user") || strings.Contains(l.Content, "\nA1:") || strings.HasPrefix(l.Content, "A1:") {
			signals = append(signals, ApprovalSignal{
				Kind:            SignalDecision,
				AgentName:       "gemini",
				SessionID:       sid,
				ToolCallID:      callID,
				LifecycleStatus: event.ApprovalStatusApproved,
				Decision:        event.HumanDecisionApproved,
				DecisionSource:  event.DecisionSourceUserExplicit,
				Timestamp:       ts,
				EvidenceSource:  "gemini.GENERIC.output",
				EvidenceType:    event.EvidenceConfirmed,
				RawEvidence:     rawEvidence,
			})
		}

		// Execution outcome correlation
		execStatus := event.ExecutionStatusExecutedSuccess
		execNote := ""
		if m := geminiExitCodeRx.FindStringSubmatch(l.Content); len(m) == 2 {
			execNote = "command_exit"
			if code, err := strconv.Atoi(m[1]); err == nil && code != 0 {
				execStatus = event.ExecutionStatusExecutedFailed
			}
		} else if strings.Contains(l.Content, "Error") || strings.Contains(l.Content, "failed") {
			execStatus = event.ExecutionStatusExecutedFailed
		}
		signals = append(signals, ApprovalSignal{
			Kind:            SignalExecution,
			AgentName:       "gemini",
			SessionID:       sid,
			ToolCallID:      callID,
			ExecutionStatus: execStatus,
			Timestamp:       ts,
			EvidenceSource:  "gemini.GENERIC.output",
			EvidenceType:    event.EvidenceConfirmed,
			RawEvidence:     rawEvidence,
			Note:            execNote,
		})
	}
	return signals
}

func geminiStepCallID(sessionID string, stepIdx, idx, total int) string {
	id := fmt.Sprintf("gemini-step-%d", stepIdx)
	if total > 1 {
		id += fmt.Sprintf("-%d", idx)
	}
	if sessionID != "" {
		return sessionID + "-" + id
	}
	return id
}

func extractStringMapField(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := m[k].(string); ok {
			trimmed := strings.TrimSpace(v)
			if trimmed == "" {
				continue
			}
			// Antigravity compact transcripts sometimes JSON-encode individual arg strings.
			if strings.HasPrefix(trimmed, `"`) && strings.HasSuffix(trimmed, `"`) {
				var unquoted string
				if json.Unmarshal([]byte(trimmed), &unquoted) == nil && strings.TrimSpace(unquoted) != "" {
					return strings.TrimSpace(unquoted)
				}
			}
			return trimmed
		}
	}
	return ""
}

func extractOptionalBoolMapField(m map[string]any, key string) (bool, bool) {
	raw, exists := m[key]
	if !exists {
		return false, false
	}
	switch v := raw.(type) {
	case bool:
		return v, true
	case string:
		clean := strings.Trim(strings.TrimSpace(v), `"`)
		if strings.EqualFold(clean, "true") {
			return true, true
		}
		if strings.EqualFold(clean, "false") {
			return false, true
		}
	}
	return false, false
}

func extractBoolMapField(m map[string]any, key string) bool {
	val, ok := extractOptionalBoolMapField(m, key)
	return ok && val
}

func extractGeminiAction(toolName string, m map[string]any, raw json.RawMessage) string {
	if s := extractStringMapField(m, "CommandLine", "command", "cmd", "Path", "TargetFile", "Url", "Message"); s != "" {
		return s
	}
	unwrapped := formatter.UnwrapPayload(string(raw))
	if unwrapped != "" {
		return unwrapped
	}
	return toolName
}

func extractAskQuestionAction(m map[string]any, fallback string) string {
	rawQ, ok := m["questions"]
	if !ok {
		return fallback
	}
	var qs []struct {
		Question string `json:"question"`
	}
	switch v := rawQ.(type) {
	case string:
		_ = json.Unmarshal([]byte(v), &qs)
	default:
		if b, err := json.Marshal(v); err == nil {
			_ = json.Unmarshal(b, &qs)
		}
	}
	var parts []string
	for _, q := range qs {
		if t := strings.TrimSpace(q.Question); t != "" {
			parts = append(parts, t)
		}
	}
	if len(parts) > 0 {
		return strings.Join(parts, " | ")
	}
	return fallback
}
