package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/event"
)

// Continue reads Continue CLI (cn) session JSON files under ~/.continue/sessions/.
type Continue struct{}

func (Continue) Name() string { return "continue" }

func (Continue) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(home, ".continue", "sessions")}
}

func (Continue) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	return strings.Contains(clean, "/.continue/sessions/") && strings.HasSuffix(clean, ".json")
}

func (Continue) SessionID(path string) string {
	base := filepath.Base(path)
	return strings.TrimSuffix(base, filepath.Ext(base))
}

func (Continue) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".json")
}

func (Continue) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (c Continue) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, c.SessionID(path), ver, err
	}
	var doc struct {
		SessionID          string `json:"sessionId"`
		WorkspaceDirectory string `json:"workspaceDirectory"`
		History            []struct {
			Message json.RawMessage `json:"message"`
		} `json:"history"`
	}
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, c.SessionID(path), ver, nil
	}
	sid := firstNonEmpty(doc.SessionID, c.SessionID(path))
	var lines [][]byte
	for _, h := range doc.History {
		if len(h.Message) > 0 {
			lines = append(lines, enrichJSONLine(h.Message, sid, "", doc.WorkspaceDirectory, ""))
		}
	}
	return lines, sid, ver, nil
}

func (c Continue) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(c.Name(), line)
}
