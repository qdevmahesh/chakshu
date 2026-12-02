package mcpserver

import (
	"bytes"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/store"
)

func TestMCPMemoryServerRoundTrip(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "mcp-mem.db"))
	if err != nil {
		t.Fatalf("store.Open failed: %v", err)
	}
	defer st.Close()

	_ = st.Commit("t.jsonl", []event.ToolCall{
		{
			ID:        "c1",
			Agent:     "claude-code",
			SessionID: "sess-1",
			Tool:      "Edit",
			Kind:      "file",
			Input:     "internal/store/store.go pool=16",
			Timestamp: time.Now().UTC(),
			Status:    "ok",
		},
	}, 10)

	input := strings.Join([]string{
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"record_constraint","arguments":{"title":"No CGO","content":"Always use modernc.org/sqlite","file_path":"internal/store/store.go"}}}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_file_context","arguments":{"file_path":"internal/store/store.go"}}}`,
		`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"search_sessions","arguments":{"query":"pool=16"}}}`,
	}, "\n") + "\n"

	var out bytes.Buffer
	srv := New(st)
	if err := srv.ServeStdio(strings.NewReader(input), &out); err != nil {
		t.Fatalf("ServeStdio failed: %v", err)
	}

	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 5 {
		t.Fatalf("expected 5 JSON-RPC responses (notification ignored), got %d:\n%s", len(lines), out.String())
	}

	var initResp rpcResponse
	if err := json.Unmarshal([]byte(lines[0]), &initResp); err != nil || initResp.Error != nil {
		t.Fatalf("initialize failed: %v %+v", err, initResp.Error)
	}

	if !strings.Contains(lines[3], "No CGO") {
		t.Fatalf("expected get_file_context to return recorded constraint, got %s", lines[3])
	}
	if !strings.Contains(lines[4], "sess-1") {
		t.Fatalf("expected search_sessions to return sess-1, got %s", lines[4])
	}
}
