// Package adapter turns an agent's own session logs into event.ToolCall values.
// Supporting a new agent means adding one Adapter here; users configure nothing.
package adapter

import "chakshu/internal/event"

type Adapter interface {
	Name() string
	// Roots are directories scanned for transcript files.
	Roots() []string
	// Match reports whether a file under a root is a transcript to ingest.
	Match(path string) bool
	// Parse extracts zero or more tool calls from one transcript line.
	Parse(line []byte) []event.ToolCall
}

// FileTranscriptReader is an optional interface for adapters whose transcripts are
// non-line-oriented containers (such as SQLite databases, JSON documents, or Markdown logs).
type FileTranscriptReader interface {
	HandlesFile(path string) bool
	TranscriptVersion(path string) (int64, error)
	ExtractTranscriptLines(path string) (lines [][]byte, sessionID string, version int64, err error)
}

// All returns every adapter enabled by default.
func All() []Adapter {
	return []Adapter{
		Codex{},
		Gemini{},
		ClaudeCode{},
		Cursor{},
		Copilot{},
		Kiro{},
		Vibe{},
		Auggie{},
		GitLabDuo{},
		Warp{},
		OpenCode{},
		Aider{},
		Goose{},
		Cline{},
		KiloCode{},
		OpenHands{},
		Pi{},
		Crush{},
		Continue{},
	}
}
