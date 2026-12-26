'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  Summary,
  SessionSummary,
  ApprovalEvent,
  SkillIntelOverview,
  UICall,
} from '../lib/types';
import {
  formatDuration,
  formatTokens,
  formatCost,
  formatRelativeTime,
  formatModelName,
  collapseHome,
} from '../lib/format';
import { fetchApprovals, fetchSkillIntelOverview } from '../lib/api';
import { MainView } from '../lib/router';
import {
  Layers,
  Activity,
  Terminal,
  AlertTriangle,
  Coins,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  UserCheck,
  Award,
  Upload,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import { EmptyState } from './ui/EmptyState';
import { SkeletonCardGrid, SkeletonTable } from './ui/Skeleton';

type TimeRange = 'all' | '24h' | '7d' | '30d';

interface OverviewDashboardProps {
  stats: Summary | null;
  sessions: SessionSummary[];
  auditCalls: UICall[];
  loading?: boolean;
  refreshTick: number;
  onSelectSession: (sessionId: string) => void;
  onNavigate: (view: MainView) => void;
  onNavigateSessionsWithFilter: (status: 'all' | 'active' | 'failed' | 'risk') => void;
  onNavigateSecurityTab: (tab: 'overview' | 'approvals' | 'threats') => void;
}

function getTimeRangeMs(range: TimeRange): number | null {
  if (range === '24h') return 24 * 3600 * 1000;
  if (range === '7d') return 7 * 24 * 3600 * 1000;
  if (range === '30d') return 30 * 24 * 3600 * 1000;
  return null;
}

function computeDelta(curr: number, prev: number): { label: string; direction: 'up' | 'down' | 'flat' } | null {
  if (prev === 0 && curr === 0) return null;
  if (prev === 0) return { label: `+${curr} vs prev`, direction: 'up' };
  const pct = Math.round(((curr - prev) / prev) * 100);
  if (pct === 0) return { label: '0% vs prev', direction: 'flat' };
  return {
    label: `${pct > 0 ? '+' : ''}${pct}% vs prev`,
    direction: pct > 0 ? 'up' : 'down',
  };
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  stats,
  sessions,
  auditCalls,
  loading = false,
  refreshTick,
  onSelectSession,
  onNavigate,
  onNavigateSessionsWithFilter,
  onNavigateSecurityTab,
}) => {
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [recentApprovals, setRecentApprovals] = useState<ApprovalEvent[]>([]);
  const [skillOverview, setSkillOverview] = useState<SkillIntelOverview | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchApprovals({ limit: 5, order: 'desc' }).catch(() => null),
      fetchSkillIntelOverview(false).catch(() => null),
    ]).then(([approvalsRes, skillRes]) => {
      if (cancelled) return;
      if (approvalsRes?.items) setRecentApprovals(approvalsRes.items);
      if (skillRes) setSkillOverview(skillRes);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const {
    filteredSessions,
    prevSessions,
    totalCalls,
    failedCalls,
    errorRate,
    totalCost,
    activeCount,
    securityCount,
    prevTotalCalls,
    prevErrorRate,
    prevTotalCost,
    prevSecurityCount,
  } = useMemo(() => {
    const now = Date.now();
    const windowMs = getTimeRangeMs(timeRange);

    const inCurrent: SessionSummary[] = [];
    const inPrev: SessionSummary[] = [];

    for (const s of sessions) {
      const ts = new Date(s.end_time || s.start_time).getTime();
      if (!windowMs || isNaN(ts)) {
        inCurrent.push(s);
      } else if (now - ts <= windowMs) {
        inCurrent.push(s);
      } else if (now - ts <= windowMs * 2) {
        inPrev.push(s);
      }
    }

    const sumSessions = (list: SessionSummary[]) => {
      let calls = 0;
      let failed = 0;
      let cost = 0;
      let active = 0;
      let risks = 0;
      for (const s of list) {
        calls += s.total_calls || 0;
        failed += s.failed_calls || 0;
        cost += s.estimated_cost || 0;
        if (s.is_active || s.status === 'active' || s.pending_calls > 0) active++;
        risks += s.risks_count || 0;
      }
      const errRate = calls > 0 ? (failed / calls) * 100 : 0;
      return { calls, failed, cost, active, risks, errRate };
    };

    const curr = sumSessions(inCurrent);
    const prev = sumSessions(inPrev);

    // For 'all', prefer authoritative global stats where available
    const finalCalls = timeRange === 'all' && stats ? stats.TotalCalls : curr.calls;
    const finalFailed = timeRange === 'all' && stats ? stats.FailedCalls : curr.failed;
    const finalErrRate = finalCalls > 0 ? (finalFailed / finalCalls) * 100 : 0;
    const finalSecurity = timeRange === 'all' && stats ? stats.RisksDetected : curr.risks;

    return {
      filteredSessions: inCurrent,
      prevSessions: inPrev,
      totalCalls: finalCalls,
      failedCalls: finalFailed,
      errorRate: finalErrRate,
      totalCost: curr.cost,
      activeCount: curr.active,
      securityCount: finalSecurity,
      prevTotalCalls: prev.calls,
      prevErrorRate: prev.errRate,
      prevTotalCost: prev.cost,
      prevSecurityCount: prev.risks,
    };
  }, [sessions, stats, timeRange]);

  const recentSessions = useMemo(() => {
    return [...filteredSessions]
      .sort((a, b) => {
        const tA = new Date(a.end_time || a.start_time).getTime() || 0;
        const tB = new Date(b.end_time || b.start_time).getTime() || 0;
        return tB - tA;
      })
      .slice(0, 8);
  }, [filteredSessions]);

  const recentFailures = useMemo(() => {
    return filteredSessions
      .filter((s) => s.status === 'failed' || s.failed_calls > 0)
      .sort((a, b) => (b.failed_calls || 0) - (a.failed_calls || 0))
      .slice(0, 5);
  }, [filteredSessions]);

  const topTools = useMemo(() => {
    if (!stats?.ToolCounts) return [];
    const entries = Object.entries(stats.ToolCounts)
      .filter(([name]) => Boolean(name))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const maxCount = entries[0]?.[1] || 1;
    return entries.map(([name, count]) => ({
      name,
      count,
      pct: Math.max(6, Math.round((count / maxCount) * 100)),
    }));
  }, [stats]);

  // Compact Activity Timeline (last 12 buckets based on real session timestamps)
  const activityBuckets = useMemo(() => {
    const bucketCount = 12;
    const now = Date.now();
    const spanMs =
      timeRange === '24h'
        ? 24 * 3600 * 1000
        : timeRange === '7d'
        ? 7 * 24 * 3600 * 1000
        : timeRange === '30d'
        ? 30 * 24 * 3600 * 1000
        : 7 * 24 * 3600 * 1000;
    const stepMs = spanMs / bucketCount;
    const buckets = Array.from({ length: bucketCount }, (_, i) => {
      const start = now - spanMs + i * stepMs;
      const d = new Date(start);
      const label =
        timeRange === '24h'
          ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
          : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      return { start, end: start + stepMs, count: 0, failures: 0, label };
    });

    for (const s of sessions) {
      const ts = new Date(s.end_time || s.start_time).getTime();
      if (isNaN(ts)) continue;
      const idx = Math.floor((ts - (now - spanMs)) / stepMs);
      if (idx >= 0 && idx < bucketCount) {
        buckets[idx].count += 1;
        if (s.failed_calls > 0 || s.status === 'failed') {
          buckets[idx].failures += 1;
        }
      }
    }
    const max = Math.max(1, ...buckets.map((b) => b.count));
    return buckets.map((b) => ({
      ...b,
      heightPct: b.count > 0 ? Math.max(12, Math.round((b.count / max) * 100)) : 4,
    }));
  }, [sessions, timeRange]);

  const showDelta = timeRange !== 'all';
  const sessionsDelta = showDelta ? computeDelta(filteredSessions.length, prevSessions.length) : null;
  const callsDelta = showDelta ? computeDelta(totalCalls, prevTotalCalls) : null;
  const costDelta = showDelta ? computeDelta(Math.round(totalCost * 1000), Math.round(prevTotalCost * 1000)) : null;
  const securityDelta = showDelta ? computeDelta(securityCount, prevSecurityCount) : null;
  const errDelta = showDelta ? computeDelta(Math.round(errorRate * 10), Math.round(prevErrorRate * 10)) : null;

  const renderDelta = (delta: { label: string; direction: 'up' | 'down' | 'flat' } | null, invertGood = false) => {
    if (!delta) return null;
    const tone =
      delta.direction === 'flat'
        ? 'neutral'
        : (delta.direction === 'up') !== invertGood
        ? 'good'
        : 'bad';
    return (
      <span className={`ov-delta ov-delta-${tone}`}>
        {delta.direction === 'up' ? (
          <TrendingUp size={11} aria-hidden="true" />
        ) : delta.direction === 'down' ? (
          <TrendingDown size={11} aria-hidden="true" />
        ) : (
          <Minus size={11} aria-hidden="true" />
        )}
        <span>{delta.label}</span>
      </span>
    );
  };

  if (loading && sessions.length === 0 && !stats) {
    return (
      <div className="ov-page">
        <div className="ov-header">
          <div>
            <h1 className="ov-title">Observability Overview</h1>
            <p className="ov-subtitle">
              Loading local telemetry, session metrics, and security posture…
            </p>
          </div>
        </div>
        <SkeletonCardGrid count={6} />
        <SkeletonTable rows={6} cols={6} />
      </div>
    );
  }

  return (
    <div className="ov-page">
      {/* Header Row with Time Range Selector */}
      <div className="ov-header">
        <div>
          <h1 className="ov-title">Observability Overview</h1>
          <p className="ov-subtitle">
            Real-time health, execution cost, security posture, and tool usage across your local AI agents.
          </p>
        </div>

        <div className="ov-controls">
          <div className="segmented-control" role="group" aria-label="Time range filter">
            {(
              [
                { id: '24h', label: '24h' },
                { id: '7d', label: '7d' },
                { id: '30d', label: '30d' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`seg-btn ${timeRange === opt.id ? 'active' : ''}`}
                onClick={() => setTimeRange(opt.id)}
                aria-pressed={timeRange === opt.id}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onNavigate('imports')}
          >
            <Upload size={13} aria-hidden="true" />
            <span>Import JSONL</span>
          </button>
        </div>
      </div>

      {/* 6 Summary Metric Cards */}
      <div className="ov-kpi-grid">
        <button
          type="button"
          className="ov-kpi-card"
          onClick={() => onNavigateSessionsWithFilter('all')}
        >
          <div className="ov-kpi-top">
            <span className="ov-kpi-label">Total Sessions</span>
            <Layers size={15} className="text-accent" aria-hidden="true" />
          </div>
          <div className="ov-kpi-value">{filteredSessions.length.toLocaleString()}</div>
          <div className="ov-kpi-foot">
            <span className="ov-kpi-hint">Recorded agent runs</span>
            {renderDelta(sessionsDelta)}
          </div>
        </button>

        <button
          type="button"
          className="ov-kpi-card"
          onClick={() => onNavigateSessionsWithFilter('active')}
        >
          <div className="ov-kpi-top">
            <span className="ov-kpi-label">Active Sessions</span>
            <Activity size={15} className="text-success" aria-hidden="true" />
          </div>
          <div className="ov-kpi-value">{activeCount.toLocaleString()}</div>
          <div className="ov-kpi-foot">
            <span className="ov-kpi-hint">Running or recent (5m)</span>
            {activeCount > 0 && <span className="ov-live-pill">Live</span>}
          </div>
        </button>

        <button
          type="button"
          className="ov-kpi-card"
          onClick={() => onNavigate('calls')}
        >
          <div className="ov-kpi-top">
            <span className="ov-kpi-label">Tool Calls</span>
            <Terminal size={15} className="text-accent" aria-hidden="true" />
          </div>
          <div className="ov-kpi-value">{totalCalls.toLocaleString()}</div>
          <div className="ov-kpi-foot">
            <span className="ov-kpi-hint">Executed tool invocations</span>
            {renderDelta(callsDelta)}
          </div>
        </button>

        <button
          type="button"
          className={`ov-kpi-card ${errorRate > 10 ? 'ov-kpi-warn' : ''}`}
          onClick={() => onNavigateSessionsWithFilter('failed')}
        >
          <div className="ov-kpi-top">
            <span className="ov-kpi-label">Error Rate</span>
            <AlertTriangle
              size={15}
              className={errorRate > 10 ? 'text-danger' : 'text-warn'}
              aria-hidden="true"
            />
          </div>
          <div className="ov-kpi-value">{errorRate.toFixed(1)}%</div>
          <div className="ov-kpi-foot">
            <span className="ov-kpi-hint">{failedCalls.toLocaleString()} failed calls</span>
            {renderDelta(errDelta, true)}
          </div>
        </button>

        <button
          type="button"
          className="ov-kpi-card"
          onClick={() => onNavigate('sessions')}
        >
          <div className="ov-kpi-top">
            <span className="ov-kpi-label">Total Cost</span>
            <Coins size={15} className="text-warn" aria-hidden="true" />
          </div>
          <div className="ov-kpi-value">{formatCost(totalCost)}</div>
          <div className="ov-kpi-foot">
            <span className="ov-kpi-hint">Estimated token spend</span>
            {renderDelta(costDelta, true)}
          </div>
        </button>

        <button
          type="button"
          className={`ov-kpi-card ${securityCount > 0 ? 'ov-kpi-danger' : ''}`}
          onClick={() => onNavigateSecurityTab('threats')}
        >
          <div className="ov-kpi-top">
            <span className="ov-kpi-label">Security Events</span>
            <ShieldAlert
              size={15}
              className={securityCount > 0 ? 'text-danger' : 'text-success'}
              aria-hidden="true"
            />
          </div>
          <div className="ov-kpi-value">{securityCount.toLocaleString()}</div>
          <div className="ov-kpi-foot">
            <span className="ov-kpi-hint">
              {stats ? `${stats.CriticalRisks} crit · ${stats.HighRisks} high` : 'Risk detections'}
            </span>
            {renderDelta(securityDelta, true)}
          </div>
        </button>
      </div>

      {/* Main 2-Column Actionable Grid */}
      <div className="ov-main-grid">
        {/* Left: Recent Agent Sessions + Activity Timeline */}
        <div className="ov-col-primary">
          <section className="ds-card">
            <div className="ds-card-header">
              <div>
                <h2 className="ds-card-title">Recent Agent Sessions</h2>
                <p className="ds-card-desc">Click any session to open the 3-panel trace investigation view.</p>
              </div>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => onNavigate('sessions')}
              >
                <span>View all</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>

            {recentSessions.length === 0 ? (
              <EmptyState
                compact
                icon={<Layers size={20} />}
                title="No sessions in this period"
                description="Run an AI agent monitored by Chakshu or import a JSONL transcript to start investigating."
                action={
                  <button
                    type="button"
                    className="btn-primary-sm"
                    onClick={() => onNavigate('imports')}
                  >
                    <Upload size={13} /> Import Session
                  </button>
                }
              />
            ) : (
              <div className="ui-table-scroll">
                <table className="ds-table">
                  <thead>
                    <tr>
                      <th>Session / Agent</th>
                      <th>Status</th>
                      <th className="num">Duration</th>
                      <th className="num">Calls</th>
                      <th className="num">Tokens</th>
                      <th className="num">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentSessions.map((s) => {
                      const isActive = s.is_active || s.status === 'active' || s.pending_calls > 0;
                      const isFailed = s.status === 'failed' || s.failed_calls > 0;
                      const isRisk = s.status === 'risk' || s.risks_count > 0;
                      return (
                        <tr
                          key={s.session_id}
                          className="ds-table-row-clickable"
                          onClick={() => onSelectSession(s.session_id)}
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectSession(s.session_id);
                            }
                          }}
                        >
                          <td>
                            <div className="ov-sess-cell">
                              <div className="ov-sess-title" title={s.title || s.session_id}>
                                {s.title || collapseHome(s.cwd) || s.short_session_id}
                              </div>
                              <div className="ov-sess-sub">
                                <span className="mono-id">{s.short_session_id}</span>
                                <span className="dot-sep">·</span>
                                <span>{s.agent}</span>
                                {s.primary_model && (
                                  <>
                                    <span className="dot-sep">·</span>
                                    <span>{formatModelName(s.primary_model)}</span>
                                  </>
                                )}
                                <span className="dot-sep">·</span>
                                <span>{formatRelativeTime(s.end_time || s.start_time)}</span>
                              </div>
                            </div>
                          </td>
                          <td>
                            {isActive ? (
                              <span className="status-pill status-pill-info">
                                <Clock size={11} aria-hidden="true" /> Active
                              </span>
                            ) : isFailed ? (
                              <span className="status-pill status-pill-danger">
                                <XCircle size={11} aria-hidden="true" /> {s.failed_calls} Failed
                              </span>
                            ) : isRisk ? (
                              <span className="status-pill status-pill-warn">
                                <AlertTriangle size={11} aria-hidden="true" /> {s.risks_count} Risk
                              </span>
                            ) : (
                              <span className="status-pill status-pill-success">
                                <CheckCircle2 size={11} aria-hidden="true" /> Completed
                              </span>
                            )}
                          </td>
                          <td className="num mono-cell">{formatDuration(s.active_duration_ms || s.wall_duration_ms || 0)}</td>
                          <td className="num mono-cell">{s.total_calls}</td>
                          <td className="num mono-cell">{formatTokens(s.total_tokens)}</td>
                          <td className="num mono-cell">{formatCost(s.estimated_cost)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Compact Agent Activity Timeline */}
          <section className="ds-card">
            <div className="ds-card-header">
              <div>
                <h2 className="ds-card-title">Agent Activity Timeline</h2>
                <p className="ds-card-desc">
                  Session volume over {timeRange === '24h' ? 'the last 24 hours' : timeRange === '30d' ? 'the last 30 days' : 'the last 7 days'}.
                </p>
              </div>
              <span className="text-xs text-muted">{filteredSessions.length} sessions</span>
            </div>
            <div className="ov-timeline-bars" role="img" aria-label="Agent session activity timeline">
              {activityBuckets.map((b, i) => (
                <div
                  key={i}
                  className="ov-bar-col"
                  title={`${b.label}: ${b.count} session(s)${b.failures > 0 ? `, ${b.failures} with failures` : ''}`}
                >
                  <div className="ov-bar-track">
                    <div
                      className={`ov-bar-fill ${b.failures > 0 ? 'has-fail' : ''}`}
                      style={{ height: `${b.heightPct}%` }}
                    />
                  </div>
                  <span className="ov-bar-label">{i % 3 === 0 ? b.label : ''}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Actionable Intelligence Stack */}
        <div className="ov-col-secondary">
          {/* Top Tools */}
          <section className="ds-card">
            <div className="ds-card-header">
              <h2 className="ds-card-title">Most Used Tools</h2>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => onNavigate('calls')}
              >
                <span>Traces</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
            {topTools.length === 0 ? (
              <div className="ov-empty-inline">No tool calls recorded yet.</div>
            ) : (
              <div className="ov-tool-list">
                {topTools.map((t) => (
                  <div key={t.name} className="ov-tool-row">
                    <div className="ov-tool-meta">
                      <code className="ov-tool-name">{t.name}</code>
                      <span className="ov-tool-count">{t.count.toLocaleString()}</span>
                    </div>
                    <div className="ov-tool-bar-bg">
                      <div className="ov-tool-bar-fill" style={{ width: `${t.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Failures & Security Summary */}
          <section className="ds-card">
            <div className="ds-card-header">
              <h2 className="ds-card-title">Failures & Security</h2>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => onNavigateSecurityTab('overview')}
              >
                <span>Investigate</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>

            <div className="ov-sec-strip">
              <div className="ov-sec-chip danger">
                <span className="ov-sec-num">{stats?.CriticalRisks ?? 0}</span>
                <span className="ov-sec-lbl">Critical</span>
              </div>
              <div className="ov-sec-chip warn">
                <span className="ov-sec-num">{stats?.HighRisks ?? 0}</span>
                <span className="ov-sec-lbl">High</span>
              </div>
              <div className="ov-sec-chip info">
                <span className="ov-sec-num">{stats?.MediumRisks ?? 0}</span>
                <span className="ov-sec-lbl">Medium</span>
              </div>
              <div className="ov-sec-chip neutral">
                <span className="ov-sec-num">{auditCalls.length}</span>
                <span className="ov-sec-lbl">Flagged</span>
              </div>
            </div>

            {recentFailures.length === 0 ? (
              <div className="ov-ok-inline">
                <CheckCircle2 size={14} className="text-success" aria-hidden="true" />
                <span>No failed sessions in this period.</span>
              </div>
            ) : (
              <div className="ov-compact-list">
                {recentFailures.map((s) => (
                  <button
                    key={s.session_id}
                    type="button"
                    className="ov-compact-item"
                    onClick={() => onSelectSession(s.session_id)}
                  >
                    <div className="ov-compact-main">
                      <XCircle size={13} className="text-danger shrink-0" aria-hidden="true" />
                      <span className="ov-compact-title">{s.title || s.short_session_id}</span>
                    </div>
                    <span className="ov-compact-meta text-danger">{s.failed_calls} failed</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Recent Human Approvals */}
          <section className="ds-card">
            <div className="ds-card-header">
              <h2 className="ds-card-title">Human Approvals</h2>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => onNavigateSecurityTab('approvals')}
              >
                <span>All approvals</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
            {recentApprovals.length === 0 ? (
              <div className="ov-empty-inline">
                <UserCheck size={14} className="text-muted" aria-hidden="true" />
                <span>No human approval events observed yet.</span>
              </div>
            ) : (
              <div className="ov-compact-list">
                {recentApprovals.map((ap) => {
                  const statusStr = (ap.decision || ap.lifecycle_status || 'observed').toUpperCase();
                  const pillClass =
                    statusStr === 'APPROVED' || statusStr === 'APPROVED_ALWAYS'
                      ? 'status-pill-success'
                      : statusStr === 'REJECTED' || statusStr === 'DENIED'
                      ? 'status-pill-danger'
                      : statusStr === 'PENDING'
                      ? 'status-pill-warn'
                      : 'status-pill-neutral';
                  const detailPreview =
                    ap.requested_action || ap.redacted_arguments || ap.target_resource || '';
                  return (
                    <button
                      key={ap.id}
                      type="button"
                      className="ov-approval-item"
                      onClick={() => onSelectSession(ap.session_id)}
                    >
                      <div className="ov-approval-top">
                        <div className="ov-compact-main">
                          <span className={`ov-dot-risk risk-${(ap.risk_level || 'low').toLowerCase()}`} />
                          <span className="ov-compact-title" style={{ fontWeight: 600 }}>
                            {ap.tool_name || ap.action_category || 'Action approval'}
                          </span>
                          {ap.requested_at && (
                            <span className="text-xs text-muted">· {formatRelativeTime(ap.requested_at)}</span>
                          )}
                        </div>
                        <span className={`status-pill ${pillClass}`}>{statusStr}</span>
                      </div>
                      {detailPreview && (
                        <div className="ov-approval-sub" title={detailPreview}>
                          {detailPreview}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Skill Performance Snapshot */}
          <section className="ds-card">
            <div className="ds-card-header">
              <h2 className="ds-card-title">Skill Performance</h2>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => onNavigate('skills')}
              >
                <span>Evaluate</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
            {!skillOverview || (skillOverview.total_skills === 0 && skillOverview.total_evaluation_runs === 0) ? (
              <div className="ov-empty-inline">
                <Award size={14} className="text-muted" aria-hidden="true" />
                <span>No skill evaluations run yet.</span>
              </div>
            ) : (
              <div className="ov-skill-grid">
                <div className="ov-skill-stat">
                  <span className="ov-skill-val">{skillOverview.total_skills}</span>
                  <span className="ov-skill-lbl">Cataloged Skills</span>
                </div>
                <div className="ov-skill-stat">
                  <span className="ov-skill-val">{skillOverview.total_evaluation_runs}</span>
                  <span className="ov-skill-lbl">Evaluations</span>
                </div>
                <div className="ov-skill-stat">
                  <span className="ov-skill-val">
                    {skillOverview.average_score !== null && skillOverview.average_score !== undefined
                      ? `${Math.round(skillOverview.average_score)}`
                      : '—'}
                  </span>
                  <span className="ov-skill-lbl">Avg Score</span>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
