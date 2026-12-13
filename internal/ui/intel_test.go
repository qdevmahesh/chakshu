package ui

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/intel"
	"chakshu/internal/store"
)

func TestIntelEndpoints(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "ui_intel.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	now := time.Now().UTC()
	fileID := intel.MakeNodeID(intel.NodeFile, "internal/auth/middleware.go")
	fnID := intel.MakeNodeID(intel.NodeFunction, "internal/auth/middleware.go#RequireAuth")
	if err := st.UpsertGraphBatch([]intel.GraphNode{
		{ID: fileID, Kind: intel.NodeFile, Name: "middleware.go", Label: "internal/auth/middleware.go", FilePath: "internal/auth/middleware.go", CreatedAt: now, UpdatedAt: now},
		{ID: fnID, Kind: intel.NodeFunction, Name: "RequireAuth", Label: "RequireAuth", FilePath: "internal/auth/middleware.go", StartLine: 10, EndLine: 25, CreatedAt: now, UpdatedAt: now},
	}, []intel.GraphEdge{
		{SourceID: fileID, TargetID: fnID, Relation: intel.RelDefines, Deterministic: true, Confidence: 1.0, Source: "code-indexer:go", CreatedAt: now, UpdatedAt: now},
	}); err != nil {
		t.Fatalf("UpsertGraphBatch: %v", err)
	}

	mux := http.NewServeMux()
	registerIntelRoutes(mux, st)

	for _, path := range []string{
		"/api/intel/graph?limit=50",
		"/api/intel/node?id=" + fileID,
		"/api/intel/impact?target=internal/auth/middleware.go",
		"/api/intel/knowledge",
		"/api/intel/activity?window_minutes=30",
	} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET %s returned %d: %s", path, rec.Code, rec.Body.String())
		}
		var js map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &js); err != nil {
			t.Fatalf("GET %s invalid JSON: %v", path, err)
		}
	}
}
