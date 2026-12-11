package adapter

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	_ "modernc.org/sqlite"

	"chakshu/internal/event"
)

func xdgDataHome(home string) string {
	if v := strings.TrimSpace(os.Getenv("XDG_DATA_HOME")); v != "" {
		return v
	}
	return filepath.Join(home, ".local", "share")
}

func xdgConfigHome(home string) string {
	if v := strings.TrimSpace(os.Getenv("XDG_CONFIG_HOME")); v != "" {
		return v
	}
	return filepath.Join(home, ".config")
}

func xdgStateHome(home string) string {
	if v := strings.TrimSpace(os.Getenv("XDG_STATE_HOME")); v != "" {
		return v
	}
	return filepath.Join(home, ".local", "state")
}

func workspaceRoots() []string {
	var roots []string
	seen := map[string]bool{}
	add := func(p string) {
		p = strings.TrimSpace(p)
		if p == "" {
			return
		}
		if abs, err := filepath.Abs(p); err == nil {
			p = abs
		}
		if !seen[p] {
			seen[p] = true
			roots = append(roots, p)
		}
	}
	if raw := os.Getenv("CHAKSHU_WORKSPACE_ROOTS"); raw != "" {
		for _, part := range filepath.SplitList(raw) {
			add(part)
		}
	}
	if cwd, err := os.Getwd(); err == nil {
		add(cwd)
	}
	return roots
}

func fileVersion(path string) (int64, error) {
	fi, err := os.Stat(path)
	if err != nil {
		return 0, err
	}
	ver := fi.ModTime().UnixNano()
	if walFi, err := os.Stat(path + "-wal"); err == nil {
		if wm := walFi.ModTime().UnixNano(); wm > ver {
			ver = wm
		}
		if walFi.Size() > 0 {
			ver ^= walFi.Size()
		}
	}
	if ver == 0 {
		ver = fi.Size()
	}
	return ver, nil
}

func openReadOnlySQLite(path string) (*sql.DB, error) {
	dsn := "file:" + filepath.ToSlash(path) + "?mode=ro&_pragma=busy_timeout(2000)"
	return sql.Open("sqlite", dsn)
}

func sqliteTableExists(db *sql.DB, table string) bool {
	var name string
	err := db.QueryRow(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`, table).Scan(&name)
	return err == nil && name == table
}

func sqliteTableColumns(db *sql.DB, table string) map[string]bool {
	cols := map[string]bool{}
	rows, err := db.Query(`PRAGMA table_info(` + table + `)`)
	if err != nil {
		return cols
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt any
		if rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk) == nil {
			cols[strings.ToLower(name)] = true
		}
	}
	return cols
}

func deterministicID(prefix string, raw []byte) string {
	sum := sha256.Sum256(raw)
	return prefix + "-" + hex.EncodeToString(sum[:8])
}

func parseFlexTimestamp(v any) time.Time {
	switch t := v.(type) {
	case float64:
		if t > 1e12 {
			return time.UnixMilli(int64(t)).UTC()
		}
		if t > 0 {
			return time.Unix(int64(t), 0).UTC()
		}
	case int64:
		if t > 1e12 {
			return time.UnixMilli(t).UTC()
		}
		if t > 0 {
			return time.Unix(t, 0).UTC()
		}
	case string:
		s := strings.TrimSpace(t)
		if s == "" {
			return time.Time{}
		}
		if ts, err := time.Parse(time.RFC3339Nano, s); err == nil {
			return ts
		}
		if ts, err := time.Parse(time.RFC3339, s); err == nil {
			return ts
		}
		if ts, err := time.Parse("2006-01-02 15:04:05", s); err == nil {
			return ts.UTC()
		}
		if num, err := strconv.ParseInt(s, 10, 64); err == nil && num > 0 {
			if num > 1e12 {
				return time.UnixMilli(num).UTC()
			}
			return time.Unix(num, 0).UTC()
		}
	}
	return time.Time{}
}

// parseFlexContent parses string or Anthropic/Vercel-style content block arrays into ToolCalls.
func parseFlexContent(agentName, baseID, role, model, sessionID, cwd string, rawContent json.RawMessage, ts time.Time, inTok, outTok int) []event.ToolCall {
	if len(rawContent) == 0 {
		return nil
	}
	role = strings.ToLower(strings.TrimSpace(role))

	var textStr string
	if json.Unmarshal(rawContent, &textStr) == nil {
		textStr = strings.TrimSpace(textStr)
		if textStr == "" || role == "system" {
			return nil
		}
		tool := "agent_chat"
		if role == "user" {
			tool = "user_prompt"
		}
		return []event.ToolCall{{
			ID:           baseID,
			Agent:        agentName,
			Model:        model,
			SessionID:    sessionID,
			Tool:         tool,
			Kind:         "message",
			Input:        textStr,
			CWD:          cwd,
			Timestamp:    ts,
			Status:       "ok",
			InputTokens:  inTok,
			OutputTokens: outTok,
		}}
	}

	var blocks []cursorBlock
	if json.Unmarshal(rawContent, &blocks) != nil || len(blocks) == 0 {
		return nil
	}

	var out []event.ToolCall
	for idx, b := range blocks {
		switch b.Type {
		case "text":
			if role == "system" {
				continue
			}
			txt := strings.TrimSpace(b.Text)
			if txt == "" {
				continue
			}
			id := baseID
			if idx > 0 {
				id = baseID + "-txt"
			}
			tool := "agent_chat"
			if role == "user" {
				tool = "user_prompt"
			}
			call := event.ToolCall{
				ID:        id,
				Agent:     agentName,
				Model:     model,
				SessionID: sessionID,
				Tool:      tool,
				Kind:      "message",
				Input:     txt,
				CWD:       cwd,
				Timestamp: ts,
				Status:    "ok",
			}
			if len(out) == 0 {
				call.InputTokens = inTok
				call.OutputTokens = outTok
			}
			out = append(out, call)
		case "tool_use", "tool-call":
			callID := firstNonEmpty(b.ID, b.ToolCallID, baseID)
			tName := firstNonEmpty(b.Name, b.ToolName)
			if tName == "" {
				continue
			}
			rawIn := b.Input
			if len(rawIn) == 0 {
				rawIn = b.Args
			}
			kind := "tool"
			if strings.EqualFold(tName, "Skill") {
				kind = "skill"
			}
			call := event.ToolCall{
				ID:        callID,
				Agent:     agentName,
				Model:     model,
				SessionID: sessionID,
				Tool:      tName,
				Kind:      kind,
				Input:     strings.TrimSpace(string(rawIn)),
				CWD:       cwd,
				Timestamp: ts,
				Status:    "pending",
			}
			if len(out) == 0 {
				call.InputTokens = inTok
				call.OutputTokens = outTok
			}
			out = append(out, call)
		case "tool_result", "tool-result":
			useID := firstNonEmpty(b.ToolUseID, b.ToolCallID)
			if useID == "" {
				continue
			}
			rawOut := b.Content
			if len(rawOut) == 0 {
				rawOut = b.Result
			}
			if len(rawOut) == 0 {
				rawOut = b.Output
			}
			status := "ok"
			if b.IsError || b.IsErrorAlt {
				status = "fail"
			}
			out = append(out, event.ToolCall{
				ID:        useID,
				Model:     model,
				SessionID: sessionID,
				Output:    rawJSONToString(rawOut),
				Timestamp: ts,
				Completed: true,
				Status:    status,
			})
		}
	}
	return out
}

type standardJSONLLine struct {
	ID         string          `json:"id"`
	UUID       string          `json:"uuid"`
	ParentID   string          `json:"parentId"`
	Role       string          `json:"role"`
	Type       string          `json:"type"`
	SessionID  string          `json:"sessionId"`
	SessionAlt string          `json:"session_id"`
	Model      string          `json:"model"`
	CWD        string          `json:"cwd"`
	Timestamp  any             `json:"timestamp"`
	TSAlt      any             `json:"ts"`
	CreatedAt  any             `json:"created_at"`
	Text       string          `json:"text"`
	Tool       string          `json:"tool"`
	ToolName   string          `json:"tool_name"`
	Name       string          `json:"name"`
	ToolCallID string          `json:"tool_call_id"`
	Input      json.RawMessage `json:"input"`
	Args       json.RawMessage `json:"args"`
	Output     json.RawMessage `json:"output"`
	Result     json.RawMessage `json:"result"`
	Content    json.RawMessage `json:"content"`
	Status     string          `json:"status"`
	ExitCode   *int            `json:"exit_code"`
	IsError    bool            `json:"is_error"`
	ToolCalls  []struct {
		ID       string `json:"id"`
		Type     string `json:"type"`
		Name     string `json:"name"`
		Function struct {
			Name      string `json:"name"`
			Arguments string `json:"arguments"`
		} `json:"function"`
		Input json.RawMessage `json:"input"`
		Args  json.RawMessage `json:"args"`
	} `json:"tool_calls"`
	Message *struct {
		Role    string          `json:"role"`
		Model   string          `json:"model"`
		Content json.RawMessage `json:"content"`
		Usage   struct {
			InputTokens  int `json:"input_tokens"`
			OutputTokens int `json:"output_tokens"`
			PromptTokens int `json:"prompt_tokens"`
			CompTokens   int `json:"completion_tokens"`
		} `json:"usage"`
	} `json:"message"`
	Usage *struct {
		InputTokens  int `json:"input_tokens"`
		OutputTokens int `json:"output_tokens"`
		PromptTokens int `json:"prompt_tokens"`
		CompTokens   int `json:"completion_tokens"`
	} `json:"usage"`
}

func parseStandardJSONLLine(agentName string, line []byte) []event.ToolCall {
	if len(line) == 0 {
		return nil
	}
	var l standardJSONLLine
	if json.Unmarshal(line, &l) != nil {
		return nil
	}

	sessionID := firstNonEmpty(l.SessionID, l.SessionAlt)
	model := l.Model
	if model == "" && l.Message != nil {
		model = l.Message.Model
	}
	role := strings.ToLower(strings.TrimSpace(l.Role))
	if role == "" && l.Message != nil {
		role = strings.ToLower(strings.TrimSpace(l.Message.Role))
	}
	if role == "" {
		role = strings.ToLower(strings.TrimSpace(l.Type))
	}

	ts := parseFlexTimestamp(l.Timestamp)
	if ts.IsZero() {
		ts = parseFlexTimestamp(l.TSAlt)
	}
	if ts.IsZero() {
		ts = parseFlexTimestamp(l.CreatedAt)
	}

	inTok, outTok := 0, 0
	if l.Usage != nil {
		inTok = l.Usage.InputTokens
		if inTok == 0 {
			inTok = l.Usage.PromptTokens
		}
		outTok = l.Usage.OutputTokens
		if outTok == 0 {
			outTok = l.Usage.CompTokens
		}
	} else if l.Message != nil {
		inTok = l.Message.Usage.InputTokens
		if inTok == 0 {
			inTok = l.Message.Usage.PromptTokens
		}
		outTok = l.Message.Usage.OutputTokens
		if outTok == 0 {
			outTok = l.Message.Usage.CompTokens
		}
	}

	baseID := firstNonEmpty(l.ID, l.UUID)
	if baseID == "" {
		baseID = deterministicID(agentName, line)
	}

	// 1. OpenAI-style tool_calls array
	if len(l.ToolCalls) > 0 {
		var out []event.ToolCall
		for i, tc := range l.ToolCalls {
			tName := firstNonEmpty(tc.Name, tc.Function.Name)
			if tName == "" {
				continue
			}
			callID := firstNonEmpty(tc.ID, baseID)
			inStr := tc.Function.Arguments
			if inStr == "" && len(tc.Input) > 0 {
				inStr = strings.TrimSpace(string(tc.Input))
			}
			if inStr == "" && len(tc.Args) > 0 {
				inStr = strings.TrimSpace(string(tc.Args))
			}
			call := event.ToolCall{
				ID:        callID,
				Agent:     agentName,
				Model:     model,
				SessionID: sessionID,
				Tool:      tName,
				Kind:      "tool",
				Input:     inStr,
				CWD:       l.CWD,
				Timestamp: ts,
				Status:    "pending",
			}
			if i == 0 {
				call.InputTokens = inTok
				call.OutputTokens = outTok
			}
			out = append(out, call)
		}
		if len(out) > 0 {
			return out
		}
	}

	// 2. OpenAI-style tool result role
	if role == "tool" && l.ToolCallID != "" {
		rawOut := l.Content
		if len(rawOut) == 0 {
			rawOut = l.Output
		}
		if len(rawOut) == 0 {
			rawOut = l.Result
		}
		status := "ok"
		if l.IsError {
			status = "fail"
		}
		return []event.ToolCall{{
			ID:        l.ToolCallID,
			Model:     model,
			SessionID: sessionID,
			Output:    rawJSONToString(rawOut),
			Timestamp: ts,
			Completed: true,
			Status:    status,
		}}
	}

	// 3. Direct tool call line
	tName := firstNonEmpty(l.Tool, l.ToolName)
	if tName != "" {
		rawIn := l.Input
		if len(rawIn) == 0 {
			rawIn = l.Args
		}
		rawOut := l.Output
		if len(rawOut) == 0 {
			rawOut = l.Result
		}
		status := l.Status
		if status == "" {
			if l.IsError || (l.ExitCode != nil && *l.ExitCode != 0) {
				status = "fail"
			} else {
				status = "ok"
			}
		}
		return []event.ToolCall{{
			ID:           baseID,
			Agent:        agentName,
			Model:        model,
			SessionID:    sessionID,
			Tool:         tName,
			Kind:         "tool",
			Input:        rawJSONToString(rawIn),
			Output:       rawJSONToString(rawOut),
			CWD:          l.CWD,
			Timestamp:    ts,
			Status:       status,
			ExitCode:     l.ExitCode,
			InputTokens:  inTok,
			OutputTokens: outTok,
		}}
	}

	// 4. Content string or blocks
	rawContent := l.Content
	if len(rawContent) == 0 && l.Message != nil {
		rawContent = l.Message.Content
	}
	if calls := parseFlexContent(agentName, baseID, role, model, sessionID, l.CWD, rawContent, ts, inTok, outTok); len(calls) > 0 {
		return calls
	}

	// 5. Plain text field
	if txt := strings.TrimSpace(l.Text); txt != "" && role != "system" {
		tool := "agent_chat"
		if role == "user" {
			tool = "user_prompt"
		}
		return []event.ToolCall{{
			ID:           baseID,
			Agent:        agentName,
			Model:        model,
			SessionID:    sessionID,
			Tool:         tool,
			Kind:         "message",
			Input:        txt,
			CWD:          l.CWD,
			Timestamp:    ts,
			Status:       "ok",
			InputTokens:  inTok,
			OutputTokens: outTok,
		}}
	}

	return nil
}

func extractJSONArrayLines(path, sessionID, model, cwd string) ([][]byte, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var arr []json.RawMessage
	if err := json.Unmarshal(data, &arr); err != nil {
		return nil, nil
	}
	lines := make([][]byte, 0, len(arr))
	for _, item := range arr {
		lines = append(lines, enrichJSONLine(item, sessionID, model, cwd, ""))
	}
	return lines, nil
}
