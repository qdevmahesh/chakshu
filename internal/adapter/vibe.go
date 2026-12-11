package adapter

import (
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/event"
)

// Vibe reads Mistral Vibe CLI session logs under ~/.vibe/logs/session(s)/ or $VIBE_HOME.
type Vibe struct{}

func (Vibe) Name() string { return "vibe" }

func (Vibe) Roots() []string {
	var roots []string
	if vh := strings.TrimSpace(os.Getenv("VIBE_HOME")); vh != "" {
		roots = append(roots, filepath.Join(vh, "logs", "session"), filepath.Join(vh, "logs", "sessions"))
	}
	if home, err := os.UserHomeDir(); err == nil {
		roots = append(roots,
			filepath.Join(home, ".vibe", "logs", "session"),
			filepath.Join(home, ".vibe", "logs", "sessions"),
		)
	}
	return roots
}

func (Vibe) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	if !strings.Contains(clean, "/.vibe/logs/") && !strings.Contains(clean, "/vibe/logs/") {
		return false
	}
	return strings.HasSuffix(clean, ".jsonl")
}

func (Vibe) SessionID(path string) string {
	base := filepath.Base(path)
	if strings.EqualFold(base, "messages.jsonl") {
		return filepath.Base(filepath.Dir(path))
	}
	return strings.TrimSuffix(base, filepath.Ext(base))
}

func (v Vibe) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(v.Name(), line)
}
