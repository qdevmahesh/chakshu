package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"chakshu/internal/intel"
)

const ddlGraphSchema = `
CREATE TABLE IF NOT EXISTS graph_nodes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  workspace TEXT NOT NULL DEFAULT '',
  file_path TEXT NOT NULL DEFAULT '',
  start_line INTEGER NOT NULL DEFAULT 0,
  end_line INTEGER NOT NULL DEFAULT 0,
  agent TEXT NOT NULL DEFAULT '',
  session_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS graph_edges (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation TEXT NOT NULL,
  deterministic INTEGER NOT NULL DEFAULT 1,
  confidence REAL NOT NULL DEFAULT 1.0,
  source TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS graph_index_state (
  file_path TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL DEFAULT '',
  mtime_ns INTEGER NOT NULL DEFAULT 0,
  language TEXT NOT NULL DEFAULT '',
  node_count INTEGER NOT NULL DEFAULT 0,
  edge_count INTEGER NOT NULL DEFAULT 0,
  indexed_at TEXT NOT NULL
);
`

const ddlGraphIndices = `
CREATE INDEX IF NOT EXISTS idx_graph_nodes_kind ON graph_nodes(kind);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_file ON graph_nodes(file_path);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_session ON graph_nodes(session_id);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_agent ON graph_nodes(agent);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_name ON graph_nodes(name);
CREATE INDEX IF NOT EXISTS idx_graph_edges_source ON graph_edges(source_id, relation);
CREATE INDEX IF NOT EXISTS idx_graph_edges_target ON graph_edges(target_id, relation);
CREATE INDEX IF NOT EXISTS idx_graph_edges_rel ON graph_edges(relation);
CREATE INDEX IF NOT EXISTS idx_graph_edges_created ON graph_edges(created_at);
`

// IndexFileState tracks incremental indexing metadata for a source file.
type IndexFileState struct {
	FilePath  string    `json:"file_path"`
	SHA256    string    `json:"sha256"`
	MtimeNS   int64     `json:"mtime_ns"`
	Language  string    `json:"language"`
	NodeCount int       `json:"node_count"`
	EdgeCount int       `json:"edge_count"`
	IndexedAt time.Time `json:"indexed_at"`
}

// UpsertGraphBatch idempotently inserts or updates graph nodes and edges in a single transaction.
func (s *Store) UpsertGraphBatch(nodes []intel.GraphNode, edges []intel.GraphEdge) error {
	if len(nodes) == 0 && len(edges) == 0 {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if err := upsertGraphBatchTx(tx, nodes, edges); err != nil {
		return err
	}
	return tx.Commit()
}

func upsertGraphBatchTx(tx *sql.Tx, nodes []intel.GraphNode, edges []intel.GraphEdge) error {
	const qNode = `
INSERT INTO graph_nodes (
  id, kind, name, label, workspace, file_path, start_line, end_line,
  agent, session_id, status, metadata_json, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  kind = excluded.kind,
  name = CASE WHEN excluded.name != '' THEN excluded.name ELSE graph_nodes.name END,
  label = CASE WHEN excluded.label != '' THEN excluded.label ELSE graph_nodes.label END,
  workspace = CASE WHEN excluded.workspace != '' THEN excluded.workspace ELSE graph_nodes.workspace END,
  file_path = CASE WHEN excluded.file_path != '' THEN excluded.file_path ELSE graph_nodes.file_path END,
  start_line = CASE WHEN excluded.start_line > 0 THEN excluded.start_line ELSE graph_nodes.start_line END,
  end_line = CASE WHEN excluded.end_line > 0 THEN excluded.end_line ELSE graph_nodes.end_line END,
  agent = CASE WHEN excluded.agent != '' THEN excluded.agent ELSE graph_nodes.agent END,
  session_id = CASE WHEN excluded.session_id != '' THEN excluded.session_id ELSE graph_nodes.session_id END,
  status = CASE WHEN excluded.status != '' THEN excluded.status ELSE graph_nodes.status END,
  metadata_json = CASE WHEN excluded.metadata_json != '{}' AND excluded.metadata_json != '' THEN excluded.metadata_json ELSE graph_nodes.metadata_json END,
  updated_at = excluded.updated_at;`

	stmtNode, err := tx.Prepare(qNode)
	if err != nil {
		return err
	}
	defer stmtNode.Close()

	now := time.Now().UTC()
	for _, n := range nodes {
		if n.ID == "" {
			continue
		}
		if n.CreatedAt.IsZero() {
			n.CreatedAt = now
		}
		if n.UpdatedAt.IsZero() {
			n.UpdatedAt = n.CreatedAt
		}
		if n.Status == "" {
			n.Status = "active"
		}
		metaBytes := []byte("{}")
		if len(n.Metadata) > 0 {
			if b, err := json.Marshal(n.Metadata); err == nil {
				metaBytes = b
			}
		}
		if _, err := stmtNode.Exec(
			n.ID, string(n.Kind), n.Name, n.Label, n.Workspace, n.FilePath,
			n.StartLine, n.EndLine, n.Agent, n.SessionID, n.Status, string(metaBytes),
			n.CreatedAt.UTC().Format(time.RFC3339Nano),
			n.UpdatedAt.UTC().Format(time.RFC3339Nano),
		); err != nil {
			return err
		}
	}

	const qEdge = `
INSERT INTO graph_edges (
  id, source_id, target_id, relation, deterministic, confidence, source, evidence, metadata_json, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  deterministic = CASE WHEN excluded.deterministic = 1 THEN 1 ELSE graph_edges.deterministic END,
  confidence = CASE WHEN excluded.confidence > graph_edges.confidence THEN excluded.confidence ELSE graph_edges.confidence END,
  source = CASE WHEN excluded.source != '' THEN excluded.source ELSE graph_edges.source END,
  evidence = CASE WHEN excluded.evidence != '' THEN excluded.evidence ELSE graph_edges.evidence END,
  metadata_json = CASE WHEN excluded.metadata_json != '{}' AND excluded.metadata_json != '' THEN excluded.metadata_json ELSE graph_edges.metadata_json END,
  updated_at = excluded.updated_at;`

	stmtEdge, err := tx.Prepare(qEdge)
	if err != nil {
		return err
	}
	defer stmtEdge.Close()

	for _, e := range edges {
		if e.SourceID == "" || e.TargetID == "" || e.Relation == "" {
			continue
		}
		if e.ID == "" {
			e.ID = intel.MakeEdgeID(e.SourceID, e.Relation, e.TargetID)
		}
		if e.CreatedAt.IsZero() {
			e.CreatedAt = now
		}
		if e.UpdatedAt.IsZero() {
			e.UpdatedAt = e.CreatedAt
		}
		if e.Confidence <= 0 {
			if e.Deterministic {
				e.Confidence = 1.0
			} else {
				e.Confidence = 0.7
			}
		}
		det := 0
		if e.Deterministic {
			det = 1
		}
		metaBytes := []byte("{}")
		if len(e.Metadata) > 0 {
			if b, err := json.Marshal(e.Metadata); err == nil {
				metaBytes = b
			}
		}
		if _, err := stmtEdge.Exec(
			e.ID, e.SourceID, e.TargetID, string(e.Relation), det, e.Confidence,
			e.Source, e.Evidence, string(metaBytes),
			e.CreatedAt.UTC().Format(time.RFC3339Nano),
			e.UpdatedAt.UTC().Format(time.RFC3339Nano),
		); err != nil {
			return err
		}
	}
	return nil
}

// ReplaceFileGraph atomically replaces code-indexed nodes and edges for a single file
// and updates graph_index_state.
func (s *Store) ReplaceFileGraph(filePath string, state IndexFileState, nodes []intel.GraphNode, edges []intel.GraphEdge) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if err := deleteFileCodeNodesTx(tx, filePath); err != nil {
		return err
	}
	if err := upsertGraphBatchTx(tx, nodes, edges); err != nil {
		return err
	}

	if state.IndexedAt.IsZero() {
		state.IndexedAt = time.Now().UTC()
	}
	const qState = `
INSERT INTO graph_index_state (file_path, sha256, mtime_ns, language, node_count, edge_count, indexed_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(file_path) DO UPDATE SET
  sha256 = excluded.sha256,
  mtime_ns = excluded.mtime_ns,
  language = excluded.language,
  node_count = excluded.node_count,
  edge_count = excluded.edge_count,
  indexed_at = excluded.indexed_at;`
	if _, err := tx.Exec(qState, filePath, state.SHA256, state.MtimeNS, state.Language, len(nodes), len(edges), state.IndexedAt.UTC().Format(time.RFC3339Nano)); err != nil {
		return err
	}
	return tx.Commit()
}

// DeleteFileCodeGraph removes code-symbol nodes and edges owned by a deleted file.
func (s *Store) DeleteFileCodeGraph(filePath string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if err := deleteFileCodeNodesTx(tx, filePath); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM graph_index_state WHERE file_path = ?`, filePath); err != nil {
		return err
	}
	return tx.Commit()
}

func deleteFileCodeNodesTx(tx *sql.Tx, filePath string) error {
	rows, err := tx.Query(
		`SELECT id FROM graph_nodes WHERE file_path = ? AND kind IN ('file','function','method','class','struct','interface','symbol','test')`,
		filePath,
	)
	if err != nil {
		return err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			ids = append(ids, id)
		}
	}
	rows.Close()
	if len(ids) == 0 {
		return nil
	}
	ph := strings.Repeat("?,", len(ids))
	ph = ph[:len(ph)-1]
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	// Remove edges originating from these code symbols (preserve incoming agent/decision edges targeting the file node).
	if _, err := tx.Exec(fmt.Sprintf(`DELETE FROM graph_edges WHERE source_id IN (%s) AND relation IN ('IMPORTS','CALLS','DEFINES','REFERENCES','IMPLEMENTS','DEPENDS_ON','CONTAINS')`, ph), args...); err != nil {
		return err
	}
	if _, err := tx.Exec(fmt.Sprintf(`DELETE FROM graph_nodes WHERE id IN (%s) AND kind != 'file'`, ph), args...); err != nil {
		return err
	}
	return nil
}

// GetIndexStates returns all tracked file index states keyed by file_path.
func (s *Store) GetIndexStates() (map[string]IndexFileState, error) {
	rows, err := s.db.Query(`SELECT file_path, sha256, mtime_ns, language, node_count, edge_count, indexed_at FROM graph_index_state`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make(map[string]IndexFileState)
	for rows.Next() {
		var st IndexFileState
		var ts string
		if err := rows.Scan(&st.FilePath, &st.SHA256, &st.MtimeNS, &st.Language, &st.NodeCount, &st.EdgeCount, &ts); err != nil {
			return nil, err
		}
		st.IndexedAt, _ = time.Parse(time.RFC3339Nano, ts)
		out[st.FilePath] = st
	}
	return out, rows.Err()
}

// GetGraphNode retrieves a single node by ID.
func (s *Store) GetGraphNode(id string) (*intel.GraphNode, error) {
	row := s.db.QueryRow(`SELECT id, kind, name, label, workspace, file_path, start_line, end_line, agent, session_id, status, metadata_json, created_at, updated_at FROM graph_nodes WHERE id = ?`, id)
	n, err := scanGraphNode(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &n, nil
}

// QueryGraphNodes returns nodes matching filter criteria with pagination.
func (s *Store) QueryGraphNodes(f intel.GraphFilter) ([]intel.GraphNode, error) {
	limit := f.Limit
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	var where []string
	var args []any

	if len(f.NodeKinds) > 0 {
		ph := strings.Repeat("?,", len(f.NodeKinds))
		ph = ph[:len(ph)-1]
		where = append(where, fmt.Sprintf("kind IN (%s)", ph))
		for _, k := range f.NodeKinds {
			args = append(args, string(k))
		}
	}
	if f.Agent != "" {
		where = append(where, "LOWER(agent) = LOWER(?)")
		args = append(args, f.Agent)
	}
	if f.SessionID != "" {
		clean := strings.TrimPrefix(f.SessionID, "#")
		where = append(where, "(session_id = ? OR session_id LIKE ?)")
		args = append(args, clean, "%"+clean+"%")
	}
	if f.Workspace != "" {
		where = append(where, "workspace = ?")
		args = append(args, f.Workspace)
	}
	if f.Query != "" {
		q := "%" + strings.ToLower(f.Query) + "%"
		where = append(where, "(LOWER(name) LIKE ? OR LOWER(label) LIKE ? OR LOWER(file_path) LIKE ? OR LOWER(id) LIKE ?)")
		args = append(args, q, q, q, q)
	}
	if f.Since != nil {
		where = append(where, "updated_at >= ?")
		args = append(args, f.Since.UTC().Format(time.RFC3339Nano))
	}
	if f.Until != nil {
		where = append(where, "updated_at <= ?")
		args = append(args, f.Until.UTC().Format(time.RFC3339Nano))
	}

	q := `SELECT id, kind, name, label, workspace, file_path, start_line, end_line, agent, session_id, status, metadata_json, created_at, updated_at FROM graph_nodes`
	if len(where) > 0 {
		q += " WHERE " + strings.Join(where, " AND ")
	}
	q += " ORDER BY updated_at DESC LIMIT ? OFFSET ?"
	args = append(args, limit, f.Offset)

	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var nodes []intel.GraphNode
	for rows.Next() {
		n, err := scanGraphNode(rows)
		if err != nil {
			return nil, err
		}
		nodes = append(nodes, n)
	}
	return nodes, rows.Err()
}

// QueryGraphEdgesBetween returns edges connecting any of the given node IDs, optionally filtered by relations.
func (s *Store) QueryGraphEdgesBetween(nodeIDs []string, rels []intel.EdgeRelation, deterministicOnly bool) ([]intel.GraphEdge, error) {
	if len(nodeIDs) == 0 {
		return nil, nil
	}
	ph := strings.Repeat("?,", len(nodeIDs))
	ph = ph[:len(ph)-1]
	args := make([]any, 0, len(nodeIDs)*2+len(rels))
	for _, id := range nodeIDs {
		args = append(args, id)
	}
	for _, id := range nodeIDs {
		args = append(args, id)
	}

	q := fmt.Sprintf(`SELECT id, source_id, target_id, relation, deterministic, confidence, source, evidence, metadata_json, created_at, updated_at FROM graph_edges WHERE source_id IN (%s) AND target_id IN (%s)`, ph, ph)
	if len(rels) > 0 {
		rph := strings.Repeat("?,", len(rels))
		rph = rph[:len(rph)-1]
		q += fmt.Sprintf(" AND relation IN (%s)", rph)
		for _, r := range rels {
			args = append(args, string(r))
		}
	}
	if deterministicOnly {
		q += " AND deterministic = 1"
	}
	q += " ORDER BY created_at DESC LIMIT 2000"

	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var edges []intel.GraphEdge
	for rows.Next() {
		e, err := scanGraphEdge(rows)
		if err != nil {
			return nil, err
		}
		edges = append(edges, e)
	}
	return edges, rows.Err()
}

// TraverseNeighborhood performs a bounded BFS up to maxDepth hops and maxNodes total nodes.
func (s *Store) TraverseNeighborhood(rootID string, maxDepth, maxNodes int, f intel.GraphFilter) (*intel.SubGraph, error) {
	if maxDepth <= 0 {
		maxDepth = 2
	}
	if maxDepth > 5 {
		maxDepth = 5
	}
	if maxNodes <= 0 || maxNodes > 500 {
		maxNodes = 120
	}

	root, err := s.GetGraphNode(rootID)
	if err != nil {
		return nil, err
	}
	if root == nil {
		return &intel.SubGraph{RootID: rootID, Nodes: []intel.GraphNode{}, Edges: []intel.GraphEdge{}}, nil
	}

	visited := map[string]bool{rootID: true}
	nodes := []intel.GraphNode{*root}
	edgeMap := make(map[string]intel.GraphEdge)
	frontier := []string{rootID}
	truncated := false

	kindSet := make(map[intel.NodeKind]bool, len(f.NodeKinds))
	for _, k := range f.NodeKinds {
		kindSet[k] = true
	}

	for depth := 0; depth < maxDepth && len(frontier) > 0 && !truncated; depth++ {
		edges, err := s.incidentEdges(frontier, f.Relations, f.DeterministicOnly, 400)
		if err != nil {
			return nil, err
		}
		var nextIDs []string
		for _, e := range edges {
			edgeMap[e.ID] = e
			for _, cand := range []string{e.SourceID, e.TargetID} {
				if !visited[cand] {
					visited[cand] = true
					nextIDs = append(nextIDs, cand)
				}
			}
		}
		if len(nextIDs) == 0 {
			break
		}
		fetched, err := s.getNodesByIDs(nextIDs)
		if err != nil {
			return nil, err
		}
		var nextFrontier []string
		for _, n := range fetched {
			if len(kindSet) > 0 && !kindSet[n.Kind] {
				continue
			}
			if len(nodes) >= maxNodes {
				truncated = true
				break
			}
			nodes = append(nodes, n)
			nextFrontier = append(nextFrontier, n.ID)
		}
		frontier = nextFrontier
	}

	nodeSet := make(map[string]bool, len(nodes))
	for _, n := range nodes {
		nodeSet[n.ID] = true
	}
	outEdges := make([]intel.GraphEdge, 0, len(edgeMap))
	for _, e := range edgeMap {
		if nodeSet[e.SourceID] && nodeSet[e.TargetID] {
			outEdges = append(outEdges, e)
		}
	}

	return &intel.SubGraph{
		RootID:    rootID,
		Nodes:     nodes,
		Edges:     outEdges,
		Truncated: truncated,
	}, nil
}

// GetSubGraph returns a bounded subgraph matching filter criteria.
func (s *Store) GetSubGraph(f intel.GraphFilter) (*intel.SubGraph, error) {
	nodes, err := s.QueryGraphNodes(f)
	if err != nil {
		return nil, err
	}
	if len(nodes) == 0 {
		return &intel.SubGraph{Nodes: []intel.GraphNode{}, Edges: []intel.GraphEdge{}}, nil
	}
	ids := make([]string, len(nodes))
	for i, n := range nodes {
		ids[i] = n.ID
	}
	edges, err := s.QueryGraphEdgesBetween(ids, f.Relations, f.DeterministicOnly)
	if err != nil {
		return nil, err
	}
	return &intel.SubGraph{
		Nodes: nodes,
		Edges: edges,
	}, nil
}

// GetGraphStats returns node/edge counts by kind and relation.
func (s *Store) GetGraphStats() (*intel.GraphStats, error) {
	st := &intel.GraphStats{
		NodesByKind: make(map[string]int),
		EdgesByRel:  make(map[string]int),
	}
	rows, err := s.db.Query(`SELECT kind, COUNT(*) FROM graph_nodes GROUP BY kind`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var k string
		var cnt int
		if err := rows.Scan(&k, &cnt); err == nil {
			st.NodesByKind[k] = cnt
			st.TotalNodes += cnt
		}
	}
	rows.Close()

	erows, err := s.db.Query(`SELECT relation, deterministic, COUNT(*) FROM graph_edges GROUP BY relation, deterministic`)
	if err != nil {
		return nil, err
	}
	for erows.Next() {
		var rel string
		var det, cnt int
		if err := erows.Scan(&rel, &det, &cnt); err == nil {
			st.EdgesByRel[rel] += cnt
			st.TotalEdges += cnt
			if det == 1 {
				st.Deterministic += cnt
			} else {
				st.Inferred += cnt
			}
		}
	}
	erows.Close()

	_ = s.db.QueryRow(`SELECT COUNT(*), COALESCE(MAX(indexed_at), '') FROM graph_index_state`).Scan(&st.IndexedFiles, &st.LastIndexedAt)
	return st, nil
}

// ReplaceIntelFileGraph adapts intel.FileIndexState to ReplaceFileGraph.
func (s *Store) ReplaceIntelFileGraph(filePath string, state intel.FileIndexState, nodes []intel.GraphNode, edges []intel.GraphEdge) error {
	return s.ReplaceFileGraph(filePath, IndexFileState{
		FilePath:  state.FilePath,
		SHA256:    state.SHA256,
		MtimeNS:   state.MtimeNS,
		Language:  state.Language,
		NodeCount: state.NodeCount,
		EdgeCount: state.EdgeCount,
		IndexedAt: state.IndexedAt,
	}, nodes, edges)
}

// GetIntelIndexStates returns tracked index states as intel.FileIndexState.
func (s *Store) GetIntelIndexStates() (map[string]intel.FileIndexState, error) {
	raw, err := s.GetIndexStates()
	if err != nil {
		return nil, err
	}
	out := make(map[string]intel.FileIndexState, len(raw))
	for k, v := range raw {
		out[k] = intel.FileIndexState{
			FilePath:  v.FilePath,
			SHA256:    v.SHA256,
			MtimeNS:   v.MtimeNS,
			Language:  v.Language,
			NodeCount: v.NodeCount,
			EdgeCount: v.EdgeCount,
			IndexedAt: v.IndexedAt,
		}
	}
	return out, nil
}

// GetEdgesForNode returns all incoming and outgoing edges for a node up to limit.
func (s *Store) GetEdgesForNode(nodeID string, rels []intel.EdgeRelation, limit int) ([]intel.GraphEdge, error) {
	return s.incidentEdges([]string{nodeID}, rels, false, limit)
}

func (s *Store) incidentEdges(nodeIDs []string, rels []intel.EdgeRelation, deterministicOnly bool, limit int) ([]intel.GraphEdge, error) {
	if len(nodeIDs) == 0 {
		return nil, nil
	}
	if limit <= 0 {
		limit = 200
	}
	ph := strings.Repeat("?,", len(nodeIDs))
	ph = ph[:len(ph)-1]
	args := make([]any, 0, len(nodeIDs)*2+len(rels)+1)
	for _, id := range nodeIDs {
		args = append(args, id)
	}
	for _, id := range nodeIDs {
		args = append(args, id)
	}
	q := fmt.Sprintf(`SELECT id, source_id, target_id, relation, deterministic, confidence, source, evidence, metadata_json, created_at, updated_at FROM graph_edges WHERE (source_id IN (%s) OR target_id IN (%s))`, ph, ph)
	if len(rels) > 0 {
		rph := strings.Repeat("?,", len(rels))
		rph = rph[:len(rph)-1]
		q += fmt.Sprintf(" AND relation IN (%s)", rph)
		for _, r := range rels {
			args = append(args, string(r))
		}
	}
	if deterministicOnly {
		q += " AND deterministic = 1"
	}
	q += " ORDER BY updated_at DESC LIMIT ?"
	args = append(args, limit)

	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var edges []intel.GraphEdge
	for rows.Next() {
		e, err := scanGraphEdge(rows)
		if err != nil {
			return nil, err
		}
		edges = append(edges, e)
	}
	return edges, rows.Err()
}

func (s *Store) getNodesByIDs(ids []string) ([]intel.GraphNode, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	ph := strings.Repeat("?,", len(ids))
	ph = ph[:len(ph)-1]
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	q := fmt.Sprintf(`SELECT id, kind, name, label, workspace, file_path, start_line, end_line, agent, session_id, status, metadata_json, created_at, updated_at FROM graph_nodes WHERE id IN (%s)`, ph)
	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []intel.GraphNode
	for rows.Next() {
		n, err := scanGraphNode(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

type scanner interface {
	Scan(dest ...any) error
}

func scanGraphNode(sc scanner) (intel.GraphNode, error) {
	var n intel.GraphNode
	var kindStr, metaJSON, createdStr, updatedStr string
	if err := sc.Scan(
		&n.ID, &kindStr, &n.Name, &n.Label, &n.Workspace, &n.FilePath,
		&n.StartLine, &n.EndLine, &n.Agent, &n.SessionID, &n.Status,
		&metaJSON, &createdStr, &updatedStr,
	); err != nil {
		return n, err
	}
	n.Kind = intel.NodeKind(kindStr)
	n.Category = intel.NodeCategory(n.Kind)
	if metaJSON != "" && metaJSON != "{}" {
		_ = json.Unmarshal([]byte(metaJSON), &n.Metadata)
	}
	n.CreatedAt, _ = time.Parse(time.RFC3339Nano, createdStr)
	n.UpdatedAt, _ = time.Parse(time.RFC3339Nano, updatedStr)
	return n, nil
}

func scanGraphEdge(sc scanner) (intel.GraphEdge, error) {
	var e intel.GraphEdge
	var relStr, metaJSON, createdStr, updatedStr string
	var det int
	if err := sc.Scan(
		&e.ID, &e.SourceID, &e.TargetID, &relStr, &det, &e.Confidence,
		&e.Source, &e.Evidence, &metaJSON, &createdStr, &updatedStr,
	); err != nil {
		return e, err
	}
	e.Relation = intel.EdgeRelation(relStr)
	e.Deterministic = det == 1
	if metaJSON != "" && metaJSON != "{}" {
		_ = json.Unmarshal([]byte(metaJSON), &e.Metadata)
	}
	e.CreatedAt, _ = time.Parse(time.RFC3339Nano, createdStr)
	e.UpdatedAt, _ = time.Parse(time.RFC3339Nano, updatedStr)
	return e, nil
}
