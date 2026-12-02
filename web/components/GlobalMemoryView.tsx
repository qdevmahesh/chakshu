'use client';

import React, { useEffect, useState } from 'react';
import { fetchMemoryOverview } from '../lib/api';
import { GlobalMemoryOverview } from '../lib/types';
import { formatTokens, formatCost } from '../lib/format';
import { PersistentMemoryTable } from './PersistentMemoryTable';
import { Brain, AlertTriangle, Layers, Cpu, ShieldAlert, RefreshCw } from 'lucide-react';

interface GlobalMemoryViewProps {
  refreshTick: number;
}

type TierFilter = 'all' | 'user_preference' | 'short_term' | 'workspace_rule';

export const GlobalMemoryView: React.FC<GlobalMemoryViewProps> = ({ refreshTick }) => {
  const [data, setData] = useState<GlobalMemoryOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');

  useEffect(() => {
    let active = true;
    fetchMemoryOverview()
      .then((res) => {
        if (active) {
          setData(res);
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
      <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
        <RefreshCw size={24} className="spin" style={{ marginBottom: 10 }} />
        <div>Scanning global memory hierarchy...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--danger)' }}>
        {error}
      </div>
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
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{overview.total_process_rss_mb.toFixed(1)} MB</div>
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

      {overview.flagged_memory_files > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--danger)' }}>
          <ShieldAlert size={14} />
          <span>{overview.flagged_memory_files} memory file(s) contain potential prompt injections, unsafe commands, or exposed credentials.</span>
        </div>
      )}
    </div>
  );
};
