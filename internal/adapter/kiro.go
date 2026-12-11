package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"chakshu/internal/event"
)

// Kiro reads AWS Kiro CLI JSONL sessions (~/.kiro/sessions/cli/) and legacy SQLite (data.sqlite3).
type Kiro struct{}

func (Kiro) Name() string { return "kiro" }

func (Kiro) Roots() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	roots := []string{
		filepath.Join(home, ".kiro", "sessions", "cli"),
		filepath.Join(xdgDataHome(home), "kiro-cli"),
	}
	if runtime.GOOS == "darwin" {
		roots = append(roots, filepath.Join(home, "Library", "Application Support", "kiro-cli"))
	}
	return roots
}

func (Kiro) Match(path string) bool {
	clean := strings.ToLower(filepath.ToSlash(path))
	if strings.Contains(clean, "/.kiro/sessions/") && strings.HasSuffix(clean, ".jsonl") {
		return true
	}
	if strings.Contains(clean, "/kiro-cli/") && strings.HasSuffix(clean, "data.sqlite3") {
		return true
	}
	return false
}

func (Kiro) SessionID(path string) string {
	base := filepath.Base(path)
	if strings.HasSuffix(strings.ToLower(base), ".sqlite3") {
		return "kiro-sqlite"
	}
	return strings.TrimSuffix(base, filepath.Ext(base))
}

func (Kiro) HandlesFile(path string) bool {
	lower := strings.ToLower(path)
	return strings.HasSuffix(lower, ".sqlite3") || strings.HasSuffix(lower, ".sqlite") || strings.HasSuffix(lower, ".db")
}

func (Kiro) TranscriptVersion(path string) (int64, error) {
	return fileVersion(path)
}

func (k Kiro) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	ver, err := fileVersion(path)
	if err != nil {
		return nil, "", 0, err
	}
	db, err := openReadOnlySQLite(path)
	if err != nil {
		return nil, k.SessionID(path), ver, err
	}
	defer db.Close()

	var lines [][]byte
	// Classic Q/Kiro CLI stores conversations in conversations_v2 (key, value) or conversations (key, value)
	for _, tbl := range []string{"conversations_v2", "conversations"} {
		if !sqliteTableExists(db, tbl) {
			continue
		}
		rows, err := db.Query(`SELECT key, value FROM ` + tbl)
		if err != nil {
			continue
		}
		for rows.Next() {
			var key, val string
			if rows.Scan(&key, &val) != nil || strings.TrimSpace(val) == "" {
				continue
			}
			var conv map[string]any
			if json.Unmarshal([]byte(val), &conv) != nil {
				continue
			}
			sid := firstNonEmpty(stringField(conv, "conversation_id"), stringField(conv, "session_id"), key)
			cwd := stringField(conv, "cwd")
			model := stringField(conv, "model")
			if hist, ok := conv["history"].([]any); ok {
				for _, item := range hist {
					b, err := json.Marshal(item)
					if err != nil {
						continue
					}
					enriched := enrichJSONLine(b, sid, model, cwd, "")
					if len(enriched) > 0 {
						lines = append(lines, enriched)
					}
				}
			}
		}
		rows.Close()
	}
	return lines, k.SessionID(path), ver, nil
}

func (k Kiro) Parse(line []byte) []event.ToolCall {
	return parseStandardJSONLLine(k.Name(), line)
}

func stringField(m map[string]any, key string) string {
	v, _ := m[key].(string)
	return v
}

func enrichJSONLine(raw []byte, sessionID, model, cwd, ts string) []byte {
	var obj map[string]any
	if json.Unmarshal(raw, &obj) != nil {
		return raw
	}
	if _, ok := obj["sessionId"]; !ok && sessionID != "" {
		obj["sessionId"] = sessionID
	}
	if _, ok := obj["model"]; !ok && model != "" {
		obj["model"] = model
	}
	if _, ok := obj["cwd"]; !ok && cwd != "" {
		obj["cwd"] = cwd
	}
	if _, ok := obj["timestamp"]; !ok && ts != "" {
		obj["timestamp"] = ts
	}
	out, err := json.Marshal(obj)
	if err != nil {
		return raw
	}
	return out
}
