package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/event"
)

// GitLabDuo reads exported GitLab Duo CLI (/export) JSON session bundles.
type GitLabDuo struct{}

func (GitLabDuo) Name() string { return "gitlab-duo" }

func (GitLabDuo) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(home, ".gitlab", "duo")}
}

func (GitLabDuo) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	base := filepath.Base(clean)
	if base == "settings.json" {
		return false
	}
	return strings.HasSuffix(base, ".json") &&
		(strings.Contains(clean, "/.gitlab/duo/") || strings.Contains(base, "gitlab-duo") || strings.Contains(base, "duo-export"))
}

func (GitLabDuo) SessionID(path string) string {
	base := filepath.Base(path)
	return strings.TrimSuffix(base, filepath.Ext(base))
}

func (GitLabDuo) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".json")
}

func (GitLabDuo) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (g GitLabDuo) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, g.SessionID(path), ver, err
	}
	var doc map[string]any
	if json.Unmarshal(data, &doc) != nil {
		return nil, g.SessionID(path), ver, nil
	}
	sid := firstNonEmpty(stringField(doc, "sessionId"), stringField(doc, "session_id"), g.SessionID(path))
	var lines [][]byte
	for _, key := range []string{"messages", "history", "turns", "events"} {
		if arr, ok := doc[key].([]any); ok {
			for _, item := range arr {
				if b, err := json.Marshal(item); err == nil {
					lines = append(lines, enrichJSONLine(b, sid, "", "", ""))
				}
			}
			break
		}
	}
	return lines, sid, ver, nil
}

func (g GitLabDuo) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(g.Name(), line)
}
