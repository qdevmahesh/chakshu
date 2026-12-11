package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/event"
)

// Crush reads Charmbracelet Crush CLI SQLite sessions (~/.local/share/crush/).
type Crush struct{}

func (Crush) Name() string { return "crush" }

func (Crush) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(xdgDataHome(home), "crush")}
}

func (Crush) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	return (strings.Contains(clean, "/crush/") || strings.Contains(clean, "/.crush/")) && strings.HasSuffix(clean, ".db")
}

func (Crush) SessionID(path string) string {
	return "crush"
}

func (Crush) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".db")
}

func (Crush) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (c Crush) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	db, err := openReadOnlySQLite(path)
	if err != nil {
		return nil, c.SessionID(path), ver, err
	}
	defer db.Close()

	if !sqliteTableExists(db, "messages") {
		return nil, c.SessionID(path), ver, nil
	}

	cols := sqliteTableColumns(db, "messages")
	partsCol := "''"
	if cols["parts"] {
		partsCol = "COALESCE(parts, '')"
	} else if cols["content"] {
		partsCol = "COALESCE(content, '')"
	}
	modelCol := "''"
	if cols["model"] {
		modelCol = "COALESCE(model, '')"
	}
	tsCol := "0"
	if cols["created_at"] {
		tsCol = "COALESCE(created_at, 0)"
	}

	rows, err := db.Query(`SELECT id, session_id, role, ` + partsCol + `, ` + modelCol + `, ` + tsCol + ` FROM messages ORDER BY rowid ASC`)
	if err != nil {
		return nil, c.SessionID(path), ver, err
	}
	defer rows.Close()

	var lines [][]byte
	for rows.Next() {
		var id, sid, role, rawParts, model string
		var createdAt any
		if rows.Scan(&id, &sid, &role, &rawParts, &model, &createdAt) != nil {
			continue
		}
		ts := ""
		if t := parseFlexTimestamp(createdAt); !t.IsZero() {
			ts = t.Format(time.RFC3339Nano)
		}
		var contentVal any = rawParts
		trimmed := strings.TrimSpace(rawParts)
		if strings.HasPrefix(trimmed, "[") || strings.HasPrefix(trimmed, "{") {
			var parsed any
			if json.Unmarshal([]byte(trimmed), &parsed) == nil {
				contentVal = parsed
			}
		}
		obj := map[string]any{
			"id":        id,
			"sessionId": sid,
			"role":      role,
			"model":     model,
			"timestamp": ts,
			"content":   contentVal,
		}
		if b, err := json.Marshal(obj); err == nil {
			lines = append(lines, b)
		}
	}
	return lines, c.SessionID(path), ver, nil
}

func (c Crush) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(c.Name(), line)
}
