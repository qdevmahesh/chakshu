package ui

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/store"
)

func TestNetworkAPIEndpoint(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "chakshu.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	if err := st.RecordNetworkConnections([]store.NetworkConnectionRecord{
		{
			PID:         42,
			Agent:       "claude",
			ProcessName: "claude",
			Protocol:    "TCP",
			RemoteAddr:  "160.79.104.10",
			RemotePort:  443,
			Provider:    "anthropic",
			State:       "ESTABLISHED",
			BytesSent:   2048,
			BytesRecv:   4096,
			DeltaSent:   1024,
			DeltaRecv:   2048,
			ObservedAt:  time.Now().UTC(),
		},
	}); err != nil {
		t.Fatalf("RecordNetworkConnections: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/network?agent=claude", nil)
	rec := httptest.NewRecorder()
	handleNetworkAPI(st).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d: %s", rec.Code, rec.Body.String())
	}

	var resp NetworkResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("json.Unmarshal: %v", err)
	}
	if len(resp.History) != 1 || resp.History[0].Agent != "claude" {
		t.Fatalf("unexpected history: %+v", resp.History)
	}
	if resp.Summary.TotalConnections != 1 {
		t.Fatalf("expected 1 total connection in summary, got %d", resp.Summary.TotalConnections)
	}
}
