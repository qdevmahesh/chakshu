package adapter

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strconv"
	"strings"
	"time"

	"chakshu/internal/event"
)

// Generic parses arbitrary JSONL or JSON transcript records from any AI agent
// harness when a dedicated adapter does not match.
type Generic struct{}

func (Generic) Name() string    { return "generic" }
func (Generic) Roots() []string { return nil }
func (Generic) Match(string) bool {
	return false
}

type genericRecord struct {
	ID             string          `json:"id"`
	UUID           string          `json:"uuid"`
	CallID         string          `json:"call_id"`
	ToolUseID      string          `json:"tool_use_id"`
	ToolCallID     string          `json:"tool_call_id"`
	Agent          string          `json:"agent"`
	Harness        string          `json:"harness"`
	SessionID      string          `json:"session_id"`
	SessionIDCamel string          `json:"sessionId"`
	ThreadID       string          `json:"thread_id"`
	ConversationID string          `json:"conversation_id"`
	Role           string          `json:"role"`
	Type           string          `json:"type"`
	Kind           string          `json:"kind"`
	Model          string          `json:"model"`
	CWD            string          `json:"cwd"`
	Workdir        string          `json:"workdir"`
	Timestamp      json.RawMessage `json:"timestamp"`
	TS             json.RawMessage `json:"ts"`
	CreatedAt      json.RawMessage `json:"created_at"`
	Time           json.RawMessage `json:"time"`
	Tool           string          `json:"tool"`
	ToolName       string          `json:"tool_name"`
	Name           string          `json:"name"`
	Input          json.RawMessage `json:"input"`
	Args           json.RawMessage `json:"args"`
	Arguments      json.RawMessage `json:"arguments"`
	Params         json.RawMessage `json:"params"`
	Command        string          `json:"command"`
	Output         json.RawMessage `json:"output"`
	Result         json.RawMessage `json:"result"`
	Stdout         string          `json:"stdout"`
	Stderr         string          `json:"stderr"`
	Error          json.RawMessage `json:"error"`
	Content        json.RawMessage `json:"content"`
	Text           string          `json:"text"`
	Prompt         string          `json:"prompt"`
	Status         string          `json:"status"`
	ExitCode       *int            `json:"exit_code"`
	IsError        bool            `json:"is_error"`
	DurationMs     int64           `json:"duration_ms"`
	InputTokens    int             `json:"input_tokens"`
	OutputTokens   int             `json:"output_tokens"`
	Function       *struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
	} `json:"function"`
	ToolCalls []struct {
		ID       string          `json:"id"`
		Name     string          `json:"name"`
		Tool     string          `json:"tool"`
		Input    json.RawMessage `json:"input"`
		Args     json.RawMessage `json:"args"`
		Function *struct {
			Name      string          `json:"name"`
			Arguments json.RawMessage `json:"arguments"`
		} `json:"function"`
	} `json:"tool_calls"`
	Usage *struct {
		InputTokens      int `json:"input_tokens"`
		OutputTokens     int `json:"output_tokens"`
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
	Message *struct {
		Role    string          `json:"role"`
		Model   string          `json:"model"`
		Content json.RawMessage `json:"content"`
		Usage   *struct {
			InputTokens      int `json:"input_tokens"`
			OutputTokens     int `json:"output_tokens"`
			PromptTokens     int `json:"prompt_tokens"`
			CompletionTokens int `json:"completion_tokens"`
		} `json:"usage"`
	} `json:"message"`
}

func (g Generic) Parse(line []byte) []event.ToolCall {
	trimmed := strings.TrimSpace(string(line))
	if trimmed == "" || !strings.HasPrefix(trimmed, "{") {
		return nil
	}
	var r genericRecord
	if json.Unmarshal([]byte(trimmed), &r) != nil {
		return nil
	}

	agentName := firstNonEmpty(r.Agent, r.Harness, g.Name())
	sessionID := firstNonEmpty(r.SessionID, r.SessionIDCamel, r.ThreadID, r.ConversationID)
	cwd := firstNonEmpty(r.CWD, r.Workdir)
	ts := parseGenericTimestamp(r.Timestamp, r.TS, r.CreatedAt, r.Time)
	model := r.Model
	if model == "" && r.Message != nil {
		model = r.Message.Model
	}
	inTok, outTok := r.InputTokens, r.OutputTokens
	if r.Usage != nil {
		if inTok == 0 {
			inTok = firstNonZero(r.Usage.InputTokens, r.Usage.PromptTokens)
		}
		if outTok == 0 {
			outTok = firstNonZero(r.Usage.OutputTokens, r.Usage.CompletionTokens)
		}
	}
	if r.Message != nil && r.Message.Usage != nil {
		if inTok == 0 {
			inTok = firstNonZero(r.Message.Usage.InputTokens, r.Message.Usage.PromptTokens)
		}
		if outTok == 0 {
			outTok = firstNonZero(r.Message.Usage.OutputTokens, r.Message.Usage.CompletionTokens)
		}
	}

	// 1. Nested message.content blocks (Anthropic/Claude-like or OpenAI-like)
	if r.Message != nil && len(r.Message.Content) > 0 {
		role := strings.ToLower(firstNonEmpty(r.Message.Role, r.Role, r.Type))
		if calls := parseGenericContentBlocks(r.Message.Content, role, agentName, sessionID, model, cwd, ts, inTok, outTok, firstNonEmpty(r.UUID, r.ID)); len(calls) > 0 {
			return calls
		}
	}

	// 2. Top-level content blocks array
	if len(r.Content) > 0 && strings.HasPrefix(strings.TrimSpace(string(r.Content)), "[") {
		role := strings.ToLower(firstNonEmpty(r.Role, r.Type))
		if calls := parseGenericContentBlocks(r.Content, role, agentName, sessionID, model, cwd, ts, inTok, outTok, firstNonEmpty(r.UUID, r.ID)); len(calls) > 0 {
			return calls
		}
	}

	// 3. Tool result record (OpenAI role=tool or explicit tool_call_id/tool_use_id)
	roleLower := strings.ToLower(firstNonEmpty(r.Role, r.Type, r.Kind))
	refID := firstNonEmpty(r.ToolCallID, r.ToolUseID, r.CallID)
	if (roleLower == "tool" || roleLower == "tool_result" || roleLower == "function_call_output") && refID != "" {
		outStr := extractRawText(r.Output, r.Result, r.Content)
		if outStr == "" && r.Stderr != "" {
			outStr = r.Stderr
		}
		status := normalizeGenericStatus(r.Status, r.ExitCode, r.IsError || len(r.Error) > 0)
		if status == "" {
			status = "success"
		}
		return []event.ToolCall{{
			ID:        refID,
			Agent:     agentName,
			SessionID: sessionID,
			Status:    status,
			ExitCode:  r.ExitCode,
			Output:    outStr,
			Timestamp: ts,
			Duration:  time.Duration(r.DurationMs) * time.Millisecond,
			Completed: true,
		}}
	}

	// 4. Array of tool_calls on an assistant message
	if len(r.ToolCalls) > 0 {
		var out []event.ToolCall
		for i, tc := range r.ToolCalls {
			name := firstNonEmpty(tc.Name, tc.Tool)
			var rawIn json.RawMessage = tc.Input
			if len(rawIn) == 0 {
				rawIn = tc.Args
			}
			if tc.Function != nil {
				if name == "" {
					name = tc.Function.Name
				}
				if len(rawIn) == 0 {
					rawIn = tc.Function.Arguments
				}
			}
			if name == "" {
				continue
			}
			id := tc.ID
			if id == "" {
				id = deterministicGenericID(trimmed, i)
			}
			call := event.ToolCall{
				ID:        id,
				Agent:     agentName,
				Model:     model,
				SessionID: sessionID,
				Tool:      name,
				Kind:      "tool",
				Input:     rawJSONOrString(rawIn),
				CWD:       cwd,
				Timestamp: ts,
			}
			if i == 0 {
				call.InputTokens, call.OutputTokens = inTok, outTok
			}
			out = append(out, call)
		}
		if len(out) > 0 {
			return out
		}
	}

	// 5. Flat tool invocation / combined call+result record
	toolName := firstNonEmpty(r.Tool, r.ToolName)
	if toolName == "" && r.Function != nil {
		toolName = r.Function.Name
	}
	if toolName == "" && (roleLower == "tool_use" || roleLower == "tool_call" || roleLower == "function_call") {
		toolName = r.Name
	}
	if toolName != "" {
		inputStr := extractRawText(r.Input, r.Args, r.Arguments, r.Params)
		if inputStr == "" && r.Function != nil {
			inputStr = rawJSONOrString(r.Function.Arguments)
		}
		if inputStr == "" && r.Command != "" {
			b, _ := json.Marshal(map[string]string{"command": r.Command})
			inputStr = string(b)
		}
		outStr := extractRawText(r.Output, r.Result)
		if outStr == "" && (r.Stdout != "" || r.Stderr != "") {
			outStr = strings.TrimSpace(r.Stdout + "\n" + r.Stderr)
		}
		if outStr == "" && len(r.Error) > 0 {
			outStr = rawJSONOrString(r.Error)
		}
		status := normalizeGenericStatus(r.Status, r.ExitCode, r.IsError || len(r.Error) > 0)
		completed := status != "" || outStr != "" || r.ExitCode != nil
		id := firstNonEmpty(r.CallID, r.ID, r.UUID)
		if id == "" {
			id = deterministicGenericID(trimmed, 0)
		}
		return []event.ToolCall{{
			ID:           id,
			Agent:        agentName,
			Model:        model,
			SessionID:    sessionID,
			Tool:         toolName,
			Kind:         "tool",
			Input:        inputStr,
			Output:       outStr,
			CWD:          cwd,
			Timestamp:    ts,
			Status:       status,
			ExitCode:     r.ExitCode,
			Duration:     time.Duration(r.DurationMs) * time.Millisecond,
			InputTokens:  inTok,
			OutputTokens: outTok,
			Completed:    completed,
		}}
	}

	// 6. Chat message / user prompt / assistant response / system event
	text := strings.TrimSpace(firstNonEmpty(r.Text, r.Prompt, extractRawText(r.Content)))
	if text != "" {
		msgTool := "agent_chat"
		switch roleLower {
		case "user", "human", "user_input", "prompt":
			msgTool = "user_prompt"
		case "system", "error":
			msgTool = "system_event"
		}
		exit0 := 0
		id := firstNonEmpty(r.UUID, r.ID)
		if id == "" {
			id = deterministicGenericID(trimmed, 0)
		}
		return []event.ToolCall{{
			ID:           "msg-" + id,
			Agent:        agentName,
			Model:        model,
			SessionID:    sessionID,
			Tool:         msgTool,
			Kind:         "message",
			Input:        text,
			CWD:          cwd,
			Status:       "success",
			ExitCode:     &exit0,
			Timestamp:    ts,
			InputTokens:  inTok,
			OutputTokens: outTok,
			Completed:    true,
		}}
	}

	return nil
}

func parseGenericContentBlocks(raw json.RawMessage, role, agentName, sessionID, model, cwd string, ts time.Time, inTok, outTok int, msgID string) []event.ToolCall {
	var plain string
	if json.Unmarshal(raw, &plain) == nil {
		plain = strings.TrimSpace(plain)
		if plain == "" {
			return nil
		}
		msgTool := "agent_chat"
		if role == "user" || role == "human" {
			msgTool = "user_prompt"
		}
		exit0 := 0
		id := msgID
		if id == "" {
			id = deterministicGenericID(plain, 0)
		}
		return []event.ToolCall{{
			ID: "msg-" + id, Agent: agentName, Model: model, SessionID: sessionID,
			Tool: msgTool, Kind: "message", Input: plain, CWD: cwd,
			Status: "success", ExitCode: &exit0, Timestamp: ts,
			InputTokens: inTok, OutputTokens: outTok, Completed: true,
		}}
	}

	var blocks []struct {
		Type      string          `json:"type"`
		ID        string          `json:"id"`
		Name      string          `json:"name"`
		ToolUseID string          `json:"tool_use_id"`
		Input     json.RawMessage `json:"input"`
		Content   json.RawMessage `json:"content"`
		Text      string          `json:"text"`
		IsError   bool            `json:"is_error"`
	}
	if json.Unmarshal(raw, &blocks) != nil {
		return nil
	}

	var out []event.ToolCall
	var texts []string
	for i, b := range blocks {
		switch b.Type {
		case "text":
			if strings.TrimSpace(b.Text) != "" {
				texts = append(texts, b.Text)
			}
		case "tool_use":
			if b.Name == "" {
				continue
			}
			id := b.ID
			if id == "" {
				id = deterministicGenericID(b.Name+string(b.Input), i)
			}
			call := event.ToolCall{
				ID: id, Agent: agentName, Model: model, SessionID: sessionID,
				Tool: b.Name, Kind: "tool", Input: rawJSONOrString(b.Input),
				CWD: cwd, Timestamp: ts,
			}
			if len(out) == 0 {
				call.InputTokens, call.OutputTokens = inTok, outTok
			}
			out = append(out, call)
		case "tool_result":
			if b.ToolUseID == "" {
				continue
			}
			status := "success"
			if b.IsError {
				status = "failed"
			}
			out = append(out, event.ToolCall{
				ID: b.ToolUseID, Agent: agentName, SessionID: sessionID,
				Status: status, Output: extractRawText(b.Content),
				Timestamp: ts, Completed: true,
			})
		}
	}
	if len(texts) > 0 {
		msgTool := "agent_chat"
		if role == "user" || role == "human" {
			msgTool = "user_prompt"
		}
		exit0 := 0
		id := msgID
		if id == "" {
			id = deterministicGenericID(strings.Join(texts, "\n"), 0)
		}
		out = append(out, event.ToolCall{
			ID: "msg-" + id, Agent: agentName, Model: model, SessionID: sessionID,
			Tool: msgTool, Kind: "message", Input: strings.Join(texts, "\n"), CWD: cwd,
			Status: "success", ExitCode: &exit0, Timestamp: ts,
			InputTokens: inTok, OutputTokens: outTok, Completed: true,
		})
	}
	return out
}

func parseGenericTimestamp(candidates ...json.RawMessage) time.Time {
	for _, raw := range candidates {
		s := strings.TrimSpace(string(raw))
		if s == "" || s == "null" {
			continue
		}
		var str string
		if json.Unmarshal(raw, &str) == nil && str != "" {
			if t, err := time.Parse(time.RFC3339Nano, str); err == nil {
				return t
			}
			if t, err := time.Parse(time.RFC3339, str); err == nil {
				return t
			}
			if num, err := strconv.ParseInt(str, 10, 64); err == nil {
				return unixEpochToTime(num)
			}
		}
		var num float64
		if json.Unmarshal(raw, &num) == nil && num > 0 {
			return unixEpochToTime(int64(num))
		}
	}
	return time.Time{}
}

func unixEpochToTime(n int64) time.Time {
	if n > 1e15 {
		return time.Unix(0, n).UTC()
	}
	if n > 1e12 {
		return time.UnixMilli(n).UTC()
	}
	return time.Unix(n, 0).UTC()
}

func normalizeGenericStatus(status string, exitCode *int, isErr bool) string {
	s := strings.ToLower(strings.TrimSpace(status))
	switch s {
	case "ok", "success", "succeeded", "completed", "done":
		return "success"
	case "err", "error", "fail", "failed", "denied":
		return "failed"
	}
	if isErr || (exitCode != nil && *exitCode != 0) {
		return "failed"
	}
	if exitCode != nil && *exitCode == 0 {
		return "success"
	}
	return ""
}

func extractRawText(candidates ...json.RawMessage) string {
	for _, raw := range candidates {
		s := strings.TrimSpace(string(raw))
		if s == "" || s == "null" {
			continue
		}
		var str string
		if json.Unmarshal(raw, &str) == nil {
			if str != "" {
				return str
			}
			continue
		}
		return s
	}
	return ""
}

func rawJSONOrString(raw json.RawMessage) string {
	s := strings.TrimSpace(string(raw))
	if s == "" || s == "null" {
		return ""
	}
	var str string
	if json.Unmarshal(raw, &str) == nil {
		return str
	}
	return s
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func firstNonZero(vals ...int) int {
	for _, v := range vals {
		if v != 0 {
			return v
		}
	}
	return 0
}

func deterministicGenericID(seed string, idx int) string {
	sum := sha256.Sum256([]byte(seed + ":" + strconv.Itoa(idx)))
	return "gen-" + hex.EncodeToString(sum[:8])
}
