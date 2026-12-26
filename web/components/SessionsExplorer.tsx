'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { SessionSummary } from '../lib/types';
import {
  formatDuration,
  formatTokens,
  formatCost,
  formatRelativeTime,
  formatDateTime,
  formatModelName,
  collapseHome,
} from '../lib/format';
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Copy,
  Check,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  X,
  Upload,
  Layers,
  GitBranch,
} from 'lucide-react';
import { EmptyState } from './ui/EmptyState';
import { SkeletonTable } from './ui/Skeleton';
import { useToast } from './ui/Toast';

type SortField = 'activity' | 'duration' | 'cost' | 'calls' | 'tokens';
type DateRange = 'all' | '24h' | '7d' | '30d';

interface SavedSessionFilters {
  agent: string;
  status: 'all' | 'active' | 'completed' | 'failed' | 'risk';
  dateRange: DateRange;
  errorsOnly: boolean;
  sortBy: SortField;
  sortDir: 'asc' | 'desc';
  pageSize: number;
}

const STORAGE_KEY = 'chakshu-sessions-filters-v1';

interface SessionsExplorerProps {
  sessions: SessionSummary[];
  loading?: boolean;
  initialStatusFilter?: 'all' | 'active' | 'failed' | 'risk';
  onSelectSession: (sessionId: string) => void;
  onNavigateImport: () => void;
}

export const SessionsExplorer: React.FC<SessionsExplorerProps> = ({
  sessions,
  loading = false,
  initialStatusFilter,
  onSelectSession,
  onNavigateImport,
}) => {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'failed' | 'risk'>(
    initialStatusFilter || 'all'
  );
  const [dateRange, setDateRange] = useState<DateRange>('all');
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortField>('activity');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Load saved filter preferences
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: Partial<SavedSessionFilters> = JSON.parse(raw);
        if (parsed.agent !== undefined) setAgentFilter(parsed.agent);
        if (!initialStatusFilter && parsed.status) setStatusFilter(parsed.status);
        if (parsed.dateRange) setDateRange(parsed.dateRange);
        if (parsed.errorsOnly !== undefined) setErrorsOnly(parsed.errorsOnly);
        if (parsed.sortBy) setSortBy(parsed.sortBy);
        if (parsed.sortDir) setSortDir(parsed.sortDir);
        if (parsed.pageSize) setPageSize(parsed.pageSize);
      }
    } catch {
      // ignore invalid storage
    }
    setHydrated(true);
  }, [initialStatusFilter]);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  // Persist filter preferences
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: SavedSessionFilters = {
        agent: agentFilter,
        status: statusFilter,
        dateRange,
        errorsOnly,
        sortBy,
        sortDir,
        pageSize,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [hydrated, agentFilter, statusFilter, dateRange, errorsOnly, sortBy, sortDir, pageSize]);

  useEffect(() => {
    setPageIndex(0);
  }, [search, agentFilter, statusFilter, dateRange, errorsOnly, sortBy, sortDir, pageSize]);

  const availableAgents = useMemo(() => {
    const set = new Set<string>();
    for (const s of sessions) {
      if (s.agent) set.add(s.agent);
    }
    return Array.from(set).sort();
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const now = Date.now();
    const maxAgeMs =
      dateRange === '24h'
        ? 24 * 3600 * 1000
        : dateRange === '7d'
        ? 7 * 24 * 3600 * 1000
        : dateRange === '30d'
        ? 30 * 24 * 3600 * 1000
        : null;

    const q = search.trim().toLowerCase();

    const list = sessions.filter((s) => {
      if (agentFilter && s.agent !== agentFilter) return false;

      const isActive = s.is_active || s.status === 'active' || s.pending_calls > 0;
      const isFailed = s.status === 'failed' || s.failed_calls > 0;
      const isRisk = s.status === 'risk' || s.risks_count > 0;

      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'failed' && !isFailed) return false;
      if (statusFilter === 'risk' && !isRisk) return false;
      if (statusFilter === 'completed' && (isActive || isFailed)) return false;
      if (errorsOnly && !isFailed) return false;

      if (maxAgeMs) {
        const ts = new Date(s.end_time || s.start_time).getTime();
        if (!isNaN(ts) && now - ts > maxAgeMs) return false;
      }

      if (q) {
        const match =
          s.session_id.toLowerCase().includes(q) ||
          s.short_session_id.toLowerCase().includes(q) ||
          (s.title && s.title.toLowerCase().includes(q)) ||
          (s.agent && s.agent.toLowerCase().includes(q)) ||
          (s.cwd && s.cwd.toLowerCase().includes(q)) ||
          (s.primary_model && s.primary_model.toLowerCase().includes(q));
        if (!match) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      let diff = 0;
      if (sortBy === 'activity') {
        const tA = new Date(a.end_time || a.start_time).getTime() || 0;
        const tB = new Date(b.end_time || b.start_time).getTime() || 0;
        diff = tA - tB;
      } else if (sortBy === 'duration') {
        diff = (a.active_duration_ms || a.wall_duration_ms || 0) - (b.active_duration_ms || b.wall_duration_ms || 0);
      } else if (sortBy === 'cost') {
        diff = (a.estimated_cost || 0) - (b.estimated_cost || 0);
      } else if (sortBy === 'calls') {
        diff = (a.total_calls || 0) - (b.total_calls || 0);
      } else if (sortBy === 'tokens') {
        diff = (a.total_tokens || 0) - (b.total_tokens || 0);
      }
      return sortDir === 'asc' ? diff : -diff;
    });

    return list;
  }, [sessions, search, agentFilter, statusFilter, dateRange, errorsOnly, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / pageSize));
  const safePage = Math.min(pageIndex, totalPages - 1);
  const pagedSessions = useMemo(
    () => filteredSessions.slice(safePage * pageSize, (safePage + 1) * pageSize),
    [filteredSessions, safePage, pageSize]
  );

  const hasActiveFilters = Boolean(
    search || agentFilter || statusFilter !== 'all' || dateRange !== 'all' || errorsOnly
  );

  const clearFilters = () => {
    setSearch('');
    setAgentFilter('');
    setStatusFilter('all');
    setDateRange('all');
    setErrorsOnly(false);
  };

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const handleCopyId = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(id).catch(() => {});
    setCopiedId(id);
    showToast('Session ID copied to clipboard', 'success');
    setTimeout(() => setCopiedId(null), 1500);
  };

  const startItem = filteredSessions.length === 0 ? 0 : safePage * pageSize + 1;
  const endItem = Math.min(filteredSessions.length, (safePage + 1) * pageSize);

  return (
    <div className="se-page">
      <div className="ov-header">
        <div>
          <h1 className="ov-title">Sessions Explorer</h1>
          <p className="ov-subtitle">
            Browse, filter, and investigate recorded AI agent sessions. Click any row to open the trace inspector.
          </p>
        </div>
        <div className="ov-controls">
          <button type="button" className="btn-secondary" onClick={onNavigateImport}>
            <Upload size={13} aria-hidden="true" />
            <span>Import JSONL</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="ds-toolbar">
        <div className="ds-toolbar-left">
          <div className="search-box-table">
            <Search size={13} className="search-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search session ID, title, agent, workspace…"
              aria-label="Search sessions"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="search-input"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="search-clear-btn"
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <select
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            className={`select-filter ${agentFilter ? 'active-filter' : ''}`}
            aria-label="Filter by agent"
          >
            <option value="">All Agents</option>
            {availableAgents.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className={`select-filter ${statusFilter !== 'all' ? 'active-filter' : ''}`}
            aria-label="Filter by status"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="failed">With Failures</option>
            <option value="risk">With Security Risks</option>
          </select>

          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as DateRange)}
            className={`select-filter ${dateRange !== 'all' ? 'active-filter' : ''}`}
            aria-label="Filter by date range"
          >
            <option value="all">Any Time</option>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>

          <label className="checkbox-toggle">
            <input
              type="checkbox"
              checked={errorsOnly}
              onChange={(e) => setErrorsOnly(e.target.checked)}
            />
            <span>Errors only</span>
          </label>

          {hasActiveFilters && (
            <button type="button" className="btn-clear-trace-filter" onClick={clearFilters}>
              <X size={11} aria-hidden="true" />
              <span>Clear filters</span>
            </button>
          )}
        </div>

        <div className="pagination-group">
          <span className="pagination-text">
            {startItem}–{endItem} of <b>{filteredSessions.length}</b>
          </span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="page-size-select"
            aria-label="Rows per page"
          >
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
            <option value={100}>100 / page</option>
          </select>
          <div className="page-buttons">
            <button
              type="button"
              className="btn-page"
              disabled={safePage === 0}
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              className="btn-page"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
              aria-label="Next page"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Sessions Table */}
      <div className="ds-card ds-card-flush">
        {loading && sessions.length === 0 ? (
          <div style={{ padding: 14 }}>
            <SkeletonTable rows={8} cols={7} />
          </div>
        ) : pagedSessions.length === 0 ? (
          <EmptyState
            icon={<Layers size={22} />}
            title={hasActiveFilters ? 'No sessions match your filters' : 'No agent sessions recorded yet'}
            description={
              hasActiveFilters
                ? 'Try clearing or broadening your search, agent, status, or date filters.'
                : 'Start a monitored AI coding agent or import a JSONL session transcript to begin.'
            }
            action={
              hasActiveFilters ? (
                <button type="button" className="btn-secondary" onClick={clearFilters}>
                  Reset All Filters
                </button>
              ) : (
                <button type="button" className="btn-primary-sm" onClick={onNavigateImport}>
                  <Upload size={13} /> Import JSONL Session
                </button>
              )
            }
          />
        ) : (
          <div className="ui-table-scroll">
            <table className="ds-table">
              <thead>
                <tr>
                  <th>Session ID</th>
                  <th>Agent / Model</th>
                  <th>Title & Workspace</th>
                  <th>Status</th>
                  <th className="sortable-th" onClick={() => toggleSort('activity')}>
                    <span className="th-sort-inner">
                      Started <ArrowUpDown size={11} className={sortBy === 'activity' ? 'text-accent' : 'text-dim'} />
                    </span>
                  </th>
                  <th className="num sortable-th" onClick={() => toggleSort('duration')}>
                    <span className="th-sort-inner right">
                      Duration <ArrowUpDown size={11} className={sortBy === 'duration' ? 'text-accent' : 'text-dim'} />
                    </span>
                  </th>
                  <th className="num sortable-th" onClick={() => toggleSort('calls')}>
                    <span className="th-sort-inner right">
                      Calls <ArrowUpDown size={11} className={sortBy === 'calls' ? 'text-accent' : 'text-dim'} />
                    </span>
                  </th>
                  <th className="num sortable-th" onClick={() => toggleSort('tokens')}>
                    <span className="th-sort-inner right">
                      Tokens <ArrowUpDown size={11} className={sortBy === 'tokens' ? 'text-accent' : 'text-dim'} />
                    </span>
                  </th>
                  <th className="num sortable-th" onClick={() => toggleSort('cost')}>
                    <span className="th-sort-inner right">
                      Cost <ArrowUpDown size={11} className={sortBy === 'cost' ? 'text-accent' : 'text-dim'} />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagedSessions.map((s) => {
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
                        <div className="se-id-cell">
                          <code className="mono-id" title={s.session_id}>
                            {s.short_session_id}
                          </code>
                          <button
                            type="button"
                            className="icon-copy-inline"
                            onClick={(e) => handleCopyId(e, s.session_id)}
                            title="Copy full session ID"
                            aria-label={`Copy session ID ${s.short_session_id}`}
                          >
                            {copiedId === s.session_id ? (
                              <Check size={11} className="text-success" />
                            ) : (
                              <Copy size={11} />
                            )}
                          </button>
                          {(s.subagent_count || 0) > 0 && (
                            <span className="se-subagent-pill" title={`${s.subagent_count} subagent sessions`}>
                              <GitBranch size={10} /> {s.subagent_count}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="se-agent-cell">
                          <span className="se-agent-name">{s.agent}</span>
                          {s.primary_model && (
                            <span className="se-model-tag" title={s.primary_model}>
                              {formatModelName(s.primary_model)}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="se-title-cell">
                          <div className="se-title-text" title={s.title || s.session_id}>
                            {s.title || <span className="text-muted">Untitled session</span>}
                          </div>
                          {s.cwd && (
                            <div className="se-cwd-text" title={s.cwd}>
                              {collapseHome(s.cwd)}
                            </div>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="se-status-stack">
                          {isActive ? (
                            <span className="status-pill status-pill-info">
                              <Clock size={11} aria-hidden="true" /> Active
                            </span>
                          ) : isFailed ? (
                            <span className="status-pill status-pill-danger">
                              <XCircle size={11} aria-hidden="true" /> {s.failed_calls} Failed
                            </span>
                          ) : (
                            <span className="status-pill status-pill-success">
                              <CheckCircle2 size={11} aria-hidden="true" /> Completed
                            </span>
                          )}
                          {isRisk && (
                            <span className="status-pill status-pill-warn">
                              <AlertTriangle size={11} aria-hidden="true" /> {s.risks_count} Risk
                            </span>
                          )}
                        </div>
                      </td>

                      <td title={formatDateTime(s.start_time)}>
                        <span className="text-muted">{formatRelativeTime(s.start_time)}</span>
                      </td>

                      <td className="num mono-cell">
                        {formatDuration(s.active_duration_ms || s.wall_duration_ms || 0)}
                      </td>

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
      </div>
    </div>
  );
};
