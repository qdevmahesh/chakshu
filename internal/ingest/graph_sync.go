// Package ingest synchronizes agent telemetry, approvals, and knowledge into Chakshu's unified context graph.
package ingest

import (
	"encoding/json"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/formatter"
	"chakshu/internal/intel"
	"chakshu/internal/store"
)

var reFilePathHint = regexp.MustCompile(`(?:^|[\s"'\` + "`" + `:=])([A-Za-z0-9_.\-/]+?\.(?:go|ts|tsx|js|jsx|py|md|json|yaml|yml|sql|sh))`)

// SyncCallsToGraph converts normalized ToolCall events into idempotent graph nodes and edges.
func SyncCallsToGraph(st *store.Store, calls []event.ToolCall, workspaceRoot string) error {
	if st == nil || len(calls) == 0 {
		return nil
	}

	nodeMap := make(map[string]intel.GraphNode)
	var edges []intel.GraphEdge

	for _, c := range calls {
		ts := c.Timestamp.UTC()
		if ts.IsZero() {
			continue
		}

		agentName := strings.TrimSpace(c.Agent)
		if agentName == "" {
			agentName = "unknown"
		}
		agentID := intel.MakeNodeID(intel.NodeAgent, agentName)
		nodeMap[agentID] = intel.GraphNode{
			ID:        agentID,
			Kind:      intel.NodeAgent,
			Name:      agentName,
			Label:     agentName,
			Agent:     agentName,
			CreatedAt: ts,
			UpdatedAt: ts,
		}

		var sessionID string
		if c.SessionID != "" {
			sessionID = intel.MakeNodeID(intel.NodeSession, c.SessionID)
			short := c.SessionID
			if len(short) > 10 {
				short = short[:8]
			}
			nodeMap[sessionID] = intel.GraphNode{
				ID:        sessionID,
				Kind:      intel.NodeSession,
				Name:      short,
				Label:     agentName + " · " + short,
				Agent:     agentName,
				SessionID: c.SessionID,
				Workspace: workspaceRoot,
				CreatedAt: ts,
				UpdatedAt: ts,
			}
			edges = append(edges, intel.GraphEdge{
				SourceID:      agentID,
				TargetID:      sessionID,
				Relation:      intel.RelExecuted,
				Deterministic: true,
				Confidence:    1.0,
				Source:        "watcher:" + agentName,
				Evidence:      "session " + c.SessionID,
				CreatedAt:     ts,
				UpdatedAt:     ts,
			})
		}

		callID := intel.MakeNodeID(intel.NodeToolCall, c.ID)
		toolLabel := c.Tool
		if c.UnderlyingTool != "" {
			toolLabel = c.Tool + " (" + c.UnderlyingTool + ")"
		}
		nodeMap[callID] = intel.GraphNode{
			ID:        callID,
			Kind:      intel.NodeToolCall,
			Name:      c.Tool,
			Label:     toolLabel,
			Agent:     agentName,
			SessionID: c.SessionID,
			Status:    c.Status,
			Metadata: map[string]any{
				"kind":          c.Kind,
				"model":         c.Model,
				"duration_ms":   c.Duration.Milliseconds(),
				"input_tokens":  c.InputTokens,
				"output_tokens": c.OutputTokens,
			},
			CreatedAt: ts,
			UpdatedAt: ts,
		}

		if sessionID != "" {
			edges = append(edges, intel.GraphEdge{
				SourceID:      sessionID,
				TargetID:      callID,
				Relation:      intel.RelExecuted,
				Deterministic: true,
				Confidence:    1.0,
				Source:        "watcher:" + agentName,
				Evidence:      c.ID,
				CreatedAt:     ts,
				UpdatedAt:     ts,
			})
		}

		// Record error node if call failed
		if strings.EqualFold(c.Status, "error") || strings.EqualFold(c.Status, "failed") || (c.ExitCode != nil && *c.ExitCode != 0) {
			errID := intel.MakeNodeID(intel.NodeError, c.ID)
			errPreview := formatter.RedactSecrets(truncateStr(c.Output, 160))
			nodeMap[errID] = intel.GraphNode{
				ID:        errID,
				Kind:      intel.NodeError,
				Name:      "Error in " + c.Tool,
				Label:     "Error: " + c.Tool,
				Agent:     agentName,
				SessionID: c.SessionID,
				Status:    "error",
				Metadata:  map[string]any{"preview": errPreview},
				CreatedAt: ts,
				UpdatedAt: ts,
			}
			edges = append(edges, intel.GraphEdge{
				SourceID:      callID,
				TargetID:      errID,
				Relation:      intel.RelProduced,
				Deterministic: true,
				Confidence:    1.0,
				Source:        "watcher:" + agentName,
				Evidence:      errPreview,
				CreatedAt:     ts,
				UpdatedAt:     ts,
			})
		}

		// Extract file references & classify READ vs MODIFIED vs ACCESSED
		rel := classifyFileRelation(c)
		for _, fp := range extractFilePaths(c, workspaceRoot) {
			fileNodeID := intel.MakeNodeID(intel.NodeFile, fp)
			nodeMap[fileNodeID] = intel.GraphNode{
				ID:        fileNodeID,
				Kind:      intel.NodeFile,
				Name:      filepath.Base(fp),
				Label:     fp,
				FilePath:  fp,
				Workspace: workspaceRoot,
				CreatedAt: ts,
				UpdatedAt: ts,
			}
			edges = append(edges, intel.GraphEdge{
				SourceID:      callID,
				TargetID:      fileNodeID,
				Relation:      rel,
				Deterministic: true,
				Confidence:    1.0,
				Source:        "watcher:" + agentName,
				Evidence:      c.Tool + " (" + c.ID + ")",
				CreatedAt:     ts,
				UpdatedAt:     ts,
			})
			if sessionID != "" {
				edges = append(edges, intel.GraphEdge{
					SourceID:      sessionID,
					TargetID:      fileNodeID,
					Relation:      rel,
					Deterministic: true,
					Confidence:    1.0,
					Source:        "watcher:" + agentName,
					Evidence:      c.ID,
					CreatedAt:     ts,
					UpdatedAt:     ts,
				})
			}
		}
	}

	nodes := make([]intel.GraphNode, 0, len(nodeMap))
	for _, n := range nodeMap {
		nodes = append(nodes, n)
	}
	return st.UpsertGraphBatch(nodes, edges)
}

// SyncApprovalsToGraph records human approval nodes and APPROVED edges.
func SyncApprovalsToGraph(st *store.Store, approvals []event.ApprovalEvent) error {
	if st == nil || len(approvals) == 0 {
		return nil
	}
	var nodes []intel.GraphNode
	var edges []intel.GraphEdge
	for _, a := range approvals {
		ts := time.Now().UTC()
		if !a.RequestedAt.IsZero() {
			ts = a.RequestedAt.UTC()
		}
		if a.DecidedAt != nil && !a.DecidedAt.IsZero() {
			ts = a.DecidedAt.UTC()
		}
		appID := intel.MakeNodeID(intel.NodeApproval, a.ID)
		decStr := string(a.Decision)
		nodes = append(nodes, intel.GraphNode{
			ID:        appID,
			Kind:      intel.NodeApproval,
			Name:      a.ToolName,
			Label:     decStr + ": " + a.ToolName,
			Agent:     a.AgentName,
			SessionID: a.SessionID,
			Status:    decStr,
			Metadata:  map[string]any{"risk_level": string(a.RiskLevel)},
			CreatedAt: ts,
			UpdatedAt: ts,
		})
		if a.RelatedToolCallID != "" {
			callID := intel.MakeNodeID(intel.NodeToolCall, a.RelatedToolCallID)
			edges = append(edges, intel.GraphEdge{
				SourceID:      appID,
				TargetID:      callID,
				Relation:      intel.RelApproved,
				Deterministic: true,
				Confidence:    1.0,
				Source:        "approval-correlator",
				Evidence:      decStr,
				CreatedAt:     ts,
				UpdatedAt:     ts,
			})
		}
	}
	return st.UpsertGraphBatch(nodes, edges)
}

func classifyFileRelation(c event.ToolCall) intel.EdgeRelation {
	t := strings.ToLower(c.Tool + " " + c.UnderlyingTool + " " + c.Kind)
	switch {
	case strings.Contains(t, "write") || strings.Contains(t, "edit") || strings.Contains(t, "patch") || strings.Contains(t, "replace") || strings.Contains(t, "create") || strings.Contains(t, "delete"):
		return intel.RelModified
	case strings.Contains(t, "read") || strings.Contains(t, "view") || strings.Contains(t, "cat") || strings.Contains(t, "grep") || strings.Contains(t, "search") || strings.Contains(t, "list"):
		return intel.RelRead
	default:
		return intel.RelAccessed
	}
}

func extractFilePaths(c event.ToolCall, workspaceRoot string) []string {
	var candidates []string
	var obj map[string]any
	if err := json.Unmarshal([]byte(c.Input), &obj); err == nil {
		for _, k := range []string{"file_path", "path", "target_file", "AbsolutePath", "TargetFile", "file"} {
			if v, ok := obj[k].(string); ok && v != "" {
				candidates = append(candidates, v)
			}
		}
	}
	for _, m := range reFilePathHint.FindAllStringSubmatch(c.Input, 5) {
		if len(m) > 1 {
			candidates = append(candidates, m[1])
		}
	}

	seen := make(map[string]bool)
	var out []string
	for _, cand := range candidates {
		norm := normalizeWorkspacePath(cand, workspaceRoot, c.CWD)
		if norm == "" || seen[norm] {
			continue
		}
		seen[norm] = true
		out = append(out, norm)
	}
	return out
}

func normalizeWorkspacePath(p, workspaceRoot, cwd string) string {
	p = strings.TrimSpace(p)
	if p == "" || strings.Contains(p, "://") {
		return ""
	}
	if filepath.IsAbs(p) {
		if workspaceRoot != "" {
			if rel, err := filepath.Rel(workspaceRoot, p); err == nil && !strings.HasPrefix(rel, "..") {
				return filepath.ToSlash(rel)
			}
		}
		if cwd != "" {
			if rel, err := filepath.Rel(cwd, p); err == nil && !strings.HasPrefix(rel, "..") {
				return filepath.ToSlash(rel)
			}
		}
	}
	return filepath.ToSlash(filepath.Clean(p))
}

func truncateStr(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max] + "..."
}
