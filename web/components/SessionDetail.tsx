'use client';

import React, { useState, useEffect } from 'react';
import { SessionDetail as SessionDetailType, FileSnapshotRecord, SnapshotDiff } from '../lib/types';
import { fetchSnapshots, fetchSnapshotDiff, fetchSessionDecisions, triggerRollback } from '../lib/api';
import { TraceList } from './TraceList';
import { SessionInvestigationView } from './SessionInvestigationView';
import { SessionTimeline } from './SessionTimeline';
import { MemoryDetailView } from './MemoryDetailView';
import { SessionApprovalsView } from './SessionApprovalsView';
import { SessionContextGraph } from './intel/SessionContextGraph';
import {
  formatDuration,
  formatTokens,
  formatCost,
  formatRelativeTime,
  formatDateTime,
  formatModelName,
  collapseHome,
  getAgentColor,
} from '../lib/format';
import { SessionSubTab } from '../lib/router';
import {
  Copy,
  Check,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Zap,
  FileCode,
  Cpu,
  Coins,
  Share2,
  Folder,
  ShieldCheck,
  KeyRound,
  Terminal,
  Lock,
  EyeOff,
  Layers,
  Brain,
  Network,
  UserCheck,
  Download,
  ArrowLeft,
  Columns3,
  List,
} from 'lucide-react';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { useToast } from './ui/Toast';

interface SessionDetailProps {
  detail: SessionDetailType | null;
  currentSubTab: SessionSubTab;
  onSubTabChange: (tab: SessionSubTab) => void;
  refreshTick?: number;
  onNavigateToSession?: (sessionId: string) => void;
  onBackToSessions?: () => void;
}

export const SessionDetail: React.FC<SessionDetailProps> = ({
  detail,
  currentSubTab,
  onSubTabChange,
  refreshTick = 0,
  onNavigateToSession,
  onBackToSessions,
}) => {
  const [copiedUUID, setCopiedUUID] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [snapshots, setSnapshots] = useState<FileSnapshotRecord[]>([]);
  const [rollbackMsg, setRollbackMsg] = useState<string | null>(null);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [activeDiff, setActiveDiff] = useState<SnapshotDiff | null>(null);
  const [loadingDiffId, setLoadingDiffId] = useState<string | null>(null);
  const [traceSearchJump, setTraceSearchJump] = useState<string>('');
  const [showContextRail, setShowContextRail] = useState<boolean>(false);
  const [traceViewMode, setTraceViewMode] = useState<'investigate' | 'classic'>('investigate');
  const [copiedHandoff, setCopiedHandoff] = useState<boolean>(false);
  const [pendingRollbackSnap, setPendingRollbackSnap] = useState<FileSnapshotRecord | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    const sid = detail?.summary?.session_id;
    if (!sid) {
      setSnapshots([]);
      return;
    }
    fetchSnapshots(sid)
      .then((res) => setSnapshots(res || []))
      .catch(() => setSnapshots([]));
  }, [detail?.summary?.session_id, refreshTick]);

  const credentialAccesses = detail?.credential_accesses || [];
  const credential_accesses = credentialAccesses;

  // Group secret variable accesses by tool (Hooks must always run unconditionally at top)
  const toolSecretsMap = React.useMemo(() => {
    const map: Record<string, { tool: string; variables: Set<string>; types: Set<string>; accesses: typeof credentialAccesses }> = {};
    for (const acc of credentialAccesses) {
      const t = acc.tool || 'unknown';
      if (!map[t]) {
        map[t] = { tool: t, variables: new Set(), types: new Set(), accesses: [] };
      }
      map[t].accesses.push(acc);
      if (acc.variable) {
        map[t].variables.add(acc.variable);
      }
      if (acc.access_type || acc.type) {
        map[t].types.add(acc.access_type || acc.type || 'Secret Access');
      }
    }
    return Object.values(map);
  }, [credentialAccesses]);

  const distinctVariables = React.useMemo(() => {
    const s = new Set<string>();
    for (const acc of credentialAccesses) {
      if (acc.variable) s.add(acc.variable);
    }
    return Array.from(s);
  }, [credentialAccesses]);

  if (!detail) {
    return (
      <div className="session-empty-selection">
        <Clock size={32} className="text-muted" />
        <div className="empty-title">No Session Selected</div>
        <div className="empty-desc">
          Select an agent session from the sidebar to inspect its execution trace, token consumption, and touched files.
        </div>
      </div>
    );
  }

  const { summary, tools = [], calls = [], files = [], risks = [], models = [] } = detail;
  const agentStyle = getAgentColor(summary.agent);

  const primaryModel = summary.primary_model || (models.length > 0 ? models[0].model : '');

  const copyUUID = () => {
    navigator.clipboard?.writeText(summary.session_id).catch(() => {});
    setCopiedUUID(true);
    showToast('Session UUID copied to clipboard', 'success');
    setTimeout(() => setCopiedUUID(false), 1500);
  };

  const copyShareLink = () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}${window.location.pathname}#/sessions/${summary.session_id}/${currentSubTab}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    showToast('Deep link copied to clipboard', 'success');
    setTimeout(() => setCopiedLink(false), 1500);
  };

  const exportSessionJSON = () => {
    const filename = `chakshu-session-${summary.short_session_id}-${new Date().toISOString().slice(0, 10)}.json`;
    const blob = new Blob([JSON.stringify(detail, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderSemanticValue = (val: string) => {
    if (!val) return <code>••••••••</code>;
    if (val.startsWith('[SECRET:')) {
      return (
        <span className="semantic-tag semantic-tag-secret" title="Secret credential">
          <Lock size={11} />
          <code>{val}</code>
        </span>
      );
    }
    if (val.startsWith('[AUTH:')) {
      return (
        <span className="semantic-tag semantic-tag-auth" title="Authentication header">
          <ShieldCheck size={11} />
          <code>{val}</code>
        </span>
      );
    }
    if (val.startsWith('[ENV:')) {
      return (
        <span className="semantic-tag semantic-tag-env" title="Environment variable reference">
          <KeyRound size={11} />
          <code>{val}</code>
        </span>
      );
    }
    return (
      <span className="semantic-tag semantic-tag-config" title="Configuration value">
        <code>{val}</code>
      </span>
    );
  };

  return (
    <div className="session-workspace">
      {/* 1. Hero Command Bar */}
      <div className="session-hero-banner">
        <div className="hero-top-row">
          <div className="hero-identifiers">
            <div className="hero-id-badges">
              {onBackToSessions && (
                <button
                  type="button"
                  onClick={onBackToSessions}
                  className="btn-ghost-sm"
                  title="Return to Sessions Explorer"
                  style={{ marginRight: 4 }}
                >
                  <ArrowLeft size={13} aria-hidden="true" />
                  <span>Sessions</span>
                </button>
              )}
              <h1 className="hero-short-id" style={{ margin: 0 }}>{summary.short_session_id}</h1>
              <span className={`badge badge-agent ${agentStyle.text}`}>{summary.agent}</span>
              {primaryModel && (
                <span className="badge badge-model" title={`Primary model: ${primaryModel}`}>
                  <Cpu size={11} /> {formatModelName(primaryModel)}
                </span>
              )}

              {summary.status === 'active' || summary.is_active ? (
                <span className="badge badge-pending">
                  <Clock size={11} className="pulse-icon" /> In Progress
                </span>
              ) : summary.status === 'failed' || summary.failed_calls > 0 ? (
                <span className="badge badge-fail">
                  <XCircle size={11} /> {summary.failed_calls} Failed
                </span>
              ) : (
                <span className="badge badge-ok">
                  <CheckCircle2 size={11} /> Completed
                </span>
              )}

              {summary.risks_count > 0 && (
                <span className="badge badge-risk">
                  <AlertTriangle size={11} /> {summary.risks_count} Risk
                </span>
              )}

              {summary.reliability_score !== undefined && (
                <span
                  className={`badge ${
                    summary.reliability_label === 'fragile'
                      ? 'badge-fail'
                      : summary.reliability_label === 'moderate'
                      ? 'badge-risk'
                      : 'badge-ok'
                  }`}
                  title="Session Reliability Score (0-100)"
                >
                  Reliability {summary.reliability_score}/100 ({summary.reliability_label || 'clean'})
                </span>
              )}
            </div>

            {/* Prompt / Title */}
            {summary.title && (
              <div className="hero-session-title" title={summary.title}>
                {summary.title}
              </div>
            )}

            {/* UUID & Link actions */}
            <div className="hero-uuid-row">
              <span className="hero-uuid-label">UUID:</span>
              <code className="hero-uuid-text">{summary.session_id}</code>
              <button onClick={copyUUID} className="btn-copy-id" title="Copy full session UUID">
                {copiedUUID ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                <span>{copiedUUID ? 'Copied' : 'Copy'}</span>
              </button>
              <button onClick={copyShareLink} className="btn-copy-id" title="Copy deep link to this session">
                {copiedLink ? <Check size={11} className="text-success" /> : <Share2 size={11} />}
                <span>{copiedLink ? 'Link Copied' : 'Share'}</span>
              </button>
              <button onClick={exportSessionJSON} className="btn-copy-id" title="Export session telemetry as JSON">
                <Download size={11} />
                <span>Export</span>
              </button>
              <button
                onClick={() => setShowContextRail((v) => !v)}
                className="btn-copy-id"
                title="Toggle Right Context & Pills Rail"
              >
                <Brain size={11} />
                <span>{showContextRail ? 'Hide Context Rail' : 'Show Context Rail'}</span>
              </button>
            </div>
          </div>

          {/* Time & CWD right column */}
          <div className="hero-meta-right">
            <div>
              Started: <b>{formatDateTime(summary.start_time)}</b>
              <span className="text-muted"> ({formatRelativeTime(summary.start_time)})</span>
            </div>
            {summary.cwd && (
              <div className="hero-cwd-line" title={summary.cwd}>
                <Folder size={12} className="text-accent" />
                <span>{collapseHome(summary.cwd)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Sub-tabs header */}
        <div className="session-subtabs" role="tablist" aria-label="Session detail sections">
          <button
            type="button"
            role="tab"
            aria-selected={currentSubTab === 'timeline'}
            className={`subtab-button ${currentSubTab === 'timeline' ? 'active' : ''}`}
            onClick={() => onSubTabChange('timeline')}
          >
            <Layers size={13} aria-hidden="true" />
            <span>Timeline (All)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currentSubTab === 'trace'}
            className={`subtab-button ${currentSubTab === 'trace' ? 'active' : ''}`}
            onClick={() => onSubTabChange('trace')}
          >
            <Clock size={13} aria-hidden="true" />
            <span>Execution Trace ({calls.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currentSubTab === 'metrics'}
            className={`subtab-button ${currentSubTab === 'metrics' ? 'active' : ''}`}
            onClick={() => onSubTabChange('metrics')}
          >
            <Zap size={13} aria-hidden="true" />
            <span>Performance & Tokens</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currentSubTab === 'files'}
            className={`subtab-button ${currentSubTab === 'files' ? 'active' : ''}`}
            onClick={() => onSubTabChange('files')}
          >
            <FileCode size={13} aria-hidden="true" />
            <span>Touched Files & Safety ({files.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currentSubTab === 'security'}
            className={`subtab-button ${currentSubTab === 'security' ? 'active' : ''}`}
            onClick={() => onSubTabChange('security')}
          >
            <KeyRound size={13} aria-hidden="true" />
            <span>Secret Variables ({credential_accesses.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currentSubTab === 'memory'}
            className={`subtab-button ${currentSubTab === 'memory' ? 'active' : ''}`}
            onClick={() => onSubTabChange('memory')}
          >
            <Brain size={13} aria-hidden="true" />
            <span>Context & Memory {detail?.memory?.context_report?.utilization_percent ? `(${detail.memory.context_report.utilization_percent}%)` : ''}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currentSubTab === 'approvals'}
            className={`subtab-button ${currentSubTab === 'approvals' ? 'active' : ''}`}
            onClick={() => onSubTabChange('approvals')}
          >
            <UserCheck size={13} aria-hidden="true" />
            <span>Approvals ({detail?.approvals_count ?? 0})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currentSubTab === 'graph'}
            className={`subtab-button ${currentSubTab === 'graph' ? 'active' : ''}`}
            onClick={() => onSubTabChange('graph')}
          >
            <Network size={13} aria-hidden="true" />
            <span>Context Graph</span>
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: showContextRail ? 'minmax(0, 1fr) clamp(290px, 20vw, 360px)' : 'minmax(0, 1fr)',
          gap: 14,
          alignItems: 'start',
        }}
      >
        <div style={{ minWidth: 0 }}>
          {/* Subtab 0: Unified Timeline */}
          {currentSubTab === 'timeline' && (
            <SessionTimeline
              detail={detail}
              snapshots={snapshots}
              onNavigateToSession={onNavigateToSession}
            />
          )}

          {/* Subtab 1: Execution Trace */}
      {currentSubTab === 'trace' && (
        <>
          {(() => {
            const now = Date.now();
            const longJobs = calls.filter((c) => {
              const st = (c.status || '').toLowerCase();
              const running = st === 'pending' || st === '' || (st === 'stale' && summary.is_active);
              if (!running || !c.timestamp) return false;
              return now - new Date(c.timestamp).getTime() >= 15000;
            });
            if (longJobs.length === 0) return null;
            return (
              <div
                style={{
                  marginBottom: 10,
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(59, 130, 246, 0.35)',
                  background: 'rgba(59, 130, 246, 0.08)',
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Clock size={13} /> Active Long-Running Job(s) ({longJobs.length})
                </div>
                {longJobs.slice(0, 3).map((job) => (
                  <div key={job.id} style={{ opacity: 0.9, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>
                      <strong>{job.tool}</strong> — {(job.unwrapped_payload || job.input || '').slice(0, 90)}
                    </span>
                    <span style={{ whiteSpace: 'nowrap' }}>
                      running {formatDuration(Math.max(0, now - new Date(job.timestamp).getTime()))}
                    </span>
                  </div>
                ))}
              </div>
            );
          })()}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
            <div className="segmented-control" role="group" aria-label="Trace view mode">
              <button
                type="button"
                className={`seg-btn ${traceViewMode === 'investigate' ? 'active' : ''}`}
                onClick={() => setTraceViewMode('investigate')}
                aria-pressed={traceViewMode === 'investigate'}
              >
                <Columns3 size={12} aria-hidden="true" /> 3-Panel Investigation
              </button>
              <button
                type="button"
                className={`seg-btn ${traceViewMode === 'classic' ? 'active' : ''}`}
                onClick={() => setTraceViewMode('classic')}
                aria-pressed={traceViewMode === 'classic'}
              >
                <List size={12} aria-hidden="true" /> Waterfall / List
              </button>
            </div>
            <div className="text-xs text-muted" style={{ display: 'flex', gap: 12 }}>
              <span>Duration: <b>{formatDuration(summary.active_duration_ms || summary.wall_duration_ms || 0)}</b></span>
              <span>Tokens: <b>{formatTokens(summary.total_tokens)}</b></span>
              <span>Cost: <b>{formatCost(summary.estimated_cost)}</b></span>
            </div>
          </div>
          {traceViewMode === 'investigate' ? (
            <SessionInvestigationView
              detail={detail}
              initialSearch={traceSearchJump}
              onNavigateToSession={onNavigateToSession}
            />
          ) : (
            <TraceList
              calls={calls}
              sessionIsActive={summary.is_active}
              onNavigateToSession={onNavigateToSession}
              initialSearch={traceSearchJump}
            />
          )}
        </>
      )}

      {/* Subtab 2: Performance & Tokens */}
      {currentSubTab === 'metrics' && (
        <div className="metrics-subtab-container">
          <div className="metrics-cards-grid">
            {/* Tokens card */}
            <div className="metric-box">
              <div className="metric-box-label">
                <span className="flex-center-gap">
                  <Cpu size={13} className="text-accent" /> Token Consumption
                </span>
                {summary.tokens_estimated ? (
                  <span className="badge-subtle">~Estimated</span>
                ) : (
                  <span className="badge-subtle text-success">API Measured</span>
                )}
              </div>
              <div className="metric-box-val">{formatTokens(summary.total_tokens)}</div>
              <div className="metric-box-sub">
                Prompt: {formatTokens(summary.input_tokens)} • Completion: {formatTokens(summary.output_tokens)}
              </div>
            </div>

            {/* Cost card */}
            <div className="metric-box">
              <div className="metric-box-label flex-center-gap">
                <Coins size={13} className="text-warning" /> Estimated API Cost
              </div>
              <div className="metric-box-val text-warning">{formatCost(summary.estimated_cost)}</div>
              <div className="metric-box-sub">
                Blended agent pricing model ({summary.agent})
              </div>
            </div>

            {/* Duration card */}
            <div className="metric-box">
              <div className="metric-box-label flex-center-gap">
                <Clock size={13} /> Duration Breakdown
              </div>
              <div className="metric-box-val">{formatDuration(summary.wall_duration_ms)}</div>
              <div className="metric-box-sub">
                Active tool execution: {formatDuration(summary.active_duration_ms)}
              </div>
            </div>

            {/* Success card */}
            <div className="metric-box">
              <div className="metric-box-label flex-center-gap">
                <CheckCircle2 size={13} className="text-success" /> Tool Success Rate
              </div>
              <div
                className="metric-box-val"
                style={{ color: summary.failed_calls > 0 ? 'var(--danger)' : 'var(--success)' }}
              >
                {(summary.success_rate ?? 0).toFixed(1)}%
              </div>
              <div className="metric-box-sub">
                {summary.failed_calls > 0
                  ? `${summary.failed_calls} failures out of ${summary.completed_calls} calls`
                  : 'All tool operations succeeded'}
              </div>
            </div>
          </div>

          {/* Model-Wise Telemetry Analysis */}
          {models.length > 0 && (
            <div className="model-breakdown-panel">
              <div className="panel-title">
                <Cpu size={14} className="text-accent" />
                <span>Session Model-Wise Analysis ({models.length} {models.length === 1 ? 'model' : 'models'})</span>
              </div>

              <div className="model-grid">
                {models.map((m) => (
                  <div key={m.model} className="model-metric-card">
                    <div className="model-metric-top">
                      <div className="model-name-group">
                        <span className="model-clean-name">{formatModelName(m.model)}</span>
                        <span className="model-raw-tag">{m.model}</span>
                      </div>
                      <span className="model-calls-badge">
                        <b>{m.total_calls}</b> calls ({(m.call_percentage ?? 0).toFixed(1)}%)
                      </span>
                    </div>

                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${Math.max(4, m.call_percentage)}%`, background: '#818cf8' }}
                      />
                    </div>

                    <div className="model-metric-stats">
                      <div>
                        <span className="text-muted text-xs">Tokens: </span>
                        <b>{formatTokens(m.total_tokens)}</b>
                        <span className="text-dim text-xs"> (in: {formatTokens(m.input_tokens)} • out: {formatTokens(m.output_tokens)})</span>
                      </div>
                      <div className="model-cost-val">
                        {formatCost(m.estimated_cost)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tool Distribution */}
          <div className="tool-breakdown-panel">
            <div className="panel-title">
              <Zap size={14} className="text-accent" />
              <span>Tool Usage & Token Distribution</span>
            </div>

            <div className="tool-grid">
              {tools.map((t) => {
                const total = summary.total_calls || 1;
                const pct = Math.round((t.count / total) * 100);
                return (
                  <div key={t.tool} className="tool-metric-card">
                    <div className="tool-metric-top">
                      <span className="tool-card-name">{t.tool}</span>
                      <span className="tool-card-count">
                        <b>{t.count}</b> calls ({pct}%)
                      </span>
                    </div>

                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${pct}%`, background: '#38bdf8' }} />
                    </div>

                    <div className="tool-metric-bottom">
                      <span>~{formatTokens(t.total_tokens)}</span>
                      {t.failures > 0 ? (
                        <span className="text-danger">{t.failures} fail</span>
                      ) : (
                        <span className="text-success">0 fail</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Subtab 3: Touched Files & Safety */}
      {currentSubTab === 'files' && (
        <div className="files-subtab-container">
          {risks.length > 0 && (
            <div className="security-anomalies-card">
              <div className="anomalies-header">
                <AlertTriangle size={15} className="text-danger" />
                <span>Flagged Security Anomalies ({risks.length})</span>
              </div>
              <div className="anomalies-list">
                {risks.map((r, i) => (
                  <div key={i} className="anomaly-item">
                    {r}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="touched-files-card">
            <div className="panel-title">
              <FileCode size={15} className="text-accent" />
              <span>Workspace Files Touched ({files.length})</span>
            </div>

            {files.length === 0 ? (
              <div className="empty-files-text">
                No file modifications or reads explicitly parsed from tool operations in this session.
              </div>
            ) : (
              <div className="files-tags-grid">
                {files.map((f) => (
                  <span key={f} className="file-tag" title={f}>
                    {collapseHome(f)}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="touched-files-card" style={{ marginTop: 14 }}>
            <div className="panel-title">
              <Layers size={15} className="text-accent" />
              <span>Pre-Execution Snapshots &amp; Rollback ({snapshots.length})</span>
            </div>
            {rollbackMsg && (
              <div style={{ fontSize: 12, marginBottom: 8, color: 'var(--accent)' }}>{rollbackMsg}</div>
            )}
            {snapshots.length === 0 ? (
              <div className="empty-files-text">
                No pre-execution snapshots recorded for this session. Configure <code>chakshu snapshot-hook</code> in your PreToolUse hook to enable one-click rollback.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 10px',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{collapseHome(snap.file_path)}</div>
                      <div style={{ opacity: 0.65, fontSize: 11 }}>
                        call={snap.call_id} • {snap.existed ? `sha256:${snap.sha256_before.slice(0, 10)}` : 'new file'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        className="btn-secondary"
                        disabled={loadingDiffId === snap.id}
                        style={{ padding: '4px 10px', fontSize: 11, whiteSpace: 'nowrap' }}
                        onClick={async () => {
                          setLoadingDiffId(snap.id);
                          try {
                            const d = await fetchSnapshotDiff(snap.call_id);
                            setActiveDiff(d);
                          } catch (err) {
                            setRollbackMsg(err instanceof Error ? err.message : 'Failed to load diff');
                          } finally {
                            setLoadingDiffId(null);
                          }
                        }}
                      >
                        {loadingDiffId === snap.id ? 'Loading...' : 'Preview Diff'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={snap.rolled_back || rollingBackId === snap.id}
                        style={{ padding: '4px 10px', fontSize: 11, whiteSpace: 'nowrap' }}
                        onClick={() => setPendingRollbackSnap(snap)}
                      >
                        {snap.rolled_back ? 'Rolled Back' : rollingBackId === snap.id ? 'Rolling back...' : 'Rollback'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeDiff && (
              <div
                style={{
                  marginTop: 14,
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  background: 'var(--bg-secondary, #0b1120)',
                  padding: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>
                    Snapshot Diff: <code>{collapseHome(activeDiff.file_path)}</code>
                    {activeDiff.truncated && <span style={{ marginLeft: 8, color: 'var(--warn)', fontWeight: 500 }}>(truncated to 64KB)</span>}
                  </div>
                  <button
                    className="btn-secondary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() => setActiveDiff(null)}
                  >
                    Close Diff
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warn)', marginBottom: 4 }}>
                      BEFORE (Pre-Execution Snapshot)
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        padding: 10,
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--card-bg)',
                        fontSize: 11,
                        maxHeight: 280,
                        overflow: 'auto',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {activeDiff.existed ? activeDiff.before || '(empty file)' : '(file did not exist before this call)'}
                    </pre>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                      AFTER (Current Workspace File)
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        padding: 10,
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--card-bg)',
                        fontSize: 11,
                        maxHeight: 280,
                        overflow: 'auto',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {activeDiff.after || '(file no longer exists on disk)'}
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {currentSubTab === 'security' && (
        <div className="credential-access-container">
          {/* Header intro banner */}
          <div className="credential-access-intro">
            <KeyRound size={20} className="credential-intro-icon" />
            <div>
              <strong>Secret Variables & Credentials</strong>
              <p>
                Tracks secret variables, API keys, tokens, and authorization credentials accessed during tool executions. Values are safely redacted with Chakshu semantic tags.
              </p>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="secrets-summary-grid">
            <div className="secrets-summary-card">
              <div className="secrets-summary-label">
                <KeyRound size={12} className="text-accent" /> Distinct Secrets
              </div>
              <div className="secrets-summary-val">{distinctVariables.length}</div>
              <div className="secrets-summary-sub">
                {distinctVariables.length === 0 ? 'No secret variables detected' : distinctVariables.join(', ')}
              </div>
            </div>

            <div className="secrets-summary-card">
              <div className="secrets-summary-label">
                <Layers size={12} className="text-warning" /> Total Secret Accesses
              </div>
              <div className="secrets-summary-val">{credential_accesses.length}</div>
              <div className="secrets-summary-sub">Across all tool executions in session</div>
            </div>

            <div className="secrets-summary-card">
              <div className="secrets-summary-label">
                <Terminal size={12} className="text-accent" /> Accessing Tools
              </div>
              <div className="secrets-summary-val">{toolSecretsMap.length}</div>
              <div className="secrets-summary-sub">
                {toolSecretsMap.length === 0 ? 'No tools accessed secrets' : toolSecretsMap.map(t => t.tool).join(', ')}
              </div>
            </div>

            <div className="secrets-summary-card">
              <div className="secrets-summary-label">
                <ShieldCheck size={12} className="text-success" /> Redaction Status
              </div>
              <div className="secrets-summary-val text-success">100% Protected</div>
              <div className="secrets-summary-sub">All sensitive credentials masked</div>
            </div>
          </div>

          {credential_accesses.length === 0 ? (
            <div className="credential-empty-state">
              <ShieldCheck size={28} className="text-success" />
              <div>
                <strong>No Secret Variables Accessed</strong>
                <p>During this session's execution, no tools accessed secret variables, API keys, or credentials.</p>
              </div>
            </div>
          ) : (
            <>
              {/* Section 1: Tool to Secret Variables Mapping */}
              <div className="secrets-section">
                <div className="secrets-section-title">
                  <Terminal size={14} className="text-accent" />
                  <span>Tool to Secret Variables Mapping ({toolSecretsMap.length})</span>
                </div>
                <div className="tool-secrets-grid">
                  {toolSecretsMap.map(({ tool, variables, types, accesses }) => (
                    <div className="tool-secrets-card" key={tool}>
                      <div className="tool-secrets-header">
                        <div className="tool-badge-wrap">
                          <Terminal size={14} className="text-accent" />
                          <code className="tool-name-code">{tool}</code>
                        </div>
                        <span className="badge badge-subtle">{accesses.length} {accesses.length === 1 ? 'access' : 'accesses'}</span>
                      </div>

                      <div className="tool-secrets-body">
                        <div className="tool-meta-row">
                          <span className="tool-meta-label">Secrets Accessed by {tool}:</span>
                          <div className="tool-vars-list">
                            {Array.from(variables).map(v => (
                              <span className="secret-var-pill" key={v}>
                                <KeyRound size={11} /> {v}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="tool-meta-row">
                          <span className="tool-meta-label">Access Methods:</span>
                          <div className="tool-types-list">
                            {Array.from(types).map(t => (
                              <span className="secret-type-tag" key={t}>{t}</span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section 2: List of Variables with Values */}
              <div className="secrets-section">
                <div className="secrets-section-title">
                  <KeyRound size={14} className="text-accent" />
                  <span>Secret Variables Inventory ({credential_accesses.length})</span>
                </div>

                <div className="secrets-table-wrap">
                  <table className="secrets-table">
                    <thead>
                      <tr>
                        <th>Secret Variable</th>
                        <th>Accessing Tool</th>
                        <th>Access Method</th>
                        <th>Redacted Value</th>
                        <th>Time</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {credential_accesses.map((access, index) => (
                        <tr className="secrets-row" key={`${access.timestamp}-${access.tool}-${index}`}>
                          <td>
                            <span className="secret-var-pill">
                              <KeyRound size={11} />
                              <strong>{access.variable || 'SECRET_VAR'}</strong>
                            </span>
                          </td>
                          <td>
                            <code className="secret-tool-code">{access.tool}</code>
                          </td>
                          <td>
                            <span className="secret-type-tag">{access.access_type || access.type || 'Secret'}</span>
                          </td>
                          <td>
                            {renderSemanticValue(access.redacted_value)}
                          </td>
                          <td className="text-muted text-xs">
                            {formatDateTime(access.timestamp)}
                          </td>
                          <td>
                            <span className={`badge ${access.status === 'failed' ? 'badge-fail' : 'badge-ok'}`}>
                              {access.status || 'success'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Subtab 5: Context & Memory */}
      {currentSubTab === 'memory' && (
        <MemoryDetailView
          memory={detail?.memory}
          calls={calls}
          agent={summary.agent}
          primaryModel={primaryModel}
          onJumpToTrace={(q) => {
            setTraceSearchJump(q);
            onSubTabChange('trace');
          }}
          onViewSource={(_sid, callId) => {
            setTraceSearchJump(callId);
            onSubTabChange('trace');
          }}
        />
      )}

      {/* Subtab 6: Human Approvals */}
      {currentSubTab === 'approvals' && (
        <SessionApprovalsView sessionId={summary.session_id} refreshTick={refreshTick} />
      )}

      {/* Subtab 7: Session Context Graph */}
      {currentSubTab === 'graph' && (
        <SessionContextGraph
          sessionId={summary.session_id}
          files={files}
          refreshTick={refreshTick}
        />
      )}
        </div>

        {showContextRail && (
          <aside
            style={{
              border: '1px solid var(--border)',
              borderRadius: 12,
              background: 'var(--card-bg)',
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              position: 'sticky',
              top: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                Context Saturation
              </div>
              {detail?.memory?.context_report ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 700, marginBottom: 5 }}>
                    <span>{detail.memory.context_report.utilization_percent.toFixed(1)}%</span>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                      {formatTokens(detail.memory.context_report.current_context_tokens)} / {formatTokens(detail.memory.context_report.context_capacity_tokens)}
                    </span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${Math.min(100, detail.memory.context_report.utilization_percent)}%`,
                        background:
                          detail.memory.context_report.utilization_percent >= 75
                            ? 'var(--danger)'
                            : detail.memory.context_report.utilization_percent >= 50
                            ? 'var(--warn)'
                            : 'var(--success)',
                      }}
                    />
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Calculating context metrics...</div>
              )}
            </div>

            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                Active Context Pills ({detail?.memory?.files_in_context?.length || 0})
              </div>
              {!detail?.memory?.files_in_context || detail.memory.files_in_context.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No files read into working context yet.</div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {detail.memory.files_in_context.slice(0, 10).map((f) => {
                    const base = f.path.split('/').pop() || f.path;
                    return (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => {
                          setTraceSearchJump(base);
                          onSubTabChange('trace');
                        }}
                        title={`${f.path} (${formatTokens(f.tokens)}, ${f.read_count} reads) — click to filter trace`}
                        style={{
                          fontSize: 11,
                          padding: '3px 8px',
                          borderRadius: 999,
                          border: '1px solid var(--border)',
                          background: 'var(--bg-secondary)',
                          color: 'var(--text)',
                          cursor: 'pointer',
                          maxWidth: '100%',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {base} • {formatTokens(f.tokens)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                Quick Jump
              </div>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 12, padding: '6px 10px', textAlign: 'left' }}
                onClick={() => onSubTabChange('memory')}
              >
                Open Session Mind Map &amp; Memory
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 12, padding: '6px 10px', textAlign: 'left' }}
                onClick={() => onSubTabChange('files')}
              >
                Snapshots &amp; Diffs ({snapshots.length})
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 12, padding: '6px 10px', textAlign: 'left' }}
                onClick={async () => {
                  let memLines: string[] = [];
                  try {
                    const decs = await fetchSessionDecisions({ session: summary.session_id, limit: 25 });
                    memLines = decs
                      .filter((d) => d.user_state !== 'dismissed' && d.status === 'active')
                      .slice(0, 12)
                      .map((d) => `- [${d.memory_type.toUpperCase()}] ${d.title}: ${d.content}`);
                  } catch {
                    // ignore fetch error and export summary/files
                  }
                  const lines = [
                    `# Session Handoff (${summary.short_session_id})`,
                    `- **Agent:** ${summary.agent}${primaryModel ? ` (${primaryModel})` : ''}`,
                    summary.cwd ? `- **Workspace:** ${summary.cwd}` : '',
                    summary.title ? `- **Task:** ${summary.title}` : '',
                    '',
                    '## Active Decisions & Constraints',
                    ...(memLines.length > 0 ? memLines : ['- (None recorded)']),
                    '',
                    `## Touched Files (${files.length})`,
                    ...(files.length > 0 ? files.slice(0, 20).map((f) => `- ${f}`) : ['- (None)']),
                  ].filter((l) => l !== '');
                  navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
                  setCopiedHandoff(true);
                  setTimeout(() => setCopiedHandoff(false), 1800);
                }}
              >
                {copiedHandoff ? 'Handoff Prompt Copied!' : 'Copy Resume Handoff Prompt'}
              </button>
            </div>
          </aside>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingRollbackSnap)}
        title="Confirm File Rollback"
        description={
          pendingRollbackSnap
            ? `Restore "${pendingRollbackSnap.file_path}" to its pre-execution snapshot? This will overwrite the current file contents on disk.`
            : ''
        }
        confirmLabel="Restore Snapshot"
        tone="danger"
        busy={Boolean(pendingRollbackSnap && rollingBackId === pendingRollbackSnap.id)}
        onCancel={() => setPendingRollbackSnap(null)}
        onConfirm={async () => {
          if (!pendingRollbackSnap) return;
          const snap = pendingRollbackSnap;
          setRollingBackId(snap.id);
          try {
            const res = await triggerRollback(snap.call_id);
            setSnapshots((prev) =>
              prev.map((s) => (s.id === snap.id ? { ...s, rolled_back: true } : s))
            );
            const msg = `Rolled back ${res.snapshot.file_path}`;
            setRollbackMsg(msg);
            showToast(msg, 'success');
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Rollback failed';
            setRollbackMsg(msg);
            showToast(msg, 'error');
          } finally {
            setRollingBackId(null);
            setPendingRollbackSnap(null);
          }
        }}
      />
    </div>
  );
};
