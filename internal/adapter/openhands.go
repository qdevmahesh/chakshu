package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"chakshu/internal/event"
)

// OpenHands reads OpenHands CLI/SDK conversation directories (base_state.json + events/event-*.json).
type OpenHands struct{}

func (OpenHands) Name() string { return "openhands" }

func (OpenHands) Roots() []string {
	var roots []string
	if env := strings.TrimSpace(os.Getenv("OPENHANDS_PERSISTENCE_DIR")); env != "" {
		roots = append(roots, env)
	}
	if home, err := os.UserHomeDir(); err == nil {
		roots = append(roots, filepath.Join(home, ".openhands", "conversations"))
	}
	return roots
}

func (OpenHands) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	return (strings.Contains(clean, "/.openhands/") || strings.Contains(clean, "/conversations/")) &&
		strings.EqualFold(filepath.Base(clean), "base_state.json")
}

func (OpenHands) SessionID(path string) string {
	return filepath.Base(filepath.Dir(path))
}

func (OpenHands) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".json")
}

func (OpenHands) TranscriptVersion(path string) (int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return 0, err
	}
	evDir := filepath.Join(filepath.Dir(path), "events")
	if entries, err := os.ReadDir(evDir); err == nil {
		ver ^= int64(len(entries)) << 12
		if len(entries) > 0 {
			if fi, err := entries[len(entries)-1].Info(); err == nil {
				if m := fi.ModTime().UnixNano(); m > ver {
					ver = m ^ int64(len(entries))
				}
			}
		}
	}
	return ver, nil
}

func (o OpenHands) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := o.TranscriptVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	sid := o.SessionID(path)
	var cwd, model string
	if b, err := os.ReadFile(path); err == nil {
		var state map[string]any
		if json.Unmarshal(b, &state) == nil {
			sid = firstNonEmpty(stringField(state, "id"), stringField(state, "session_id"), sid)
			cwd = firstNonEmpty(stringField(state, "workspace_dir"), stringField(state, "cwd"))
			model = stringField(state, "model")
		}
	}

	evDir := filepath.Join(filepath.Dir(path), "events")
	entries, err := os.ReadDir(evDir)
	if err != nil {
		return nil, sid, ver, nil
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() < entries[j].Name() })

	var lines [][]byte
	for _, ent := range entries {
		if ent.IsDir() || !strings.HasSuffix(strings.ToLower(ent.Name()), ".json") {
			continue
		}
		b, err := os.ReadFile(filepath.Join(evDir, ent.Name()))
		if err != nil {
			continue
		}
		lines = append(lines, enrichJSONLine(b, sid, model, cwd, ""))
	}
	return lines, sid, ver, nil
}

type openHandsEvent struct {
	ID          any             `json:"id"`
	Timestamp   any             `json:"timestamp"`
	SessionID   string          `json:"sessionId"`
	Model       string          `json:"model"`
	CWD         string          `json:"cwd"`
	Source      string          `json:"source"`
	Action      string          `json:"action"`
	Observation string          `json:"observation"`
	Message     string          `json:"message"`
	Content     string          `json:"content"`
	Args        json.RawMessage `json:"args"`
	Extras      json.RawMessage `json:"extras"`
}

func (o OpenHands) Parse(line []byte) []event.ToolCall {
	var ev openHandsEvent
	if json.Unmarshal(line, &ev) == nil && (ev.Action != "" || ev.Observation != "") {
		ts := parseFlexTimestamp(ev.Timestamp)
		id := deterministicID(o.Name(), line)
		if ev.Action != "" {
			if ev.Action == "message" {
				role := "agent_chat"
				if strings.EqualFold(ev.Source, "user") {
					role = "user_prompt"
				}
				txt := strings.TrimSpace(firstNonEmpty(ev.Message, ev.Content))
				if txt == "" {
					return nil
				}
				return []event.ToolCall{{
					ID:        id,
					Agent:     o.Name(),
					Model:     ev.Model,
					SessionID: ev.SessionID,
					Tool:      role,
					Kind:      "message",
					Input:     txt,
					CWD:       ev.CWD,
					Timestamp: ts,
					Status:    "ok",
				}}
			}
			return []event.ToolCall{{
				ID:        id,
				Agent:     o.Name(),
				Model:     ev.Model,
				SessionID: ev.SessionID,
				Tool:      ev.Action,
				Kind:      "tool",
				Input:     rawJSONToString(ev.Args),
				CWD:       ev.CWD,
				Timestamp: ts,
				Status:    "ok",
			}}
		}
		if ev.Observation != "" {
			return []event.ToolCall{{
				ID:        id,
				Agent:     o.Name(),
				Model:     ev.Model,
				SessionID: ev.SessionID,
				Tool:      ev.Observation,
				Kind:      "tool",
				Output:    firstNonEmpty(ev.Content, ev.Message),
				CWD:       ev.CWD,
				Timestamp: ts,
				Status:    "ok",
			}}
		}
	}
	return parseStandardJSONLLine(o.Name(), line)
}
