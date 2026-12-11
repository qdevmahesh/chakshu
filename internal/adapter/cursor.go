package adapter

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/event"
)

// Cursor reads local Cursor IDE agent/composer JSONL transcripts under ~/.cursor/.
type Cursor struct{}

func (Cursor) Name() string { return "cursor" }

func (Cursor) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	roots := []string{
		filepath.Join(home, ".cursor", "projects"),
		filepath.Join(home, ".cursor", "chats"),
		filepath.Join(home, ".cursor", "sessions"),
	}
	if xdg := strings.TrimSpace(os.Getenv("XDG_CONFIG_HOME")); xdg != "" {
		roots = append(roots, filepath.Join(xdg, "cursor", "chats"))
	} else {
		roots = append(roots, filepath.Join(home, ".config", "cursor", "chats"))
	}
	return roots
}

func (Cursor) Match(path string) bool {
	clean := filepath.ToSlash(path)
	lower := strings.ToLower(clean)
	if strings.Contains(clean, "/.cursor/") && strings.HasSuffix(lower, ".jsonl") {
		return true
	}
	if strings.EqualFold(filepath.Base(clean), "store.db") &&
		(strings.Contains(lower, "/.cursor/chats/") || strings.Contains(lower, "/cursor/chats/")) {
		return true
	}
	return false
}

// SessionID extracts a deterministic session identifier from a Cursor transcript path.
func (Cursor) SessionID(path string) string {
	clean := filepath.ToSlash(path)
	if idx := strings.Index(clean, "/subagents/"); idx != -1 {
		parent := filepath.Base(clean[:idx])
		if parent != "" && parent != "." && parent != "/" {
			return parent
		}
	}
	base := filepath.Base(path)
	if strings.EqualFold(base, "transcript.jsonl") || strings.EqualFold(base, "store.db") {
		return filepath.Base(filepath.Dir(path))
	}
	return strings.TrimSuffix(base, filepath.Ext(base))
}

type cursorBlock struct {
	Type       string          `json:"type"`
	Text       string          `json:"text"`
	ID         string          `json:"id"`
	ToolUseID  string          `json:"tool_use_id"`
	ToolCallID string          `json:"toolCallId"`
	Name       string          `json:"name"`
	ToolName   string          `json:"toolName"`
	Input      json.RawMessage `json:"input"`
	Args       json.RawMessage `json:"args"`
	Content    json.RawMessage `json:"content"`
	Result     json.RawMessage `json:"result"`
	Output     json.RawMessage `json:"output"`
	IsError    bool            `json:"is_error"`
	IsErrorAlt bool            `json:"isError"`
}

type cursorLine struct {
	ID        string          `json:"id"`
	UUID      string          `json:"uuid"`
	Role      string          `json:"role"`
	Type      string          `json:"type"`
	SessionID string          `json:"sessionId"`
	SessAlt   string          `json:"session_id"`
	Model     string          `json:"model"`
	CWD       string          `json:"cwd"`
	Timestamp string          `json:"timestamp"`
	TSAlt     string          `json:"ts"`
	Text      string          `json:"text"`
	Tool      string          `json:"tool"`
	ToolName  string          `json:"tool_name"`
	Input     json.RawMessage `json:"input"`
	Output    json.RawMessage `json:"output"`
	Content   json.RawMessage `json:"content"`
	Status    string          `json:"status"`
	ExitCode  *int            `json:"exit_code"`
	IsError   bool            `json:"is_error"`
	Message   *struct {
		Role    string          `json:"role"`
		Model   string          `json:"model"`
		Content json.RawMessage `json:"content"`
		Usage   struct {
			InputTokens  int `json:"input_tokens"`
			OutputTokens int `json:"output_tokens"`
		} `json:"usage"`
	} `json:"message"`
	Usage *struct {
		InputTokens  int `json:"input_tokens"`
		OutputTokens int `json:"output_tokens"`
	} `json:"usage"`
}

func (c Cursor) Parse(line []byte) []event.ToolCall {
	if len(line) == 0 {
		return nil
	}
	var l cursorLine
	if err := json.Unmarshal(line, &l); err != nil {
		return nil
	}

	sessionID := l.SessionID
	if sessionID == "" {
		sessionID = l.SessAlt
	}
	model := l.Model
	if model == "" && l.Message != nil {
		model = l.Message.Model
	}
	role := strings.ToLower(strings.TrimSpace(l.Role))
	if role == "" && l.Message != nil {
		role = strings.ToLower(strings.TrimSpace(l.Message.Role))
	}
	if role == "" {
		role = strings.ToLower(strings.TrimSpace(l.Type))
	}

	ts := parseCursorTimestamp(l.Timestamp)
	if ts.IsZero() {
		ts = parseCursorTimestamp(l.TSAlt)
	}

	inTok, outTok := 0, 0
	if l.Usage != nil {
		inTok, outTok = l.Usage.InputTokens, l.Usage.OutputTokens
	} else if l.Message != nil {
		inTok, outTok = l.Message.Usage.InputTokens, l.Message.Usage.OutputTokens
	}

	baseID := l.ID
	if baseID == "" {
		baseID = l.UUID
	}
	if baseID == "" {
		sum := sha256.Sum256(line)
		baseID = "cursor-" + hex.EncodeToString(sum[:8])
	}

	// 1. Direct tool call line
	toolName := l.Tool
	if toolName == "" {
		toolName = l.ToolName
	}
	if toolName != "" {
		status := l.Status
		if status == "" {
			if l.IsError || (l.ExitCode != nil && *l.ExitCode != 0) {
				status = "fail"
			} else {
				status = "ok"
			}
		}
		return []event.ToolCall{{
			ID:           baseID,
			Agent:        c.Name(),
			Model:        model,
			SessionID:    sessionID,
			Tool:         toolName,
			Kind:         "tool",
			Input:        rawJSONToString(l.Input),
			Output:       rawJSONToString(l.Output),
			CWD:          l.CWD,
			Timestamp:    ts,
			Status:       status,
			ExitCode:     l.ExitCode,
			InputTokens:  inTok,
			OutputTokens: outTok,
		}}
	}

	// 2. Content blocks (Claude-style or Vercel AI SDK array inside message.content or top-level content)
	rawContent := l.Content
	if len(rawContent) == 0 && l.Message != nil {
		rawContent = l.Message.Content
	}
	if len(rawContent) > 0 {
		var textStr string
		if err := json.Unmarshal(rawContent, &textStr); err == nil {
			textStr = strings.TrimSpace(textStr)
			if textStr != "" && role != "system" {
				return []event.ToolCall{buildCursorChatCall(c.Name(), baseID, role, model, sessionID, l.CWD, textStr, ts, inTok, outTok)}
			}
			return nil
		}

		var blocks []cursorBlock
		if err := json.Unmarshal(rawContent, &blocks); err == nil && len(blocks) > 0 {
			var out []event.ToolCall
			for idx, b := range blocks {
				switch b.Type {
				case "text":
					if role == "system" {
						continue
					}
					txt := strings.TrimSpace(b.Text)
					if txt != "" {
						id := baseID
						if idx > 0 {
							id = baseID + "-txt"
						}
						out = append(out, buildCursorChatCall(c.Name(), id, role, model, sessionID, l.CWD, txt, ts, 0, 0))
					}
				case "tool_use", "tool-call":
					callID := b.ID
					if callID == "" {
						callID = b.ToolCallID
					}
					if callID == "" {
						callID = baseID
					}
					kind := "tool"
					tName := b.Name
					if tName == "" {
						tName = b.ToolName
					}
					if tName == "" {
						continue
					}
					rawIn := b.Input
					if len(rawIn) == 0 {
						rawIn = b.Args
					}
					inStr := string(rawIn)
					if strings.EqualFold(tName, "Skill") {
						kind = "skill"
					}
					call := event.ToolCall{
						ID:        callID,
						Agent:     c.Name(),
						Model:     model,
						SessionID: sessionID,
						Tool:      tName,
						Kind:      kind,
						Input:     inStr,
						CWD:       l.CWD,
						Timestamp: ts,
						Status:    "pending",
					}
					if len(out) == 0 {
						call.InputTokens = inTok
						call.OutputTokens = outTok
					}
					out = append(out, call)
				case "tool_result", "tool-result":
					useID := b.ToolUseID
					if useID == "" {
						useID = b.ToolCallID
					}
					if useID == "" {
						continue
					}
					rawOut := b.Content
					if len(rawOut) == 0 {
						rawOut = b.Result
					}
					if len(rawOut) == 0 {
						rawOut = b.Output
					}
					status := "ok"
					if b.IsError || b.IsErrorAlt {
						status = "fail"
					}
					out = append(out, event.ToolCall{
						ID:        useID,
						Model:     model,
						SessionID: sessionID,
						Output:    rawJSONToString(rawOut),
						Timestamp: ts,
						Completed: true,
						Status:    status,
					})
				}
			}
			return out
		}
	}

	// 3. Plain text turn
	if txt := strings.TrimSpace(l.Text); txt != "" {
		return []event.ToolCall{buildCursorChatCall(c.Name(), baseID, role, model, sessionID, l.CWD, txt, ts, inTok, outTok)}
	}

	return nil
}

func buildCursorChatCall(agent, id, role, model, sessionID, cwd, text string, ts time.Time, inTok, outTok int) event.ToolCall {
	tool := "agent_chat"
	if role == "user" {
		tool = "user_prompt"
	}
	return event.ToolCall{
		ID:           id,
		Agent:        agent,
		Model:        model,
		SessionID:    sessionID,
		Tool:         tool,
		Kind:         "message",
		Input:        text,
		CWD:          cwd,
		Timestamp:    ts,
		Status:       "ok",
		InputTokens:  inTok,
		OutputTokens: outTok,
	}
}

func parseCursorTimestamp(raw string) time.Time {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Time{}
	}
	if t, err := time.Parse(time.RFC3339Nano, raw); err == nil {
		return t
	}
	if t, err := time.Parse(time.RFC3339, raw); err == nil {
		return t
	}
	return time.Time{}
}

func rawJSONToString(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var s string
	if err := json.Unmarshal(raw, &s); err == nil {
		return s
	}
	return strings.TrimSpace(string(raw))
}
