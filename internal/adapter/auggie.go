package adapter

import (
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/event"
)

// Auggie reads Augment Code CLI (auggie) audit and exported JSONL transcripts under ~/.augment/.
type Auggie struct{}

func (Auggie) Name() string { return "auggie" }

func (Auggie) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(home, ".augment")}
}

func (Auggie) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	return strings.Contains(clean, "/.augment/") && strings.HasSuffix(clean, ".jsonl")
}

func (Auggie) SessionID(path string) string {
	base := filepath.Base(path)
	return strings.TrimSuffix(base, filepath.Ext(base))
}

func (a Auggie) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(a.Name(), line)
}
