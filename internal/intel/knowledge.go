package intel

import (
	"fmt"
	"sort"
	"strings"
)

// KnowledgeGap identifies an area with significant agent activity but lacking linked decisions or instructions.
type KnowledgeGap struct {
	TargetID      string   `json:"target_id"`
	FilePath      string   `json:"file_path"`
	ActivityCount int      `json:"activity_count"`
	ErrorCount    int      `json:"error_count"`
	SessionCount  int      `json:"session_count"`
	Evidence      []string `json:"evidence"`
	Reason        string   `json:"reason"`
}

// DecisionConflict flags multiple active decisions/constraints on the same target or superseded/stale states.
type DecisionConflict struct {
	Kind        string      `json:"kind"` // conflicting_decisions | stale_decision
	Target      string      `json:"target"`
	Decisions   []GraphNode `json:"decisions"`
	Explanation string      `json:"explanation"`
}

// KnowledgeOverview aggregates project instructions, decisions, constraints, skills, coverage, gaps, and conflicts.
type KnowledgeOverview struct {
	Instructions       []GraphNode        `json:"instructions"`
	Decisions          []GraphNode        `json:"decisions"`
	Constraints        []GraphNode        `json:"constraints"`
	Memories           []GraphNode        `json:"memories"`
	Skills             []GraphNode        `json:"skills"`
	TotalFiles         int                `json:"total_files"`
	DocumentedFiles    int                `json:"documented_files"`
	CoveragePercent    float64            `json:"coverage_percent"`
	KnowledgeGaps      []KnowledgeGap     `json:"knowledge_gaps"`
	ConflictingOrStale []DecisionConflict `json:"conflicts"`
}

// BuildKnowledgeOverview analyzes the unified context graph to surface project knowledge,
// coverage, evidenced knowledge gaps, and stale or conflicting decisions.
func BuildKnowledgeOverview(gr GraphReader) (*KnowledgeOverview, error) {
	instructions, err := gr.QueryGraphNodes(GraphFilter{NodeKinds: []NodeKind{NodeInstruction}, Limit: 200})
	if err != nil {
		return nil, err
	}
	decisions, err := gr.QueryGraphNodes(GraphFilter{NodeKinds: []NodeKind{NodeDecision}, Limit: 200})
	if err != nil {
		return nil, err
	}
	constraints, err := gr.QueryGraphNodes(GraphFilter{NodeKinds: []NodeKind{NodeConstraint}, Limit: 200})
	if err != nil {
		return nil, err
	}
	memories, err := gr.QueryGraphNodes(GraphFilter{NodeKinds: []NodeKind{NodeMemory}, Limit: 200})
	if err != nil {
		return nil, err
	}
	skills, err := gr.QueryGraphNodes(GraphFilter{NodeKinds: []NodeKind{NodeSkill}, Limit: 200})
	if err != nil {
		return nil, err
	}
	files, err := gr.QueryGraphNodes(GraphFilter{NodeKinds: []NodeKind{NodeFile}, Limit: 500})
	if err != nil {
		return nil, err
	}

	ov := &KnowledgeOverview{
		Instructions:       nonNilNodes(instructions),
		Decisions:          nonNilNodes(decisions),
		Constraints:        nonNilNodes(constraints),
		Memories:           nonNilNodes(memories),
		Skills:             nonNilNodes(skills),
		TotalFiles:         len(files),
		KnowledgeGaps:      []KnowledgeGap{},
		ConflictingOrStale: []DecisionConflict{},
	}

	// Group decisions & constraints by target file_path for conflict & staleness checks
	decByFile := make(map[string][]GraphNode)
	for _, d := range decisions {
		if d.FilePath != "" {
			decByFile[d.FilePath] = append(decByFile[d.FilePath], d)
		}
	}
	for _, c := range constraints {
		if c.FilePath != "" {
			decByFile[c.FilePath] = append(decByFile[c.FilePath], c)
		}
	}

	documented := 0
	for _, f := range files {
		edges, err := gr.GetEdgesForNode(f.ID, nil, 200)
		if err != nil {
			continue
		}
		hasKnowledge := len(decByFile[f.FilePath]) > 0
		modCount := 0
		errCount := 0
		sessSet := make(map[string]bool)
		var evidence []string
		latestMod := f.UpdatedAt

		for _, e := range edges {
			switch e.Relation {
			case RelDecisionAffects, RelConstraintApplies, RelMemorySupports:
				hasKnowledge = true
			case RelModified:
				modCount++
				if e.UpdatedAt.After(latestMod) {
					latestMod = e.UpdatedAt
				}
				if strings.HasPrefix(e.SourceID, "session:") {
					sessSet[e.SourceID] = true
				}
				if e.Evidence != "" && len(evidence) < 5 {
					evidence = append(evidence, "modified via "+e.Evidence)
				}
			case RelAccessed, RelRead:
				if strings.HasPrefix(e.SourceID, "session:") {
					sessSet[e.SourceID] = true
				}
			}
		}

		if hasKnowledge {
			documented++
		} else if modCount >= 2 || len(sessSet) >= 2 {
			// Evidence-backed gap: significant agent activity without any linked decision, constraint, or memory.
			ov.KnowledgeGaps = append(ov.KnowledgeGaps, KnowledgeGap{
				TargetID:      f.ID,
				FilePath:      f.FilePath,
				ActivityCount: modCount,
				ErrorCount:    errCount,
				SessionCount:  len(sessSet),
				Evidence:      evidence,
				Reason:        fmt.Sprintf("%d modifications across %d agent sessions with no linked architectural decision or constraint", modCount, len(sessSet)),
			})
		}

		// Check stale or conflicting decisions on this file
		if linked := decByFile[f.FilePath]; len(linked) > 0 {
			if len(linked) > 1 {
				ov.ConflictingOrStale = append(ov.ConflictingOrStale, DecisionConflict{
					Kind:        "conflicting_decisions",
					Target:      f.FilePath,
					Decisions:   linked,
					Explanation: fmt.Sprintf("%d active decisions/constraints target %s; review for consistency", len(linked), f.FilePath),
				})
			}
			for _, d := range linked {
				if modCount > 0 && latestMod.After(d.UpdatedAt) {
					ov.ConflictingOrStale = append(ov.ConflictingOrStale, DecisionConflict{
						Kind:        "stale_decision",
						Target:      f.FilePath,
						Decisions:   []GraphNode{d},
						Explanation: fmt.Sprintf("File %s was modified after decision %q was recorded", f.FilePath, d.Label),
					})
				}
			}
		}
	}

	ov.DocumentedFiles = documented
	if ov.TotalFiles > 0 {
		ov.CoveragePercent = float64(documented) * 100.0 / float64(ov.TotalFiles)
	}

	sort.Slice(ov.KnowledgeGaps, func(i, j int) bool {
		return ov.KnowledgeGaps[i].ActivityCount > ov.KnowledgeGaps[j].ActivityCount
	})
	return ov, nil
}

func nonNilNodes(in []GraphNode) []GraphNode {
	if in == nil {
		return []GraphNode{}
	}
	return in
}
