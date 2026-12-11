package adapter

import (
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/event"
)

// OpenCode reads OpenCode CLI SQLite sessions (~/.local/share/opencode/opencode.db).
type OpenCode struct{}

func (OpenCode) Name() string { return "opencode" }

func (OpenCode) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(xdgDataHome(home), "opencode")}
}

func (OpenCode) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	return strings.Contains(clean, "/opencode/") && strings.HasSuffix(clean, "opencode.db")
}

func (OpenCode) SessionID(path string) string {
	return "opencode"
}

func (OpenCode) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".db")
}

func (OpenCode) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (o OpenCode) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	lines, err := extractOpenCodeStyleDB(path)
	return lines, o.SessionID(path), ver, err
}

func (o OpenCode) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(o.Name(), line)
}

// extractOpenCodeStyleDB reads OpenCode/Kilo SQLite databases (session, message, part tables).
func extractOpenCodeStyleDB(path string) ([][]byte, error) {
	db, err := openReadOnlySQLite(path)
	if err != nil {
		return nil, err
	}
	defer db.Close()

	sessTable := firstExistingTable(db, "session", "session_v2")
	msgTable := firstExistingTable(db, "message", "session_message")
	partTable := firstExistingTable(db, "part", "session_part")
	if msgTable == "" {
		return nil, nil
	}

	sessDir := map[string]string{}
	if sessTable != "" {
		cols := sqliteTableColumns(db, sessTable)
		dirCol := "''"
		if cols["directory"] {
			dirCol = "COALESCE(directory, '')"
		}
		if rows, err := db.Query(`SELECT id, ` + dirCol + ` FROM ` + sessTable); err == nil {
			for rows.Next() {
				var id, dir string
				if rows.Scan(&id, &dir) == nil {
					sessDir[id] = dir
				}
			}
			rows.Close()
		}
	}

	type msgMeta struct {
		sessionID string
		role      string
		model     string
		ts        string
		data      string
	}
	msgs := map[string]msgMeta{}
	var msgOrder []string

	mCols := sqliteTableColumns(db, msgTable)
	dataCol := "''"
	if mCols["data"] {
		dataCol = "COALESCE(data, '')"
	}
	timeCol := "0"
	if mCols["time_created"] {
		timeCol = "COALESCE(time_created, 0)"
	}

	rows, err := db.Query(`SELECT id, session_id, ` + timeCol + `, ` + dataCol + ` FROM ` + msgTable + ` ORDER BY rowid ASC`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id, sid, rawData string
		var tc int64
		if rows.Scan(&id, &sid, &tc, &rawData) != nil {
			continue
		}
		var m map[string]any
		_ = json.Unmarshal([]byte(rawData), &m)
		role := stringField(m, "role")
		model := firstNonEmpty(stringField(m, "modelID"), stringField(m, "model"))
		ts := ""
		if tc > 0 {
			ts = parseFlexTimestamp(tc).Format(time.RFC3339Nano)
		}
		msgs[id] = msgMeta{sessionID: sid, role: role, model: model, ts: ts, data: rawData}
		msgOrder = append(msgOrder, id)
	}
	rows.Close()

	var lines [][]byte
	if partTable != "" {
		pCols := sqliteTableColumns(db, partTable)
		pDataCol := "''"
		if pCols["data"] {
			pDataCol = "COALESCE(data, '')"
		}
		pRows, err := db.Query(`SELECT id, message_id, session_id, ` + pDataCol + ` FROM ` + partTable + ` ORDER BY rowid ASC`)
		if err == nil {
			for pRows.Next() {
				var pid, mid, sid, pData string
				if pRows.Scan(&pid, &mid, &sid, &pData) != nil {
					continue
				}
				mm := msgs[mid]
				if sid == "" {
					sid = mm.sessionID
				}
				var partObj map[string]any
				if json.Unmarshal([]byte(pData), &partObj) != nil {
					continue
				}
				pType := strings.ToLower(stringField(partObj, "type"))
				norm := map[string]any{
					"id":        pid,
					"sessionId": sid,
					"model":     mm.model,
					"cwd":       sessDir[sid],
					"timestamp": mm.ts,
				}
				switch pType {
				case "text":
					norm["role"] = firstNonEmpty(mm.role, "assistant")
					norm["text"] = stringField(partObj, "text")
				case "tool", "tool-invocation":
					toolName := firstNonEmpty(stringField(partObj, "tool"), stringField(partObj, "toolName"))
					callID := firstNonEmpty(stringField(partObj, "callID"), stringField(partObj, "toolCallId"), pid)
					state, _ := partObj["state"].(map[string]any)
					if state != nil {
						norm["id"] = callID
						norm["tool"] = toolName
						norm["input"] = state["input"]
						norm["output"] = state["output"]
						norm["status"] = stringField(state, "status")
					} else {
						norm["id"] = callID
						norm["tool"] = toolName
						norm["input"] = partObj["input"]
						norm["output"] = partObj["output"]
					}
				default:
					continue
				}
				if b, err := json.Marshal(norm); err == nil {
					lines = append(lines, b)
				}
			}
			pRows.Close()
		}
	}

	if len(lines) == 0 {
		for _, id := range msgOrder {
			mm := msgs[id]
			if mm.data == "" {
				continue
			}
			enriched := enrichJSONLine([]byte(mm.data), mm.sessionID, mm.model, sessDir[mm.sessionID], mm.ts)
			lines = append(lines, enriched)
		}
	}
	return lines, nil
}

func firstExistingTable(db *sql.DB, candidates ...string) string {
	for _, t := range candidates {
		if sqliteTableExists(db, t) {
			return t
		}
	}
	return ""
}
