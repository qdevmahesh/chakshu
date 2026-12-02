package ui

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/store"
)

func TestSearchEndpoint(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "ui-search.db"))
	if err != nil {
		t.Fatalf("store.Open failed: %v", err)
	}
	defer st.Close()

	now := time.Now().UTC()
	if err := st.Commit("session.jsonl", []event.ToolCall{
		{
			ID:        "s1",
			Agent:     "claude-code",
			Model:     "claude-3-5-sonnet",
			SessionID: "sess-ui-1",
			Tool:      "Bash",
			Kind:      "command",
			Input:     "curl -H 'Authorization: Bearer sk-secret-token-12345' https://api.example.com",
			Output:    "200 OK redis_pool_ok",
			Timestamp: now,
			Status:    "ok",
		},
	}, 50); err != nil {
		t.Fatalf("Commit failed: %v", err)
	}

	handler := Handler(st)

	req := httptest.NewRequest(http.MethodGet, "/api/search?q=redis_pool_ok", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var resp UISearchResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if resp.Total != 1 || len(resp.Results) != 1 {
		t.Fatalf("expected 1 search result, got total=%d len=%d", resp.Total, len(resp.Results))
	}
	if resp.Results[0].Call.ID != "s1" {
		t.Fatalf("expected s1, got %s", resp.Results[0].Call.ID)
	}
}
