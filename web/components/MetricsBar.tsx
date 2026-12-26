'use client';

import React from 'react';
import { Summary, SessionSummary } from '../lib/types';
import { formatDuration, formatTokens, formatCost, formatModelName } from '../lib/format';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Cpu,
  Coins,
  Zap,
  Folder,
  X,
  ShieldCheck,
  ShieldAlert,
  Globe,
  Target,
} from 'lucide-react';

interface MetricsBarProps {
  stats: Summary | null;
  activeSession: SessionSummary | null;
  scopeMode?: 'all' | 'session';
  onScopeModeChange?: (mode: 'all' | 'session') => void;
  totalSessionsCount?: number;
  onClearSessionScope?: () => void;
  activeMetric?: MetricKey | null;
  onMetricSelect?: (metric: MetricKey) => void;
}

export type MetricKey = 'calls' | 'reliability' | 'latency' | 'tokens';

export const MetricsBar: React.FC<MetricsBarProps> = ({
  stats,
  activeSession,
  scopeMode = 'all',
  onScopeModeChange,
  totalSessionsCount,
  onClearSessionScope,
  activeMetric,
  onMetricSelect,
}) => {
  const isScoped = scopeMode === 'session' && !!activeSession;

  const totalCalls = isScoped ? activeSession.total_calls : (stats?.TotalCalls ?? 0);
  const completedCalls = isScoped ? activeSession.completed_calls : (stats?.CompletedCalls ?? 0);
  const pendingCalls = isScoped ? activeSession.pending_calls : (stats?.PendingCalls ?? 0);
  const failedCalls = isScoped ? activeSession.failed_calls : (stats?.FailedCalls ?? 0);
  const successCalls = Math.max(0, completedCalls - failedCalls);

  const successRate = isScoped
    ? (activeSession.completed_calls > 0 ? activeSession.success_rate : 100)
    : stats && stats.CompletedCalls > 0
    ? 100 - stats.FailureRate
    : 100;

  const activeDurationMs = isScoped
    ? activeSession.active_duration_ms
    : stats?.TotalDuration
    ? Math.round(stats.TotalDuration / 1000000)
    : 0;

  const avgDurationMs = isScoped
    ? activeSession.completed_calls > 0
      ? Math.round(activeSession.active_duration_ms / activeSession.completed_calls)
      : 0
    : stats?.AvgDuration
    ? Math.round(stats.AvgDuration / 1000000)
    : 0;

  // Aggregate global tokens and cost if not scoped
  let globalTokens = 0;
  let globalCost = 0;
  let globalInTokens = 0;
  let globalOutTokens = 0;
  if (stats?.Models) {
    Object.values(stats.Models).forEach((m) => {
      globalTokens += m.total_tokens || 0;
      globalCost += m.estimated_cost || 0;
      globalInTokens += m.input_tokens || 0;
      globalOutTokens += m.output_tokens || 0;
    });
  }

  const tokensVal = isScoped ? activeSession.total_tokens : globalTokens;
  const costVal = isScoped ? activeSession.estimated_cost : globalCost;
  const inTokens = isScoped ? (activeSession.input_tokens || 0) : globalInTokens;
  const outTokens = isScoped ? (activeSession.output_tokens || 0) : globalOutTokens;
  const isTokensEstimated = isScoped ? activeSession.tokens_estimated : false;

  const primaryModel = isScoped
    ? activeSession.primary_model || (activeSession.models && activeSession.models[0])
    : undefined;

  // Track breakdown calculations
  const successPct = totalCalls > 0 ? (successCalls / totalCalls) * 100 : 0;
  const failPct = totalCalls > 0 ? (failedCalls / totalCalls) * 100 : 0;
  const pendingPct = totalCalls > 0 ? (pendingCalls / totalCalls) * 100 : 0;

  const rateFillWidth = Math.max(0, Math.min(100, successRate));
  const rateColor =
    successRate >= 95
      ? 'var(--success)'
      : successRate >= 80
      ? 'var(--warn)'
      : 'var(--danger)';

  const sumTokens = inTokens + outTokens;
  const inPct = sumTokens > 0 ? (inTokens / sumTokens) * 100 : 85;
  const outPct = sumTokens > 0 ? (outTokens / sumTokens) * 100 : 15;

  const wallDurationMs = isScoped ? activeSession.wall_duration_ms : 0;
  const activePct =
    wallDurationMs > 0 ? Math.min(100, Math.round((activeDurationMs / wallDurationMs) * 100)) : 100;

  return (
    <section className="metrics-section">
      {/* First-Class Metrics Scope Control Bar */}
      <div className="metrics-scope-bar">
        <div className="metrics-scope-left">
          <span className={`scope-mode-badge ${isScoped ? 'badge-session' : 'badge-global'}`}>
            {isScoped ? <Target size={11} /> : <Globe size={11} />}
            {isScoped ? 'Session Scope' : 'Workspace Scope'}
          </span>
          <div className="metrics-scope-title">
            {isScoped ? (
              <>
                <span>Metrics for Session</span>
                <code>{activeSession.short_session_id}</code>
                {activeSession.title && <span className="metrics-scope-sub">("{activeSession.title}")</span>}
                <span className="badge badge-agent text-xs">{activeSession.agent}</span>
                {primaryModel && (
                  <span className="badge-model-sm">
                    {formatModelName(primaryModel)}
                  </span>
                )}
              </>
            ) : (
              <>
                <span>All Sessions Telemetry</span>
                <span className="metrics-scope-sub">
                  ({totalSessionsCount ?? (stats?.Agents ? Object.keys(stats.Agents).length : 0)} sessions recorded in workspace)
                </span>
              </>
            )}
          </div>
        </div>

        {onScopeModeChange && (
          <div className="scope-toggle-group">
            <button
              type="button"
              className={`scope-toggle-btn ${!isScoped ? 'active' : ''}`}
              onClick={() => onScopeModeChange('all')}
              title="Show aggregated metrics across all sessions"
            >
              <Globe size={12} />
              <span>All Sessions {totalSessionsCount !== undefined ? `(${totalSessionsCount})` : ''}</span>
            </button>
            <button
              type="button"
              className={`scope-toggle-btn ${isScoped ? 'active' : ''}`}
              onClick={() => onScopeModeChange('session')}
              disabled={!activeSession}
              title={activeSession ? `Scope metrics to session ${activeSession.short_session_id}` : 'Select a session from the list below'}
            >
              <Target size={12} />
              <span>Session {activeSession ? activeSession.short_session_id : '(Select)'}</span>
            </button>
          </div>
        )}
      </div>

      {/* 4 Core Pillars Grid */}
      <div className="stats-grid">
        {/* Card 1: Total Calls */}
        <div
          className={`stat-card-enhanced metric-drilldown-trigger${activeMetric === 'calls' ? ' is-selected' : ''}`}
          onClick={() => onMetricSelect?.('calls')}
          onKeyDown={(event) => event.key === 'Enter' || event.key === ' ' ? (event.preventDefault(), onMetricSelect?.('calls')) : undefined}
          role="button"
          tabIndex={0}
          aria-pressed={activeMetric === 'calls'}
          title="Open call volume analysis"
        >
          <div className="stat-card-header">
            <div className="stat-label-group">
              <div className="stat-icon-wrapper" style={{ color: 'var(--accent)', background: 'var(--accent-subtle)' }}>
                <Activity size={13} />
              </div>
              <span className="stat-card-title-text">Total Calls</span>
              <span className={`metric-scope-pill ${isScoped ? 'pill-session' : 'pill-all'}`}>
                {isScoped ? activeSession.short_session_id : 'All Sessions'}
              </span>
            </div>
            <span className="badge-subtle" title="Completed vs Total">
              {completedCalls} / {totalCalls}
            </span>
          </div>

          <div className="stat-value-row">
            <span className="stat-value-large">{totalCalls}</span>
            {pendingCalls > 0 && (
              <span className="badge badge-pending">
                {pendingCalls} in flight
              </span>
            )}
          </div>

          {/* Micro Distribution Track */}
          <div className="stat-mini-track" title={`Success: ${successCalls}, Fail: ${failedCalls}, In flight: ${pendingCalls}`}>
            <div className="track-fill-success" style={{ width: `${successPct}%` }} />
            <div className="track-fill-danger" style={{ width: `${failPct}%` }} />
            <div className="track-fill-accent" style={{ width: `${pendingPct}%` }} />
          </div>

          <div className="stat-sub-row">
            <span>
              {completedCalls} done • {failedCalls} fail
            </span>
            {isScoped && activeSession.message_count ? (
              <span className="text-dim">{activeSession.message_count} chat</span>
            ) : (
              <span className="text-dim">{isScoped ? `${pendingCalls} pending` : `${totalSessionsCount || 0} sessions`}</span>
            )}
          </div>
        </div>

        {/* Card 2: Success Rate */}
        <div
          className={`stat-card-enhanced metric-drilldown-trigger${activeMetric === 'reliability' ? ' is-selected' : ''}`}
          onClick={() => onMetricSelect?.('reliability')}
          onKeyDown={(event) => event.key === 'Enter' || event.key === ' ' ? (event.preventDefault(), onMetricSelect?.('reliability')) : undefined}
          role="button"
          tabIndex={0}
          aria-pressed={activeMetric === 'reliability'}
          title="Open reliability analysis"
        >
          <div className="stat-card-header">
            <div className="stat-label-group">
              <div
                className="stat-icon-wrapper"
                style={{
                  color: rateColor,
                  background:
                    successRate >= 95
                      ? 'var(--success-subtle)'
                      : successRate >= 80
                      ? 'var(--warn-subtle)'
                      : 'var(--danger-subtle)',
                }}
              >
                {successRate >= 90 ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
              </div>
              <span className="stat-card-title-text">Success Rate</span>
              <span className={`metric-scope-pill ${isScoped ? 'pill-session' : 'pill-all'}`}>
                {isScoped ? activeSession.short_session_id : 'All Sessions'}
              </span>
            </div>
            <span
              className="badge-subtle"
              style={{ color: rateColor }}
            >
              {failedCalls === 0 ? '100% OK' : `${failedCalls} errors`}
            </span>
          </div>

          <div className="stat-value-row">
            <span className="stat-value-large" style={{ color: rateColor }}>
              {successRate.toFixed(1)}%
            </span>
          </div>

          {/* Progress Bar */}
          <div className="stat-mini-track" title={`Success rate: ${successRate.toFixed(1)}%`}>
            <div
              style={{
                width: `${rateFillWidth}%`,
                background:
                  successRate >= 95
                    ? 'linear-gradient(90deg, #10b981, #34d399)'
                    : successRate >= 80
                    ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                    : 'linear-gradient(90deg, #ef4444, #f87171)',
                height: '100%',
                transition: 'width 0.4s ease',
              }}
            />
          </div>

          <div className="stat-sub-row">
            <span>
              {failedCalls > 0 ? `${failedCalls} failures recorded` : 'All operations successful'}
            </span>
            <span className="text-dim">
              {rateFillWidth.toFixed(0)}% {isScoped ? 'session clean' : 'workspace clean'}
            </span>
          </div>
        </div>

        {/* Card 3: Active Latency */}
        <div
          className={`stat-card-enhanced metric-drilldown-trigger${activeMetric === 'latency' ? ' is-selected' : ''}`}
          onClick={() => onMetricSelect?.('latency')}
          onKeyDown={(event) => event.key === 'Enter' || event.key === ' ' ? (event.preventDefault(), onMetricSelect?.('latency')) : undefined}
          role="button"
          tabIndex={0}
          aria-pressed={activeMetric === 'latency'}
          title="Open latency analysis"
        >
          <div className="stat-card-header">
            <div className="stat-label-group">
              <div className="stat-icon-wrapper" style={{ color: 'var(--accent)', background: 'var(--accent-subtle)' }}>
                <Clock size={13} />
              </div>
              <span className="stat-card-title-text">Active Latency</span>
              <span className={`metric-scope-pill ${isScoped ? 'pill-session' : 'pill-all'}`}>
                {isScoped ? activeSession.short_session_id : 'All Sessions'}
              </span>
            </div>
            <span className="badge-subtle" title="Average duration per tool operation">
              avg {formatDuration(avgDurationMs)}/op
            </span>
          </div>

          <div className="stat-value-row">
            <span className="stat-value-large">{formatDuration(activeDurationMs)}</span>
          </div>

          {/* Active Work vs Wall Track */}
          <div className="stat-mini-track" title={`Active execution: ${formatDuration(activeDurationMs)}`}>
            <div className="track-fill-accent" style={{ width: `${activePct}%` }} />
          </div>

          <div className="stat-sub-row">
            <span>avg {formatDuration(avgDurationMs)} per call</span>
            {isScoped && wallDurationMs > 0 ? (
              <span className="text-dim">wall: {formatDuration(wallDurationMs)}</span>
            ) : (
              <span className="text-dim">{totalCalls} ops tracked</span>
            )}
          </div>
        </div>

        {/* Card 4: Tokens & Cost */}
        <div
          className={`stat-card-enhanced metric-drilldown-trigger${activeMetric === 'tokens' ? ' is-selected' : ''}`}
          onClick={() => onMetricSelect?.('tokens')}
          onKeyDown={(event) => event.key === 'Enter' || event.key === ' ' ? (event.preventDefault(), onMetricSelect?.('tokens')) : undefined}
          role="button"
          tabIndex={0}
          aria-pressed={activeMetric === 'tokens'}
          title="Open token and cost analysis"
        >
          <div className="stat-card-header">
            <div className="stat-label-group">
              <div className="stat-icon-wrapper" style={{ color: 'var(--purple-text)', background: 'var(--purple-subtle)' }}>
                <Cpu size={13} />
              </div>
              <span className="stat-card-title-text">Tokens & Cost</span>
              <span className={`metric-scope-pill ${isScoped ? 'pill-session' : 'pill-all'}`}>
                {isScoped ? activeSession.short_session_id : 'All Sessions'}
              </span>
            </div>
            {isTokensEstimated ? (
              <span className="badge-subtle" title="Estimated based on transcript text length">
                ~Estimated
              </span>
            ) : (
              <span className="badge-subtle text-success" title="Measured accurately from agent usage API">
                <Zap size={9} style={{ display: 'inline', marginRight: 2 }} /> Real API
              </span>
            )}
          </div>

          <div className="stat-value-row">
            <span className="stat-value-large">{formatTokens(tokensVal)}</span>
            <span className="cost-tag-pill" title="Estimated API spend">
              <Coins size={12} />
              <span>{formatCost(costVal)}</span>
            </span>
          </div>

          {/* In / Out Token Distribution Track */}
          <div className="stat-mini-track" title={`Prompt: ${formatTokens(inTokens)} (${Math.round(inPct)}%), Output: ${formatTokens(outTokens)} (${Math.round(outPct)}%)`}>
            <div className="track-fill-purple" style={{ width: `${inPct}%` }} />
            <div className="track-fill-amber" style={{ width: `${outPct}%` }} />
          </div>

          <div className="stat-sub-row">
            <span>
              in: {formatTokens(inTokens)} • out: {formatTokens(outTokens)}
            </span>
            <span className="text-dim">
              {isScoped
                ? (primaryModel ? formatModelName(primaryModel) : 'Session model')
                : `${stats?.Models ? Object.keys(stats.Models).length : 0} models total`}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
