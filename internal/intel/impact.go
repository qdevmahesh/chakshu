package intel

import (
	"path/filepath"
	"strings"
)

// ImpactPath explains why a downstream entity is affected by a change.
type ImpactPath struct {
	TargetID   string   `json:"target_id"`
	TargetKind NodeKind `json:"target_kind"`
	Label      string   `json:"label"`
	FilePath   string   `json:"file_path,omitempty"`
	Distance   int      `json:"distance"`
	Path       []string `json:"path"`
	Reason     string   `json:"reason"`
}

// ImpactReport summarizes structural, test, decision, and session impact for a target entity.
type ImpactReport struct {
	Target             GraphNode    `json:"target"`
	DirectDependents   []ImpactPath `json:"direct_dependents"`
	TransitiveDeps     []ImpactPath `json:"transitive_dependents"`
	RelatedTests       []GraphNode  `json:"related_tests"`
	RelatedDecisions   []GraphNode  `json:"related_decisions"`
	RelatedConstraints []GraphNode  `json:"related_constraints"`
	ModifyingSessions  []GraphNode  `json:"modifying_sessions"`
	CircularDeps       [][]string   `json:"circular_dependencies,omitempty"`
}

// AnalyzeImpact computes direct/transitive dependents, related tests, decisions, constraints,
// and previous modifying sessions for a file path or node ID.
func AnalyzeImpact(gr GraphReader, target string, maxDepth int) (*ImpactReport, error) {
	if maxDepth <= 0 || maxDepth > 4 {
		maxDepth = 3
	}
	node, err := resolveTargetNode(gr, target)
	if err != nil {
		return nil, err
	}
	if node == nil {
		return &ImpactReport{
			Target: GraphNode{ID: target, Kind: NodeFile, Label: target, FilePath: target},
		}, nil
	}

	report := &ImpactReport{
		Target:             *node,
		DirectDependents:   []ImpactPath{},
		TransitiveDeps:     []ImpactPath{},
		RelatedTests:       []GraphNode{},
		RelatedDecisions:   []GraphNode{},
		RelatedConstraints: []GraphNode{},
		ModifyingSessions:  []GraphNode{},
	}

	sub, err := gr.TraverseNeighborhood(node.ID, maxDepth, 250, GraphFilter{})
	if err != nil {
		return nil, err
	}

	nodeByID := make(map[string]GraphNode, len(sub.Nodes))
	for _, n := range sub.Nodes {
		nodeByID[n.ID] = n
	}

	// Build reverse adjacency for dependency impact (who imports/calls/depends on target)
	revAdj := make(map[string][]GraphEdge)
	for _, e := range sub.Edges {
		switch e.Relation {
		case RelImports, RelCalls, RelReferences, RelDependsOn, RelImplements:
			revAdj[e.TargetID] = append(revAdj[e.TargetID], e)
		}
		// Knowledge & agent links attached directly to target
		if e.TargetID == node.ID || e.SourceID == node.ID {
			otherID := e.SourceID
			if otherID == node.ID {
				otherID = e.TargetID
			}
			if other, ok := nodeByID[otherID]; ok {
				switch other.Kind {
				case NodeDecision:
					report.RelatedDecisions = appendUniqueNode(report.RelatedDecisions, other)
				case NodeConstraint:
					report.RelatedConstraints = appendUniqueNode(report.RelatedConstraints, other)
				case NodeSession:
					if e.Relation == RelModified || e.Relation == RelAccessed {
						report.ModifyingSessions = appendUniqueNode(report.ModifyingSessions, other)
					}
				case NodeTest:
					report.RelatedTests = appendUniqueNode(report.RelatedTests, other)
				}
			}
		}
	}

	// Also match sibling/package test files by path convention
	if node.FilePath != "" {
		dir := filepath.ToSlash(filepath.Dir(node.FilePath))
		testNodes, _ := gr.QueryGraphNodes(GraphFilter{
			NodeKinds: []NodeKind{NodeFile, NodeTest},
			Query:     dir,
			Limit:     50,
		})
		for _, tn := range testNodes {
			if strings.HasSuffix(tn.FilePath, "_test.go") ||
				strings.Contains(tn.FilePath, ".test.") ||
				strings.Contains(tn.FilePath, ".spec.") ||
				tn.Kind == NodeTest {
				report.RelatedTests = appendUniqueNode(report.RelatedTests, tn)
			}
		}
	}

	// BFS along reverse dependency edges
	type queueItem struct {
		id   string
		dist int
		path []string
		why  string
	}
	visited := map[string]bool{node.ID: true}
	queue := []queueItem{{id: node.ID, dist: 0, path: []string{node.Label}}}

	// Seed with package node if target is a file so package-level imports are caught
	for _, e := range sub.Edges {
		if e.TargetID == node.ID && e.Relation == RelContains {
			if pkgNode, ok := nodeByID[e.SourceID]; ok && pkgNode.Kind == NodePackage {
				visited[pkgNode.ID] = true
				queue = append(queue, queueItem{
					id:   pkgNode.ID,
					dist: 0,
					path: []string{node.Label, pkgNode.Label},
					why:  "contained in package " + pkgNode.Name,
				})
			}
		}
	}

	for len(queue) > 0 {
		cur := queue[0]
		queue = queue[1:]
		if cur.dist >= maxDepth {
			continue
		}
		for _, e := range revAdj[cur.id] {
			depID := e.SourceID
			if visited[depID] {
				continue
			}
			visited[depID] = true
			depNode, ok := nodeByID[depID]
			if !ok {
				continue
			}
			nextDist := cur.dist + 1
			nextPath := append(append([]string{}, cur.path...), depNode.Label)
			why := string(e.Relation)
			if e.Evidence != "" {
				why += " (" + e.Evidence + ")"
			}
			ip := ImpactPath{
				TargetID:   depNode.ID,
				TargetKind: depNode.Kind,
				Label:      depNode.Label,
				FilePath:   depNode.FilePath,
				Distance:   nextDist,
				Path:       nextPath,
				Reason:     why,
			}
			if nextDist == 1 {
				report.DirectDependents = append(report.DirectDependents, ip)
			} else {
				report.TransitiveDeps = append(report.TransitiveDeps, ip)
			}
			queue = append(queue, queueItem{id: depID, dist: nextDist, path: nextPath, why: why})
		}
	}

	report.CircularDeps = DetectCircularDependencies(sub.Edges)
	return report, nil
}

// DetectCircularDependencies finds cycles across IMPORTS / DEPENDS_ON edges.
func DetectCircularDependencies(edges []GraphEdge) [][]string {
	adj := make(map[string][]string)
	for _, e := range edges {
		if e.Relation == RelImports || e.Relation == RelDependsOn {
			adj[e.SourceID] = append(adj[e.SourceID], e.TargetID)
		}
	}
	const (
		unvisited = 0
		visiting  = 1
		done      = 2
	)
	state := make(map[string]int)
	var stack []string
	var cycles [][]string

	var dfs func(u string)
	dfs = func(u string) {
		state[u] = visiting
		stack = append(stack, u)
		for _, v := range adj[u] {
			if state[v] == visiting {
				for i := len(stack) - 1; i >= 0; i-- {
					if stack[i] == v {
						cycle := append([]string{}, stack[i:]...)
						cycle = append(cycle, v)
						cycles = append(cycles, cycle)
						break
					}
				}
			} else if state[v] == unvisited && len(cycles) < 10 {
				dfs(v)
			}
		}
		stack = stack[:len(stack)-1]
		state[u] = done
	}

	for u := range adj {
		if state[u] == unvisited && len(cycles) < 10 {
			dfs(u)
		}
	}
	return cycles
}

func resolveTargetNode(gr GraphReader, target string) (*GraphNode, error) {
	if n, err := gr.GetGraphNode(target); err != nil {
		return nil, err
	} else if n != nil {
		return n, nil
	}
	clean := filepath.ToSlash(strings.TrimSpace(target))
	if n, err := gr.GetGraphNode(MakeNodeID(NodeFile, clean)); err != nil {
		return nil, err
	} else if n != nil {
		return n, nil
	}
	matches, err := gr.QueryGraphNodes(GraphFilter{Query: clean, Limit: 5})
	if err != nil || len(matches) == 0 {
		return nil, err
	}
	return &matches[0], nil
}

func appendUniqueNode(list []GraphNode, n GraphNode) []GraphNode {
	for _, existing := range list {
		if existing.ID == n.ID {
			return list
		}
	}
	return append(list, n)
}
