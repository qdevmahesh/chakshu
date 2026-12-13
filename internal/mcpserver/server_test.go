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
		`{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"search_decisions","arguments":{"query":"CGO","memory_type":"constraint"}}}`,
	}, "\n") + "\n"

	var out bytes.Buffer
	srv := New(st)
	if err := srv.ServeStdio(strings.NewReader(input), &out); err != nil {
		t.Fatalf("ServeStdio failed: %v", err)
	}

	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 6 {
		t.Fatalf("expected 6 JSON-RPC responses (notification ignored), got %d:\n%s", len(lines), out.String())
	}

	var initResp rpcResponse
	if err := json.Unmarshal([]byte(lines[0]), &initResp); err != nil || initResp.Error != nil {
		t.Fatalf("initialize failed: %v %+v", err, initResp.Error)
	}
	if !strings.Contains(lines[0], `"protocolVersion":"2025-03-26"`) {
		t.Fatalf("expected protocolVersion 2025-03-26 in initialize response, got %s", lines[0])
	}

	if !strings.Contains(lines[3], "No CGO") {
		t.Fatalf("expected get_file_context to return recorded constraint, got %s", lines[3])
	}
	if !strings.Contains(lines[4], "sess-1") {
		t.Fatalf("expected search_sessions to return sess-1, got %s", lines[4])
	}
	if !strings.Contains(lines[5], "No CGO") {
		t.Fatalf("expected search_decisions to return recorded constraint, got %s", lines[5])
	}
}

func TestMCPToolAnnotations(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "mcp-annotations.db"))
	if err != nil {
		t.Fatalf("store.Open failed: %v", err)
	}
	defer st.Close()

	var out bytes.Buffer
	srv := New(st)
	if err := srv.ServeStdio(strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`+"\n"), &out); err != nil {
		t.Fatalf("ServeStdio failed: %v", err)
	}

	var resp struct {
		Result struct {
			Tools []struct {
				Name        string         `json:"name"`
				Annotations map[string]any `json:"annotations"`
			} `json:"tools"`
		} `json:"result"`
	}
	if err := json.Unmarshal(out.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal tools/list response failed: %v", err)
	}

	expected := map[string]map[string]bool{
		"search_decisions": {
			"readOnlyHint":    true,
			"destructiveHint": false,
			"idempotentHint":  true,
			"openWorldHint":   false,
		},
		"get_file_context": {
			"readOnlyHint":    true,
			"destructiveHint": false,
			"idempotentHint":  true,
			"openWorldHint":   false,
		},
		"search_sessions": {
			"readOnlyHint":    true,
			"destructiveHint": false,
			"idempotentHint":  true,
			"openWorldHint":   false,
		},
		"record_constraint": {
			"readOnlyHint":    false,
			"destructiveHint": false,
			"idempotentHint":  true,
			"openWorldHint":   false,
		},
	}
	for _, graphTool := range []string{
		"search_context", "get_context_graph", "get_code_dependencies",
		"get_file_impact", "get_related_decisions", "get_agent_activity",
		"get_knowledge_gaps", "get_project_instructions", "get_historical_sessions",
	} {
		expected[graphTool] = map[string]bool{
			"readOnlyHint":    true,
			"destructiveHint": false,
			"idempotentHint":  true,
			"openWorldHint":   false,
		}
	}

	if len(resp.Result.Tools) != len(expected) {
		t.Fatalf("expected %d tools, got %d", len(expected), len(resp.Result.Tools))
	}

	for _, tool := range resp.Result.Tools {
		want, ok := expected[tool.Name]
		if !ok {
			t.Fatalf("unexpected tool %q", tool.Name)
		}
		for hint, wantVal := range want {
			raw, exists := tool.Annotations[hint]
			if !exists {
				t.Fatalf("tool %q missing annotation %q", tool.Name, hint)
			}
			gotVal, isBool := raw.(bool)
			if !isBool {
				t.Fatalf("tool %q annotation %q is %T, want bool", tool.Name, hint, raw)
			}
			if gotVal != wantVal {
				t.Fatalf("tool %q annotation %q = %v, want %v", tool.Name, hint, gotVal, wantVal)
			}
		}
	}
}
