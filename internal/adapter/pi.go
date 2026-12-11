package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/event"
)

// Pi reads Pi coding agent CLI JSONL session trees under ~/.pi/agent/sessions/.
type Pi struct{}

func (Pi) Name() string { return "pi" }

func (Pi) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(home, ".pi", "agent", "sessions")}
}

func (Pi) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	return strings.Contains(clean, "/.pi/agent/sessions/") && strings.HasSuffix(clean, ".jsonl")
}

func (Pi) SessionID(path string) string {
	base := filepath.Base(path)
	return strings.TrimSuffix(base, filepath.Ext(base))
}

type piTreeLine struct {
	ID        string          `json:"id"`
	Type      string          `json:"type"`
	Timestamp any             `json:"timestamp"`
	CWD       string          `json:"cwd"`
	Model     string          `json:"model"`
	SessionID string          `json:"sessionId"`
	Message   json.RawMessage `json:"message"`
}

func (p Pi) Parse(line []byte) []event.ToolCall {
	if len(line) == 0 {
		return nil
	}
	var l piTreeLine
	if json.Unmarshal(line, &l) == nil && len(l.Message) > 0 && l.Message[0] == '{' {
		// Unwrap tree node wrapper while preserving outer id/timestamp/cwd
		var msg map[string]any
		if json.Unmarshal(l.Message, &msg) == nil {
			if _, ok := msg["id"]; !ok && l.ID != "" {
				msg["id"] = l.ID
			}
			if _, ok := msg["timestamp"]; !ok && l.Timestamp != nil {
				msg["timestamp"] = l.Timestamp
			}
			if _, ok := msg["cwd"]; !ok && l.CWD != "" {
				msg["cwd"] = l.CWD
			}
			if _, ok := msg["model"]; !ok && l.Model != "" {
				msg["model"] = l.Model
			}
			if _, ok := msg["sessionId"]; !ok && l.SessionID != "" {
				msg["sessionId"] = l.SessionID
			}
			if unwrapped, err := json.Marshal(msg); err == nil {
				if calls := parseStandardJSONLLine(p.Name(), unwrapped); len(calls) > 0 {
					return calls
				}
			}
		}
	}
	return parseStandardJSONLLine(p.Name(), line)
}
