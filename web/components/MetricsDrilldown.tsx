'use client';

import React from 'react';
import { BarChart3, Clock3, Cpu, ShieldCheck, X } from 'lucide-react';
import { MetricKey } from './MetricsBar';
import { ModelStat, SessionDetail, SessionSummary, Summary } from '../lib/types';
import { formatCost, formatDuration, formatModelName, formatTokens } from '../lib/format';

interface MetricsDrilldownProps {
  metric: MetricKey;
  stats: Summary | null;
  detail: SessionDetail | null;
  isScoped: boolean;
  activeSession?: SessionSummary | null;
  totalSessionsCount?: number;
  onClose: () => void;
}

type Row = { label: string; value: number; note?: string; tone?: 'danger' | 'success' | 'purple' };

const titles: Record<MetricKey, { title: string; description: string; icon: React.ReactNode }> = {
  calls: { title: 'Call volume analysis', description: 'Where operations are concentrated.', icon: <BarChart3 size={16} /> },
  reliability: { title: 'Reliability analysis', description: 'Failures and clean completion rates.', icon: <ShieldCheck size={16} /> },
  latency: { title: 'Latency analysis', description: 'Average active execution time by contributor.', icon: <Clock3 size={16} /> },
  tokens: { title: 'Tokens & cost analysis', description: 'Usage and estimated spend by model.', icon: <Cpu size={16} /> },
};

function RankedBars({ rows, valueFormatter = (value) => value.toLocaleString() }: { rows: Row[]; valueFormatter?: (value: number) => string }) {
  const visible = rows.filter((row) => row.value > 0).slice(0, 6);
  const max = Math.max(...visible.map((row) => row.value), 1);
  if (!visible.length) return <p className="analytics-empty">No data recorded for this scope yet.</p>;
  return <div className="analytics-bars">
    {visible.map((row) => (
      <div className="analytics-bar-row" key={row.label}>
        <div className="analytics-bar-copy"><span title={row.label}>{row.label}</span><small>{row.note}</small></div>
        <div className="analytics-bar-track"><div className={`analytics-bar-fill ${row.tone || ''}`} style={{ width: `${(row.value / max) * 100}%` }} /></div>
        <strong>{valueFormatter(row.value)}</strong>
      </div>
    ))}
  </div>;
}

function modelRows(models: ModelStat[] | undefined, metric: 'tokens' | 'cost' | 'latency'): Row[] {
  return (models || []).map((model) => ({
    label: formatModelName(model.model),
    value: metric === 'tokens' ? model.total_tokens || 0 : metric === 'cost' ? model.estimated_cost || 0 : model.total_calls ? model.duration_ms / model.total_calls : 0,
    note: metric === 'tokens' ? `${formatTokens(model.input_tokens || 0)} in · ${formatTokens(model.output_tokens || 0)} out` : `${model.total_calls} calls`,
    tone: metric === 'tokens' || metric === 'cost' ? 'purple' as const : undefined,
  })).sort((a, b) => b.value - a.value);
}

export const MetricsDrilldown: React.FC<MetricsDrilldownProps> = ({ metric, stats, detail, isScoped, activeSession, totalSessionsCount, onClose }) => {
  const header = titles[metric];
  const models = isScoped ? (detail?.models || []) : (stats?.Models ? Object.values(stats.Models) : []);
  const tools = isScoped ? (detail?.tools || []) : [];
  const totalCalls = isScoped ? (detail?.summary.total_calls ?? activeSession?.total_calls ?? 0) : (stats?.TotalCalls ?? 0);
  const failedCalls = isScoped ? (detail?.summary.failed_calls ?? activeSession?.failed_calls ?? 0) : (stats?.FailedCalls ?? 0);
  const successRate = isScoped
    ? (detail?.summary.completed_calls ? detail.summary.success_rate : activeSession?.completed_calls ? activeSession.success_rate : 100)
    : (stats?.CompletedCalls ? 100 - stats.FailureRate : 100);
  const sessionIdentifier = detail?.summary.short_session_id || activeSession?.short_session_id || '';

  let leftTitle = '';
  let rightTitle = '';
  let leftRows: Row[] = [];
  let rightRows: Row[] = [];
  let leftFormatter: (value: number) => string = (value) => value.toLocaleString();
  let rightFormatter: (value: number) => string = (value) => value.toLocaleString();
  let callout = '';

  if (metric === 'calls') {
    leftTitle = isScoped ? 'Most used tools' : 'Most used tools';
    leftRows = isScoped
      ? tools.map((tool) => ({ label: tool.tool, value: tool.count, note: `${tool.failures} failed` })).sort((a, b) => b.value - a.value)
      : Object.entries(stats?.ToolCounts || {}).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    rightTitle = isScoped ? 'Model activity' : 'Call types';
    rightRows = isScoped
      ? (models || []).map((model) => ({ label: formatModelName(model.model), value: model.total_calls, note: `${model.call_percentage.toFixed(0)}% of calls` })).sort((a, b) => b.value - a.value)
      : Object.entries(stats?.KindCounts || {}).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    callout = `${totalCalls.toLocaleString()} operations in ${isScoped ? `session #${sessionIdentifier}` : `workspace (${totalSessionsCount || ''} sessions)`}.`;
  } else if (metric === 'reliability') {
    leftTitle = isScoped ? 'Tools with failures' : 'Failures by agent';
    leftRows = isScoped
      ? tools.filter((tool) => tool.failures > 0).map((tool) => ({ label: tool.tool, value: tool.failures, note: `${tool.count} total`, tone: 'danger' as const })).sort((a, b) => b.value - a.value)
      : Object.values(stats?.Agents || {}).map((agent) => ({ label: agent.Name, value: agent.FailedCalls, note: `${agent.SuccessCalls} successful`, tone: 'danger' as const })).sort((a, b) => b.value - a.value);
    rightTitle = isScoped ? 'Tool success rate' : 'Agent success rate';
    rightRows = isScoped
      ? tools.map((tool) => ({ label: tool.tool, value: tool.count ? ((tool.count - tool.failures) / tool.count) * 100 : 0, note: `${tool.count - tool.failures}/${tool.count} clean`, tone: 'success' as const })).sort((a, b) => b.value - a.value)
      : Object.values(stats?.Agents || {}).map((agent) => ({ label: agent.Name, value: agent.TotalCalls ? (agent.SuccessCalls / agent.TotalCalls) * 100 : 0, note: `${agent.SuccessCalls}/${agent.TotalCalls} clean`, tone: 'success' as const })).sort((a, b) => b.value - a.value);
    rightFormatter = (value) => `${value.toFixed(1)}%`;
    callout = `${successRate.toFixed(1)}% clean completion rate · ${failedCalls.toLocaleString()} failures recorded in ${isScoped ? `session #${sessionIdentifier}` : 'workspace'}.`;
  } else if (metric === 'latency') {
    leftTitle = isScoped ? 'Slowest tools by average' : 'Average latency by agent';
    leftRows = isScoped
      ? tools.map((tool) => ({ label: tool.tool, value: tool.avg_ms || 0, note: `${tool.count} calls` })).sort((a, b) => b.value - a.value)
      : Object.values(stats?.Agents || {}).map((agent) => ({ label: agent.Name, value: agent.TotalCalls ? agent.TotalDuration / agent.TotalCalls / 1_000_000 : 0, note: `${agent.TotalCalls} calls` })).sort((a, b) => b.value - a.value);
    rightTitle = 'Average latency by model';
    rightRows = modelRows(models, 'latency');
    leftFormatter = (value) => formatDuration(Math.round(value));
    rightFormatter = leftFormatter;
    callout = 'Active execution time only; idle time between operations is excluded.';
  } else {
    leftTitle = 'Token consumption by model';
    leftRows = modelRows(models, 'tokens');
    leftFormatter = formatTokens;
    rightTitle = 'Estimated cost by model';
    rightRows = modelRows(models, 'cost');
    rightFormatter = formatCost;
    const totalTokens = models.reduce((sum, model) => sum + (model.total_tokens || 0), 0);
    const totalCost = models.reduce((sum, model) => sum + (model.estimated_cost || 0), 0);
    callout = `${formatTokens(totalTokens)} tokens tracked · ${formatCost(totalCost)} estimated spend in ${isScoped ? `session #${sessionIdentifier}` : `workspace (${totalSessionsCount || ''} sessions)`}.`;
  }

  return <section className="analytics-panel" aria-label={header.title}>
    <div className="analytics-panel-header">
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="analytics-title"><i>{header.icon}</i>{header.title}</span>
          <span className={`metric-scope-pill ${isScoped ? 'pill-session' : 'pill-all'}`}>
            {isScoped
              ? `Session #${sessionIdentifier}`
              : `All Sessions (${totalSessionsCount || ''})`}
          </span>
        </div>
        <p>
          {isScoped
            ? `Deep dive breakdown for Session #${sessionIdentifier} (${detail?.summary.title || activeSession?.title || 'Selected Session'}).`
            : 'Aggregated analytics breakdown across all sessions in the workspace.'}
        </p>
      </div>
      <button className="analytics-close" onClick={onClose} aria-label="Close analytics"><X size={16} /></button>
    </div>
    <div className="analytics-callout">{callout}</div>
    <div className="analytics-grid">
      <div className="analytics-chart"><h3>{leftTitle}</h3><RankedBars rows={leftRows} valueFormatter={leftFormatter} /></div>
      <div className="analytics-chart"><h3>{rightTitle}</h3><RankedBars rows={rightRows} valueFormatter={rightFormatter} /></div>
    </div>
  </section>;
};
