package intel

import (
	"testing"
	"time"
)

func TestBuildKnowledgeOverviewGapsAndStale(t *testing.T) {
	gw := newMemGraphStore()
	now := time.Now().UTC()
	older := now.Add(-2 * time.Hour)

	fGap := MakeNodeID(NodeFile, "internal/payments/charge.go")
	fDoc := MakeNodeID(NodeFile, "internal/auth/middleware.go")
	dec := MakeNodeID(NodeDecision, "dec_1")
	s1 := MakeNodeID(NodeSession, "s1")
	s2 := MakeNodeID(NodeSession, "s2")

	_ = gw.UpsertGraphBatch([]GraphNode{
		{ID: fGap, Kind: NodeFile, Name: "charge.go", Label: "internal/payments/charge.go", FilePath: "internal/payments/charge.go", CreatedAt: older, UpdatedAt: older},
		{ID: fDoc, Kind: NodeFile, Name: "middleware.go", Label: "internal/auth/middleware.go", FilePath: "internal/auth/middleware.go", CreatedAt: older, UpdatedAt: older},
		{ID: dec, Kind: NodeDecision, Name: "Use JWT", Label: "Use JWT", FilePath: "internal/auth/middleware.go", CreatedAt: older, UpdatedAt: older},
		{ID: s1, Kind: NodeSession, Name: "s1", SessionID: "s1", CreatedAt: now, UpdatedAt: now},
		{ID: s2, Kind: NodeSession, Name: "s2", SessionID: "s2", CreatedAt: now, UpdatedAt: now},
	}, []GraphEdge{
		{SourceID: s1, TargetID: fGap, Relation: RelModified, Deterministic: true, Confidence: 1.0, Evidence: "call_1", UpdatedAt: now},
		{SourceID: s2, TargetID: fGap, Relation: RelModified, Deterministic: true, Confidence: 1.0, Evidence: "call_2", UpdatedAt: now},
		{SourceID: dec, TargetID: fDoc, Relation: RelDecisionAffects, Deterministic: true, Confidence: 1.0, UpdatedAt: older},
		{SourceID: s1, TargetID: fDoc, Relation: RelModified, Deterministic: true, Confidence: 1.0, Evidence: "call_3", UpdatedAt: now},
	})

	ov, err := BuildKnowledgeOverview(gw)
	if err != nil {
		t.Fatalf("BuildKnowledgeOverview: %v", err)
	}
	if len(ov.KnowledgeGaps) != 1 || ov.KnowledgeGaps[0].FilePath != "internal/payments/charge.go" {
		t.Fatalf("expected 1 knowledge gap on charge.go, got %+v", ov.KnowledgeGaps)
	}
	if len(ov.ConflictingOrStale) != 1 || ov.ConflictingOrStale[0].Kind != "stale_decision" {
		t.Fatalf("expected 1 stale_decision on middleware.go, got %+v", ov.ConflictingOrStale)
	}
}
