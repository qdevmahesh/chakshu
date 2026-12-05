'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ApprovalEvent, ApprovalSummary } from '../lib/types';
import { fetchSessionApprovals, triggerRefresh } from '../lib/api';
import { formatDateTime, formatDuration } from '../lib/format';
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
  HelpCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
  ArrowUpDown,
} from 'lucide-react';

interface SessionApprovalsViewProps {
  sessionId: string;
  refreshTick?: number;
}

const CATEGORIES = [
  'TERMINAL_SHELL',
  'FILESYSTEM',
  'GIT',
  'MCP_TOOL',
  'NETWORK',
  'INFRASTRUCTURE_DB',
  'AGENT_PERMISSIONS',
  'UNKNOWN',
];

const DECISIONS = [
  'APPROVED',
  'APPROVED_ALWAYS',
  'REJECTED',
  'PENDING',
  'CANCELLED',
  'TIMED_OUT',
  'EXPIRED',
  'UNKNOWN',
];

const RISKS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];

const EXEC_OUTCOMES = [
  { value: 'EXECUTED_SUCCESS', label: 'Executed (OK)' },
  { value: 'EXECUTED_FAILED', label: 'Executed (Failed)' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'SKIPPED', label: 'Skipped' },
  { value: 'NOT_EXECUTED', label: 'Not Executed' },
];

const UNKNOWN_GROUP_DECISIONS = new Set(['CANCELLED', 'TIMED_OUT', 'EXPIRED', 'UNKNOWN']);

export const SessionApprovalsView: React.FC<SessionApprovalsViewProps> = ({
  sessionId,
  refreshTick = 0,
}) => {
  const [approvals, setApprovals] = useState<ApprovalEvent[]>([]);
  const [summary, setSummary] = useState<ApprovalSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [scanning, setScanning] = useState<boolean>(false);
  const [selected, setSelected] = useState<ApprovalEvent | null>(null);

  // Filters & Sorting
  const [agentFilter, setAgentFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [decisionFilter, setDecisionFilter] = useState<string>('');
  const [riskFilter, setRiskFilter] = useState<string>('');
  const [toolFilter, setToolFilter] = useState<string>('');
  const [executionFilter, setExecutionFilter] = useState<string>('');
  const [modeFilter, setModeFilter] = useState<string>('');
  const [evidenceFilter, setEvidenceFilter] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [search, setSearch] = useState<string>('');
  const [pageSize, setPageSize] = useState<number>(10);
  const [pageIndex, setPageIndex] = useState<number>(0);

  const loadApprovals = React.useCallback(async (showSpinner = false) => {
    if (!sessionId) return;
    if (showSpinner) setLoading(true);
    try {
      const res = await fetchSessionApprovals(sessionId);
      setApprovals(res.approvals || []);
      setSummary(res.summary || null);
    } catch (err) {
      console.error('Failed to load session approvals:', err);
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    loadApprovals(true);
  }, [loadApprovals]);

  useEffect(() => {
    if (refreshTick > 0) {
      loadApprovals(false);
    }
  }, [refreshTick, loadApprovals]);

  const handleRescan = async () => {
    setScanning(true);
    try {
      await triggerRefresh();
      await loadApprovals(false);
    } finally {
      setScanning(false);
    }
  };

  const distinctAgents = useMemo(() => {
    const s = new Set<string>();
    approvals.forEach((a) => a.agent_name && s.add(a.agent_name));
    return Array.from(s).sort();
  }, [approvals]);

  const distinctTools = useMemo(() => {
    const s = new Set<string>();
    approvals.forEach((a) => a.tool_name && s.add(a.tool_name));
    return Array.from(s).sort();
  }, [approvals]);

  const distinctModes = useMemo(() => {
    const s = new Set<string>();
    approvals.forEach((a) => a.permission_mode && s.add(a.permission_mode));
    return Array.from(s).sort();
  }, [approvals]);

  const filtered = useMemo(() => {
    const list = approvals.filter((a) => {
      if (agentFilter && a.agent_name.toLowerCase() !== agentFilter.toLowerCase()) return false;
      if (categoryFilter && a.action_category.toUpperCase() !== categoryFilter) return false;
      if (decisionFilter) {
        const d = (a.decision || '').toUpperCase();
        if (decisionFilter === 'APPROVED_GROUP') {
          if (d !== 'APPROVED' && d !== 'APPROVED_ALWAYS') return false;
        } else if (decisionFilter === 'UNKNOWN_GROUP') {
          if (!UNKNOWN_GROUP_DECISIONS.has(d)) return false;
        } else if (d !== decisionFilter) {
          return false;
        }
      }
      if (riskFilter && a.risk_level.toUpperCase() !== riskFilter) return false;
      if (toolFilter && a.tool_name.toLowerCase() !== toolFilter.toLowerCase()) return false;
      if (executionFilter && (a.execution_status || '').toUpperCase() !== executionFilter) return false;
      if (modeFilter && (a.permission_mode || '').toLowerCase() !== modeFilter.toLowerCase()) return false;
      if (evidenceFilter && (a.evidence_type || '').toUpperCase() !== evidenceFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${a.requested_action} ${a.tool_name} ${a.approval_reason || ''} ${a.action_category} ${a.agent_name} ${a.permission_mode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const ta = Date.parse(a.requested_at || '') || 0;
      const tb = Date.parse(b.requested_at || '') || 0;
      return sortOrder === 'asc' ? ta - tb : tb - ta;
    });
  }, [
    approvals,
    agentFilter,
    categoryFilter,
    decisionFilter,
    riskFilter,
    toolFilter,
    executionFilter,
    modeFilter,
    evidenceFilter,
    sortOrder,
    search,
  ]);

  useEffect(() => {
    setPageIndex(0);
  }, [sessionId, agentFilter, categoryFilter, decisionFilter, riskFilter, toolFilter, executionFilter, modeFilter, evidenceFilter, sortOrder, search, pageSize]);

  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);
  const startItem = totalFiltered === 0 ? 0 : safePageIndex * pageSize + 1;
  const endItem = Math.min((safePageIndex + 1) * pageSize, totalFiltered);
  const paginated = useMemo(
    () => filtered.slice(safePageIndex * pageSize, (safePageIndex + 1) * pageSize),
    [filtered, safePageIndex, pageSize]
  );

  const unknownCount = (summary?.unknown || 0) + (summary?.cancelled || 0) + (summary?.timed_out || 0) + (summary?.expired || 0);

  return (
    <div className="appr-session-container">
      {/* Intro Banner */}
      <div className="credential-access-intro">
        <UserCheck size={20} className="credential-intro-icon" />
        <div>
          <strong>Human Approval & Intervention Timeline</strong>
          <p>
            Passively observes permission requests, human approval decisions, and post-decision execution outcomes from agent transcripts. Risk levels are assessed independently of human decisions.
          </p>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="appr-summary-grid">
        <div
          className={`appr-kpi-card clickable ${decisionFilter === '' ? 'active' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => setDecisionFilter('')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDecisionFilter(''); } }}
          title="Show all approval requests"
        >
          <div className="appr-kpi-label"><UserCheck size={12} className="text-accent" /> Total Requests</div>
          <div className="appr-kpi-val">{summary?.total_requests ?? approvals.length}</div>
          <div className="appr-kpi-sub">
            {summary?.confirmed_count ?? 0} confirmed • {summary?.inferred_count ?? 0} inferred
          </div>
        </div>
        <div
          className={`appr-kpi-card clickable ${decisionFilter === 'APPROVED_GROUP' || decisionFilter === 'APPROVED' ? 'active' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => setDecisionFilter((cur) => cur === 'APPROVED_GROUP' ? '' : 'APPROVED_GROUP')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDecisionFilter((cur) => cur === 'APPROVED_GROUP' ? '' : 'APPROVED_GROUP'); } }}
          title="Filter by approved requests"
        >
          <div className="appr-kpi-label"><CheckCircle2 size={12} className="text-success" /> Approved</div>
          <div className="appr-kpi-val text-success">{summary?.approved ?? 0}</div>
          <div className="appr-kpi-sub">
            {(summary?.approval_rate ?? 0).toFixed(1)}% rate
            {(summary?.high_risk_approved ?? 0) > 0 ? ` • ${summary?.high_risk_approved} high-risk` : ''}
          </div>
        </div>
        <div
          className={`appr-kpi-card clickable ${decisionFilter === 'REJECTED' ? 'active' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => setDecisionFilter((cur) => cur === 'REJECTED' ? '' : 'REJECTED')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDecisionFilter((cur) => cur === 'REJECTED' ? '' : 'REJECTED'); } }}
          title="Filter by rejected requests"
        >
          <div className="appr-kpi-label"><XCircle size={12} className="text-danger" /> Rejected</div>
          <div className="appr-kpi-val text-danger">{summary?.rejected ?? 0}</div>
          <div className="appr-kpi-sub">{(summary?.rejection_rate ?? 0).toFixed(1)}% rejection rate</div>
        </div>
        <div
          className={`appr-kpi-card clickable ${decisionFilter === 'PENDING' ? 'active' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => setDecisionFilter((cur) => cur === 'PENDING' ? '' : 'PENDING')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDecisionFilter((cur) => cur === 'PENDING' ? '' : 'PENDING'); } }}
          title="Filter by pending requests"
        >
          <div className="appr-kpi-label"><Clock size={12} className="text-warning" /> Pending</div>
          <div className="appr-kpi-val text-warning">{summary?.pending ?? 0}</div>
          <div className="appr-kpi-sub">Awaiting or missing decision</div>
        </div>
        <div
          className={`appr-kpi-card clickable ${decisionFilter === 'UNKNOWN_GROUP' ? 'active' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => setDecisionFilter((cur) => cur === 'UNKNOWN_GROUP' ? '' : 'UNKNOWN_GROUP')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDecisionFilter((cur) => cur === 'UNKNOWN_GROUP' ? '' : 'UNKNOWN_GROUP'); } }}
          title="Filter by cancelled, timed out, expired, or unknown"
        >
          <div className="appr-kpi-label"><HelpCircle size={12} className="text-muted" /> Unknown / Other</div>
          <div className="appr-kpi-val">{unknownCount}</div>
          <div className="appr-kpi-sub">Cancelled, timed out, expired, unknown</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="appr-filter-bar">
        <div className="appr-search-box">
          <Search size={13} className="text-muted" />
          <input
            type="text"
            placeholder="Search action, tool, or reason..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} title="Filter by agent">
          <option value="">All Agents</option>
          {distinctAgents.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} title="Filter by action category">
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{formatCategoryLabel(c)}</option>
          ))}
        </select>
        <select value={decisionFilter} onChange={(e) => setDecisionFilter(e.target.value)} title="Filter by human decision">
          <option value="">All Decisions</option>
          <option value="APPROVED_GROUP">Approved (All)</option>
          <option value="UNKNOWN_GROUP">Unknown / Other</option>
          {DECISIONS.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} title="Filter by risk level">
          <option value="">All Risks</option>
          {RISKS.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        <select value={toolFilter} onChange={(e) => setToolFilter(e.target.value)} title="Filter by tool name">
          <option value="">All Tools</option>
          {distinctTools.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select value={executionFilter} onChange={(e) => setExecutionFilter(e.target.value)} title="Filter by execution outcome">
          <option value="">All Outcomes</option>
          {EXEC_OUTCOMES.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} title="Filter by permission mode">
          <option value="">All Modes</option>
          {distinctModes.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select value={evidenceFilter} onChange={(e) => setEvidenceFilter(e.target.value)} title="Filter by evidence provenance">
          <option value="">All Evidence</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="INFERRED">Inferred</option>
        </select>
        <button
          className="btn-secondary"
          onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
          title={`Sort by requested time (${sortOrder === 'desc' ? 'Newest first' : 'Oldest first'})`}
        >
          <ArrowUpDown size={12} />
          <span>{sortOrder === 'desc' ? 'Newest (Desc)' : 'Oldest (Asc)'}</span>
        </button>
        {(agentFilter || categoryFilter || decisionFilter || riskFilter || toolFilter || executionFilter || modeFilter || evidenceFilter || search) && (
          <button
            className="btn-secondary"
            onClick={() => {
              setAgentFilter('');
              setCategoryFilter('');
              setDecisionFilter('');
              setRiskFilter('');
              setToolFilter('');
              setExecutionFilter('');
              setModeFilter('');
              setEvidenceFilter('');
              setSearch('');
            }}
          >
            <Filter size={12} /> Clear
          </button>
        )}

        <div className="pagination-group" style={{ marginLeft: 'auto' }}>
          <span className="pagination-text">
            {startItem}-{endItem} of <b>{totalFiltered}</b>
          </span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="page-size-select"
            title="Approvals per page"
          >
            <option value="10">10 / page</option>
            <option value="25">25 / page</option>
            <option value="50">50 / page</option>
            <option value="100">100 / page</option>
          </select>
          <div className="page-buttons">
            <button
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              disabled={safePageIndex === 0}
              className="btn-page"
              title="Previous page"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
              disabled={safePageIndex >= totalPages - 1}
              className="btn-page"
              title="Next page"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Timeline */}
      {loading ? (
        <div className="credential-empty-state">
          <Clock size={24} className="text-muted" />
          <div>
            <strong>Loading Approval Timeline...</strong>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="credential-empty-state">
          <ShieldCheck size={28} className="text-success" />
          <div>
            <strong>No Approval Interactions Recorded</strong>
            <p>
              {approvals.length === 0
                ? 'No approval requests, permission escalations, or human rejections were evidenced in this session transcript.'
                : 'No approval events match the current filter selection.'}
            </p>
          </div>
          {approvals.length === 0 && (
            <button className="btn-secondary" onClick={handleRescan} disabled={scanning}>
              <RefreshCw size={12} className={scanning ? 'spin-icon' : ''} />
              <span>{scanning ? 'Scanning...' : 'Scan Transcripts'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="appr-timeline-list">
          {paginated.map((item) => {
            const execInfo = formatExecutionStatus(item.execution_status);
            return (
              <div
                key={item.id}
                className="appr-timeline-card"
                onClick={() => setSelected(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelected(item);
                  }
                }}
              >
                <div className="appr-timeline-top">
                  <div className="appr-timeline-badges">
                    <span className={`appr-pill ${getRiskBadgeClass(item.risk_level)}`}>
                      <ShieldAlert size={11} /> {item.risk_level}
                    </span>
                    <span className={`appr-pill ${getDecisionBadgeClass(item.decision, item.lifecycle_status)}`}>
                      {item.decision || item.lifecycle_status}
                    </span>
                    <span className="appr-pill appr-badge-cat">
                      {formatCategoryLabel(item.action_category)}
                    </span>
                    <span className={`appr-pill ${execInfo.cls}`}>{execInfo.label}</span>
                    {item.evidence_type === 'INFERRED' && (
                      <span className="appr-pill appr-badge-inferred" title="Decision inferred from observed execution evidence">
                        Inferred
                      </span>
                    )}
                  </div>
                  <div className="appr-timeline-right">
                    <span className="appr-tool-chip">{item.tool_name || 'unknown'}</span>
                    <span className="badge badge-subtle">{item.agent_name}</span>
                    <ChevronRight size={14} className="text-muted" />
                  </div>
                </div>

                <div className="appr-timeline-action" title={item.requested_action}>
                  <code>{item.requested_action || '(no action text)'}</code>
                </div>

                <div className="appr-timeline-footer">
                  <span>Requested: <b>{item.requested_at ? formatDateTime(item.requested_at) : '-'}</b></span>
                  <span>
                    Decided: <b>{item.decided_at ? formatDateTime(item.decided_at) : 'Unresolved'}</b>
                    {item.latency_ms ? ` (${formatDuration(item.latency_ms)})` : ''}
                  </span>
                  {item.permission_mode && (
                    <span>Mode: <code>{item.permission_mode}</code></span>
                  )}
                  {item.approval_reason && (
                    <span className="appr-reason-snippet" title={item.approval_reason}>
                      {item.approval_reason}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {totalPages > 1 && (
            <div className="appr-pagination-footer">
              <span className="pagination-text">
                Page <b>{safePageIndex + 1}</b> of <b>{totalPages}</b> ({startItem}-{endItem} of {totalFiltered})
              </span>
              <div className="page-buttons">
                <button
                  onClick={() => setPageIndex(0)}
                  disabled={safePageIndex === 0}
                  className="btn-secondary"
                >
                  First
                </button>
                <button
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                  disabled={safePageIndex === 0}
                  className="btn-secondary"
                >
                  <ChevronLeft size={13} /> Prev
                </button>
                <button
                  onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={safePageIndex >= totalPages - 1}
                  className="btn-secondary"
                >
                  Next <ChevronRight size={13} />
                </button>
                <button
                  onClick={() => setPageIndex(totalPages - 1)}
                  disabled={safePageIndex >= totalPages - 1}
                  className="btn-secondary"
                >
                  Last
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ApprovalDetailModal approval={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
