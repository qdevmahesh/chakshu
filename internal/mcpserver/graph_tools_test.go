package mcpserver

import (
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/intel"
	"chakshu/internal/store"
)

func TestMCPGraphToolsContract(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "mcp_graph.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	now := time.Now().UTC()
	fileID := intel.MakeNodeID(intel.NodeFile, "internal/auth/middleware.go")
	decID := intel.MakeNodeID(intel.NodeDecision, "dec_jwt")
	sessID := intel.MakeNodeID(intel.NodeSession, "sess_42")
	instID := intel.MakeNodeID(intel.NodeInstruction, "AGENTS.md")

	if err := st.UpsertGraphBatch([]intel.GraphNode{
		{ID: fileID, Kind: intel.NodeFile, Name: "middleware.go", Label: "internal/auth/middleware.go", FilePath: "internal/auth/middleware.go", CreatedAt: now, UpdatedAt: now},
		{ID: decID, Kind: intel.NodeDecision, Name: "Use JWT", Label: "Use JWT", FilePath: "internal/auth/middleware.go", CreatedAt: now, UpdatedAt: now},
		{ID: sessID, Kind: intel.NodeSession, Name: "sess_42", Label: "claude-code · sess_42", Agent: "claude-code", SessionID: "sess_42", CreatedAt: now, UpdatedAt: now},
		{ID: instID, Kind: intel.NodeInstruction, Name: "AGENTS.md", Label: "AGENTS.md", FilePath: "AGENTS.md", CreatedAt: now, UpdatedAt: now},
	}, []intel.GraphEdge{
		{SourceID: decID, TargetID: fileID, Relation: intel.RelDecisionAffects, Deterministic: true, Confidence: 1.0, Source: "memory-sync", Evidence: "sess_42", CreatedAt: now, UpdatedAt: now},
		{SourceID: sessID, TargetID: fileID, Relation: intel.RelModified, Deterministic: true, Confidence: 1.0, Source: "watcher", Evidence: "call_1", CreatedAt: now, UpdatedAt: now},
	}); err != nil {
		t.Fatalf("UpsertGraphBatch: %v", err)
	}

	srv := New(st)
	defs := srv.toolDefinitions()
	if len(defs) != 13 {
		t.Fatalf("expected 13 MCP tools (4 legacy + 9 graph), got %d", len(defs))
	}

	for _, tc := range []struct {
		name string
		args map[string]any
	}{
		{"search_context", map[string]any{"query": "middleware"}},
		{"get_context_graph", map[string]any{"target": "internal/auth/middleware.go"}},
		{"get_code_dependencies", map[string]any{"target": "internal/auth/middleware.go"}},
		{"get_file_impact", map[string]any{"target": "internal/auth/middleware.go"}},
		{"get_related_decisions", map[string]any{"target": "internal/auth/middleware.go"}},
		{"get_agent_activity", map[string]any{"window_minutes": float64(30)}},
		{"get_knowledge_gaps", map[string]any{}},
		{"get_project_instructions", map[string]any{}},
		{"get_historical_sessions", map[string]any{"file_path": "internal/auth/middleware.go"}},
	} {
		res, isErr := srv.callTool(tc.name, tc.args)
		if isErr {
			t.Fatalf("tool %s returned error: %+v", tc.name, res)
		}
	}
}
