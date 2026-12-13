package intel

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type memGraphStore struct {
	nodes  map[string]GraphNode
	edges  map[string]GraphEdge
	states map[string]FileIndexState
}

func newMemGraphStore() *memGraphStore {
	return &memGraphStore{
		nodes:  make(map[string]GraphNode),
		edges:  make(map[string]GraphEdge),
		states: make(map[string]FileIndexState),
	}
}

func (m *memGraphStore) UpsertGraphBatch(nodes []GraphNode, edges []GraphEdge) error {
	for _, n := range nodes {
		m.nodes[n.ID] = n
	}
	for _, e := range edges {
		if e.ID == "" {
			e.ID = MakeEdgeID(e.SourceID, e.Relation, e.TargetID)
		}
		m.edges[e.ID] = e
	}
	return nil
}

func (m *memGraphStore) ReplaceIntelFileGraph(filePath string, state FileIndexState, nodes []GraphNode, edges []GraphEdge) error {
	for id, n := range m.nodes {
		if n.FilePath == filePath && n.Kind != NodeFile {
			delete(m.nodes, id)
		}
	}
	m.states[filePath] = state
	return m.UpsertGraphBatch(nodes, edges)
}

func (m *memGraphStore) DeleteFileCodeGraph(filePath string) error {
	for id, n := range m.nodes {
		if n.FilePath == filePath {
			delete(m.nodes, id)
		}
	}
	delete(m.states, filePath)
	return nil
}

func (m *memGraphStore) GetIntelIndexStates() (map[string]FileIndexState, error) {
	out := make(map[string]FileIndexState, len(m.states))
	for k, v := range m.states {
		out[k] = v
	}
	return out, nil
}

func (m *memGraphStore) GetGraphNode(id string) (*GraphNode, error) {
	n, ok := m.nodes[id]
	if !ok {
		return nil, nil
	}
	return &n, nil
}

func (m *memGraphStore) QueryGraphNodes(f GraphFilter) ([]GraphNode, error) {
	var out []GraphNode
	for _, n := range m.nodes {
		if f.Query != "" && !strings.Contains(strings.ToLower(n.Label+n.FilePath+n.Name), strings.ToLower(f.Query)) {
			continue
		}
		if len(f.NodeKinds) > 0 {
			ok := false
			for _, k := range f.NodeKinds {
				if n.Kind == k {
					ok = true
					break
				}
			}
			if !ok {
				continue
			}
		}
		out = append(out, n)
	}
	return out, nil
}

func (m *memGraphStore) QueryGraphEdgesBetween(nodeIDs []string, rels []EdgeRelation, deterministicOnly bool) ([]GraphEdge, error) {
	set := make(map[string]bool, len(nodeIDs))
	for _, id := range nodeIDs {
		set[id] = true
	}
	var out []GraphEdge
	for _, e := range m.edges {
		if set[e.SourceID] && set[e.TargetID] {
			if deterministicOnly && !e.Deterministic {
				continue
			}
			out = append(out, e)
		}
	}
	return out, nil
}

func (m *memGraphStore) TraverseNeighborhood(rootID string, maxDepth, maxNodes int, f GraphFilter) (*SubGraph, error) {
	root, ok := m.nodes[rootID]
	if !ok {
		return &SubGraph{RootID: rootID}, nil
	}
	visited := map[string]bool{rootID: true}
	nodes := []GraphNode{root}
	var edges []GraphEdge
	frontier := []string{rootID}
	for d := 0; d < maxDepth && len(frontier) > 0; d++ {
		var next []string
		for _, fid := range frontier {
			for _, e := range m.edges {
				if e.SourceID == fid || e.TargetID == fid {
					edges = append(edges, e)
					other := e.TargetID
					if other == fid {
						other = e.SourceID
					}
					if !visited[other] && len(nodes) < maxNodes {
						visited[other] = true
						if on, exists := m.nodes[other]; exists {
							nodes = append(nodes, on)
							next = append(next, other)
						}
					}
				}
			}
		}
		frontier = next
	}
	return &SubGraph{RootID: rootID, Nodes: nodes, Edges: edges}, nil
}

func (m *memGraphStore) GetEdgesForNode(nodeID string, rels []EdgeRelation, limit int) ([]GraphEdge, error) {
	var out []GraphEdge
	for _, e := range m.edges {
		if e.SourceID == nodeID || e.TargetID == nodeID {
			out = append(out, e)
		}
	}
	return out, nil
}

func (m *memGraphStore) GetGraphStats() (*GraphStats, error) {
	return &GraphStats{TotalNodes: len(m.nodes), TotalEdges: len(m.edges)}, nil
}

func TestIndexWorkspaceIncrementalAndImpact(t *testing.T) {
	ws := t.TempDir()
	authDir := filepath.Join(ws, "internal", "auth")
	apiDir := filepath.Join(ws, "internal", "api")
	if err := os.MkdirAll(authDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(apiDir, 0o755); err != nil {
		t.Fatal(err)
	}

	_ = os.WriteFile(filepath.Join(ws, ".env"), []byte("SECRET=123"), 0o600)
	_ = os.WriteFile(filepath.Join(authDir, "middleware.go"), []byte(`package auth
import "fmt"
type Guard struct{}
func RequireAuth() { fmt.Println("ok") }
`), 0o644)
	_ = os.WriteFile(filepath.Join(authDir, "middleware_test.go"), []byte(`package auth
import "testing"
func TestRequireAuth(t *testing.T) { RequireAuth() }
`), 0o644)
	_ = os.WriteFile(filepath.Join(apiDir, "handler.go"), []byte(`package api
import "internal/auth"
func Handle() { auth.RequireAuth() }
`), 0o644)
	_ = os.WriteFile(filepath.Join(ws, "app.ts"), []byte(`import { foo } from './util';
export function renderApp() { return foo(); }
export interface AppProps { id: string }
`), 0o644)

	gw := newMemGraphStore()
	cfg := DefaultIndexConfig(ws)

	sum1, err := IndexWorkspace(gw, cfg)
	if err != nil {
		t.Fatalf("IndexWorkspace 1: %v", err)
	}
	if sum1.IndexedFiles != 4 {
		t.Fatalf("expected 4 indexed files (.env excluded), got %+v", sum1)
	}

	// Second run should skip all unchanged files
	sum2, err := IndexWorkspace(gw, cfg)
	if err != nil {
		t.Fatalf("IndexWorkspace 2: %v", err)
	}
	if sum2.SkippedFiles != 4 || sum2.IndexedFiles != 0 {
		t.Fatalf("expected 4 skipped files on second run, got %+v", sum2)
	}

	// Delete app.ts and re-index
	_ = os.Remove(filepath.Join(ws, "app.ts"))
	sum3, err := IndexWorkspace(gw, cfg)
	if err != nil {
		t.Fatalf("IndexWorkspace 3: %v", err)
	}
	if sum3.DeletedFiles != 1 {
		t.Fatalf("expected 1 deleted file, got %+v", sum3)
	}

	// Impact analysis on internal/auth/middleware.go
	report, err := AnalyzeImpact(gw, "internal/auth/middleware.go", 3)
	if err != nil {
		t.Fatalf("AnalyzeImpact: %v", err)
	}
	if len(report.RelatedTests) == 0 {
		t.Fatalf("expected related test files for middleware.go")
	}
	if len(report.DirectDependents) == 0 {
		t.Fatalf("expected direct dependents (api/handler.go importing internal/auth), got none")
	}
}

func TestDetectCircularDependencies(t *testing.T) {
	edges := []GraphEdge{
		{SourceID: "a", TargetID: "b", Relation: RelImports},
		{SourceID: "b", TargetID: "a", Relation: RelImports},
	}
	cycles := DetectCircularDependencies(edges)
	if len(cycles) == 0 {
		t.Fatal("expected circular dependency to be detected")
	}
}

func BenchmarkIncrementalIndexing(b *testing.B) {
	ws := b.TempDir()
	for i := 0; i < 20; i++ {
		_ = os.WriteFile(filepath.Join(ws, strings.ReplaceAll("file_X.go", "X", string(rune('a'+i)))), []byte("package main\nfunc Fn() {}\n"), 0o644)
	}
	gw := newMemGraphStore()
	cfg := DefaultIndexConfig(ws)
	_, _ = IndexWorkspace(gw, cfg)

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := IndexWorkspace(gw, cfg); err != nil {
			b.Fatal(err)
		}
	}
}

var _ = time.Now
