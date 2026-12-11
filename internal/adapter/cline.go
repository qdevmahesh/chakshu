package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/event"
)

// Cline reads Cline CLI / SDK session JSON files under ~/.cline/data/ or $CLINE_DATA_DIR.
type Cline struct{}

func (Cline) Name() string { return "cline" }

func (Cline) Roots() []string {
	var dirs []string
	if env := strings.TrimSpace(os.Getenv("CLINE_DATA_DIR")); env != "" {
		dirs = append(dirs, filepath.Join(env, "sessions"), filepath.Join(env, "tasks"))
	}
	if home, err := os.UserHomeDir(); err == nil {
		dirs = append(dirs,
			filepath.Join(home, ".cline", "data", "sessions"),
			filepath.Join(home, ".cline", "data", "tasks"),
		)
	}
	return dirs
}

func (Cline) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	if !strings.Contains(clean, "/.cline/") && !strings.Contains(clean, "/cline/") {
		return false
	}
	base := filepath.Base(clean)
	return strings.HasSuffix(base, ".messages.json") || base == "api_conversation_history.json"
}

func (Cline) SessionID(path string) string {
	base := filepath.Base(path)
	if strings.HasSuffix(strings.ToLower(base), ".messages.json") {
		return strings.TrimSuffix(base, ".messages.json")
	}
	return filepath.Base(filepath.Dir(path))
}

func (Cline) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".json")
}

func (Cline) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (c Cline) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	sid := c.SessionID(path)
	var cwd, model string
	metaPath := filepath.Join(filepath.Dir(path), "task_metadata.json")
	if b, err := os.ReadFile(metaPath); err == nil {
		var meta map[string]any
		if json.Unmarshal(b, &meta) == nil {
			cwd = stringField(meta, "cwd")
			model = firstNonEmpty(stringField(meta, "model"), stringField(meta, "modelId"))
		}
	}
	lines, err := extractJSONArrayLines(path, sid, model, cwd)
	return lines, sid, ver, err
}

func (c Cline) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(c.Name(), line)
}
