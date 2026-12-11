package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/event"
)

// Copilot reads GitHub Copilot CLI session logs under ~/.copilot/session-state/.
type Copilot struct{}

func (Copilot) Name() string { return "copilot" }

func (Copilot) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(home, ".copilot", "session-state")}
}

func (Copilot) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	if !strings.Contains(clean, "/.copilot/session-state/") {
		return false
	}
	return strings.HasSuffix(clean, ".jsonl")
}

func (Copilot) SessionID(path string) string {
	base := filepath.Base(path)
	if strings.EqualFold(base, "events.jsonl") {
		return filepath.Base(filepath.Dir(path))
	}
	return strings.TrimSuffix(base, filepath.Ext(base))
}

type copilotLine struct {
	ID         string          `json:"id"`
	Type       string          `json:"type"`
	Timestamp  any             `json:"timestamp"`
	SessionID  string          `json:"sessionId"`
	SessionAlt string          `json:"session_id"`
	Model      string          `json:"model"`
	CWD        string          `json:"cwd"`
	Data       json.RawMessage `json:"data"`
	Payload    json.RawMessage `json:"payload"`
}

type copilotPayload struct {
	Content    string          `json:"content"`
	Text       string          `json:"text"`
	Prompt     string          `json:"prompt"`
	ToolCallID string          `json:"toolCallId"`
	CallIDAlt  string          `json:"tool_call_id"`
	ToolName   string          `json:"toolName"`
	NameAlt    string          `json:"name"`
	Arguments  json.RawMessage `json:"arguments"`
	Input      json.RawMessage `json:"input"`
	Result     json.RawMessage `json:"result"`
	Output     json.RawMessage `json:"output"`
	Success    *bool           `json:"success"`
	IsError    bool            `json:"isError"`
	Model      string          `json:"model"`
	CWD        string          `json:"cwd"`
	Usage      *struct {
		InputTokens  int `json:"inputTokens"`
		OutputTokens int `json:"outputTokens"`
		InputAlt     int `json:"input_tokens"`
		OutputAlt    int `json:"output_tokens"`
	} `json:"usage"`
}

func (c Copilot) Parse(line []byte) []event.ToolCall {
	if len(line) == 0 {
		return nil
	}
	var l copilotLine
	if json.Unmarshal(line, &l) != nil {
		return nil
	}

	rawBody := l.Data
	if len(rawBody) == 0 {
		rawBody = l.Payload
	}
	var p copilotPayload
	if len(rawBody) > 0 {
		_ = json.Unmarshal(rawBody, &p)
	}

	typ := strings.ToLower(strings.TrimSpace(l.Type))
	sid := firstNonEmpty(l.SessionID, l.SessionAlt)
	model := firstNonEmpty(l.Model, p.Model)
	cwd := firstNonEmpty(l.CWD, p.CWD)
	ts := parseFlexTimestamp(l.Timestamp)
	id := firstNonEmpty(l.ID, deterministicID(c.Name(), line))

	inTok, outTok := 0, 0
	if p.Usage != nil {
		inTok = p.Usage.InputTokens
		if inTok == 0 {
			inTok = p.Usage.InputAlt
		}
		outTok = p.Usage.OutputTokens
		if outTok == 0 {
			outTok = p.Usage.OutputAlt
		}
	}

	switch typ {
	case "user.message":
		txt := strings.TrimSpace(firstNonEmpty(p.Content, p.Prompt, p.Text))
		if txt == "" {
			return nil
		}
		return []event.ToolCall{{
			ID:        id,
			Agent:     c.Name(),
			Model:     model,
			SessionID: sid,
			Tool:      "user_prompt",
			Kind:      "message",
			Input:     txt,
			CWD:       cwd,
			Timestamp: ts,
			Status:    "ok",
		}}
	case "assistant.message":
		txt := strings.TrimSpace(firstNonEmpty(p.Content, p.Text))
		if txt == "" {
			return nil
		}
		return []event.ToolCall{{
			ID:           id,
			Agent:        c.Name(),
			Model:        model,
			SessionID:    sid,
			Tool:         "agent_chat",
			Kind:         "message",
			Input:        txt,
			CWD:          cwd,
			Timestamp:    ts,
			Status:       "ok",
			InputTokens:  inTok,
			OutputTokens: outTok,
		}}
	case "tool.execution_start":
		tName := firstNonEmpty(p.ToolName, p.NameAlt)
		if tName == "" {
			return nil
		}
		callID := firstNonEmpty(p.ToolCallID, p.CallIDAlt, id)
		rawIn := p.Arguments
		if len(rawIn) == 0 {
			rawIn = p.Input
		}
		return []event.ToolCall{{
			ID:        callID,
			Agent:     c.Name(),
			Model:     model,
			SessionID: sid,
			Tool:      tName,
			Kind:      "tool",
			Input:     strings.TrimSpace(string(rawIn)),
			CWD:       cwd,
			Timestamp: ts,
			Status:    "pending",
		}}
	case "tool.execution_complete":
		callID := firstNonEmpty(p.ToolCallID, p.CallIDAlt)
		if callID == "" {
			return nil
		}
		rawOut := p.Result
		if len(rawOut) == 0 {
			rawOut = p.Output
		}
		status := "ok"
		if p.IsError || (p.Success != nil && !*p.Success) {
			status = "fail"
		}
		return []event.ToolCall{{
			ID:        callID,
			Model:     model,
			SessionID: sid,
			Output:    rawJSONToString(rawOut),
			Timestamp: ts,
			Completed: true,
			Status:    status,
		}}
	}

	return parseStandardJSONLLine(c.Name(), line)
}
