package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"chakshu/internal/event"
)

// ClaudeCode reads ~/.claude/projects/<project>/<session>.jsonl transcripts.
// NOTE: field names below follow Claude Code's current transcript format as I
// understand it; verify against a real file on your machine and adjust.
type ClaudeCode struct{}

func (ClaudeCode) Name() string { return "claude-code" }

func (ClaudeCode) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(home, ".claude", "projects")}
}

func (ClaudeCode) Match(path string) bool {
	clean := filepath.ToSlash(path)
	if strings.Contains(clean, "/.codex/") || strings.Contains(clean, "/.gemini/") || strings.Contains(clean, "/.cursor/") {
		return false
	}
	name := filepath.Base(path)
	return !strings.HasPrefix(name, "rollout-") && strings.HasSuffix(name, ".jsonl")
}

// SessionID extracts the session identifier from a Claude Code transcript path,
// grouping <session-id>/subagents/agent-<id>.jsonl under <session-id>.
func (ClaudeCode) SessionID(path string) string {
	clean := filepath.ToSlash(path)
	if idx := strings.Index(clean, "/subagents/"); idx != -1 {
		parent := filepath.Base(clean[:idx])
		if parent != "" && parent != "." && parent != "/" {
			return parent
		}
	}
	name := filepath.Base(path)
	if strings.HasSuffix(name, ".jsonl") {
		return strings.TrimSuffix(name, ".jsonl")
	}
	return ""
}

type ccLine struct {
	Type      string `json:"type"`
	UUID      string `json:"uuid"`
	SessionID string `json:"sessionId"`
	CWD       string `json:"cwd"`
	Timestamp string `json:"timestamp"`
	IsMeta    bool   `json:"isMeta"`
	Message   struct {
		Model   string          `json:"model"`
		Content json.RawMessage `json:"content"`
		Usage   struct {
			InputTokens  int `json:"input_tokens"`
			OutputTokens int `json:"output_tokens"`
		} `json:"usage"`
	} `json:"message"`
}

type ccBlock struct {
	Type      string          `json:"type"`
	Text      string          `json:"text"`
	ID        string          `json:"id"`
	ToolUseID string          `json:"tool_use_id"`
	Name      string          `json:"name"`
	Input     json.RawMessage `json:"input"`
	Content   json.RawMessage `json:"content"`
	IsError   bool            `json:"is_error"`
}

var ccCommandNameRe = regexp.MustCompile(`(?s)<command-name>\s*([^<\s]+)\s*</command-name>`)

var ccBuiltinCommands = map[string]bool{
	"clear": true, "help": true, "compact": true, "exit": true, "quit": true,
	"status": true, "cost": true, "config": true, "model": true, "login": true,
	"logout": true, "doctor": true, "bug": true, "init": true, "memory": true,
	"permissions": true, "mcp": true, "resume": true, "rewind": true, "vim": true,
	"export": true, "review": false,
}

// chatMessage builds a message event for a user prompt or assistant text turn.
func (c ClaudeCode) chatMessage(l ccLine, ts time.Time, text string) []event.ToolCall {
	text = strings.TrimSpace(text)
	if text == "" || l.UUID == "" || l.IsMeta {
		return nil
	}
	tool := "agent_chat"
	if l.Type == "user" {
		if m := ccCommandNameRe.FindStringSubmatch(text); len(m) > 1 {
			cmdName := strings.TrimPrefix(strings.TrimSpace(m[1]), "/")
			if cmdName != "" && !ccBuiltinCommands[strings.ToLower(cmdName)] {
				exit0 := 0
				return []event.ToolCall{{
					ID: "claude-skill-" + l.UUID, Agent: c.Name(), Model: l.Message.Model, SessionID: l.SessionID,
					Tool: cmdName, Kind: "skill", UnderlyingTool: "slash_command", Input: text, CWD: l.CWD,
					Status: "success", ExitCode: &exit0, Timestamp: ts, Completed: true,
					InputTokens: l.Message.Usage.InputTokens, OutputTokens: l.Message.Usage.OutputTokens,
				}}
			}
		}
		tool = "user_prompt"
		// skip synthetic wrappers such as local command output and system reminders
		if strings.HasPrefix(text, "<") {
			return nil
		}
	}
	exit0 := 0
	model := l.Message.Model
	return []event.ToolCall{{
		ID: "claude-msg-" + l.UUID, Agent: c.Name(), Model: model, SessionID: l.SessionID,
		Tool: tool, Kind: "message", Input: text, CWD: l.CWD,
		Status: "success", ExitCode: &exit0, Timestamp: ts, Completed: true,
		InputTokens: l.Message.Usage.InputTokens, OutputTokens: l.Message.Usage.OutputTokens,
	}}
}

func (c ClaudeCode) Parse(line []byte) []event.ToolCall {
	var l ccLine
	if json.Unmarshal(line, &l) != nil || (l.Type != "assistant" && l.Type != "user") {
		return nil
	}
	ts, _ := time.Parse(time.RFC3339Nano, l.Timestamp)

	// content can be a plain string (typical for user prompts)
	var plain string
	if json.Unmarshal(l.Message.Content, &plain) == nil {
		return c.chatMessage(l, ts, plain)
	}
	var blocks []ccBlock
	if json.Unmarshal(l.Message.Content, &blocks) != nil {
		return nil
	}
	if l.Type == "user" {
		var results []event.ToolCall
		var texts []string
		for _, b := range blocks {
			if b.Type == "text" {
				texts = append(texts, b.Text)
				continue
			}
			if b.Type != "tool_result" || b.ToolUseID == "" {
				continue
			}
			status := "success"
			if b.IsError {
				status = "failed"
			}
			results = append(results, event.ToolCall{
				ID:        b.ToolUseID,
				Agent:     c.Name(),
				SessionID: l.SessionID,
				Status:    status,
				Output:    string(b.Content),
				Timestamp: ts,
				Completed: true,
			})
		}
		if len(texts) > 0 {
			results = append(results, c.chatMessage(l, ts, strings.Join(texts, "\n"))...)
		}
		return results
	}

	var out []event.ToolCall
	var texts []string
	for _, b := range blocks {
		if b.Type == "text" {
			texts = append(texts, b.Text)
			continue
		}
		if b.Type != "tool_use" || b.ID == "" {
			continue
		}
		call := event.ToolCall{
			ID: b.ID, Agent: c.Name(), Model: l.Message.Model, SessionID: l.SessionID,
			Tool: b.Name, Kind: "tool", Input: string(b.Input),
			CWD: l.CWD, Timestamp: ts,
		}
		if len(out) == 0 { // usage is per assistant message; attribute it to its first tool call
			call.InputTokens, call.OutputTokens = l.Message.Usage.InputTokens, l.Message.Usage.OutputTokens
		}
		if strings.EqualFold(b.Name, "Skill") || strings.EqualFold(b.Name, "SlashCommand") {
			var in struct {
				Skill   string `json:"skill"`
				Command string `json:"command"`
				Name    string `json:"name"`
			}
			if json.Unmarshal(b.Input, &in) == nil {
				skillName := strings.TrimSpace(in.Skill)
				if skillName == "" {
					skillName = strings.TrimSpace(in.Command)
				}
				if skillName == "" {
					skillName = strings.TrimSpace(in.Name)
				}
				skillName = strings.TrimPrefix(skillName, "/")
				if skillName != "" {
					call.Kind, call.UnderlyingTool, call.Tool = "skill", b.Name, skillName
				}
			}
		}
		out = append(out, call)
	}
	if len(out) == 0 && len(texts) > 0 {
		return c.chatMessage(l, ts, strings.Join(texts, "\n"))
	}
	return out
}
