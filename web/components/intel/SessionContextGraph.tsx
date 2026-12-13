'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Crosshair, FileEdit, Eye, Network, ShieldAlert, Wrench } from 'lucide-react';
import { fetchIntelActivity, fetchIntelGraph, fetchIntelImpact } from '../../lib/api';
import { IntelActivityReport, IntelGraphNode, IntelImpactReport } from '../../lib/types';
import { NeuronsGraph } from './NeuronsGraph';

interface SessionContextGraphProps {
  sessionId: string;
  files: string[];
  refreshTick?: number;
}

export const SessionContextGraph: React.FC<SessionContextGraphProps> = ({
  sessionId,
  files,
  refreshTick = 0,
}) => {
  const [nodes, setNodes] = useState<IntelGraphNode[]>([]);
  const [activity, setActivity] = useState<IntelActivityReport | null>(null);
  const [impactTarget, setImpactTarget] = useState<string>(files[0] || '');
  const [impact, setImpact] = useState<IntelImpactReport | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);

  useEffect(() => {
    fetchIntelGraph({ session_id: sessionId, depth: 2, limit: 140 })
      .then((res) => setNodes(res.graph.nodes || []))
      .catch(() => setNodes([]));
    fetchIntelActivity(60)
      .then((rep) => setActivity(rep))
      .catch(() => setActivity(null));
  }, [sessionId, refreshTick]);

  useEffect(() => {
    if (!impactTarget) return;
    setLoadingImpact(true);
    fetchIntelImpact(impactTarget, 3)
      .then((res) => setImpact(res))
      .catch(() => setImpact(null))
      .finally(() => setLoadingImpact(false));
  }, [impactTarget]);

  const sessionInfo = (activity?.sessions || []).find((s) => s.session_id === sessionId);
  const sessionConflicts = (activity?.conflicts || []).filter((c) => (c.sessions || []).includes(sessionId));
  const toolNodes = nodes.filter((n) => n.kind === 'tool_call');
  const errorNodes = nodes.filter((n) => n.kind === 'error');
  const decisionNodes = nodes.filter((n) => n.kind === 'decision' || n.kind === 'constraint');
  const directDeps = impact?.direct_dependents || [];
  const relatedTests = impact?.related_tests || [];
  const relatedDecs = [...(impact?.related_decisions || []), ...(impact?.related_constraints || [])];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Session Intelligence Summary Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        <MiniStat icon={<Wrench size={14} color="#f472b6" />} label="Tool Nodes" value={String(toolNodes.length)} />
        <MiniStat icon={<FileEdit size={14} color="#f59e0b" />} label="Files Modified" value={String(sessionInfo?.modified_files?.length ?? 0)} />
        <MiniStat icon={<Eye size={14} color="#38bdf8" />} label="Files Read" value={String(sessionInfo?.read_files?.length ?? files.length)} />
        <MiniStat icon={<ShieldAlert size={14} color="#a78bfa" />} label="Decisions/Rules" value={String(decisionNodes.length)} />
        <MiniStat icon={<AlertTriangle size={14} color="#ef4444" />} label="Errors / Conflicts" value={`${errorNodes.length} / ${sessionConflicts.length}`} />
      </div>

      {sessionConflicts.length > 0 && (
        <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', fontSize: 12 }}>
          <strong style={{ color: '#f87171' }}>Session Conflict Alert:</strong>{' '}
          {sessionConflicts.map((c) => c.explanation).join(' · ')}
        </div>
      )}

      {/* Session-Scoped Interactive Neurons Graph */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
        <Network size={15} color="#38bdf8" />
        <span>Session Context Graph (click any node or edge for full details & provenance)</span>
      </div>
      <NeuronsGraph
        mode="neurons"
        sessionId={sessionId}
        refreshTick={refreshTick}
        height={540}
        onInspectImpact={(t) => setImpactTarget(t)}
      />

      {/* Quick Session File Impact Explorer */}
      {files.length > 0 && (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
              <Crosshair size={14} color="#38bdf8" />
              <span>File Impact Explorer for This Session</span>
            </div>
            <select
              value={impactTarget}
              onChange={(e) => setImpactTarget(e.target.value)}
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 6, padding: '5px 8px', fontSize: 12, maxWidth: 420 }}
            >
              {files.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>

          {loadingImpact ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Analyzing impact for {impactTarget}...</div>
          ) : impact ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: 12 }}>
              <div style={{ padding: 10, background: 'var(--bg)', borderRadius: 6, border: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>Direct Dependents ({directDeps.length})</div>
                {directDeps.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)' }}>None</div>
                ) : (
                  directDeps.slice(0, 6).map((d) => (
                    <div key={d.target_id} style={{ marginTop: 4 }}>{d.label}</div>
                  ))
                )}
              </div>
              <div style={{ padding: 10, background: 'var(--bg)', borderRadius: 6, border: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>Related Tests ({relatedTests.length})</div>
                {relatedTests.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)' }}>None</div>
                ) : (
                  relatedTests.slice(0, 6).map((t) => (
                    <div key={t.id} style={{ marginTop: 4 }}>{t.file_path || t.label}</div>
                  ))
                )}
              </div>
              <div style={{ padding: 10, background: 'var(--bg)', borderRadius: 6, border: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>Decisions & Constraints ({relatedDecs.length})</div>
                {relatedDecs.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)' }}>None</div>
                ) : (
                  relatedDecs.slice(0, 6).map((d) => (
                    <div key={d.id} style={{ marginTop: 4 }}>{d.label}</div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};

const MiniStat: React.FC<{ icon: React.ReactNode; label: string; value: string }> = ({ icon, label, value }) => (
  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
      {icon} {label}
    </div>
    <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{value}</div>
  </div>
);
