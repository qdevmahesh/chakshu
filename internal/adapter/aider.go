package adapter

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/event"
)

// Aider reads project-local .aider.chat.history.md Markdown transcripts.
type Aider struct{}

func (Aider) Name() string { return "aider" }

func (Aider) Roots() []string {
	var roots []string
	for _, r := range workspaceRoots() {
		if _, err := os.Stat(filepath.Join(r, ".aider.chat.history.md")); err == nil {
			roots = append(roots, r)
		}
	}
	return roots
}

func (Aider) Match(path string) bool {
	return strings.EqualFold(filepath.Base(path), ".aider.chat.history.md")
}

func (Aider) SessionID(path string) string {
	return "aider-" + filepath.Base(filepath.Dir(path))
}

func (Aider) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".md")
}

func (Aider) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (a Aider) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, a.SessionID(path), ver, err
	}
	defer f.Close()

	cwd := filepath.Dir(path)
	baseSID := a.SessionID(path)
	curSID := baseSID
	var curTS time.Time

	var lines [][]byte
	var assistantBuf []string
	flushAssistant := func() {
		txt := strings.TrimSpace(strings.Join(assistantBuf, "\n"))
		assistantBuf = nil
		if txt == "" {
			return
		}
		obj := map[string]any{
			"sessionId": curSID,
			"role":      "assistant",
			"cwd":       cwd,
			"timestamp": formatOptTS(curTS),
			"content":   txt,
		}
		if b, err := json.Marshal(obj); err == nil {
			lines = append(lines, b)
		}
	}

	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for sc.Scan() {
		line := sc.Text()
		if strings.HasPrefix(line, "# aider chat started at ") {
			flushAssistant()
			rawTS := strings.TrimSpace(strings.TrimPrefix(line, "# aider chat started at "))
			if ts := parseFlexTimestamp(rawTS); !ts.IsZero() {
				curTS = ts
				curSID = baseSID + "-" + ts.Format("20060102T150405")
			}
			continue
		}
		if strings.HasPrefix(line, "#### ") {
			flushAssistant()
			prompt := strings.TrimSpace(strings.TrimPrefix(line, "#### "))
			if prompt != "" {
				obj := map[string]any{
					"sessionId": curSID,
					"role":      "user",
					"cwd":       cwd,
					"timestamp": formatOptTS(curTS),
					"content":   prompt,
				}
				if b, err := json.Marshal(obj); err == nil {
					lines = append(lines, b)
				}
			}
			continue
		}
		if strings.HasPrefix(line, "> ") {
			flushAssistant()
			note := strings.TrimSpace(strings.TrimPrefix(line, "> "))
			if strings.HasPrefix(note, "Applied edit to ") {
				file := strings.TrimSpace(strings.TrimPrefix(note, "Applied edit to "))
				obj := map[string]any{
					"sessionId": curSID,
					"tool":      "Edit",
					"input":     map[string]string{"file": file},
					"output":    note,
					"cwd":       cwd,
					"timestamp": formatOptTS(curTS),
					"status":    "ok",
				}
				if b, err := json.Marshal(obj); err == nil {
					lines = append(lines, b)
				}
			}
			continue
		}
		assistantBuf = append(assistantBuf, line)
	}
	flushAssistant()
	return lines, baseSID, ver, nil
}

func (a Aider) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(a.Name(), line)
}

func formatOptTS(ts time.Time) string {
	if ts.IsZero() {
		return ""
	}
	return ts.Format(time.RFC3339Nano)
}
