'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, FileText, GitBranch, ShieldAlert, Sparkles } from 'lucide-react';
import { fetchIntelKnowledge } from '../../lib/api';
import { IntelKnowledgeOverview } from '../../lib/types';

interface KnowledgePanelProps {
  refreshTick?: number;
}

export const KnowledgePanel: React.FC<KnowledgePanelProps> = ({ refreshTick = 0 }) => {
  const [data, setData] = useState<IntelKnowledgeOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchIntelKnowledge()
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load knowledge');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  if (loading && !data) {
    return <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>Loading project knowledge...</div>;
  }
  if (error) {
    return <div style={{ padding: 16, color: '#f87171' }}>{error}</div>;
  }
  if (!data) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Coverage & Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <StatCard icon={<BookOpen size={15} />} label="Doc Coverage" value={`${data.coverage_percent.toFixed(1)}%`} sub={`${data.documented_files}/${data.total_files} files`} />
        <StatCard icon={<FileText size={15} />} label="Instructions" value={String(data.instructions.length)} sub="AGENTS.md / rules" />
        <StatCard icon={<GitBranch size={15} />} label="Decisions" value={String(data.decisions.length)} sub={`${data.constraints.length} constraints`} />
        <StatCard icon={<Sparkles size={15} />} label="Skills" value={String(data.skills.length)} sub={`${data.memories.length} memories`} />
        <StatCard icon={<AlertTriangle size={15} />} label="Knowledge Gaps" value={String(data.knowledge_gaps.length)} sub={`${data.conflicts.length} conflicts/stale`} />
      </div>

      {/* Knowledge Gaps */}
      <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
          <AlertTriangle size={15} color="#f59e0b" /> Evidenced Knowledge Gaps ({data.knowledge_gaps.length})
        </h3>
        {data.knowledge_gaps.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No high-activity undocumented areas detected.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {data.knowledge_gaps.map((gap) => (
              <div key={gap.target_id} style={{ padding: 10, borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: 13 }}>
                  <span>{gap.file_path}</span>
                  <span style={{ fontSize: 11, color: '#f59e0b' }}>
                    {gap.activity_count} edits · {gap.session_count} sessions
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{gap.reason}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Conflicts & Stale Decisions */}
      <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
          <ShieldAlert size={15} color="#f87171" /> Conflicting & Stale Decisions ({data.conflicts.length})
        </h3>
        {data.conflicts.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No conflicting or stale decisions detected.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {data.conflicts.map((c, idx) => (
              <div key={idx} style={{ padding: 10, borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#f87171' }}>
                  {c.kind.replace('_', ' ')} — {c.target}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{c.explanation}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Instructions & Decisions Lists */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 }}>
        <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>Project Instructions ({data.instructions.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {data.instructions.map((inst) => (
              <div key={inst.id} style={{ fontSize: 12, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, border: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600 }}>{inst.label}</div>
                <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{inst.agent || 'universal'}</div>
              </div>
            ))}
          </div>
        </section>

        <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>Decisions & Constraints ({data.decisions.length + data.constraints.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
            {[...data.decisions, ...data.constraints].map((d) => (
              <div key={d.id} style={{ fontSize: 12, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                  <span>{d.label}</span>
                  <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#a78bfa' }}>{d.kind}</span>
                </div>
                {d.file_path && <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{d.file_path}</div>}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

const StatCard: React.FC<{ icon: React.ReactNode; label: string; value: string; sub: string }> = ({ icon, label, value, sub }) => (
  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '12px 14px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
      {icon} {label}
    </div>
    <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{value}</div>
    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{sub}</div>
  </div>
);
