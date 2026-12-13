'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  MarkerType,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from '@dagrejs/dagre';
import {
  ArrowDownUp,
  ArrowLeftRight,
  ArrowRight,
  Crosshair,
  Expand,
  FileCode,
  Filter,
  GitBranch,
  Info,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { fetchIntelGraph, fetchIntelNode } from '../../lib/api';
import {
  IntelGraphEdge,
  IntelGraphNode,
  IntelGraphStats,
} from '../../lib/types';

interface NeuronsGraphProps {
  mode: 'neurons' | 'code';
  sessionId?: string;
  refreshTick?: number;
  height?: number;
  onInspectImpact?: (target: string) => void;
}

const CATEGORY_COLORS: Record<string, { border: string; bg: string; badge: string }> = {
  code: { border: '#38bdf8', bg: 'rgba(56, 189, 248, 0.12)', badge: '#38bdf8' },
  agent: { border: '#f472b6', bg: 'rgba(244, 114, 182, 0.12)', badge: '#f472b6' },
  knowledge: { border: '#a78bfa', bg: 'rgba(167, 139, 250, 0.12)', badge: '#a78bfa' },
};

const RELATION_COLORS: Record<string, string> = {
  MODIFIED: '#f59e0b',
  READ: '#38bdf8',
  ACCESSED: '#60a5fa',
  EXECUTED: '#f472b6',
  PRODUCED: '#ef4444',
  APPROVED: '#10b981',
  IMPORTS: '#06b6d4',
  CALLS: '#22d3ee',
  DEFINES: '#64748b',
  DECISION_AFFECTS: '#a78bfa',
  CONSTRAINT_APPLIES_TO: '#c084fc',
};

function layoutWithDagre(
  rawNodes: IntelGraphNode[],
  rawEdges: IntelGraphEdge[],
  selectedId: string | null,
  selectedEdgeId: string | null,
  connectedIds: Set<string>,
  rankdir: 'LR' | 'TB',
  onExpandClick: (id: string) => void
): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir, nodesep: 42, ranksep: 86 });

  const nodeW = 240;
  const nodeH = 74;

  for (const n of rawNodes) {
    g.setNode(n.id, { width: nodeW, height: nodeH });
  }
  for (const e of rawEdges) {
    if (g.hasNode(e.source_id) && g.hasNode(e.target_id)) {
      g.setEdge(e.source_id, e.target_id);
    }
  }
  dagre.layout(g);

  const nodes: Node[] = rawNodes.map((n) => {
    const pos = g.node(n.id) || { x: 0, y: 0 };
    const cat = n.category || 'code';
    const palette = CATEGORY_COLORS[cat] || CATEGORY_COLORS.code;
    const isSelected = selectedId === n.id;
    const isDimmed = selectedId !== null && !isSelected && !connectedIds.has(n.id);

    const metaParts: string[] = [];
    if (n.agent) metaParts.push(n.agent);
    if (n.metadata?.model && typeof n.metadata.model === 'string') metaParts.push(n.metadata.model);
    if (n.metadata?.duration_ms && typeof n.metadata.duration_ms === 'number') metaParts.push(`${n.metadata.duration_ms}ms`);
    if (n.start_line) metaParts.push(`L${n.start_line}${n.end_line && n.end_line > n.start_line ? `-${n.end_line}` : ''}`);
    if (n.status && n.status !== 'active') metaParts.push(n.status);

    return {
      id: n.id,
      position: { x: pos.x - nodeW / 2, y: pos.y - nodeH / 2 },
      data: {
        label: (
          <div style={{ textAlign: 'left', lineHeight: 1.25 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: palette.badge, letterSpacing: '0.04em' }}>
                {n.kind}
              </span>
              <button
                type="button"
                title="Expand neighborhood from this node"
                onClick={(ev) => {
                  ev.stopPropagation();
                  onExpandClick(n.id);
                }}
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 4,
                  color: 'var(--text-muted)',
                  fontSize: 10,
                  padding: '1px 5px',
                  cursor: 'pointer',
                }}
              >
                + Hop
              </button>
            </div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 212 }}>
              {n.label || n.name}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 212 }}>
              {metaParts.length > 0 ? metaParts.join(' · ') : (n.file_path || n.id)}
            </div>
          </div>
        ),
      },
      style: {
        width: nodeW,
        padding: '8px 10px',
        borderRadius: 8,
        background: 'var(--surface)',
        border: `1.5px solid ${isSelected ? '#fbbf24' : palette.border}`,
        boxShadow: isSelected ? '0 0 0 3px rgba(251, 191, 36, 0.28)' : undefined,
        opacity: isDimmed ? 0.3 : 1,
        cursor: 'pointer',
      },
    };
  });

  const edges: Edge[] = rawEdges.map((e) => {
    const isHighlighted =
      selectedEdgeId === e.id ||
      (selectedId !== null && (e.source_id === selectedId || e.target_id === selectedId));
    const baseColor = RELATION_COLORS[e.relation] || (e.deterministic ? '#64748b' : '#a78bfa');
    return {
      id: e.id,
      source: e.source_id,
      target: e.target_id,
      label: e.relation,
      animated: isHighlighted || !e.deterministic,
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: isHighlighted ? '#fbbf24' : baseColor },
      style: {
        stroke: isHighlighted ? '#fbbf24' : baseColor,
        strokeWidth: isHighlighted ? 2.4 : 1.3,
        strokeDasharray: e.deterministic ? undefined : '4 3',
        opacity: selectedId !== null && !isHighlighted ? 0.2 : 0.9,
      },
      labelStyle: { fontSize: 9, fill: 'var(--text-muted)', fontWeight: 600 },
      labelBgStyle: { fill: 'var(--surface)', fillOpacity: 0.85 },
    };
  });

  return { nodes, edges };
}

export const NeuronsGraph: React.FC<NeuronsGraphProps> = ({
  mode,
  sessionId,
  refreshTick = 0,
  height = 580,
  onInspectImpact,
}) => {
  const [rawNodes, setRawNodes] = useState<IntelGraphNode[]>([]);
  const [rawEdges, setRawEdges] = useState<IntelGraphEdge[]>([]);
  const [stats, setStats] = useState<IntelGraphStats | null>(null);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<string>(mode === 'code' ? 'file,function,method,struct,interface,package,class' : '');
  const [relationFilter, setRelationFilter] = useState<string>('');
  const [detOnly, setDetOnly] = useState<boolean>(mode === 'code');
  const [depth, setDepth] = useState<number>(2);
  const [rankdir, setRankdir] = useState<'LR' | 'TB'>('LR');
  const [rootId, setRootId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<IntelGraphNode | null>(null);
  const [selectedNodeEdges, setSelectedNodeEdges] = useState<IntelGraphEdge[]>([]);
  const [selectedEdge, setSelectedEdge] = useState<IntelGraphEdge | null>(null);

  useEffect(() => {
    if (mode === 'code') {
      setKindFilter('file,function,method,struct,interface,package,class');
      setDetOnly(true);
    } else {
      setKindFilter('');
      setDetOnly(false);
    }
    setRootId('');
    setSelectedNode(null);
    setSelectedEdge(null);
  }, [mode, sessionId]);

  const loadGraph = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchIntelGraph({
        root_id: rootId || undefined,
        session_id: !rootId && sessionId ? sessionId : undefined,
        depth,
        limit: 140,
        q: search.trim() || undefined,
        kinds: kindFilter ? kindFilter.split(',').filter(Boolean) : undefined,
        relations: relationFilter ? [relationFilter] : undefined,
        deterministic_only: detOnly,
      });
      setRawNodes(res.graph.nodes || []);
      setRawEdges(res.graph.edges || []);
      setStats(res.stats || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load graph');
    } finally {
      setLoading(false);
    }
  }, [rootId, sessionId, depth, search, kindFilter, relationFilter, detOnly]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph, refreshTick]);

  const selectNodeById = useCallback(
    async (nodeId: string) => {
      setSelectedEdge(null);
      const local = rawNodes.find((n) => n.id === nodeId) || null;
      if (local) setSelectedNode(local);
      try {
        const detail = await fetchIntelNode(nodeId);
        if (detail.node) setSelectedNode(detail.node);
        setSelectedNodeEdges(detail.edges || []);
      } catch {
        setSelectedNodeEdges([]);
      }
    },
    [rawNodes]
  );

  const handleSelectNode = (_: React.MouseEvent, node: Node) => {
    selectNodeById(node.id);
  };

  const handleSelectEdge = (_: React.MouseEvent, edge: Edge) => {
    const found = rawEdges.find((e) => e.id === edge.id) || null;
    setSelectedEdge(found);
  };

  const handleExpandNeighborhood = useCallback((nodeId: string) => {
    setRootId(nodeId);
    setDepth((d) => Math.max(d, 2));
  }, []);

  const connectedIds = useMemo(() => {
    const set = new Set<string>();
    if (!selectedNode) return set;
    for (const e of rawEdges) {
      if (e.source_id === selectedNode.id) set.add(e.target_id);
      if (e.target_id === selectedNode.id) set.add(e.source_id);
    }
    return set;
  }, [selectedNode, rawEdges]);

  const { nodes, edges } = useMemo(
    () =>
      layoutWithDagre(
        rawNodes,
        rawEdges,
        selectedNode?.id || null,
        selectedEdge?.id || null,
        connectedIds,
        rankdir,
        handleExpandNeighborhood
      ),
    [rawNodes, rawEdges, selectedNode, selectedEdge, connectedIds, rankdir, handleExpandNeighborhood]
  );

  const incomingEdges = useMemo(
    () => (selectedNode ? selectedNodeEdges.filter((e) => e.target_id === selectedNode.id) : []),
    [selectedNode, selectedNodeEdges]
  );
  const outgoingEdges = useMemo(
    () => (selectedNode ? selectedNodeEdges.filter((e) => e.source_id === selectedNode.id) : []),
    [selectedNode, selectedNodeEdges]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Interactive Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '10px 12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 200px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 8px' }}>
          <Search size={14} style={{ color: 'var(--text-muted)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter nodes by name, file, symbol..."
            style={{ background: 'transparent', border: 'none', outline: 'none', color: 'var(--text)', width: '100%', fontSize: 12 }}
          />
        </div>

        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 6, padding: '5px 8px', fontSize: 12 }}
        >
          <option value="">All Node Types</option>
          <option value="file,function,method,struct,interface,package,class">Code Entities</option>
          <option value="agent,session,tool_call,approval">Agent Entities</option>
          <option value="decision,constraint,instruction,memory,skill,error">Knowledge Entities</option>
          <option value="file">Files Only</option>
          <option value="tool_call">Tool Calls Only</option>
          <option value="decision,constraint">Decisions & Constraints</option>
        </select>

        <select
          value={relationFilter}
          onChange={(e) => setRelationFilter(e.target.value)}
          style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 6, padding: '5px 8px', fontSize: 12 }}
        >
          <option value="">All Relationships</option>
          <option value="EXECUTED">EXECUTED</option>
          <option value="MODIFIED">MODIFIED</option>
          <option value="READ">READ</option>
          <option value="PRODUCED">PRODUCED</option>
          <option value="IMPORTS">IMPORTS</option>
          <option value="DEFINES">DEFINES</option>
          <option value="CALLS">CALLS</option>
          <option value="DECISION_AFFECTS">DECISION_AFFECTS</option>
          <option value="CONSTRAINT_APPLIES_TO">CONSTRAINT_APPLIES_TO</option>
        </select>

        <select
          value={depth}
          onChange={(e) => setDepth(Number(e.target.value))}
          title="Neighborhood traversal depth"
          style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 6, padding: '5px 8px', fontSize: 12 }}
        >
          <option value={1}>1 Hop</option>
          <option value={2}>2 Hops</option>
          <option value={3}>3 Hops</option>
        </select>

        <button
          type="button"
          onClick={() => setRankdir((d) => (d === 'LR' ? 'TB' : 'LR'))}
          className="btn-secondary"
          title="Toggle graph layout orientation"
          style={{ fontSize: 12, padding: '5px 8px', display: 'flex', alignItems: 'center', gap: 4 }}
        >
          {rankdir === 'LR' ? <ArrowLeftRight size={12} /> : <ArrowDownUp size={12} />}
          {rankdir === 'LR' ? 'Horizontal' : 'Vertical'}
        </button>

        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer' }}>
          <input type="checkbox" checked={detOnly} onChange={(e) => setDetOnly(e.target.checked)} />
          <Filter size={12} /> Deterministic
        </label>

        {rootId && (
          <button
            onClick={() => setRootId('')}
            className="btn-secondary"
            style={{ fontSize: 12, padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            <X size={12} /> {sessionId ? 'Back to Session' : 'Reset Focus'}
          </button>
        )}

        <button
          onClick={loadGraph}
          className="btn-secondary"
          style={{ fontSize: 12, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
        >
          <RefreshCw size={12} className={loading ? 'spin' : ''} /> Refresh
        </button>

        {stats && (
          <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto' }}>
            {rawNodes.length} nodes · {rawEdges.length} edges (graph total: {stats.total_nodes})
          </span>
        )}
      </div>

      {error && (
        <div style={{ padding: 12, borderRadius: 8, background: 'rgba(239,68,68,0.12)', color: '#f87171', fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Main Canvas + Rich Inspector */}
      <div style={{ display: 'grid', gridTemplateColumns: selectedNode || selectedEdge ? '1fr 380px' : '1fr', gap: 12 }}>
        <div style={{ height, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', position: 'relative' }}>
          {nodes.length === 0 && !loading ? (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', gap: 8, padding: 20, textAlign: 'center' }}>
              <GitBranch size={28} />
              <div>No graph nodes found for this filter. Try increasing hops or clearing filters.</div>
            </div>
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodeClick={handleSelectNode}
              onNodeDoubleClick={(_, n) => handleExpandNeighborhood(n.id)}
              onEdgeClick={handleSelectEdge}
              fitView
              minZoom={0.15}
              maxZoom={2.5}
            >
              <Background gap={18} size={1} />
              <Controls />
              <MiniMap pannable zoomable />
            </ReactFlow>
          )}
        </div>

        {(selectedNode || selectedEdge) && (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, maxHeight: height, overflowY: 'auto' }}>
            {selectedEdge && (
              <div style={{ padding: 10, borderRadius: 6, background: 'var(--bg)', border: '1px solid #fbbf24' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#fbbf24', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Info size={12} /> EDGE PROVENANCE
                  </span>
                  <button onClick={() => setSelectedEdge(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                    <X size={14} />
                  </button>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{selectedEdge.relation}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, wordBreak: 'break-all' }}>
                  {selectedEdge.source_id} → {selectedEdge.target_id}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 6, fontSize: 11 }}>
                  <span style={{ color: selectedEdge.deterministic ? '#34d399' : '#a78bfa', fontWeight: 600 }}>
                    {selectedEdge.deterministic ? 'Deterministic (100%)' : `Inferred (${Math.round(selectedEdge.confidence * 100)}%)`}
                  </span>
                  {selectedEdge.source && <span style={{ color: 'var(--text-muted)' }}>Source: {selectedEdge.source}</span>}
                </div>
                {selectedEdge.evidence && (
                  <div style={{ fontSize: 11, marginTop: 6, padding: 6, background: 'var(--surface)', borderRadius: 4, wordBreak: 'break-word' }}>
                    <strong>Evidence:</strong> {selectedEdge.evidence}
                  </div>
                )}
              </div>
            )}

            {selectedNode && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#38bdf8' }}>
                      {selectedNode.kind} · {selectedNode.category || 'entity'}
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', wordBreak: 'break-word', marginTop: 2 }}>
                      {selectedNode.label || selectedNode.name}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, wordBreak: 'break-all' }}>
                      {selectedNode.id}
                    </div>
                  </div>
                  <button onClick={() => setSelectedNode(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                    <X size={16} />
                  </button>
                </div>

                {selectedNode.file_path && (
                  <div style={{ fontSize: 12, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, border: '1px solid var(--border)' }}>
                    <FileCode size={14} color="#38bdf8" />
                    <span style={{ wordBreak: 'break-all' }}>
                      {selectedNode.file_path}
                      {selectedNode.start_line ? `:${selectedNode.start_line}${selectedNode.end_line && selectedNode.end_line > selectedNode.start_line ? `-${selectedNode.end_line}` : ''}` : ''}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    onClick={() => handleExpandNeighborhood(selectedNode.id)}
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <Expand size={12} /> Focus & Expand
                  </button>
                  {onInspectImpact && (selectedNode.file_path || selectedNode.kind === 'file') && (
                    <button
                      onClick={() => onInspectImpact(selectedNode.file_path || selectedNode.id)}
                      className="btn-secondary"
                      style={{ fontSize: 12, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
                    >
                      <Crosshair size={12} /> Impact Analysis
                    </button>
                  )}
                </div>

                {/* Metadata Details */}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Details & Metadata</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: '4px 8px', fontSize: 11, background: 'var(--bg)', padding: 8, borderRadius: 6, border: '1px solid var(--border)' }}>
                    {selectedNode.agent && (
                      <>
                        <span style={{ color: 'var(--text-muted)' }}>Agent</span>
                        <span>{selectedNode.agent}</span>
                      </>
                    )}
                    {selectedNode.session_id && (
                      <>
                        <span style={{ color: 'var(--text-muted)' }}>Session</span>
                        <span style={{ wordBreak: 'break-all' }}>{selectedNode.session_id}</span>
                      </>
                    )}
                    {selectedNode.status && (
                      <>
                        <span style={{ color: 'var(--text-muted)' }}>Status</span>
                        <span>{selectedNode.status}</span>
                      </>
                    )}
                    <span style={{ color: 'var(--text-muted)' }}>Updated</span>
                    <span>{new Date(selectedNode.updated_at).toLocaleString()}</span>
                    {selectedNode.metadata &&
                      Object.entries(selectedNode.metadata).map(([k, v]) => (
                        <React.Fragment key={k}>
                          <span style={{ color: 'var(--text-muted)' }}>{k}</span>
                          <span style={{ wordBreak: 'break-word' }}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>
                        </React.Fragment>
                      ))}
                  </div>
                </div>

                {/* Outgoing & Incoming Clickable Relationships */}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Outgoing ({outgoingEdges.length}) · Incoming ({incomingEdges.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {outgoingEdges.slice(0, 20).map((e) => (
                      <div
                        key={e.id}
                        onClick={() => selectNodeById(e.target_id)}
                        style={{ fontSize: 11, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, border: '1px solid var(--border)', cursor: 'pointer' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                          <span style={{ color: RELATION_COLORS[e.relation] || 'var(--text)' }}>{e.relation} <ArrowRight size={10} style={{ display: 'inline' }} /></span>
                          <span style={{ color: e.deterministic ? '#34d399' : '#a78bfa' }}>
                            {e.deterministic ? 'deterministic' : `${Math.round(e.confidence * 100)}%`}
                          </span>
                        </div>
                        <div style={{ color: 'var(--text)', wordBreak: 'break-all', marginTop: 2 }}>{e.target_id}</div>
                        {e.evidence && <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>{e.evidence}</div>}
                      </div>
                    ))}
                    {incomingEdges.slice(0, 20).map((e) => (
                      <div
                        key={e.id}
                        onClick={() => selectNodeById(e.source_id)}
                        style={{ fontSize: 11, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, border: '1px solid var(--border)', cursor: 'pointer' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                          <span style={{ color: RELATION_COLORS[e.relation] || 'var(--text)' }}>← {e.relation}</span>
                          <span style={{ color: e.deterministic ? '#34d399' : '#a78bfa' }}>
                            {e.deterministic ? 'deterministic' : `${Math.round(e.confidence * 100)}%`}
                          </span>
                        </div>
                        <div style={{ color: 'var(--text)', wordBreak: 'break-all', marginTop: 2 }}>{e.source_id}</div>
                        {e.evidence && <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>{e.evidence}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
