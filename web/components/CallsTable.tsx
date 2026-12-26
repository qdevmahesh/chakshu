'use client';

import React from 'react';
import { UICall, Summary } from '../lib/types';
import {
  formatDuration,
  formatTokens,
  formatTimeOnly,
  formatModelName,
  getPayloadPreview,
  getAgentColor,
} from '../lib/format';
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Sparkles,
  ArrowUp,
  ArrowDown,
  X,
  Filter,
  Terminal,
} from 'lucide-react';
import { SkeletonTable } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';

interface CallsTableProps {
  calls: UICall[];
  total: number;
  loading: boolean;
  order?: 'asc' | 'desc';
  onOrderChange?: (order: 'asc' | 'desc') => void;
  search: string;
  onSearchChange: (search: string) => void;
  agentFilter: string;
  onAgentFilterChange: (agent: string) => void;
  modelFilter?: string;
  onModelFilterChange?: (model: string) => void;
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  kindFilter: string;
  onKindFilterChange: (kind: string) => void;
  includeMessages: boolean;
  onToggleIncludeMessages: (include: boolean) => void;
  pageSize: number;
  pageIndex: number;
  onPageChange: (newPage: number) => void;
  onPageSizeChange: (newSize: number) => void;
  onSelectCall: (call: UICall) => void;
  onNavigateToSession: (sessionId: string) => void;
  stats: Summary | null;
}

export const CallsTable: React.FC<CallsTableProps> = ({
  calls,
  total,
  loading,
  order = 'desc',
  onOrderChange,
  search,
  onSearchChange,
  agentFilter,
  onAgentFilterChange,
  modelFilter = '',
  onModelFilterChange,
  statusFilter,
  onStatusFilterChange,
  kindFilter,
  onKindFilterChange,
  includeMessages,
  onToggleIncludeMessages,
  pageSize,
  pageIndex,
  onPageChange,
  onPageSizeChange,
  onSelectCall,
  onNavigateToSession,
  stats,
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startItem = total === 0 ? 0 : pageIndex * pageSize + 1;
  const endItem = Math.min(total, (pageIndex + 1) * pageSize);

  const availableAgents = stats ? Object.keys(stats.Agents) : [];
  const availableModels = stats?.Models ? Object.keys(stats.Models) : [];

  const hasActiveFilters = Boolean(
    search || agentFilter || modelFilter || statusFilter || kindFilter || includeMessages
  );

  const clearAllFilters = () => {
    onSearchChange('');
    onAgentFilterChange('');
    if (onModelFilterChange) onModelFilterChange('');
    onStatusFilterChange('');
    onKindFilterChange('');
    onToggleIncludeMessages(false);
  };

  return (
    <div className="calls-view-container">
      {/* Filter Toolbar */}
      <div className="calls-toolbar">
        <div className="filter-controls-group">
          <div className="search-box-table">
            <Search size={13} className="search-icon" />
            <input
              type="text"
              placeholder="Search command, session, tool..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="search-input"
            />
            {search && (
              <button onClick={() => onSearchChange('')} className="search-clear-btn" title="Clear search">
                ×
              </button>
            )}
          </div>

          <select
            value={agentFilter}
            onChange={(e) => onAgentFilterChange(e.target.value)}
            className={`select-filter ${agentFilter ? 'active-filter' : ''}`}
            title="Filter by agent"
          >
            <option value="">All Agents</option>
            {availableAgents.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          {availableModels.length > 0 && onModelFilterChange && (
            <select
              value={modelFilter}
              onChange={(e) => onModelFilterChange(e.target.value)}
              className={`select-filter ${modelFilter ? 'active-filter' : ''}`}
              title="Filter by LLM model"
            >
              <option value="">All Models</option>
              {availableModels.map((m) => (
                <option key={m} value={m}>
                  {formatModelName(m)}
                </option>
              ))}
            </select>
          )}

          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className={`select-filter ${statusFilter ? 'active-filter' : ''}`}
            title="Filter by status"
          >
            <option value="">All Statuses</option>
            <option value="ok">Success / Ok</option>
            <option value="fail">Failed</option>
            <option value="pending">In Flight / Pending</option>
            <option value="stale">Stale</option>
          </select>

          <select
            value={kindFilter}
            onChange={(e) => onKindFilterChange(e.target.value)}
            className={`select-filter ${kindFilter ? 'active-filter' : ''}`}
            title="Filter by kind (tool / skill / chat)"
          >
            <option value="">All Kinds</option>
            <option value="tool">Tools</option>
            <option value="skill">Skills</option>
            <option value="message">Chat Turns</option>
          </select>

          <label className="checkbox-toggle">
            <input
              type="checkbox"
              checked={includeMessages}
              onChange={(e) => onToggleIncludeMessages(e.target.checked)}
            />
            <span>Include chat turns</span>
          </label>

          {hasActiveFilters && (
            <button
              onClick={clearAllFilters}
              className="btn-clear-trace-filter"
              title="Reset all active filters"
            >
              <X size={11} />
              <span>Reset Filters</span>
            </button>
          )}
        </div>

        {/* Pagination summary & navigation */}
        <div className="pagination-group">
          <span className="pagination-text">
            {startItem}-{endItem} of <b>{total}</b>
          </span>

          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="page-size-select"
            title="Rows per page"
            aria-label="Rows per page"
          >
            <option value="25">25 / page</option>
            <option value="50">50 / page</option>
            <option value="100">100 / page</option>
          </select>

          <div className="page-buttons">
            <button
              type="button"
              onClick={() => onPageChange(pageIndex - 1)}
              disabled={pageIndex === 0 || loading}
              className="btn-page"
              title="Previous page"
              aria-label="Previous page"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => onPageChange(pageIndex + 1)}
              disabled={pageIndex >= totalPages - 1 || loading}
              className="btn-page"
              title="Next page"
              aria-label="Next page"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="table-container ui-table-scroll">
        <table>
          <thead>
            <tr>
              <th
                style={{ width: 80, cursor: onOrderChange ? 'pointer' : 'default', userSelect: 'none' }}
                onClick={() => onOrderChange && onOrderChange(order === 'desc' ? 'asc' : 'desc')}
                title={onOrderChange ? `Sort by time (${order === 'desc' ? 'currently newest first' : 'currently oldest first'})` : undefined}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span>Time</span>
                  {onOrderChange && (
                    order === 'asc' ? <ArrowUp size={11} className="text-accent" /> : <ArrowDown size={11} className="text-accent" />
                  )}
                </div>
              </th>
              <th style={{ width: 136 }}>Agent</th>
              <th style={{ width: 155 }}>Kind & Tool</th>
              <th style={{ width: 112 }}>Status</th>
              <th>Payload / Command Preview</th>
              <th style={{ width: 100 }}>Session</th>
            </tr>
          </thead>
          <tbody>
            {loading && calls.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 12 }}>
                  <SkeletonTable rows={6} cols={6} />
                </td>
              </tr>
            ) : calls.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 16 }}>
                  <EmptyState
                    compact
                    icon={<Terminal size={18} />}
                    title="No tool calls found"
                    description={
                      hasActiveFilters
                        ? 'No tool calls match the active search or filter criteria.'
                        : 'Tool calls will appear here as soon as an agent session executes commands.'
                    }
                    action={
                      hasActiveFilters ? (
                        <button type="button" className="btn-secondary" onClick={clearAllFilters}>
                          Clear All Filters
                        </button>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              calls.map((c) => {
                const timeStr = formatTimeOnly(c.timestamp);
                const hasRisks = c.risks && c.risks.length > 0;
                const status = (c.status || '').toLowerCase();
                const preview = getPayloadPreview(c.tool, c.kind, c.unwrapped_payload, c.input);
                const agentStyle = getAgentColor(c.agent);

                let statusBadge = (
                  <span className="badge badge-pending">
                    <Clock size={11} /> in flight
                  </span>
                );
                if (status === 'success' || status === 'ok') {
                  statusBadge = (
                    <span className="badge badge-ok">
                      <CheckCircle2 size={11} /> ok {formatDuration(c.duration_ms)}
                    </span>
                  );
                } else if (status === 'failed' || status === 'fail') {
                  statusBadge = (
                    <span className="badge badge-fail">
                      <XCircle size={11} /> fail {c.exit_code !== undefined ? `exit=${c.exit_code}` : ''}
                    </span>
                  );
                } else if (status === 'stale') {
                  statusBadge = <span className="badge badge-stale">? stale</span>;
                }

                return (
                  <tr key={c.id} className="clickable-row" onClick={() => onSelectCall(c)}>
                    <td className="time-cell">{timeStr}</td>
                    <td>
                      <div className="agent-cell-group">
                        <span className={`badge badge-agent ${agentStyle.text}`}>{c.agent}</span>
                        {c.model && (
                          <span className="badge-model-sm" title={`Model: ${c.model}`}>
                            {formatModelName(c.model)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      {c.kind === 'skill' ? (
                        <div className="tool-cell-skill">
                          <span className="badge badge-skill">
                            <Sparkles size={10} /> {c.tool}
                          </span>
                          {c.underlying_tool && (
                            <span className="via-text">via {c.underlying_tool}</span>
                          )}
                        </div>
                      ) : c.kind === 'message' ? (
                        <span className="badge badge-message">
                          <MessageSquare size={10} /> {c.tool}
                        </span>
                      ) : (
                        <span className="tool-cell-name">{c.tool}</span>
                      )}
                    </td>
                    <td>{statusBadge}</td>
                    <td className="preview-cell">
                      {hasRisks && (
                        <span className="badge badge-risk" style={{ marginRight: 6 }}>
                          <AlertTriangle size={10} /> {c.risks?.[0]}
                        </span>
                      )}
                      <span className="code-text" title={preview}>
                        {preview}
                      </span>
                    </td>
                    <td>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateToSession(c.session_id);
                        }}
                        className="session-link-btn"
                        title="Jump to this session trace"
                      >
                        {c.short_session_id || '#session'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
