package intel

import "time"

// FileIndexState mirrors store.IndexFileState without creating an import cycle.
type FileIndexState struct {
	FilePath  string
	SHA256    string
	MtimeNS   int64
	Language  string
	NodeCount int
	EdgeCount int
	IndexedAt time.Time
}

// GraphReader defines read-only graph query operations needed by intelligence analyzers.
type GraphReader interface {
	GetGraphNode(id string) (*GraphNode, error)
	QueryGraphNodes(f GraphFilter) ([]GraphNode, error)
	QueryGraphEdgesBetween(nodeIDs []string, rels []EdgeRelation, deterministicOnly bool) ([]GraphEdge, error)
	TraverseNeighborhood(rootID string, maxDepth, maxNodes int, f GraphFilter) (*SubGraph, error)
	GetEdgesForNode(nodeID string, rels []EdgeRelation, limit int) ([]GraphEdge, error)
	GetGraphStats() (*GraphStats, error)
}

// GraphWriter defines incremental graph persistence operations.
type GraphWriter interface {
	GraphReader
	UpsertGraphBatch(nodes []GraphNode, edges []GraphEdge) error
	ReplaceIntelFileGraph(filePath string, state FileIndexState, nodes []GraphNode, edges []GraphEdge) error
	DeleteFileCodeGraph(filePath string) error
	GetIntelIndexStates() (map[string]FileIndexState, error)
}
