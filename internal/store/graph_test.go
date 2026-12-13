package store

import (
	"fmt"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"chakshu/internal/intel"
)

func TestGraphUpsertDeduplicationAndTraversal(t *testing.T) {
	st, err := Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	now := time.Now().UTC()
	nodes := []intel.GraphNode{
		{
			ID:        intel.MakeNodeID(intel.NodeFile, "internal/auth/middleware.go"),
			Kind:      intel.NodeFile,
			Name:      "middleware.go",
			Label:     "internal/auth/middleware.go",
			FilePath:  "internal/auth/middleware.go",
			CreatedAt: now,
			UpdatedAt: now,
		},
		{
			ID:        intel.MakeNodeID(intel.NodeFunction, "internal/auth/middleware.go#RequireAuth"),
			Kind:      intel.NodeFunction,
			Name:      "RequireAuth",
			Label:     "RequireAuth",
			FilePath:  "internal/auth/middleware.go",
			StartLine: 15,
			EndLine:   42,
			CreatedAt: now,
			UpdatedAt: now,
		},
		{
			ID:        intel.MakeNodeID(intel.NodeDecision, "dec_auth_1"),
			Kind:      intel.NodeDecision,
			Name:      "Use JWT middleware",
			Label:     "Use JWT middleware",
			CreatedAt: now.Add(-time.Hour),
			UpdatedAt: now.Add(-time.Hour),
		},
	}
	edges := []intel.GraphEdge{
		{
			SourceID:      nodes[0].ID,
			TargetID:      nodes[1].ID,
			Relation:      intel.RelDefines,
			Deterministic: true,
			Confidence:    1.0,
			Source:        "code-indexer:go",
			Evidence:      "func RequireAuth at line 15",
			CreatedAt:     now,
		},
		{
			SourceID:      nodes[2].ID,
			TargetID:      nodes[0].ID,
			Relation:      intel.RelDecisionAffects,
			Deterministic: false,
			Confidence:    0.85,
			Source:        "memory-extractor",
			Evidence:      "session_123",
			CreatedAt:     now,
		},
	}

	if err := st.UpsertGraphBatch(nodes, edges); err != nil {
		t.Fatalf("UpsertGraphBatch: %v", err)
	}
	// Upsert again to verify idempotency and deduplication
	if err := st.UpsertGraphBatch(nodes, edges); err != nil {
		t.Fatalf("UpsertGraphBatch second call: %v", err)
	}

	stats, err := st.GetGraphStats()
	if err != nil {
		t.Fatalf("GetGraphStats: %v", err)
	}
	if stats.TotalNodes != 3 {
		t.Fatalf("expected 3 nodes, got %d", stats.TotalNodes)
	}
	if stats.TotalEdges != 2 {
		t.Fatalf("expected 2 edges, got %d", stats.TotalEdges)
	}
	if stats.Deterministic != 1 || stats.Inferred != 1 {
		t.Fatalf("unexpected deterministic/inferred counts: %+v", stats)
	}

	// Traverse neighborhood from file node
	sub, err := st.TraverseNeighborhood(nodes[0].ID, 2, 50, intel.GraphFilter{})
	if err != nil {
		t.Fatalf("TraverseNeighborhood: %v", err)
	}
	if len(sub.Nodes) != 3 || len(sub.Edges) != 2 {
		t.Fatalf("expected 3 nodes and 2 edges in neighborhood, got %d nodes, %d edges", len(sub.Nodes), len(sub.Edges))
	}

	// Filter deterministic only
	detSub, err := st.TraverseNeighborhood(nodes[0].ID, 2, 50, intel.GraphFilter{DeterministicOnly: true})
	if err != nil {
		t.Fatalf("TraverseNeighborhood deterministic: %v", err)
	}
	if len(detSub.Edges) != 1 || detSub.Edges[0].Relation != intel.RelDefines {
		t.Fatalf("expected 1 deterministic DEFINES edge, got %+v", detSub.Edges)
	}

	// Temporal query
	since := now.Add(-10 * time.Minute)
	recent, err := st.QueryGraphNodes(intel.GraphFilter{Since: &since})
	if err != nil {
		t.Fatalf("QueryGraphNodes temporal: %v", err)
	}
	if len(recent) != 2 {
		t.Fatalf("expected 2 recent nodes, got %d", len(recent))
	}
}

func TestGraphReplaceFileAndConcurrency(t *testing.T) {
	st, err := Open(filepath.Join(t.TempDir(), "conc.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	fp := "pkg/foo.go"
	fileID := intel.MakeNodeID(intel.NodeFile, fp)
	fn1 := intel.MakeNodeID(intel.NodeFunction, fp+"#Foo")
	if err := st.ReplaceFileGraph(fp, IndexFileState{FilePath: fp, SHA256: "abc", Language: "go"}, []intel.GraphNode{
		{ID: fileID, Kind: intel.NodeFile, Name: "foo.go", FilePath: fp},
		{ID: fn1, Kind: intel.NodeFunction, Name: "Foo", FilePath: fp, StartLine: 5, EndLine: 10},
	}, []intel.GraphEdge{
		{SourceID: fileID, TargetID: fn1, Relation: intel.RelDefines, Deterministic: true, Confidence: 1.0},
	}); err != nil {
		t.Fatalf("ReplaceFileGraph: %v", err)
	}

	// Replace with renamed function Bar; Foo should be pruned
	fn2 := intel.MakeNodeID(intel.NodeFunction, fp+"#Bar")
	if err := st.ReplaceFileGraph(fp, IndexFileState{FilePath: fp, SHA256: "def", Language: "go"}, []intel.GraphNode{
		{ID: fileID, Kind: intel.NodeFile, Name: "foo.go", FilePath: fp},
		{ID: fn2, Kind: intel.NodeFunction, Name: "Bar", FilePath: fp, StartLine: 5, EndLine: 12},
	}, []intel.GraphEdge{
		{SourceID: fileID, TargetID: fn2, Relation: intel.RelDefines, Deterministic: true, Confidence: 1.0},
	}); err != nil {
		t.Fatalf("ReplaceFileGraph 2: %v", err)
	}

	oldNode, err := st.GetGraphNode(fn1)
	if err != nil || oldNode != nil {
		t.Fatalf("expected Foo to be pruned, got %+v, err=%v", oldNode, err)
	}

	// Concurrent ingestion
	var wg sync.WaitGroup
	for g := 0; g < 8; g++ {
		wg.Add(1)
		go func(worker int) {
			defer wg.Done()
			id := intel.MakeNodeID(intel.NodeToolCall, fmt.Sprintf("call_%d", worker))
			if err := st.UpsertGraphBatch([]intel.GraphNode{
				{ID: id, Kind: intel.NodeToolCall, Name: "Read", Agent: "claude-code"},
			}, []intel.GraphEdge{
				{SourceID: id, TargetID: fileID, Relation: intel.RelRead, Deterministic: true, Confidence: 1.0},
			}); err != nil {
				t.Errorf("concurrent upsert %d: %v", worker, err)
			}
		}(g)
	}
	wg.Wait()
}

func BenchmarkGraphTraversal(b *testing.B) {
	st, err := Open(filepath.Join(b.TempDir(), "bench.db"))
	if err != nil {
		b.Fatalf("Open: %v", err)
	}
	defer st.Close()

	var nodes []intel.GraphNode
	var edges []intel.GraphEdge
	rootID := intel.MakeNodeID(intel.NodeFile, "root.go")
	nodes = append(nodes, intel.GraphNode{ID: rootID, Kind: intel.NodeFile, Name: "root.go", FilePath: "root.go"})
	for i := 0; i < 300; i++ {
		id := intel.MakeNodeID(intel.NodeFunction, fmt.Sprintf("root.go#Fn%d", i))
		nodes = append(nodes, intel.GraphNode{ID: id, Kind: intel.NodeFunction, Name: fmt.Sprintf("Fn%d", i), FilePath: "root.go"})
		edges = append(edges, intel.GraphEdge{SourceID: rootID, TargetID: id, Relation: intel.RelDefines, Deterministic: true, Confidence: 1.0})
	}
	if err := st.UpsertGraphBatch(nodes, edges); err != nil {
		b.Fatalf("seed: %v", err)
	}

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := st.TraverseNeighborhood(rootID, 2, 100, intel.GraphFilter{}); err != nil {
			b.Fatal(err)
		}
	}
}
