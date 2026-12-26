'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { fetchMemoryOverview, fetchSessionDecisions, updateSessionDecisionState } from '../lib/api';
import { GlobalMemoryOverview, SessionMemoryRecord } from '../lib/types';
import { formatTokens, formatCost } from '../lib/format';
import { PersistentMemoryTable } from './PersistentMemoryTable';
import { Brain, AlertTriangle, Layers, Cpu, ShieldAlert, RefreshCw, Network } from 'lucide-react';
import { SkeletonCardGrid, SkeletonTable } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';

const MemoryGraphView = dynamic(
  () => import('./MemoryGraphView').then((m) => m.MemoryGraphView),
  {
    ssr: false,
    loading: () => (
      <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading memory graph...
      </div>
    ),
  }
);

interface GlobalMemoryViewProps {
  refreshTick: number;
}

type TierFilter = 'all' | 'user_preference' | 'short_term' | 'workspace_rule';

export const GlobalMemoryView: React.FC<GlobalMemoryViewProps> = ({ refreshTick }) => {
  const [data, setData] = useState<GlobalMemoryOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [decisions, setDecisions] = useState<SessionMemoryRecord[]>([]);
  const [decisionTypeFilter, setDecisionTypeFilter] = useState<string>('all');
  const [ledgerViewMode, setLedgerViewMode] = useState<'ledger' | 'mindmap'>('ledger');
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [updatingDecisionId, setUpdatingDecisionId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchMemoryOverview(),
      fetchSessionDecisions({ limit: 100 }).catch((err) => {
        if (active) {
          setDecisionError(err instanceof Error ? err.message : 'Failed to load decisions');
        }
        return [] as SessionMemoryRecord[];
      }),
    ])
      .then(([res, decs]) => {
        if (active) {
          setData(res);
          setDecisions(decs || []);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load global memory');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  if (loading && !data) {
    return (
      <div style={{ padding: '8px 0' }}>
        <SkeletonCardGrid count={4} />
        <SkeletonTable rows={5} cols={4} />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        tone="error"
        icon={<AlertTriangle size={20} />}
        title="Unable to load global memory"
        description={error}
      />
    );
  }

  const overview = data!;
  const items = overview.persistent_memory_bank || [];
  const filteredItems = tierFilter === 'all' ? items : items.filter((it) => (it.memory_tier || 'workspace_rule') === tierFilter);
  const tierCounts = overview.tier_counts || {};
  const tierTokens = overview.tier_tokens || {};
  const conflicts = overview.conflicts || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '16px 0' }}>
      {/* Top-Level View Switcher */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => setLedgerViewMode('ledger')}
            className={`nav-tab-btn ${ledgerViewMode === 'ledger' ? 'active' : ''}`}
            style={{ fontSize: 13, padding: '6px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Layers size={14} />
            Memory Overview &amp; Ledger
          </button>
          <button
            type="button"
            onClick={() => setLedgerViewMode('mindmap')}
            className={`nav-tab-btn ${ledgerViewMode === 'mindmap' ? 'active' : ''}`}
            style={{ fontSize: 13, padding: '6px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Network size={14} />
            Neural Mind Map
          </button>
        </div>
      </div>

      {ledgerViewMode === 'mindmap' ? (
        <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '20px' }}>
          <MemoryGraphView refreshTick={refreshTick} height={600} />
        </div>
      ) : (
        <>
      {/* Top Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
        <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Global Memory Files</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{overview.total_memory_files}</div>
          <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{formatTokens(overview.total_memory_tokens)} total tokens</div>
        </div>
        <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Baseline Prompt Tax</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4, color: 'var(--warn)' }}>{formatCost(overview.total_memory_tax_usd)}</div>
          <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>Estimated per 100 turns</div>
        </div>
        <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Security &amp; Conflicts</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4, color: overview.flagged_memory_files > 0 || conflicts.length > 0 ? 'var(--danger)' : 'var(--success)' }}>
            {overview.flagged_memory_files + conflicts.length}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{overview.flagged_memory_files} flagged • {conflicts.length} conflicts</div>
        </div>
        <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Cpu size={12} /> Active Agent RAM
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{(overview.total_process_rss_mb ?? 0).toFixed(1)} MB</div>
          <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{overview.active_processes_count} running process(es)</div>
        </div>
      </div>

      {/* Cross-Memory Conflicts Alert */}
      {conflicts.length > 0 && (
        <div style={{ background: 'var(--warn-subtle)', border: '1px solid var(--warn)', borderRadius: 12, padding: '14px 18px' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--warn)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <AlertTriangle size={16} /> Cross-Memory Conflicts Detected
          </div>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {conflicts.map((c, idx) => (
              <li key={idx}>{c}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Memory Hierarchy Filter Tabs & Inspector Table */}
      <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Brain size={18} className="text-accent" />
            Global Memory Hierarchy
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'all', label: `All (${items.length})` },
                { id: 'user_preference', label: `User Preferences (${tierCounts.user_preference || 0} • ${formatTokens(tierTokens.user_preference || 0)})` },
                { id: 'short_term', label: `Short-Term & Auto (${tierCounts.short_term || 0} • ${formatTokens(tierTokens.short_term || 0)})` },
                { id: 'workspace_rule', label: `Workspace Rules (${tierCounts.workspace_rule || 0} • ${formatTokens(tierTokens.workspace_rule || 0)})` },
              ] as { id: TierFilter; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setTierFilter(t.id)}
                className={`nav-tab-btn ${tierFilter === t.id ? 'active' : ''}`}
                style={{ fontSize: 12, padding: '6px 10px' }}
              >
                <Layers size={12} /> {t.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
          Click any memory source row to inspect its extracted sections and secret-redacted content preview.
        </div>

        <PersistentMemoryTable
          items={filteredItems}
          emptyMessage="No memory files found in this hierarchy tier."
        />
      </div>

      {/* Extracted Session Decisions, Constraints & Workarounds Ledger */}
      <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={18} className="text-accent" />
            Decision &amp; Constraint Ledger ({decisions.filter((d) => d.user_state !== 'dismissed').length})
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['all', 'constraint', 'decision', 'workaround', 'dead_end'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setDecisionTypeFilter(t)}
                className={`nav-tab-btn ${decisionTypeFilter === t ? 'active' : ''}`}
                style={{ fontSize: 12, padding: '5px 10px' }}
              >
                {t === 'all' ? 'All' : t.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <>
            {decisionError && (
              <div style={{ fontSize: 12, color: 'var(--danger)', marginBottom: 10 }}>{decisionError}</div>
            )}
            {decisions.filter((d) => d.user_state !== 'dismissed' && (decisionTypeFilter === 'all' || d.memory_type === decisionTypeFilter)).length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '16px 0' }}>
                No extracted decisions or constraints match this filter yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {decisions
                  .filter((d) => d.user_state !== 'dismissed' && (decisionTypeFilter === 'all' || d.memory_type === decisionTypeFilter))
                  .map((d) => (
                    <div
                      key={d.id}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        padding: '10px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="badge-tag">{d.memory_type.toUpperCase()}</span>
                          <span style={{ fontWeight: 700, fontSize: 13 }}>{d.title}</span>
                          {d.status && d.status !== 'active' && (
                            <span
                              className={`incident-threat-badge ${
                                d.status === 'contradicted' ? 'threat-badge-critical' : 'threat-badge-medium'
                              }`}
                            >
                              {d.status.toUpperCase()}
                            </span>
                          )}
                          {d.user_state !== 'unreviewed' && (
                            <span style={{ fontSize: 11, opacity: 0.8 }}>[{d.user_state}]</span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {(['pinned', 'verified', 'dismissed'] as const).map((st) => (
                            <button
                              key={st}
                              className="btn-secondary"
                              disabled={updatingDecisionId === d.id}
                              style={{ padding: '2px 8px', fontSize: 11 }}
                              onClick={async () => {
                                setUpdatingDecisionId(d.id);
                                setDecisionError(null);
                                try {
                                  await updateSessionDecisionState(d.id, st);
                                  setDecisions((prev) =>
                                    prev.map((item) => (item.id === d.id ? { ...item, user_state: st } : item))
                                  );
                                } catch (err) {
                                  setDecisionError(err instanceof Error ? err.message : 'Failed to update decision state');
                                } finally {
                                  setUpdatingDecisionId(null);
                                }
                              }}
                            >
                              {st === 'pinned' ? 'Pin' : st === 'verified' ? 'Verify' : 'Dismiss'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div style={{ fontSize: 12.5, opacity: 0.9 }}>{d.content}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                        <span>agent: {d.agent || 'unknown'}</span>
                        <span>session: {d.session_id}</span>
                        {d.source_call_id && <span>call: {d.source_call_id}</span>}
                        <span>trigger: {d.triggered_by}</span>
                        {d.file_path && <span>file: {d.file_path}</span>}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </>
      </div>

      {overview.flagged_memory_files > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--danger)' }}>
          <ShieldAlert size={14} />
          <span>{overview.flagged_memory_files} memory file(s) contain potential prompt injections, unsafe commands, or exposed credentials.</span>
        </div>
      )}
        </>
      )}
    </div>
  );
};
