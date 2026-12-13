package ingest

import (
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/formatter"
	"chakshu/internal/intel"
	"chakshu/internal/memory"
	"chakshu/internal/store"
)

// SyncKnowledgeToGraph synchronizes session memories (decisions, constraints, workarounds, dead ends),
// persistent instruction artifacts (AGENTS.md, CLAUDE.md, rules), and discovered skills into the unified graph.
func SyncKnowledgeToGraph(st *store.Store, workspaceRoot string) error {
	if st == nil {
		return nil
	}
	var nodes []intel.GraphNode
	var edges []intel.GraphEdge

	// 1. Session Memories -> Decision / Constraint / Memory nodes
	mems, err := st.ListSessionMemories("", "", "", 500)
	if err == nil {
		for _, m := range mems {
			if strings.EqualFold(m.UserState, "dismissed") {
				continue
			}
			kind := intel.NodeMemory
			rel := intel.RelMemorySupports
			switch strings.ToLower(m.MemoryType) {
			case "decision":
				kind = intel.NodeDecision
				rel = intel.RelDecisionAffects
			case "constraint":
				kind = intel.NodeConstraint
				rel = intel.RelConstraintApplies
			}
			nodeID := intel.MakeNodeID(kind, m.ID)
			nodes = append(nodes, intel.GraphNode{
				ID:        nodeID,
				Kind:      kind,
				Name:      formatter.RedactSecrets(m.Title),
				Label:     formatter.RedactSecrets(m.Title),
				FilePath:  m.FilePath,
				Agent:     m.Agent,
				SessionID: m.SessionID,
				Status:    m.Status,
				Metadata: map[string]any{
					"memory_type": m.MemoryType,
					"user_state":  m.UserState,
					"confidence":  m.Confidence,
					"summary":     formatter.RedactSecrets(m.Summary),
					"content":     formatter.RedactSecrets(truncateStr(m.Content, 300)),
				},
				CreatedAt: m.CreatedAt,
				UpdatedAt: m.UpdatedAt,
			})

			if m.FilePath != "" {
				norm := normalizeWorkspacePath(m.FilePath, workspaceRoot, "")
				if norm != "" {
					fileID := intel.MakeNodeID(intel.NodeFile, norm)
					nodes = append(nodes, intel.GraphNode{
						ID:        fileID,
						Kind:      intel.NodeFile,
						Name:      filepath.Base(norm),
						Label:     norm,
						FilePath:  norm,
						Workspace: workspaceRoot,
						CreatedAt: m.CreatedAt,
						UpdatedAt: m.UpdatedAt,
					})
					edges = append(edges, intel.GraphEdge{
						SourceID:      nodeID,
						TargetID:      fileID,
						Relation:      rel,
						Deterministic: m.UserState == "verified" || m.UserState == "pinned",
						Confidence:    m.Confidence,
						Source:        "memory-sync",
						Evidence:      m.TriggeredBy,
						CreatedAt:     m.CreatedAt,
						UpdatedAt:     m.UpdatedAt,
					})
				}
			}
			if m.SessionID != "" {
				sessID := intel.MakeNodeID(intel.NodeSession, m.SessionID)
				edges = append(edges, intel.GraphEdge{
					SourceID:      sessID,
					TargetID:      nodeID,
					Relation:      intel.RelProduced,
					Deterministic: true,
					Confidence:    1.0,
					Source:        "memory-sync",
					Evidence:      m.SourceCallID,
					CreatedAt:     m.CreatedAt,
					UpdatedAt:     m.UpdatedAt,
				})
			}
		}
	}

	// 2. Persistent Instruction Artifacts -> Instruction nodes
	homeDir, _ := os.UserHomeDir()
	if workspaceRoot == "" {
		workspaceRoot, _ = os.Getwd()
	}
	if items, err := memory.DiscoverMemoryBank(workspaceRoot, homeDir); err == nil {
		now := time.Now().UTC()
		wsID := intel.MakeNodeID(intel.NodeWorkspace, workspaceRoot)
		for _, it := range items {
			relPath := normalizeWorkspacePath(it.SourcePath, workspaceRoot, "")
			if relPath == "" {
				relPath = it.SourcePath
			}
			instID := intel.MakeNodeID(intel.NodeInstruction, relPath)
			nodes = append(nodes, intel.GraphNode{
				ID:        instID,
				Kind:      intel.NodeInstruction,
				Name:      filepath.Base(relPath),
				Label:     relPath,
				FilePath:  relPath,
				Workspace: workspaceRoot,
				Agent:     it.AgentTarget,
				Metadata: map[string]any{
					"scope":           it.Scope,
					"tier":            it.MemoryTier,
					"tokens":          it.TokenCount,
					"activation_mode": it.ActivationMode,
					"sections":        it.Sections,
				},
				CreatedAt: now,
				UpdatedAt: now,
			})
			edges = append(edges, intel.GraphEdge{
				SourceID:      wsID,
				TargetID:      instID,
				Relation:      intel.RelContains,
				Deterministic: true,
				Confidence:    1.0,
				Source:        "memory-bank",
				Evidence:      it.Scope + " instruction",
				CreatedAt:     now,
				UpdatedAt:     now,
			})
		}
	}

	// 3. Discovered Skills -> Skill nodes
	if skills, err := st.ListSkills(); err == nil {
		now := time.Now().UTC()
		for _, sk := range skills {
			skID := intel.MakeNodeID(intel.NodeSkill, sk.SkillName)
			nodes = append(nodes, intel.GraphNode{
				ID:       skID,
				Kind:     intel.NodeSkill,
				Name:     sk.SkillName,
				Label:    sk.SkillName,
				FilePath: sk.ManifestPath,
				Status:   sk.TrustStatus,
				Metadata: map[string]any{
					"description": sk.Description,
					"scope":       sk.Scope,
					"agent":       sk.AgentHint,
				},
				CreatedAt: now,
				UpdatedAt: now,
			})
		}
	}

	return st.UpsertGraphBatch(nodes, edges)
}

// BackfillRecentCallsToGraph ensures existing tool_calls are represented in the graph.
func BackfillRecentCallsToGraph(st *store.Store, workspaceRoot string, limit int) error {
	if st == nil {
		return nil
	}
	if limit <= 0 {
		limit = 500
	}
	calls, err := st.Recent(limit)
	if err != nil {
		return err
	}
	return SyncCallsToGraph(st, calls, workspaceRoot)
}
