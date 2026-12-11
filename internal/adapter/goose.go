package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/event"
)

// Goose reads Block Goose CLI SQLite sessions (~/.local/share/goose/sessions/sessions.db) and legacy JSONL.
type Goose struct{}

func (Goose) Name() string { return "goose" }

func (Goose) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(xdgDataHome(home), "goose", "sessions")}
}

func (Goose) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	if !strings.Contains(clean, "/goose/sessions/") {
		return false
	}
	return strings.HasSuffix(clean, "sessions.db") || strings.HasSuffix(clean, ".jsonl")
}

func (Goose) SessionID(path string) string {
	base := filepath.Base(path)
	if strings.HasSuffix(strings.ToLower(base), ".db") {
		return "goose"
	}
	return strings.TrimSuffix(base, filepath.Ext(base))
}

func (Goose) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".db")
}

func (Goose) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (g Goose) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	db, err := openReadOnlySQLite(path)
	if err != nil {
		return nil, g.SessionID(path), ver, err
	}
	defer db.Close()

	if !sqliteTableExists(db, "messages") {
		return nil, g.SessionID(path), ver, nil
	}

	sessCWD := map[string]string{}
	if sqliteTableExists(db, "sessions") {
		sCols := sqliteTableColumns(db, "sessions")
		wdCol := "''"
		if sCols["working_dir"] {
			wdCol = "COALESCE(working_dir, '')"
		}
		if sRows, err := db.Query(`SELECT id, ` + wdCol + ` FROM sessions`); err == nil {
			for sRows.Next() {
				var id, wd string
				if sRows.Scan(&id, &wd) == nil {
					sessCWD[id] = wd
				}
			}
			sRows.Close()
		}
	}

	mCols := sqliteTableColumns(db, "messages")
	contentCol := "''"
	if mCols["content_json"] {
		contentCol = "COALESCE(content_json, '')"
	} else if mCols["content"] {
		contentCol = "COALESCE(content, '')"
	}
	tsCol := "0"
	if mCols["created_timestamp"] {
		tsCol = "COALESCE(created_timestamp, 0)"
	}

	rows, err := db.Query(`SELECT session_id, role, ` + contentCol + `, ` + tsCol + ` FROM messages ORDER BY rowid ASC`)
	if err != nil {
		return nil, g.SessionID(path), ver, err
	}
	defer rows.Close()

	var lines [][]byte
	for rows.Next() {
		var sid, role, rawContent string
		var rawTS any
		if rows.Scan(&sid, &role, &rawContent, &rawTS) != nil {
			continue
		}
		ts := ""
		if t := parseFlexTimestamp(rawTS); !t.IsZero() {
			ts = t.Format(time.RFC3339Nano)
		}
		var contentVal any = rawContent
		trimmed := strings.TrimSpace(rawContent)
		if strings.HasPrefix(trimmed, "[") || strings.HasPrefix(trimmed, "{") {
			var parsed any
			if json.Unmarshal([]byte(trimmed), &parsed) == nil {
				contentVal = parsed
			}
		}
		obj := map[string]any{
			"sessionId": sid,
			"role":      role,
			"cwd":       sessCWD[sid],
			"timestamp": ts,
			"content":   contentVal,
		}
		if b, err := json.Marshal(obj); err == nil {
			lines = append(lines, b)
		}
	}
	return lines, g.SessionID(path), ver, nil
}

func (g Goose) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(g.Name(), line)
}
