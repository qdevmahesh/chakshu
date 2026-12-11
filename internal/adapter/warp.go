package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"chakshu/internal/event"
)

// Warp reads Warp Agent CLI SQLite databases (warp.sqlite).
type Warp struct{}

func (Warp) Name() string { return "warp" }

func (Warp) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	var roots []string
	if runtime.GOOS == "darwin" {
		roots = append(roots, filepath.Join(home, "Library", "Group Containers", "2BBY89MBSN.dev.warp", "Library", "Application Support", "dev.warp.Warp-Stable"))
	}
	roots = append(roots, filepath.Join(xdgStateHome(home), "warp-terminal"))
	return roots
}

func (Warp) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	return strings.HasSuffix(clean, "warp.sqlite") &&
		(strings.Contains(clean, "dev.warp") || strings.Contains(clean, "warp-terminal"))
}

func (Warp) SessionID(path string) string {
	return "warp"
}

func (Warp) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".sqlite") || strings.HasSuffix(strings.ToLower(path), ".db")
}

func (Warp) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (w Warp) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	db, err := openReadOnlySQLite(path)
	if err != nil {
		return nil, w.SessionID(path), ver, err
	}
	defer db.Close()

	if !sqliteTableExists(db, "agent_conversations") {
		return nil, w.SessionID(path), ver, nil
	}

	cols := sqliteTableColumns(db, "agent_conversations")
	dataCol := "''"
	if cols["conversation_data"] {
		dataCol = "COALESCE(conversation_data, '')"
	} else if cols["data"] {
		dataCol = "COALESCE(data, '')"
	}
	tsCol := "''"
	if cols["last_modified_at"] {
		tsCol = "COALESCE(last_modified_at, '')"
	}

	rows, err := db.Query(`SELECT conversation_id, ` + dataCol + `, ` + tsCol + ` FROM agent_conversations ORDER BY rowid ASC`)
	if err != nil {
		return nil, w.SessionID(path), ver, err
	}
	defer rows.Close()

	var lines [][]byte
	for rows.Next() {
		var convID, rawData string
		var modAt any
		if rows.Scan(&convID, &rawData, &modAt) != nil || strings.TrimSpace(rawData) == "" {
			continue
		}
		ts := ""
		if t := parseFlexTimestamp(modAt); !t.IsZero() {
			ts = t.Format(time.RFC3339Nano)
		}
		var doc map[string]any
		if json.Unmarshal([]byte(rawData), &doc) != nil {
			continue
		}
		for _, key := range []string{"messages", "turns", "events", "items"} {
			if arr, ok := doc[key].([]any); ok {
				for _, item := range arr {
					if b, err := json.Marshal(item); err == nil {
						lines = append(lines, enrichJSONLine(b, convID, "", "", ts))
					}
				}
			}
		}
	}
	return lines, w.SessionID(path), ver, nil
}

func (w Warp) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(w.Name(), line)
}
