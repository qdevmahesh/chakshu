'use client';

import React, { useEffect, useState } from 'react';
import { Activity, AlertOctagon, Clock, FileEdit, Eye } from 'lucide-react';
import { fetchIntelActivity } from '../../lib/api';
import { IntelActivityReport } from '../../lib/types';

interface AgentActivityPanelProps {
  mode: 'live' | 'history';
  refreshTick?: number;
}

export const AgentActivityPanel: React.FC<AgentActivityPanelProps> = ({ mode, refreshTick = 0 }) => {
  const [data, setData] = useState<IntelActivityReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const windowMins = mode === 'live' ? 15 : 60 * 24 * 7;
    fetchIntelActivity(windowMins)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load activity');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, refreshTick]);

  if (loading && !data) {
    return <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>Loading agent activity...</div>;
  }
  if (error) {
    return <div style={{ padding: 16, color: '#f87171' }}>{error}</div>;
  }
  if (!data) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Conflicts */}
      <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
          <AlertOctagon size={15} color="#f87171" /> Potential Conflicts ({data.conflicts.length})
        </h3>
        {data.conflicts.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            No concurrent file modification or shared dependency conflicts detected.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {data.conflicts.map((c, idx) => (
              <div key={idx} style={{ padding: 10, borderRadius: 6, background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.35)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: '#f87171' }}>
                  <span>{c.kind.replace('_', ' ').toUpperCase()} — {c.target}</span>
                  <span>{c.severity.toUpperCase()}</span>
                </div>
                <div style={{ fontSize: 12, marginTop: 4 }}>{c.explanation}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  Agents: {c.agents.join(', ')} · Sessions: {c.sessions.join(', ')}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sessions */}
      <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
          {mode === 'live' ? <Activity size={15} color="#34d399" /> : <Clock size={15} color="#38bdf8" />}
          {mode === 'live' ? `Active & Recent Sessions (${data.active_count} active)` : `Historical Sessions (${data.sessions.length})`}
        </h3>
        {data.sessions.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No session activity recorded in the graph yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {data.sessions.map((s) => (
              <div key={s.session_node_id} style={{ padding: 10, borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, fontWeight: 600 }}>
                  <span>{s.label}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                    {s.active && <span style={{ color: '#34d399', fontWeight: 700 }}>● ACTIVE</span>}
                    <span style={{ color: 'var(--text-muted)' }}>{s.tool_count} tool calls</span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 16, marginTop: 6, fontSize: 11, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <FileEdit size={12} color="#f59e0b" /> Modified: {s.modified_files.length > 0 ? s.modified_files.join(', ') : 'none'}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Eye size={12} color="#38bdf8" /> Read: {s.read_files.length} files
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
