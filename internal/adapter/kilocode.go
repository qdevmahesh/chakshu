package adapter

import (
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/event"
)

// KiloCode reads Kilo Code CLI SQLite sessions (~/.local/share/kilo/kilo.db) and legacy JSON tasks.
type KiloCode struct{}

func (KiloCode) Name() string { return "kilocode" }

func (KiloCode) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{
		filepath.Join(xdgDataHome(home), "kilo"),
		filepath.Join(home, ".kilocode", "cli", "global", "tasks"),
	}
}

func (KiloCode) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	if strings.Contains(clean, "/kilo/") && strings.HasSuffix(clean, "kilo.db") {
		return true
	}
	if strings.Contains(clean, "/.kilocode/") && strings.HasSuffix(clean, "api_conversation_history.json") {
		return true
	}
	return false
}

func (KiloCode) SessionID(path string) string {
	if strings.EqualFold(filepath.Base(path), "api_conversation_history.json") {
		return filepath.Base(filepath.Dir(path))
	}
	return "kilocode"
}

func (KiloCode) HandlesFile(path string) bool {
	lower := strings.ToLower(path)
	return strings.HasSuffix(lower, ".db") || strings.HasSuffix(lower, ".json")
}

func (KiloCode) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (k KiloCode) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	sid := k.SessionID(path)
	if strings.HasSuffix(strings.ToLower(path), ".json") {
		lines, err := extractJSONArrayLines(path, sid, "", "")
		return lines, sid, ver, err
	}
	lines, err := extractOpenCodeStyleDB(path)
	return lines, sid, ver, err
}

func (k KiloCode) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(k.Name(), line)
}
