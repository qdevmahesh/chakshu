'use client';

import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  type Node,
  type Edge,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { fetchMemoryGraph } from '../lib/api';
import { MemoryGraphEdge, MemoryGraphNode, MemoryGraphResponse } from '../lib/types';
import { useMemoryGraphStore } from '../lib/memoryGraphStore';
import type { ElkLayoutRequest, ElkLayoutResponse } from '../lib/elkLayoutWorker';
import {
  Brain,
  ExternalLink,
  FileCode,
  GitBranch,
  Layers,
  ListChecks,
  Maximize2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wrench,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface MemoryGraphViewProps {
  sessionId?: string;
  refreshTick?: number;
  height?: number;
  onViewSource?: (sessionId: string, callId: string, step?: number) => void;
}

interface AugmentedNode extends MemoryGraphNode {
  aggregatedCount?: number;
  isClusterSummary?: boolean;
  memberNodes?: MemoryGraphNode[];
}

type LodLevel = 'dot' | 'title' | 'full';

type MemoryFlowNodeData = {
  raw: AugmentedNode;
  dimmed?: boolean;
  lod?: LodLevel;
};

const KIND_META: Record<
  string,
  { label: string; color: string; bg: string; icon: React.ReactNode }
> = {
  session: {
    label: 'Session',
    color: '#60a5fa',
    bg: 'rgba(96, 165, 250, 0.14)',
    icon: <Layers size={12} />,
  },
  prompt_task: {
    label: 'Prompt/Task',
    color: '#ec4899',
    bg: 'rgba(236, 72, 153, 0.14)',
    icon: <ListChecks size={12} />,
  },
  constraint: {
    label: 'Constraint',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.14)',
    icon: <ShieldAlert size={12} />,
  },
  decision: {
    label: 'Decision',
    color: '#a78bfa',
    bg: 'rgba(167, 139, 250, 0.14)',
    icon: <GitBranch size={12} />,
  },
  workaround: {
    label: 'Workaround',
    color: '#34d399',
    bg: 'rgba(52, 211, 153, 0.14)',
    icon: <Wrench size={12} />,
  },
  dead_end: {
    label: 'Dead End',
    color: '#f87171',
    bg: 'rgba(248, 113, 113, 0.14)',
    icon: <XCircle size={12} />,
  },
  file: {
    label: 'File',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.14)',
    icon: <FileCode size={12} />,
  },
};

const EDGE_META: Record<string, { label: string; color: string; causal: boolean }> = {
  originated_in: { label: 'generated', color: '#64748b', causal: false },
  touches: { label: 'touches', color: '#38bdf8', causal: false },
  touches_file: { label: 'touches', color: '#38bdf8', causal: false },
  led_to: { label: 'led to', color: '#ec4899', causal: true },
  blocked_by: { label: 'blocked by', color: '#ef4444', causal: true },
  replaced_by: { label: 'replaced by', color: '#10b981', causal: true },
  supersedes: { label: 'supersedes', color: '#f59e0b', causal: true },
  contradicts: { label: 'contradicts', color: '#ef4444', causal: true },
  resolves: { label: 'resolves', color: '#10b981', causal: true },
};

function stripMarkdown(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)$/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^(Constraint|Decision):\s*/i, '')
    .replace(/^#+\s*/, '')
    .trim();
}

const NODE_WIDTH = 224;
const NODE_HEIGHT = 64;

const CompactMemoryNode = memo(function CompactMemoryNode({
  data,
  selected,
}: NodeProps<Node<MemoryFlowNodeData>>) {
  const n = data.raw;
  const lod = data.lod || 'full';
  const meta = KIND_META[n.kind] || {
    label: n.kind,
    color: '#94a3b8',
    bg: 'rgba(148, 163, 184, 0.14)',
    icon: <Brain size={12} />,
  };

  if (lod === 'dot') {
    return (
      <div
        title={stripMarkdown(n.content || n.summary || n.label)}
        style={{
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: data.dimmed ? 0.25 : 1,
        }}
      >
        <Handle type="target" position={Position.Left} style={{ background: meta.color, width: 6, height: 6 }} />
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 999,
            background: 'var(--card-bg)',
            border: `2.5px solid ${meta.color}`,
            color: meta.color,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {meta.icon}
        </div>
        <Handle type="source" position={Position.Right} style={{ background: meta.color, width: 6, height: 6 }} />
      </div>
    );
  }

  return (
    <div
      style={{
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        background: 'var(--card-bg)',
        border: `1px solid ${selected ? meta.color : 'var(--border)'}`,
        borderLeft: `4px solid ${meta.color}`,
        borderRadius: 8,
        padding: '7px 10px',
        color: 'var(--text)',
        fontSize: 12,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: lod === 'title' ? 'center' : 'space-between',
        opacity: data.dimmed ? 0.25 : 1,
      }}
    >
      <Handle type="target" position={Position.Left} style={{ background: meta.color, width: 6, height: 6 }} />
      {lod === 'full' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 9.5,
              fontWeight: 700,
              textTransform: 'uppercase',
              color: meta.color,
            }}
          >
            {meta.icon}
            {meta.label}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {n.aggregatedCount && n.aggregatedCount > 1 && (
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  padding: '0 5px',
                  borderRadius: 999,
                  background: meta.bg,
                  color: meta.color,
                }}
              >
                {n.aggregatedCount}×
              </span>
            )}
            {typeof n.confidence === 'number' && n.confidence > 0 && (
              <span
                title={`Extraction confidence: ${Math.round(n.confidence * 100)}% (parser heuristic match)`}
                style={{
                  fontSize: 9.5,
                  fontWeight: 600,
                  padding: '0 5px',
                  borderRadius: 999,
                  background: 'rgba(148, 163, 184, 0.14)',
                  color: 'var(--text-muted, #94a3b8)',
                }}
              >
                {Math.round(n.confidence * 100)}%
              </span>
            )}
          </div>
        </div>
      )}

      <div
        style={{
          fontWeight: 600,
          fontSize: 11.5,
          lineHeight: 1.25,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
        }}
        title={stripMarkdown(n.content || n.summary || n.label)}
      >
        {stripMarkdown(n.label)}
      </div>
      <Handle type="source" position={Position.Right} style={{ background: meta.color, width: 6, height: 6 }} />
    </div>
  );
});

const nodeTypes = { memoryNode: CompactMemoryNode };

interface SessionBucket {
  sessionId: string;
  label: string;
  agent: string;
  memoryCount: number;
  issueCount: number;
  latestAt: string;
  typeCounts: Record<string, number>;
  sparkPoints: number[];
}

function buildSessionBuckets(graph: MemoryGraphResponse): SessionBucket[] {
  const bySession = new Map<string, SessionBucket>();
  const stepsBySession = new Map<string, number[]>();

  for (const n of graph.nodes) {
    if (!n.session_id) continue;
    let b = bySession.get(n.session_id);
    if (!b) {
      b = {
        sessionId: n.session_id,
        label: n.session_id.length > 10 ? n.session_id.slice(0, 8) : n.session_id,
        agent: n.agent || 'agent',
        memoryCount: 0,
        issueCount: 0,
        latestAt: n.created_at || '',
        typeCounts: {},
        sparkPoints: [],
      };
      bySession.set(n.session_id, b);
    }
    if (n.kind !== 'session' && n.kind !== 'file') {
      b.memoryCount += 1;
      b.typeCounts[n.kind] = (b.typeCounts[n.kind] || 0) + 1;
      const arr = stepsBySession.get(n.session_id) || [];
      arr.push(n.source_step || arr.length + 1);
      stepsBySession.set(n.session_id, arr);
      if (n.kind === 'dead_end' || n.status === 'contradicted') {
        b.issueCount += 1;
      }
      if (n.created_at && n.created_at > b.latestAt) {
        b.latestAt = n.created_at;
      }
    }
    if (n.agent && b.agent === 'agent') {
      b.agent = n.agent;
    }
  }

  for (const [sid, b] of bySession.entries()) {
    const steps = stepsBySession.get(sid) || [];
    const buckets = [0, 0, 0, 0, 0, 0];
    const maxS = Math.max(1, ...steps);
    for (const s of steps) {
      const idx = Math.min(5, Math.floor(((s - 1) / maxS) * 6));
      buckets[idx] += 1;
    }
    b.sparkPoints = buckets;
  }

  return Array.from(bySession.values()).sort((a, b) => (b.latestAt > a.latestAt ? 1 : -1));
}

interface CrossSessionAlert {
  id: string;
  severity: 'critical' | 'warn';
  message: string;
  sessionIds: string[];
}

function buildCrossSessionGraph(raw: MemoryGraphResponse): {
  nodes: AugmentedNode[];
  edges: { id: string; source: string; target: string; relation: string }[];
  alerts: CrossSessionAlert[];
} {
  const buckets = buildSessionBuckets(raw);
  const nodes: AugmentedNode[] = buckets.map((b) => ({
    id: `session:${b.sessionId}`,
    kind: 'session',
    label: `${b.label} (${b.agent})`,
    summary: `${b.memoryCount} memories • ${b.issueCount} alerts`,
    agent: b.agent,
    session_id: b.sessionId,
    aggregatedCount: b.memoryCount,
  }));

  const edges: { id: string; source: string; target: string; relation: string }[] = [];
  const alerts: CrossSessionAlert[] = [];

  // Shared files across >= 2 sessions
  const fileSessions = new Map<string, Set<string>>();
  for (const e of raw.edges) {
    if (e.relation === 'touches' || e.relation === 'touches_file') {
      const mem = raw.nodes.find((n) => n.id === e.source);
      if (mem?.session_id && e.target.startsWith('file:')) {
        const set = fileSessions.get(e.target) || new Set<string>();
        set.add(mem.session_id);
        fileSessions.set(e.target, set);
      }
    }
  }
  for (const [fileId, sids] of fileSessions.entries()) {
    if (sids.size < 2) continue;
    const fNode = raw.nodes.find((n) => n.id === fileId);
    nodes.push({
      id: fileId,
      kind: 'file',
      label: fNode?.label || fileId.replace(/^file:/, ''),
      file_path: fNode?.file_path,
      summary: `Shared across ${sids.size} sessions`,
      aggregatedCount: sids.size,
    });
    for (const sid of sids) {
      edges.push({
        id: `xs_${sid}_${fileId}`,
        source: `session:${sid}`,
        target: fileId,
        relation: 'touches_file',
      });
    }
  }

  // Recurring dead_end / constraint / decision across >= 2 sessions
  const recurring = new Map<string, { kind: string; label: string; sids: Set<string> }>();
  for (const n of raw.nodes) {
    if (!n.session_id || (n.kind !== 'dead_end' && n.kind !== 'constraint')) continue;
    const key = `${n.kind}|${n.label.toLowerCase()}`;
    const entry = recurring.get(key) || { kind: n.kind, label: n.label, sids: new Set<string>() };
    entry.sids.add(n.session_id);
    recurring.set(key, entry);
  }
  for (const [key, entry] of recurring.entries()) {
    if (entry.sids.size < 2) continue;
    const hubId = `recurring:${key}`;
    nodes.push({
      id: hubId,
      kind: entry.kind,
      label: entry.label,
      summary: `Repeated across ${entry.sids.size} sessions`,
      aggregatedCount: entry.sids.size,
    });
    for (const sid of entry.sids) {
      edges.push({
        id: `xs_${sid}_${hubId}`,
        source: `session:${sid}`,
        target: hubId,
        relation: entry.kind === 'dead_end' ? 'blocked_by' : 'led_to',
      });
    }
    alerts.push({
      id: hubId,
      severity: entry.kind === 'dead_end' ? 'critical' : 'warn',
      message: `${entry.kind === 'dead_end' ? 'Dead end' : 'Constraint'} "${entry.label}" repeated across ${entry.sids.size} sessions`,
      sessionIds: Array.from(entry.sids),
    });
  }

  return { nodes, edges, alerts };
}

function buildVisibleGraph(
  raw: MemoryGraphResponse,
  activeSessionId: string | null,
  kindFilter: string,
  densityMode: 'aggregated' | 'expanded',
  collapsedClusters: Record<string, boolean>,
  replayStep: number | null
): {
  nodes: AugmentedNode[];
  edges: { id: string; source: string; target: string; relation: string }[];
  totalEvents: number;
  eventTicks: number[];
  deltaNode: AugmentedNode | null;
} {
  let scopedNodes: AugmentedNode[] = raw.nodes;
  let scopedEdges = raw.edges;

  if (activeSessionId) {
    const sessionNodeId = `session:${activeSessionId}`;
    const memIds = new Set(
      raw.nodes
        .filter((n) => n.session_id === activeSessionId || n.id === sessionNodeId)
        .map((n) => n.id)
    );
    const connectedFiles = new Set<string>();
    for (const e of raw.edges) {
      if (memIds.has(e.source) && e.target.startsWith('file:')) {
        connectedFiles.add(e.target);
      }
    }
    scopedNodes = raw.nodes.filter((n) => memIds.has(n.id) || connectedFiles.has(n.id));
    const allowed = new Set(scopedNodes.map((n) => n.id));
    scopedEdges = raw.edges.filter((e) => allowed.has(e.source) && allowed.has(e.target));
  }

  // Chronological event sequence (Phase 3)
  const memEvents = scopedNodes
    .filter((n) => n.kind !== 'session' && n.kind !== 'file')
    .sort((a, b) => {
      const sa = a.source_step ?? 0;
      const sb = b.source_step ?? 0;
      if (sa !== sb) return sa - sb;
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

  const eventTicks = memEvents.map((m, idx) => m.source_step || idx + 1);
  let deltaNode: AugmentedNode | null = null;

  if (replayStep !== null && memEvents.length >= 2) {
    const clamped = Math.max(1, Math.min(memEvents.length, replayStep));
    const visibleMems = memEvents.slice(0, clamped);
    deltaNode = visibleMems[visibleMems.length - 1] || null;
    const visibleMemIds = new Set(visibleMems.map((n) => n.id));
    const visibleFileIds = new Set<string>();
    for (const e of scopedEdges) {
      if (visibleMemIds.has(e.source) && e.target.startsWith('file:')) {
        visibleFileIds.add(e.target);
      }
    }
    scopedNodes = scopedNodes.filter(
      (n) => n.kind === 'session' || visibleMemIds.has(n.id) || visibleFileIds.has(n.id)
    );
    const allowed = new Set(scopedNodes.map((n) => n.id));
    scopedEdges = scopedEdges.filter((e) => allowed.has(e.source) && allowed.has(e.target));
  }

  if (kindFilter !== 'all') {
    scopedNodes = scopedNodes.filter((n) => n.kind === kindFilter);
    const allowed = new Set(scopedNodes.map((n) => n.id));
    scopedEdges = scopedEdges.filter((e) => allowed.has(e.source) && allowed.has(e.target));
  }

  // Phase 1: Aggregated mode merges similar memories (same kind + label)
  const idRemap = new Map<string, string>();
  if (densityMode === 'aggregated') {
    const grouped = new Map<string, AugmentedNode>();
    for (const n of scopedNodes) {
      if (n.kind === 'session' || n.kind === 'file') {
        grouped.set(n.id, n);
        idRemap.set(n.id, n.id);
        continue;
      }
      const key = `${n.kind}|${n.label.toLowerCase()}`;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, { ...n, aggregatedCount: 1, memberNodes: [n] });
        idRemap.set(n.id, n.id);
      } else {
        existing.aggregatedCount = (existing.aggregatedCount || 1) + 1;
        existing.memberNodes = [...(existing.memberNodes || [existing]), n];
        idRemap.set(n.id, existing.id);
      }
    }
    scopedNodes = Array.from(grouped.values());
  } else {
    for (const n of scopedNodes) idRemap.set(n.id, n.id);
  }

  // Phase 1: Collapsible Type Clusters
  const finalNodes: AugmentedNode[] = [];
  const clusterGroups = new Map<string, AugmentedNode[]>();
  for (const n of scopedNodes) {
    if (collapsedClusters[n.kind] && n.kind !== 'session') {
      const arr = clusterGroups.get(n.kind) || [];
      arr.push(n);
      clusterGroups.set(n.kind, arr);
      idRemap.set(n.id, `cluster:${n.kind}`);
    } else {
      finalNodes.push(n);
    }
  }
  for (const [kind, members] of clusterGroups.entries()) {
    const label = KIND_META[kind]?.label || kind;
    finalNodes.push({
      id: `cluster:${kind}`,
      kind,
      label: `${members.length} ${label} node(s)`,
      summary: `Collapsed group of ${members.length} ${label} nodes. Click "${label}" cluster pill to expand.`,
      aggregatedCount: members.length,
      isClusterSummary: true,
      memberNodes: members,
    });
  }

  // Deduplicate and orient edges Left-to-Right
  const edgeSeen = new Set<string>();
  const finalEdges: { id: string; source: string; target: string; relation: string }[] = [];
  for (const e of scopedEdges) {
    const rawSrc = idRemap.get(e.source) || e.source;
    const rawTgt = idRemap.get(e.target) || e.target;
    const visualSource = e.relation === 'originated_in' ? rawTgt : rawSrc;
    const visualTarget = e.relation === 'originated_in' ? rawSrc : rawTgt;
    if (visualSource === visualTarget) continue;
    const dedupKey = `${visualSource}|${e.relation}|${visualTarget}`;
    if (edgeSeen.has(dedupKey)) continue;
    edgeSeen.add(dedupKey);
    finalEdges.push({
      id: `${e.id}_${visualSource}_${visualTarget}`,
      source: visualSource,
      target: visualTarget,
      relation: e.relation,
    });
  }

  return {
    nodes: finalNodes,
    edges: finalEdges,
    totalEvents: memEvents.length,
    eventTicks,
    deltaNode,
  };
}

export const MemoryGraphView: React.FC<MemoryGraphViewProps> = ({
  sessionId,
  refreshTick = 0,
  height = 560,
  onViewSource,
}) => {
  const {
    graph,
    loading,
    error,
    selectedSessionId,
    kindFilter,
    densityMode,
    collapsedClusters,
    selectedNodeId,
    replayStep,
    positionCache,
    layoutVersion,
    setGraph,
    setLoading,
    setError,
    setSelectedSessionId,
    setKindFilter,
    setDensityMode,
    toggleCluster,
    setSelectedNodeId,
    setReplayStep,
    cachePositions,
    resetLayout,
  } = useMemoryGraphStore();

  const [rfInstance, setRfInstance] = useState<ReactFlowInstance<Node<MemoryFlowNodeData>, Edge> | null>(null);
  const [globalScopeMode, setGlobalScopeMode] = useState<'session' | 'cross_session'>('session');
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [nodeSearch, setNodeSearch] = useState<string>('');
  const [focusChain, setFocusChain] = useState<boolean>(false);
  const [colorMode, setColorMode] = useState<'dark' | 'light'>(() =>
    typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light'
      ? 'light'
      : 'dark'
  );
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncTheme = () => {
      setColorMode(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchMemoryGraph({ sessionId, limit: 200 })
      .then((res) => {
        if (!active) return;
        setGraph(res);
        setError(null);
        setLoading(false);
        if (!sessionId) {
          const buckets = buildSessionBuckets(res);
          const cur = useMemoryGraphStore.getState().selectedSessionId;
          if (!cur || !buckets.some((b) => b.sessionId === cur)) {
            setSelectedSessionId(buckets[0]?.sessionId ?? null);
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load memory graph');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [sessionId, refreshTick, setGraph, setLoading, setError, setSelectedSessionId]);

  const sessionBuckets = useMemo(() => (graph ? buildSessionBuckets(graph) : []), [graph]);
  const activeSession = sessionId || selectedSessionId;
  const isCrossSession = !sessionId && globalScopeMode === 'cross_session';

  const crossSession = useMemo(() => {
    if (!graph) return { nodes: [], edges: [], alerts: [] as CrossSessionAlert[] };
    return buildCrossSessionGraph(graph);
  }, [graph]);

  const visible = useMemo(() => {
    if (!graph) {
      return { nodes: [], edges: [], totalEvents: 0, eventTicks: [], deltaNode: null };
    }
    if (isCrossSession) {
      return {
        nodes: crossSession.nodes,
        edges: crossSession.edges,
        totalEvents: 0,
        eventTicks: [],
        deltaNode: null,
      };
    }
    return buildVisibleGraph(graph, activeSession, kindFilter, densityMode, collapsedClusters, replayStep);
  }, [graph, isCrossSession, crossSession, activeSession, kindFilter, densityMode, collapsedClusters, replayStep]);

  const cacheKey = useMemo(
    () =>
      isCrossSession
        ? 'cross_session'
        : `${activeSession || 'all'}|${densityMode}|${kindFilter}|${Object.keys(collapsedClusters)
            .filter((k) => collapsedClusters[k])
            .sort()
            .join(',')}|${replayStep ?? 'all'}`,
    [isCrossSession, activeSession, densityMode, kindFilter, collapsedClusters, replayStep]
  );

  const cachedPositions = positionCache[cacheKey];

  // Run ELK in a Web Worker whenever positions aren't cached
  useEffect(() => {
    if (visible.nodes.length === 0 || cachedPositions) return;
    const reqId = ++reqIdRef.current;

    if (typeof Worker !== 'undefined') {
      if (!workerRef.current) {
        workerRef.current = new Worker(new URL('../lib/elkLayoutWorker.ts', import.meta.url));
      }
      const worker = workerRef.current;
      const onMessage = (ev: MessageEvent<ElkLayoutResponse>) => {
        if (ev.data.requestId === reqId && !ev.data.error) {
          // 2.2 Bounding-box collision pass to guarantee zero overlapping nodes
          const pos = { ...ev.data.positions };
          const entries = Object.entries(pos).sort((a, b) => a[1].x - b[1].x || a[1].y - b[1].y);
          const padX = 16;
          const padY = 14;
          for (let i = 0; i < entries.length; i++) {
            const [idA, pA] = entries[i];
            for (let j = 0; j < i; j++) {
              const pB = entries[j][1];
              if (Math.abs(pA.x - pB.x) < NODE_WIDTH + padX && Math.abs(pA.y - pB.y) < NODE_HEIGHT + padY) {
                pA.y = pB.y + NODE_HEIGHT + padY;
                pos[idA] = pA;
              }
            }
          }
          cachePositions(cacheKey, pos);
        }
      };
      worker.addEventListener('message', onMessage);
      const payload: ElkLayoutRequest = {
        requestId: reqId,
        nodes: visible.nodes.map((n) => ({ id: n.id, width: NODE_WIDTH, height: NODE_HEIGHT })),
        edges: visible.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
      };
      worker.postMessage(payload);
      return () => {
        worker.removeEventListener('message', onMessage);
      };
    }
  }, [visible.nodes, visible.edges, cachedPositions, cacheKey, cachePositions, layoutVersion]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!cachedPositions || !rfInstance) return;
    const t = setTimeout(() => {
      rfInstance.fitView({ padding: 0.18, duration: 220 });
    }, 30);
    return () => clearTimeout(t);
  }, [cacheKey, cachedPositions, rfInstance]);

  const { flowNodes, flowEdges, selectedNode, relatedNodes } = useMemo(() => {
    const neighborIds = new Set<string>();
    if (selectedNodeId) {
      neighborIds.add(selectedNodeId);
      for (const e of visible.edges) {
        if (e.source === selectedNodeId) neighborIds.add(e.target);
        if (e.target === selectedNodeId) neighborIds.add(e.source);
      }
    }

    const lod: LodLevel = zoomLevel < 0.5 ? 'dot' : zoomLevel < 0.82 ? 'title' : 'full';
    const q = nodeSearch.trim().toLowerCase();

    const activeNodes =
      focusChain && selectedNodeId
        ? visible.nodes.filter((n) => neighborIds.has(n.id))
        : visible.nodes;
    const activeNodeSet = new Set(activeNodes.map((n) => n.id));

    const posMap = cachedPositions || {};
    const flowNodes: Node<MemoryFlowNodeData>[] = activeNodes.map((n, idx) => {
      const matchesSearch =
        !q ||
        n.label.toLowerCase().includes(q) ||
        (n.summary && n.summary.toLowerCase().includes(q)) ||
        (n.file_path && n.file_path.toLowerCase().includes(q));
      const dimmed =
        (selectedNodeId ? !neighborIds.has(n.id) : false) || (q ? !matchesSearch : false);
      return {
        id: n.id,
        type: 'memoryNode',
        position: posMap[n.id] || { x: (idx % 4) * 260, y: Math.floor(idx / 4) * 90 },
        data: {
          raw: n,
          dimmed,
          lod,
        },
      };
    });

    const flowEdges: Edge[] = visible.edges
      // 1.1 Hide session fan-out (originated_in) edges unless the session node itself is selected
      .filter((e) => {
        if (!activeNodeSet.has(e.source) || !activeNodeSet.has(e.target)) return false;
        if (e.relation !== 'originated_in') return true;
        return selectedNodeId === e.source || selectedNodeId === e.target;
      })
      .map((e) => {
        const meta = EDGE_META[e.relation] || { label: e.relation.replace('_', ' '), color: '#64748b', causal: false };
        const isHighlighted =
          !selectedNodeId || e.source === selectedNodeId || e.target === selectedNodeId;
        const showLabel =
          meta.causal &&
          (hoveredEdgeId === e.id ||
            (selectedNodeId && (e.source === selectedNodeId || e.target === selectedNodeId)) ||
            zoomLevel >= 1.05);
        return {
          id: e.id,
          type: 'smoothstep',
          source: e.source,
          target: e.target,
          label: showLabel ? meta.label : undefined,
          style: {
            stroke: meta.color,
            strokeWidth: meta.causal ? (isHighlighted ? 2.4 : 1.2) : 1,
            strokeDasharray: meta.causal ? undefined : '4 4',
            opacity: selectedNodeId
              ? isHighlighted
                ? meta.causal
                  ? 1
                  : 0.55
                : 0.12
              : meta.causal
              ? 0.95
              : 0.22,
          },
          labelStyle: { fill: meta.color, fontSize: 10, fontWeight: 700 },
          labelBgStyle: { fill: 'var(--card-bg)', fillOpacity: 0.92 },
          markerEnd: meta.causal ? { type: MarkerType.ArrowClosed, color: meta.color } : undefined,
        };
      });

    const selectedNode = visible.nodes.find((n) => n.id === selectedNodeId) || null;
    const relatedNodes = selectedNode
      ? visible.nodes.filter((n) => n.id !== selectedNode.id && neighborIds.has(n.id))
      : [];

    return { flowNodes, flowEdges, selectedNode, relatedNodes };
  }, [visible.nodes, visible.edges, cachedPositions, selectedNodeId, hoveredEdgeId, zoomLevel, nodeSearch, focusChain]);

  if (loading && !graph) {
    return (
      <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
        <RefreshCw size={22} className="spin" style={{ marginBottom: 8 }} />
        <div>Running ELK layout for session mind map...</div>
      </div>
    );
  }

  if (error) {
    return <div style={{ padding: '24px 20px', textAlign: 'center', color: 'var(--danger)' }}>{error}</div>;
  }

  if (!graph || graph.nodes.length === 0) {
    return (
      <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        No memory nodes or edges have been extracted yet for this scope.
      </div>
    );
  }

  const showSessionSidebar = !sessionId && !isCrossSession && sessionBuckets.length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Phase 4: Cross-Session Alerts Panel */}
      {!sessionId && crossSession.alerts.length > 0 && (
        <div
          style={{
            border: '1px solid rgba(239, 68, 68, 0.4)',
            background: 'rgba(239, 68, 68, 0.08)',
            borderRadius: 8,
            padding: '8px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            fontSize: 12,
          }}
        >
          <div style={{ fontWeight: 700, color: '#f87171', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldAlert size={14} /> Cross-Session Intelligence Alerts ({crossSession.alerts.length})
          </div>
          {crossSession.alerts.slice(0, 3).map((al) => (
            <div key={al.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span>{al.message}</span>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 10.5, padding: '2px 7px' }}
                onClick={() => {
                  setGlobalScopeMode('cross_session');
                  setSelectedNodeId(al.id);
                }}
              >
                Inspect in Super-Graph
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Phase 1 & 4 Controls: Scope + Density + Filters + Fit/Reset */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {!sessionId && (
            <div style={{ display: 'flex', gap: 4, marginRight: 6 }}>
              <button
                type="button"
                onClick={() => setGlobalScopeMode('session')}
                className={`nav-tab-btn ${globalScopeMode === 'session' ? 'active' : ''}`}
                style={{ fontSize: 11.5, padding: '4px 9px' }}
              >
                Session Map
              </button>
              <button
                type="button"
                onClick={() => setGlobalScopeMode('cross_session')}
                className={`nav-tab-btn ${globalScopeMode === 'cross_session' ? 'active' : ''}`}
                style={{ fontSize: 11.5, padding: '4px 9px' }}
              >
                Cross-Session Super-Nodes
              </button>
            </div>
          )}
          <div style={{ display: 'flex', gap: 4, marginRight: 6 }}>
            <button
              type="button"
              onClick={() => setDensityMode('aggregated')}
              className={`nav-tab-btn ${densityMode === 'aggregated' ? 'active' : ''}`}
              style={{ fontSize: 11.5, padding: '4px 9px' }}
            >
              Aggregated
            </button>
            <button
              type="button"
              onClick={() => setDensityMode('expanded')}
              className={`nav-tab-btn ${densityMode === 'expanded' ? 'active' : ''}`}
              style={{ fontSize: 11.5, padding: '4px 9px' }}
            >
              Expanded
            </button>
          </div>
          {(['all', 'prompt_task', 'decision', 'constraint', 'workaround', 'dead_end', 'file'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={`nav-tab-btn ${kindFilter === k ? 'active' : ''}`}
              style={{ fontSize: 11, padding: '3px 8px' }}
            >
              {k === 'all' ? 'All' : KIND_META[k]?.label || k}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="text"
            value={nodeSearch}
            onChange={(e) => setNodeSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && nodeSearch.trim()) {
                const q = nodeSearch.trim().toLowerCase();
                const hit = flowNodes.find((fn) => fn.data.raw.label.toLowerCase().includes(q));
                if (hit) {
                  setSelectedNodeId(hit.id);
                  rfInstance?.setCenter(hit.position.x + NODE_WIDTH / 2, hit.position.y + NODE_HEIGHT / 2, {
                    zoom: 1.15,
                    duration: 300,
                  });
                }
              }
            }}
            placeholder="Jump to node..."
            style={{
              fontSize: 11.5,
              padding: '4px 8px',
              borderRadius: 6,
              border: '1px solid var(--border)',
              background: 'var(--card-bg)',
              color: 'var(--text)',
              width: 135,
            }}
          />
          {selectedNodeId && (
            <button
              type="button"
              className={`nav-tab-btn ${focusChain ? 'active' : ''}`}
              style={{ fontSize: 11, padding: '4px 8px' }}
              onClick={() => setFocusChain((v) => !v)}
              title="Focus mode: show only the selected node's connected chain"
            >
              {focusChain ? 'Show All' : 'Focus Chain'}
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: 11, padding: '4px 7px', display: 'inline-flex', alignItems: 'center', gap: 3 }}
            onClick={() => rfInstance?.zoomIn({ duration: 180 })}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn size={12} />
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: 11, padding: '4px 7px', display: 'inline-flex', alignItems: 'center', gap: 3 }}
            onClick={() => rfInstance?.zoomOut({ duration: 180 })}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut size={12} />
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: 11, padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            onClick={() => rfInstance?.fitView({ padding: 0.2, duration: 250 })}
          >
            <Maximize2 size={12} /> Fit
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: 11, padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            onClick={() => resetLayout(cacheKey)}
          >
            <RotateCcw size={12} /> Reset Layout
          </button>
        </div>
      </div>

      {/* Collapsible Type Cluster Bar */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11 }}>
        <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Clusters:</span>
        {(['prompt_task', 'decision', 'constraint', 'workaround', 'dead_end', 'file'] as const).map((k) => {
          const isCollapsed = !!collapsedClusters[k];
          return (
            <button
              key={k}
              type="button"
              onClick={() => toggleCluster(k)}
              className="btn-secondary"
              style={{
                fontSize: 10.5,
                padding: '2px 8px',
                opacity: isCollapsed ? 0.65 : 1,
                borderColor: isCollapsed ? KIND_META[k]?.color : undefined,
              }}
              title={isCollapsed ? `Expand ${KIND_META[k]?.label}` : `Collapse ${KIND_META[k]?.label} into group`}
            >
              {isCollapsed ? `+ ${KIND_META[k]?.label}` : `− ${KIND_META[k]?.label}`}
            </button>
          );
        })}
      </div>

      {/* Phase 3: Event-Based Time-Travel Scrubber */}
      {visible.totalEvents >= 2 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '7px 12px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--card-bg)',
            fontSize: 11.5,
          }}
        >
          <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>Event Replay</span>
          <input
            type="range"
            min={1}
            max={visible.totalEvents}
            value={replayStep ?? visible.totalEvents}
            onChange={(e) => setReplayStep(Number(e.target.value))}
            style={{ flex: 1 }}
            aria-label="Replay session events"
          />
          <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            Event {replayStep ?? visible.totalEvents} / {visible.totalEvents}
          </span>
          {visible.deltaNode && (
            <span className="badge-tag" style={{ fontSize: 10 }}>
              + {visible.deltaNode.label}
            </span>
          )}
          {replayStep !== null && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '2px 8px', fontSize: 11 }}
              onClick={() => setReplayStep(null)}
            >
              Live
            </button>
          )}
        </div>
      )}

      {/* Main Split: Session Rail + Canvas + Right-Hand Inspector */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: [showSessionSidebar ? '220px' : '', '1fr', selectedNode ? '320px' : '']
            .filter(Boolean)
            .join(' '),
          gap: 12,
          height,
        }}
      >
        {showSessionSidebar && (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 10,
              background: 'var(--card-bg)',
              overflowY: 'auto',
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
              Sessions ({sessionBuckets.length})
            </div>
            {sessionBuckets.map((b) => {
              const active = selectedSessionId === b.sessionId;
              return (
                <button
                  key={b.sessionId}
                  type="button"
                  onClick={() => setSelectedSessionId(b.sessionId)}
                  style={{
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                    background: active ? 'var(--accent-subtle)' : 'transparent',
                    color: 'var(--text)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontWeight: 700, fontSize: 12 }}>{b.label}</span>
                    <span className="badge-tag" style={{ fontSize: 9.5 }}>{b.agent}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ whiteSpace: 'nowrap' }}>{b.memoryCount} nodes</span>
                    {b.sparkPoints.length > 0 && (
                      <svg width="46" height="14" viewBox="0 0 46 14" aria-hidden="true">
                        {b.sparkPoints.map((v, i) => {
                          const maxV = Math.max(1, ...b.sparkPoints);
                          const h = Math.max(2, Math.round((v / maxV) * 12));
                          return (
                            <rect
                              key={i}
                              x={i * 8}
                              y={14 - h}
                              width={5}
                              height={h}
                              rx={1}
                              fill={active ? '#60a5fa' : '#64748b'}
                            />
                          );
                        })}
                      </svg>
                    )}
                    {b.issueCount > 0 && (
                      <span style={{ color: '#f87171', fontWeight: 600 }}>{b.issueCount} alerts</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {Object.entries(b.typeCounts)
                      .sort((a, c) => c[1] - a[1])
                      .slice(0, 3)
                      .map(([k, cnt]) => (
                        <span
                          key={k}
                          style={{
                            fontSize: 9.5,
                            padding: '1px 5px',
                            borderRadius: 4,
                            background: KIND_META[k]?.bg || 'rgba(148,163,184,0.14)',
                            color: KIND_META[k]?.color || 'var(--text-muted)',
                            fontWeight: 600,
                          }}
                        >
                          {KIND_META[k]?.label || k}: {cnt}
                        </span>
                      ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div
          style={{
            border: '1px solid var(--border)',
            borderRadius: 10,
            overflow: 'hidden',
            background: 'var(--bg-secondary)',
            height: '100%',
          }}
        >
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            onInit={setRfInstance}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onEdgeMouseEnter={(_, edge) => setHoveredEdgeId(edge.id)}
            onEdgeMouseLeave={() => setHoveredEdgeId(null)}
            onMoveEnd={(_, viewport) => setZoomLevel(viewport.zoom)}
            onPaneClick={() => setSelectedNodeId(null)}
            onlyRenderVisibleElements
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.2}
            maxZoom={1.8}
          >
            <Background
              gap={18}
              size={1}
              color={colorMode === 'light' ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 163, 184, 0.14)'}
            />
            <Controls />
            <MiniMap
              pannable
              zoomable
              nodeColor={(n) => {
                const raw = (n.data as MemoryFlowNodeData | undefined)?.raw;
                return (raw && KIND_META[raw.kind]?.color) || '#64748b';
              }}
              style={{ background: 'var(--card-bg)' }}
            />
          </ReactFlow>
        </div>

        {/* Phase 2: Right-Hand Split-Pane Inspector */}
        {selectedNode && (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 14,
              background: 'var(--card-bg)',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="badge-tag">{selectedNode.kind.toUpperCase()}</span>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '2px 6px' }}
                onClick={() => setSelectedNodeId(null)}
                aria-label="Close inspector"
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{selectedNode.label}</div>
            {selectedNode.summary && (
              <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>{selectedNode.summary}</div>
            )}
            {selectedNode.content && (
              <div style={{ fontSize: 12.5, lineHeight: 1.45, opacity: 0.92, whiteSpace: 'pre-wrap' }}>
                {selectedNode.content}
              </div>
            )}

            {onViewSource && selectedNode.session_id && selectedNode.source_call_id && (
              <button
                type="button"
                className="btn-secondary"
                style={{
                  fontSize: 12,
                  padding: '6px 10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
                onClick={() =>
                  onViewSource(selectedNode.session_id!, selectedNode.source_call_id!, selectedNode.source_step)
                }
              >
                <ExternalLink size={13} />
                View Source (Step #{selectedNode.source_step || '?'})
              </button>
            )}

            {relatedNodes.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                  Related Nodes ({relatedNodes.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {relatedNodes.map((rn) => (
                    <button
                      key={rn.id}
                      type="button"
                      onClick={() => setSelectedNodeId(rn.id)}
                      className="btn-secondary"
                      style={{ fontSize: 11, padding: '3px 7px' }}
                    >
                      {rn.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                fontSize: 11.5,
                color: 'var(--text-muted)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                borderTop: '1px solid var(--border)',
                paddingTop: 10,
              }}
            >
              {selectedNode.status && <div>Status: <b>{selectedNode.status}</b></div>}
              {typeof selectedNode.confidence === 'number' && selectedNode.confidence > 0 && (
                <div>Confidence: <b>{Math.round(selectedNode.confidence * 100)}%</b></div>
              )}
              {selectedNode.agent && <div>Agent: <b>{selectedNode.agent}</b></div>}
              {selectedNode.file_path && <div style={{ wordBreak: 'break-all' }}>File: {selectedNode.file_path}</div>}
              {selectedNode.source_call_id && <div>Call ID: {selectedNode.source_call_id}</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
