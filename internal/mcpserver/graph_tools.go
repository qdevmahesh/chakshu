package mcpserver

import (
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/formatter"
	"chakshu/internal/intel"
	"chakshu/internal/store"
)

type contextResultItem struct {
	EntityID   string  `json:"entity_id"`
	EntityType string  `json:"entity_type"`
	Label      string  `json:"label"`
	Relation   string  `json:"relation,omitempty"`
	Evidence   string  `json:"evidence,omitempty"`
	Source     string  `json:"source"`
	Timestamp  string  `json:"timestamp"`
	Confidence float64 `json:"confidence"`
}

func (s *Server) callGraphTool(name string, args map[string]any) (any, bool) {
	switch name {
	case "search_context":
		q := strings.TrimSpace(strArg(args, "query"))
		if q == "" {
			return map[string]string{"error": "query is required"}, true
		}
		limit := intArg(args, "limit", 20)
		nodes, err := s.store.QueryGraphNodes(intel.GraphFilter{
			Query:     q,
			NodeKinds: strSliceArg(args, "node_kinds"),
			Limit:     limit,
		})
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		var items []contextResultItem
		for _, n := range nodes {
			items = append(items, contextResultItem{
				EntityID:   n.ID,
				EntityType: string(n.Kind),
				Label:      formatter.RedactSecrets(n.Label),
				Evidence:   n.FilePath,
				Source:     "context_graph",
				Timestamp:  n.UpdatedAt.UTC().Format(time.RFC3339),
				Confidence: 1.0,
			})
		}
		// Hybrid FTS5 hits
		ftsHits, _, _ := s.store.SearchCalls(store.SearchOptions{Query: q, Limit: limit / 2})
		for _, h := range ftsHits {
			items = append(items, contextResultItem{
				EntityID:   intel.MakeNodeID(intel.NodeToolCall, h.Call.ID),
				EntityType: string(intel.NodeToolCall),
				Label:      h.Call.Agent + " · " + h.Call.Tool,
				Relation:   string(intel.RelExecuted),
				Evidence:   formatter.RedactSecrets(h.Snippet),
				Source:     "fts5:" + h.Call.SessionID,
				Timestamp:  h.Call.Timestamp.UTC().Format(time.RFC3339),
				Confidence: 0.9,
			})
		}
		return map[string]any{"query": q, "count": len(items), "results": items}, false

	case "get_context_graph":
		target := strings.TrimSpace(strArg(args, "target"))
		if target == "" {
			return map[string]string{"error": "target is required"}, true
		}
		rootID := s.resolveGraphNodeID(target)
		maxDepth := intArg(args, "max_depth", 2)
		maxNodes := intArg(args, "max_nodes", 60)
		detOnly, _ := args["deterministic_only"].(bool)
		sub, err := s.store.TraverseNeighborhood(rootID, maxDepth, maxNodes, intel.GraphFilter{DeterministicOnly: detOnly})
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		return sub, false

	case "get_code_dependencies":
		target := strings.TrimSpace(strArg(args, "target"))
		if target == "" {
			return map[string]string{"error": "target is required"}, true
		}
		rootID := s.resolveGraphNodeID(target)
		edges, err := s.store.GetEdgesForNode(rootID, []intel.EdgeRelation{
			intel.RelImports, intel.RelCalls, intel.RelDependsOn, intel.RelDefines, intel.RelImplements,
		}, 200)
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		var deps []contextResultItem
		for _, e := range edges {
			otherID := e.TargetID
			if otherID == rootID {
				otherID = e.SourceID
			}
			deps = append(deps, contextResultItem{
				EntityID:   otherID,
				EntityType: "code_entity",
				Label:      otherID,
				Relation:   string(e.Relation),
				Evidence:   e.Evidence,
				Source:     e.Source,
				Timestamp:  e.UpdatedAt.UTC().Format(time.RFC3339),
				Confidence: e.Confidence,
			})
		}
		cycles := intel.DetectCircularDependencies(edges)
		return map[string]any{
			"entity_id":             rootID,
			"dependencies":          deps,
			"circular_dependencies": cycles,
		}, false

	case "get_file_impact":
		target := strings.TrimSpace(strArg(args, "target"))
		if target == "" {
			return map[string]string{"error": "target is required"}, true
		}
		maxDepth := intArg(args, "max_depth", 3)
		rep, err := intel.AnalyzeImpact(s.store, target, maxDepth)
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		return rep, false

	case "get_related_decisions":
		target := strings.TrimSpace(strArg(args, "target"))
		if target == "" {
			return map[string]string{"error": "target is required"}, true
		}
		rootID := s.resolveGraphNodeID(target)
		edges, err := s.store.GetEdgesForNode(rootID, []intel.EdgeRelation{
			intel.RelDecisionAffects, intel.RelConstraintApplies, intel.RelMemorySupports,
		}, 50)
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		var items []contextResultItem
		for _, e := range edges {
			otherID := e.SourceID
			if otherID == rootID {
				otherID = e.TargetID
			}
			n, _ := s.store.GetGraphNode(otherID)
			label := otherID
			kind := string(intel.NodeDecision)
			if n != nil {
				label = formatter.RedactSecrets(n.Label)
				kind = string(n.Kind)
			}
			items = append(items, contextResultItem{
				EntityID:   otherID,
				EntityType: kind,
				Label:      label,
				Relation:   string(e.Relation),
				Evidence:   e.Evidence,
				Source:     e.Source,
				Timestamp:  e.UpdatedAt.UTC().Format(time.RFC3339),
				Confidence: e.Confidence,
			})
		}
		return map[string]any{"target": target, "entity_id": rootID, "decisions": items}, false

	case "get_agent_activity":
		winMin := intArg(args, "window_minutes", 15)
		rep, err := intel.AnalyzeAgentActivity(s.store, time.Duration(winMin)*time.Minute)
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		return rep, false

	case "get_knowledge_gaps":
		ov, err := intel.BuildKnowledgeOverview(s.store)
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		return map[string]any{
			"coverage_percent": ov.CoveragePercent,
			"documented_files": ov.DocumentedFiles,
			"total_files":      ov.TotalFiles,
			"knowledge_gaps":   ov.KnowledgeGaps,
			"conflicts":        ov.ConflictingOrStale,
		}, false

	case "get_project_instructions":
		nodes, err := s.store.QueryGraphNodes(intel.GraphFilter{
			NodeKinds: []intel.NodeKind{intel.NodeInstruction},
			Limit:     100,
		})
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		var items []contextResultItem
		for _, n := range nodes {
			items = append(items, contextResultItem{
				EntityID:   n.ID,
				EntityType: string(n.Kind),
				Label:      n.Label,
				Relation:   string(intel.RelContains),
				Evidence:   n.FilePath,
				Source:     "memory-bank",
				Timestamp:  n.UpdatedAt.UTC().Format(time.RFC3339),
				Confidence: 1.0,
			})
		}
		return map[string]any{"count": len(items), "instructions": items}, false

	case "get_historical_sessions":
		fp := strings.TrimSpace(strArg(args, "file_path"))
		agent := strings.TrimSpace(strArg(args, "agent"))
		limit := intArg(args, "limit", 25)
		if fp != "" {
			rootID := s.resolveGraphNodeID(fp)
			edges, err := s.store.GetEdgesForNode(rootID, []intel.EdgeRelation{
				intel.RelModified, intel.RelRead, intel.RelAccessed,
			}, limit*2)
			if err != nil {
				return map[string]string{"error": err.Error()}, true
			}
			var items []contextResultItem
			seen := make(map[string]bool)
			for _, e := range edges {
				if !strings.HasPrefix(e.SourceID, "session:") || seen[e.SourceID] {
					continue
				}
				seen[e.SourceID] = true
				n, _ := s.store.GetGraphNode(e.SourceID)
				if agent != "" && n != nil && !strings.EqualFold(n.Agent, agent) {
					continue
				}
				label := e.SourceID
				if n != nil {
					label = n.Label
				}
				items = append(items, contextResultItem{
					EntityID:   e.SourceID,
					EntityType: string(intel.NodeSession),
					Label:      label,
					Relation:   string(e.Relation),
					Evidence:   e.Evidence,
					Source:     e.Source,
					Timestamp:  e.UpdatedAt.UTC().Format(time.RFC3339),
					Confidence: e.Confidence,
				})
				if len(items) >= limit {
					break
				}
			}
			return map[string]any{"file_path": fp, "sessions": items}, false
		}
		nodes, err := s.store.QueryGraphNodes(intel.GraphFilter{
			NodeKinds: []intel.NodeKind{intel.NodeSession},
			Agent:     agent,
			Limit:     limit,
		})
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		var items []contextResultItem
		for _, n := range nodes {
			items = append(items, contextResultItem{
				EntityID:   n.ID,
				EntityType: string(n.Kind),
				Label:      n.Label,
				Source:     "context_graph",
				Timestamp:  n.UpdatedAt.UTC().Format(time.RFC3339),
				Confidence: 1.0,
			})
		}
		return map[string]any{"sessions": items}, false
	}
	return map[string]string{"error": "unhandled graph tool"}, true
}

func (s *Server) resolveGraphNodeID(target string) string {
	if n, err := s.store.GetGraphNode(target); err == nil && n != nil {
		return n.ID
	}
	clean := filepath.ToSlash(strings.TrimSpace(target))
	fileID := intel.MakeNodeID(intel.NodeFile, clean)
	if n, err := s.store.GetGraphNode(fileID); err == nil && n != nil {
		return n.ID
	}
	matches, err := s.store.QueryGraphNodes(intel.GraphFilter{Query: clean, Limit: 1})
	if err == nil && len(matches) > 0 {
		return matches[0].ID
	}
	return fileID
}

func strSliceArg(args map[string]any, key string) []intel.NodeKind {
	if args == nil {
		return nil
	}
	raw, ok := args[key].([]any)
	if !ok {
		return nil
	}
	var out []intel.NodeKind
	for _, v := range raw {
		if s, ok := v.(string); ok && s != "" {
			out = append(out, intel.NodeKind(s))
		}
	}
	return out
}
