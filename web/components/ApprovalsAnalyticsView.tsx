'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  ApprovalEvent,
  GlobalApprovalAnalytics,
  SessionSummary,
} from '../lib/types';
import { fetchApprovalAnalytics, fetchApprovals, triggerRefresh } from '../lib/api';
import { formatDateTime, formatDuration, collapseHome } from '../lib/format';
import { SUPPORTED_HARNESSES } from '../lib/agents';
import {
  ApprovalDetailModal,
  getRiskBadgeClass,
  getDecisionBadgeClass,
  formatCategoryLabel,
  formatExecutionStatus,
} from './ApprovalDetailModal';
import {
  UserCheck,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldAlert,
  AlertTriangle,
  Cpu,
  Terminal,
  Server,
  Repeat,
  Search,
  Calendar,
  Folder,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';

interface ApprovalsAnalyticsViewProps {
  sessions: SessionSummary[];
  onNavigateToSession: (sessionId: string) => void;
  refreshTick?: number;
}

export const ApprovalsAnalyticsView: React.FC<ApprovalsAnalyticsViewProps> = ({
  sessions,
  onNavigateToSession,
  refreshTick = 0,
}) => {
  const [analytics, setAnalytics] = useState<GlobalApprovalAnalytics | null>(null);
  const [items, setItems] = useState<ApprovalEvent[]>([]);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [selected, setSelected] = useState<ApprovalEvent | null>(null);

  // Global Filters
  const [datePreset, setDatePreset] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [projectFilter, setProjectFilter] = useState<string>('');
  const [agentFilter, setAgentFilter] = useState<string>('');
  const [sessionFilter, setSessionFilter] = useState<string>('');

  // Explorer local filters & pagination
  const [riskFilter, setRiskFilter] = useState<string>('');
  const [decisionFilter, setDecisionFilter] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [pageSize, setPageSize] = useState<number>(25);
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const computeFromISO = useCallback(() => {
    if (fromDate) return fromDate;
    if (datePreset === 'all') return undefined;
    const now = new Date();
    const hours = datePreset === '24h' ? 24 : datePreset === '7d' ? 168 : 720;
    return new Date(now.getTime() - hours * 3600 * 1000).toISOString();
  }, [datePreset, fromDate]);

  // Reset to first page whenever filters or sort order change
  useEffect(() => {
    setPageIndex(0);
  }, [datePreset, fromDate, toDate, projectFilter, agentFilter, sessionFilter, riskFilter, decisionFilter, search, pageSize, order]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const baseParams = {
        from: computeFromISO(),
        to: toDate || undefined,
        project: projectFilter || undefined,
        agent: agentFilter || undefined,
        session: sessionFilter || undefined,
      };
      const [an, list] = await Promise.all([
        fetchApprovalAnalytics(baseParams),
        fetchApprovals({
          ...baseParams,
          risk: riskFilter || undefined,
          decision: decisionFilter || undefined,
          q: search || undefined,
          limit: pageSize,
          offset: pageIndex * pageSize,
          order,
        }),
      ]);
      setAnalytics(an);
      setItems(list.items || []);
      setTotalItems(list.total || 0);
    } catch (err) {
      console.error('Failed to load approval analytics:', err);
    } finally {
      setLoading(false);
    }
  }, [
    computeFromISO,
    toDate,
    projectFilter,
    agentFilter,
    sessionFilter,
    riskFilter,
    decisionFilter,
    search,
    pageSize,
    pageIndex,
    order,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  const handleRescan = async () => {
    setLoading(true);
    try {
      await triggerRefresh();
      await loadData();
    } finally {
      setLoading(false);
    }
  };

  const summary = analytics?.summary;
  const agents = analytics?.agents || [];
  const tools = analytics?.tools;
  const security = analytics?.security;
  const projects = analytics?.projects || [];

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startItem = totalItems === 0 ? 0 : pageIndex * pageSize + 1;
  const endItem = Math.min((pageIndex + 1) * pageSize, totalItems);

  return (
    <div className="appr-global-container">
      {/* Header + Global Filter Bar */}
      <div className="appr-global-header">
        <div>
          <div className="appr-global-title">
            <UserCheck size={20} className="text-accent" />
            <h2>Human Approval & Intervention Analytics</h2>
          </div>
          <p className="text-muted text-xs">
            Cross-session passive observability of agent permission requests, human decisions, approval latency, and risk patterns.
          </p>
        </div>

        <div className="appr-preset-group">
          {(['all', '24h', '7d', '30d'] as const).map((preset) => (
            <button
              key={preset}
              className={`appr-preset-btn ${datePreset === preset && !fromDate ? 'active' : ''}`}
              onClick={() => {
                setFromDate('');
                setToDate('');
                setDatePreset(preset);
              }}
            >
              {preset === 'all' ? 'All Time' : `Last ${preset}`}
            </button>
          ))}
          <button className="btn-secondary" onClick={handleRescan} disabled={loading} title="Scan transcripts and reload approval analytics">
            <RefreshCw size={12} className={loading ? 'spin-icon' : ''} />
            <span>{loading ? 'Scanning...' : 'Scan & Reload'}</span>
          </button>
        </div>
      </div>

      {/* Filter Controls */}
      <div className="appr-filter-bar">
        <div className="appr-date-input">
          <Calendar size={13} className="text-muted" />
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setDatePreset('all');
            }}
            title="Start date"
          />
          <span className="text-muted">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            title="End date"
          />
        </div>

        <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} title="Filter by agent">
          <option value="">All Agents</option>
          {SUPPORTED_HARNESSES.map((h) => (
            <option key={h.value} value={h.value}>{h.value}</option>
          ))}
        </select>

        <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} title="Filter by project">
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p} value={p}>{collapseHome(p)}</option>
          ))}
        </select>

        <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} title="Filter by session">
          <option value="">All Sessions</option>
          {sessions.slice(0, 50).map((s) => (
            <option key={s.session_id} value={s.session_id}>
              {s.short_session_id} ({s.agent}) {s.title ? `- ${s.title.slice(0, 32)}` : ''}
            </option>
          ))}
        </select>

        {(fromDate || toDate || projectFilter || agentFilter || sessionFilter || datePreset !== 'all') && (
          <button
            className="btn-secondary"
            onClick={() => {
              setDatePreset('all');
              setFromDate('');
              setToDate('');
              setProjectFilter('');
              setAgentFilter('');
              setSessionFilter('');
            }}
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* 1. Approval Statistics KPIs */}
      <div className="appr-summary-grid">
        <div className="appr-kpi-card">
          <div className="appr-kpi-label"><UserCheck size={12} className="text-accent" /> Total Approval Requests</div>
          <div className="appr-kpi-val">{summary?.total_requests ?? 0}</div>
          <div className="appr-kpi-sub">
            {summary?.confirmed_count ?? 0} confirmed • {summary?.inferred_count ?? 0} inferred
          </div>
        </div>
        <div className="appr-kpi-card">
          <div className="appr-kpi-label"><CheckCircle2 size={12} className="text-success" /> Approval Rate</div>
          <div className="appr-kpi-val text-success">{(summary?.approval_rate ?? 0).toFixed(1)}%</div>
          <div className="appr-kpi-sub">
            {summary?.approved ?? 0} approved ({summary?.approved_always ?? 0} always-allow)
          </div>
        </div>
        <div className="appr-kpi-card">
          <div className="appr-kpi-label"><XCircle size={12} className="text-danger" /> Rejection Rate</div>
          <div className="appr-kpi-val text-danger">{(summary?.rejection_rate ?? 0).toFixed(1)}%</div>
          <div className="appr-kpi-sub">{summary?.rejected ?? 0} rejected by humans</div>
        </div>
        <div className="appr-kpi-card">
          <div className="appr-kpi-label"><Clock size={12} className="text-warning" /> Pending Requests</div>
          <div className="appr-kpi-val text-warning">{summary?.pending ?? 0}</div>
          <div className="appr-kpi-sub">
            {(summary?.cancelled ?? 0) + (summary?.timed_out ?? 0) + (summary?.expired ?? 0)} cancelled / expired
          </div>
        </div>
        <div className="appr-kpi-card">
          <div className="appr-kpi-label"><Clock size={12} className="text-accent" /> Avg Approval Latency</div>
          <div className="appr-kpi-val">{summary?.avg_latency_ms ? formatDuration(summary.avg_latency_ms) : '—'}</div>
          <div className="appr-kpi-sub">
            P95: {summary?.p95_latency_ms ? formatDuration(summary.p95_latency_ms) : '—'}
          </div>
        </div>
      </div>

      {/* 2. Security Intelligence */}
      <div className="appr-panel">
        <div className="panel-title">
          <ShieldAlert size={15} className="text-danger" />
          <span>Security Intelligence & Risk Posture</span>
        </div>
        <div className="appr-sec-grid">
          <div className="appr-sec-card">
            <div className="appr-sec-label">High / Critical Approved</div>
            <div className="appr-sec-val text-danger">{security?.high_risk_approved ?? 0}</div>
            <div className="appr-kpi-sub">{security?.critical_risk_approved ?? 0} critical approved</div>
          </div>
          <div className="appr-sec-card">
            <div className="appr-sec-label">High / Critical Rejected</div>
            <div className="appr-sec-val text-success">{security?.high_risk_rejected ?? 0}</div>
            <div className="appr-kpi-sub">{security?.critical_risk_rejected ?? 0} critical blocked</div>
          </div>
          <div className="appr-sec-card">
            <div className="appr-sec-label">Permission Escalations</div>
            <div className="appr-sec-val text-warning">{security?.permission_escalation_count ?? 0}</div>
            <div className="appr-kpi-sub">{(security?.escalation_rate ?? 0).toFixed(1)}% of all requests</div>
          </div>
          <div className="appr-sec-card">
            <div className="appr-sec-label">Unusual Patterns</div>
            <div className="appr-sec-val">{security?.unusual_patterns?.length ?? 0}</div>
            <div className="appr-kpi-sub">Anomalous approval behaviors</div>
          </div>
        </div>

        {security && security.unusual_patterns && security.unusual_patterns.length > 0 && (
          <div className="appr-patterns-list">
            {security.unusual_patterns.map((p, i) => (
              <div key={i} className="appr-pattern-item">
                <span className={`appr-pill ${getRiskBadgeClass(p.severity)}`}>{p.severity}</span>
                <div className="appr-pattern-body">
                  <strong>{p.title} ({p.count})</strong>
                  <div className="text-muted text-xs">{p.description}</div>
                </div>
                {p.session_id && (
                  <button className="btn-secondary" onClick={() => onNavigateToSession(p.session_id!)}>
                    <ExternalLink size={11} /> Session
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Agent Intelligence */}
      <div className="appr-panel">
        <div className="panel-title">
          <Cpu size={15} className="text-accent" />
          <span>Agent Intelligence ({agents.length})</span>
        </div>
        {agents.length === 0 ? (
          <div className="text-muted text-xs">No agent approval telemetry observed for the selected scope.</div>
        ) : (
          <div className="appr-agent-grid">
            {agents.map((ag) => (
              <div key={ag.agent_name} className="appr-agent-card">
                <div className="appr-agent-top">
                  <strong>{ag.agent_name}</strong>
                  <span className="badge badge-subtle">{ag.total_requests} requests</span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ width: `${Math.max(4, ag.approval_rate)}%`, background: 'var(--success)' }}
                  />
                </div>
                <div className="appr-agent-stats">
                  <span className="text-success">Approved: {ag.approved} ({ag.approval_rate.toFixed(1)}%)</span>
                  <span className="text-danger">Rejected: {ag.rejected} ({ag.rejection_rate.toFixed(1)}%)</span>
                  <span className="text-muted">Avg: {ag.avg_latency_ms ? formatDuration(ag.avg_latency_ms) : '—'}</span>
                </div>
                {ag.top_approved && ag.top_approved.length > 0 && (
                  <div className="appr-action-sublist">
                    <div className="appr-sublist-title">Most Approved</div>
                    {ag.top_approved.slice(0, 3).map((a, idx) => (
                      <div key={idx} className="appr-sublist-row">
                        <code title={a.action}>{a.action}</code>
                        <span>×{a.count}</span>
                      </div>
                    ))}
                  </div>
                )}
                {ag.top_rejected && ag.top_rejected.length > 0 && (
                  <div className="appr-action-sublist">
                    <div className="appr-sublist-title">Most Rejected</div>
                    {ag.top_rejected.slice(0, 3).map((a, idx) => (
                      <div key={idx} className="appr-sublist-row">
                        <code title={a.action}>{a.action}</code>
                        <span className="text-danger">×{a.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Tool Intelligence */}
      <div className="appr-two-col">
        <div className="appr-panel">
          <div className="panel-title">
            <Terminal size={15} className="text-accent" />
            <span>Top Tools Requiring Approval</span>
          </div>
          {!tools || tools.top_tools.length === 0 ? (
            <div className="text-muted text-xs">No tool approval records yet.</div>
          ) : (
            <div className="appr-mini-table-wrap">
              <table className="secrets-table">
                <thead>
                  <tr>
                    <th>Tool</th>
                    <th>Category</th>
                    <th>Reqs</th>
                    <th>Approved</th>
                    <th>Rejected</th>
                  </tr>
                </thead>
                <tbody>
                  {tools.top_tools.slice(0, 8).map((t) => (
                    <tr key={t.tool_name}>
                      <td><code>{t.tool_name}</code> {t.is_mcp && <span className="badge badge-subtle">MCP</span>}</td>
                      <td className="text-xs">{formatCategoryLabel(t.category)}</td>
                      <td><b>{t.total_requests}</b></td>
                      <td className="text-success">{t.approved} ({t.approval_rate.toFixed(0)}%)</td>
                      <td className="text-danger">{t.rejected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="appr-panel">
          <div className="panel-title">
            <Server size={15} className="text-warning" />
            <span>MCP & Shell Command Hotspots</span>
          </div>
          <div className="appr-hotspots-split">
            <div>
              <div className="appr-sublist-title">MCP Tools Needing Intervention ({tools?.mcp_tools?.length ?? 0})</div>
              {!tools || tools.mcp_tools.length === 0 ? (
                <div className="text-muted text-xs">No MCP tool approvals observed.</div>
              ) : (
                tools.mcp_tools.slice(0, 5).map((m) => (
                  <div key={m.tool_name} className="appr-sublist-row">
                    <code>{m.tool_name}</code>
                    <span>{m.total_requests} reqs ({m.rejected} denied)</span>
                  </div>
                ))
              )}
            </div>
            <div>
              <div className="appr-sublist-title">Frequent Shell Commands ({tools?.top_shell_commands?.length ?? 0})</div>
              {!tools || tools.top_shell_commands.length === 0 ? (
                <div className="text-muted text-xs">No shell command approvals observed.</div>
              ) : (
                tools.top_shell_commands.slice(0, 5).map((cmd, idx) => (
                  <div key={idx} className="appr-sublist-row">
                    <code title={cmd.action}>{cmd.action}</code>
                    <span>×{cmd.count}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {tools && tools.repeated_requests && tools.repeated_requests.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="appr-sublist-title">
                <Repeat size={11} /> Repeated Permission Requests ({tools.repeated_requests.length})
              </div>
              {tools.repeated_requests.slice(0, 5).map((rep, idx) => (
                <div key={idx} className="appr-sublist-row">
                  <code title={rep.action}>{rep.tool_name}: {rep.action}</code>
                  <span>×{rep.count} ({rep.sessions_count} sess)</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 5. Recent Approvals Explorer */}
      <div className="appr-panel">
        <div className="appr-explorer-header">
          <div className="panel-title" style={{ marginBottom: 0 }}>
            <AlertTriangle size={15} className="text-accent" />
            <span>Observed Approval Events ({totalItems})</span>
          </div>
          <div className="appr-explorer-filters">
            <div className="appr-search-box">
              <Search size={13} className="text-muted" />
              <input
                type="text"
                placeholder="Search action or tool..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)}>
              <option value="">All Risks</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
              <option value="INFO">INFO</option>
            </select>
            <select value={decisionFilter} onChange={(e) => setDecisionFilter(e.target.value)}>
              <option value="">All Decisions</option>
              <option value="APPROVED">APPROVED</option>
              <option value="APPROVED_ALWAYS">APPROVED_ALWAYS</option>
              <option value="REJECTED">REJECTED</option>
              <option value="PENDING">PENDING</option>
              <option value="CANCELLED">CANCELLED</option>
              <option value="EXPIRED">EXPIRED</option>
            </select>

            <div className="pagination-group">
              <span className="pagination-text">
                {startItem}-{endItem} of <b>{totalItems}</b>
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="page-size-select"
                title="Rows per page"
              >
                <option value="10">10 / page</option>
                <option value="25">25 / page</option>
                <option value="50">50 / page</option>
                <option value="100">100 / page</option>
              </select>
              <div className="page-buttons">
                <button
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                  disabled={pageIndex === 0 || loading}
                  className="btn-page"
                  title="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={pageIndex >= totalPages - 1 || loading}
                  className="btn-page"
                  title="Next page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="credential-empty-state" style={{ marginTop: 12 }}>
            <ShieldCheck size={24} className="text-success" />
            <div>
              <strong>No Approval Events Found</strong>
              <p>Chakshu records only real approval requests and decisions evidenced in local agent transcripts.</p>
            </div>
          </div>
        ) : (
          <>
          <div className="secrets-table-wrap" style={{ marginTop: 12 }}>
            <table className="secrets-table appr-events-table">
              <thead>
                <tr>
                  <th
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                    onClick={() => setOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
                    title={`Sort by time (${order === 'desc' ? 'newest first' : 'oldest first'})`}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span>Time</span>
                      {order === 'asc' ? <ArrowUp size={11} className="text-accent" /> : <ArrowDown size={11} className="text-accent" />}
                    </div>
                  </th>
                  <th>Agent</th>
                  <th>Tool</th>
                  <th>Action</th>
                  <th>Risk</th>
                  <th>Decision</th>
                  <th>Execution</th>
                  <th>Latency</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((ev) => {
                  const execInfo = formatExecutionStatus(ev.execution_status);
                  return (
                    <tr
                      key={ev.id}
                      className="secrets-row appr-clickable-row"
                      onClick={() => setSelected(ev)}
                    >
                      <td className="text-xs text-muted">{ev.requested_at ? formatDateTime(ev.requested_at) : '-'}</td>
                      <td><span className="badge badge-subtle">{ev.agent_name}</span></td>
                      <td><code>{ev.tool_name || 'unknown'}</code></td>
                      <td className="appr-action-cell" title={ev.requested_action}>
                        <code>{ev.requested_action}</code>
                      </td>
                      <td>
                        <span className={`appr-pill ${getRiskBadgeClass(ev.risk_level)}`}>{ev.risk_level}</span>
                      </td>
                      <td>
                        <span className={`appr-pill ${getDecisionBadgeClass(ev.decision, ev.lifecycle_status)}`}>
                          {ev.decision || ev.lifecycle_status}
                        </span>
                      </td>
                      <td>
                        <span className={`appr-pill ${execInfo.cls}`}>{execInfo.label}</span>
                      </td>
                      <td className="text-xs text-muted">{ev.latency_ms ? formatDuration(ev.latency_ms) : '—'}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {ev.session_id && (
                          <button
                            className="btn-copy-id"
                            onClick={() => onNavigateToSession(ev.session_id)}
                            title="Jump to session"
                          >
                            <Folder size={11} /> Session
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="appr-pagination-footer">
              <span className="pagination-text">
                Page <b>{pageIndex + 1}</b> of <b>{totalPages}</b> ({startItem}-{endItem} of {totalItems})
              </span>
              <div className="page-buttons">
                <button
                  onClick={() => setPageIndex(0)}
                  disabled={pageIndex === 0 || loading}
                  className="btn-secondary"
                >
                  First
                </button>
                <button
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                  disabled={pageIndex === 0 || loading}
                  className="btn-secondary"
                >
                  <ChevronLeft size={13} /> Prev
                </button>
                <button
                  onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={pageIndex >= totalPages - 1 || loading}
                  className="btn-secondary"
                >
                  Next <ChevronRight size={13} />
                </button>
                <button
                  onClick={() => setPageIndex(totalPages - 1)}
                  disabled={pageIndex >= totalPages - 1 || loading}
                  className="btn-secondary"
                >
                  Last
                </button>
              </div>
            </div>
          )}
          </>
        )}
      </div>

      <ApprovalDetailModal
        approval={selected}
        onClose={() => setSelected(null)}
        onNavigateToSession={onNavigateToSession}
      />
    </div>
  );
};
