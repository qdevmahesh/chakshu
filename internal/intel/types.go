// Package intel implements Chakshu's unified Context Graph, Code Intelligence,
// Agent Activity correlation, Knowledge Gap detection, and Impact Analysis.
package intel

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"time"
)

// NodeKind identifies the semantic entity type in the unified context graph.
type NodeKind string

const (
	// Code entities
	NodeWorkspace NodeKind = "workspace"
	NodeProject   NodeKind = "project"
	NodeDirectory NodeKind = "directory"
	NodeFile      NodeKind = "file"
	NodeFunction  NodeKind = "function"
	NodeMethod    NodeKind = "method"
	NodeClass     NodeKind = "class"
	NodeStruct    NodeKind = "struct"
	NodeInterface NodeKind = "interface"
	NodePackage   NodeKind = "package"
	NodeSymbol    NodeKind = "symbol"

	// Agent entities
	NodeAgent     NodeKind = "agent"
	NodeSession   NodeKind = "session"
	NodeTurn      NodeKind = "turn"
	NodeToolCall  NodeKind = "tool_call"
	NodeTask      NodeKind = "task"
	NodeApproval  NodeKind = "approval"
	NodeExecution NodeKind = "execution"

	// Knowledge entities
	NodeMemory      NodeKind = "memory"
	NodeDecision    NodeKind = "decision"
	NodeConstraint  NodeKind = "constraint"
	NodeInstruction NodeKind = "instruction"
	NodeSkill       NodeKind = "skill"
	NodeError       NodeKind = "error"
	NodeTest        NodeKind = "test"
	NodeOutcome     NodeKind = "outcome"
	NodeObservation NodeKind = "observation"
)

// EdgeRelation identifies the directed relationship type between graph nodes.
type EdgeRelation string

const (
	// Code relationships
	RelImports    EdgeRelation = "IMPORTS"
	RelCalls      EdgeRelation = "CALLS"
	RelDefines    EdgeRelation = "DEFINES"
	RelReferences EdgeRelation = "REFERENCES"
	RelImplements EdgeRelation = "IMPLEMENTS"
	RelDependsOn  EdgeRelation = "DEPENDS_ON"
	RelContains   EdgeRelation = "CONTAINS"

	// Agent relationships
	RelExecuted    EdgeRelation = "EXECUTED"
	RelAccessed    EdgeRelation = "ACCESSED"
	RelModified    EdgeRelation = "MODIFIED"
	RelRead        EdgeRelation = "READ"
	RelProduced    EdgeRelation = "PRODUCED"
	RelApproved    EdgeRelation = "APPROVED"
	RelDelegatedTo EdgeRelation = "DELEGATED_TO"

	// Knowledge relationships
	RelDecisionAffects   EdgeRelation = "DECISION_AFFECTS"
	RelDecisionDependsOn EdgeRelation = "DECISION_DEPENDS_ON"
	RelMemorySupports    EdgeRelation = "MEMORY_SUPPORTS"
	RelConstraintApplies EdgeRelation = "CONSTRAINT_APPLIES_TO"
	RelErrorResolvedBy   EdgeRelation = "ERROR_RESOLVED_BY"
	RelSkillUsed         EdgeRelation = "SKILL_USED"
	RelOutcomeVerifiedBy EdgeRelation = "OUTCOME_VERIFIED_BY"
	RelSupersedes        EdgeRelation = "SUPERSEDES"
	RelRelatedTo         EdgeRelation = "RELATED_TO"
)

// NodeCategory groups NodeKinds into high-level domains for filtering and UI styling.
func NodeCategory(k NodeKind) string {
	switch k {
	case NodeWorkspace, NodeProject, NodeDirectory, NodeFile, NodeFunction,
		NodeMethod, NodeClass, NodeStruct, NodeInterface, NodePackage, NodeSymbol:
		return "code"
	case NodeAgent, NodeSession, NodeTurn, NodeToolCall, NodeTask, NodeApproval, NodeExecution:
		return "agent"
	default:
		return "knowledge"
	}
}

// MakeNodeID builds a deterministic, collision-free node identifier.
func MakeNodeID(kind NodeKind, key string) string {
	clean := strings.TrimSpace(key)
	if len(clean) <= 120 && !strings.ContainsAny(clean, "\n\r\t") {
		return string(kind) + ":" + clean
	}
	sum := sha256.Sum256([]byte(string(kind) + ":" + clean))
	return string(kind) + ":" + hex.EncodeToString(sum[:12])
}

// MakeEdgeID builds a deterministic edge identifier for idempotent upserts.
func MakeEdgeID(sourceID string, relation EdgeRelation, targetID string) string {
	sum := sha256.Sum256([]byte(sourceID + "|" + string(relation) + "|" + targetID))
	return "edge_" + hex.EncodeToString(sum[:12])
}

// GraphNode represents any entity in the unified context graph.
type GraphNode struct {
	ID        string         `json:"id"`
	Kind      NodeKind       `json:"kind"`
	Category  string         `json:"category,omitempty"`
	Name      string         `json:"name"`
	Label     string         `json:"label"`
	Workspace string         `json:"workspace,omitempty"`
	FilePath  string         `json:"file_path,omitempty"`
	StartLine int            `json:"start_line,omitempty"`
	EndLine   int            `json:"end_line,omitempty"`
	Agent     string         `json:"agent,omitempty"`
	SessionID string         `json:"session_id,omitempty"`
	Status    string         `json:"status,omitempty"`
	Metadata  map[string]any `json:"metadata,omitempty"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
}

// GraphEdge represents a directed relationship with provenance and confidence.
type GraphEdge struct {
	ID            string         `json:"id"`
	SourceID      string         `json:"source_id"`
	TargetID      string         `json:"target_id"`
	Relation      EdgeRelation   `json:"relation"`
	Deterministic bool           `json:"deterministic"`
	Confidence    float64        `json:"confidence"`
	Source        string         `json:"source,omitempty"`
	Evidence      string         `json:"evidence,omitempty"`
	Metadata      map[string]any `json:"metadata,omitempty"`
	CreatedAt     time.Time      `json:"created_at"`
	UpdatedAt     time.Time      `json:"updated_at"`
}

// SubGraph is a bounded slice of the unified context graph returned by queries.
type SubGraph struct {
	RootID    string      `json:"root_id,omitempty"`
	Nodes     []GraphNode `json:"nodes"`
	Edges     []GraphEdge `json:"edges"`
	Truncated bool        `json:"truncated,omitempty"`
	TotalHint int         `json:"total_hint,omitempty"`
}

// GraphFilter constrains graph queries and neighborhood traversals.
type GraphFilter struct {
	Query             string         `json:"query,omitempty"`
	NodeKinds         []NodeKind     `json:"node_kinds,omitempty"`
	Relations         []EdgeRelation `json:"relations,omitempty"`
	Agent             string         `json:"agent,omitempty"`
	SessionID         string         `json:"session_id,omitempty"`
	Workspace         string         `json:"workspace,omitempty"`
	DeterministicOnly bool           `json:"deterministic_only,omitempty"`
	Since             *time.Time     `json:"since,omitempty"`
	Until             *time.Time     `json:"until,omitempty"`
	Limit             int            `json:"limit,omitempty"`
	Offset            int            `json:"offset,omitempty"`
}

// GraphStats summarizes the size and composition of the unified context graph.
type GraphStats struct {
	TotalNodes    int            `json:"total_nodes"`
	TotalEdges    int            `json:"total_edges"`
	IndexedFiles  int            `json:"indexed_files"`
	NodesByKind   map[string]int `json:"nodes_by_kind"`
	EdgesByRel    map[string]int `json:"edges_by_relation"`
	Deterministic int            `json:"deterministic_edges"`
	Inferred      int            `json:"inferred_edges"`
	LastIndexedAt string         `json:"last_indexed_at,omitempty"`
}
