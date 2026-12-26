'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Summary, SessionSummary } from '../lib/types';
import { SUPPORTED_HARNESSES } from '../lib/agents';
import { SourcesSubTab } from '../lib/router';
import {
  Cpu,
  Package,
  Network,
  CheckCircle2,
  Circle,
  Upload,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { SkeletonCardGrid } from './ui/Skeleton';

const PluginStoreView = dynamic(
  () => import('./PluginStoreView').then((m) => m.PluginStoreView),
  { ssr: false, loading: () => <SkeletonCardGrid count={4} /> }
);

interface AgentSourcesViewProps {
  subTab: SourcesSubTab;
  onSubTabChange: (tab: SourcesSubTab) => void;
  stats: Summary | null;
  sessions: SessionSummary[];
  refreshTick: number;
  onNavigateSessions: () => void;
  onNavigateImport: () => void;
  onNavigateAudit: () => void;
  onNavigateIntel: () => void;
}

export const AgentSourcesView: React.FC<AgentSourcesViewProps> = ({
  subTab,
  onSubTabChange,
  stats,
  sessions,
  refreshTick,
  onNavigateSessions,
  onNavigateImport,
  onNavigateAudit,
  onNavigateIntel,
}) => {
  const harnessMetrics = useMemo(() => {
    const byAgent: Record<string, { sessions: number; calls: number; failures: number }> = {};
    for (const s of sessions) {
      const key = (s.agent || '').toLowerCase();
      if (!byAgent[key]) byAgent[key] = { sessions: 0, calls: 0, failures: 0 };
      byAgent[key].sessions += 1;
      byAgent[key].calls += s.total_calls || 0;
      byAgent[key].failures += s.failed_calls || 0;
    }
    if (stats?.Agents) {
      for (const [name, st] of Object.entries(stats.Agents)) {
        const key = name.toLowerCase();
        if (!byAgent[key]) byAgent[key] = { sessions: 0, calls: 0, failures: 0 };
        byAgent[key].calls = Math.max(byAgent[key].calls, st.TotalCalls || 0);
        byAgent[key].failures = Math.max(byAgent[key].failures, st.FailedCalls || 0);
      }
    }
    return SUPPORTED_HARNESSES.map((h) => {
      const matchKey = Object.keys(byAgent).find(
        (k) => k === h.value || k.includes(h.value) || h.value.includes(k)
      );
      const data = matchKey ? byAgent[matchKey] : null;
      return {
        ...h,
        connected: Boolean(data && (data.sessions > 0 || data.calls > 0)),
        sessions: data?.sessions || 0,
        calls: data?.calls || 0,
        failures: data?.failures || 0,
      };
    }).sort((a, b) => Number(b.connected) - Number(a.connected) || b.calls - a.calls);
  }, [sessions, stats]);

  const connectedHarnesses = useMemo(() => harnessMetrics.filter((h) => h.connected), [harnessMetrics]);
  const idleHarnesses = useMemo(() => harnessMetrics.filter((h) => !h.connected), [harnessMetrics]);
  const connectedCount = connectedHarnesses.length;
  const [showIdle, setShowIdle] = useState<boolean>(false);

  const renderHarnessCard = (h: (typeof harnessMetrics)[number]) => (
    <div key={h.value} className={`ds-card src-card ${h.connected ? 'connected' : ''}`}>
      <div className="src-card-top">
        <div className="src-name">{h.label}</div>
        {h.connected ? (
          <span className="status-pill status-pill-success">
            <CheckCircle2 size={11} /> Detected
          </span>
        ) : (
          <span className="status-pill status-pill-neutral">
            <Circle size={10} /> Idle
          </span>
        )}
      </div>
      <div className="src-slug">adapter: <code>{h.value}</code></div>
      <div className="src-metrics">
        <div>
          <span className="src-m-val">{h.sessions}</span>
          <span className="src-m-lbl">Sessions</span>
        </div>
        <div>
          <span className="src-m-val">{h.calls.toLocaleString()}</span>
          <span className="src-m-lbl">Tool Calls</span>
        </div>
        <div>
          <span className={`src-m-val ${h.failures > 0 ? 'text-danger' : ''}`}>{h.failures}</span>
          <span className="src-m-lbl">Failures</span>
        </div>
      </div>
      <div className="src-card-foot">
        {h.connected ? (
          <button type="button" className="btn-ghost-sm" onClick={onNavigateSessions}>
            Browse sessions <ArrowRight size={12} />
          </button>
        ) : (
          <button type="button" className="btn-ghost-sm" onClick={onNavigateImport}>
            Import transcript <ArrowRight size={12} />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="src-page">
      <div className="ov-header">
        <div>
          <h1 className="ov-title">Agent Sources & Plugins</h1>
          <p className="ov-subtitle">
            Local-first transcript adapters, detected AI coding harnesses, and installed plugin inventory.
          </p>
        </div>
        <div className="ov-controls">
          <button type="button" className="btn-secondary" onClick={onNavigateImport}>
            <Upload size={13} /> Import Logs
          </button>
        </div>
      </div>

      <div className="ds-subtabs" role="tablist" aria-label="Agent source sections">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'harnesses'}
          className={`ds-subtab ${subTab === 'harnesses' ? 'active' : ''}`}
          onClick={() => onSubTabChange('harnesses')}
        >
          <Cpu size={14} /> Agent Harnesses ({connectedCount}/{SUPPORTED_HARNESSES.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'plugins'}
          className={`ds-subtab ${subTab === 'plugins' ? 'active' : ''}`}
          onClick={() => onSubTabChange('plugins')}
        >
          <Package size={14} /> Plugin Store & Inventory
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'intel'}
          className={`ds-subtab ${subTab === 'intel' ? 'active' : ''}`}
          onClick={onNavigateIntel}
        >
          <Network size={14} /> Context & Code Graph
        </button>
      </div>

      {subTab === 'harnesses' && (
        <div>
          {connectedHarnesses.length > 0 && (
            <section className="src-section-block">
              <div className="src-section-header">
                <h2 className="src-section-title">Active & Detected Harnesses ({connectedHarnesses.length})</h2>
              </div>
              <div className="src-grid">{connectedHarnesses.map(renderHarnessCard)}</div>
            </section>
          )}

          {idleHarnesses.length > 0 && (
            <section className="src-section-block">
              <div className="src-section-header">
                <h2 className="src-section-title">Available Integrations ({idleHarnesses.length})</h2>
                {connectedHarnesses.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => setShowIdle((v) => !v)}
                    aria-expanded={showIdle}
                  >
                    {showIdle ? (
                      <>
                        <ChevronUp size={13} /> Hide idle harnesses
                      </>
                    ) : (
                      <>
                        <ChevronDown size={13} /> Show all {idleHarnesses.length} supported harnesses
                      </>
                    )}
                  </button>
                )}
              </div>
              {(showIdle || connectedHarnesses.length === 0) && (
                <div className="src-grid">{idleHarnesses.map(renderHarnessCard)}</div>
              )}
            </section>
          )}
        </div>
      )}

      {subTab === 'plugins' && (
        <PluginStoreView refreshTick={refreshTick} onNavigateToAudit={onNavigateAudit} />
      )}
    </div>
  );
};
