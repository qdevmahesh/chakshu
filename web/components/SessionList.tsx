'use client';

import React, { useState, useMemo } from 'react';
import { SessionSummary } from '../lib/types';
import { formatTokens, formatRelativeTime, formatModelName, getAgentColor } from '../lib/format';
import { Search, Layers, ArrowUpDown, Clock, AlertTriangle, XCircle, CheckCircle2, Inbox } from 'lucide-react';
import { EmptyState } from './ui/EmptyState';

interface SessionListProps {
  sessions: SessionSummary[];
  selectedSessionId: string | null;
  onSelectSession: (id: string) => void;
  statusFilter: 'all' | 'active' | 'failed' | 'risk';
  onStatusFilterChange: (status: 'all' | 'active' | 'failed' | 'risk') => void;
  search: string;
  onSearchChange: (search: string) => void;
}

export const SessionList: React.FC<SessionListProps> = ({
  sessions,
  selectedSessionId,
  onSelectSession,
  statusFilter,
  onStatusFilterChange,
  search,
  onSearchChange,
}) => {
  const [sortBy, setSortBy] = useState<'recent' | 'duration' | 'calls'>('recent');
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});

  const childrenByParent = useMemo(() => {
    const map: Record<string, SessionSummary[]> = {};
    (sessions || []).forEach((s) => {
      if (s.parent_session_id) {
        if (!map[s.parent_session_id]) map[s.parent_session_id] = [];
        map[s.parent_session_id].push(s);
      }
    });
    return map;
  }, [sessions]);

  const topLevelSessions = useMemo(
    () => (sessions || []).filter((s) => !s.parent_session_id || s.session_id === selectedSessionId),
    [sessions, selectedSessionId]
  );

  const filteredAndSortedSessions = useMemo(() => {
    let result = topLevelSessions.filter((s) => {
      if (statusFilter === 'active') {
        if (!s.is_active && s.status !== 'active' && s.pending_calls === 0) {
          return false;
        }
      } else if (statusFilter === 'failed') {
        if (s.status !== 'failed' && s.failed_calls === 0) return false;
      } else if (statusFilter === 'risk') {
        if (s.status !== 'risk' && s.risks_count === 0) return false;
      }

      if (!search) return true;
      const q = search.toLowerCase();
      return (
        s.session_id.toLowerCase().includes(q) ||
        s.short_session_id.toLowerCase().includes(q) ||
        (s.title && s.title.toLowerCase().includes(q)) ||
        s.agent.toLowerCase().includes(q) ||
        (s.cwd && s.cwd.toLowerCase().includes(q)) ||
        (s.last_tool && s.last_tool.toLowerCase().includes(q))
      );
    });

    result.sort((a, b) => {
      if (sortBy === 'recent') {
        const rawA = a.end_time || a.start_time;
        const rawB = b.end_time || b.start_time;
        const tA = rawA ? new Date(rawA).getTime() || 0 : 0;
        const tB = rawB ? new Date(rawB).getTime() || 0 : 0;
        return tB - tA;
      } else if (sortBy === 'duration') {
        return (b.active_duration_ms || 0) - (a.active_duration_ms || 0);
      } else if (sortBy === 'calls') {
        return (b.total_calls || 0) - (a.total_calls || 0);
      }
      return 0;
    });

    return result;
  }, [topLevelSessions, statusFilter, search, sortBy]);

  // Counts for filter pills
  const counts = useMemo(() => {
    let active = 0;
    let failed = 0;
    let risk = 0;
    for (const s of sessions) {
      if (s.is_active || s.status === 'active' || s.pending_calls > 0) active++;
      if (s.status === 'failed' || s.failed_calls > 0) failed++;
      if (s.status === 'risk' || s.risks_count > 0) risk++;
    }
    return { all: sessions.length, active, failed, risk };
  }, [sessions]);

  return (
    <div className="session-sidebar">
      <div className="sidebar-header">
        <div className="sidebar-title">
          <Layers size={15} className="text-accent" />
          <span>Sessions ({filteredAndSortedSessions.length})</span>
        </div>
        <div className="sort-controls">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="sort-select"
            title="Sort sessions"
            aria-label="Sort sessions"
          >
            <option value="recent">Most Recent</option>
            <option value="duration">Longest Active</option>
            <option value="calls">Most Calls</option>
          </select>
        </div>
      </div>

      <div className="search-box">
        <Search size={13} className="search-icon" aria-hidden="true" />
        <input
          type="text"
          placeholder="Search ID, title, agent..."
          aria-label="Search sessions by ID, title, or agent"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="search-input"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="search-clear-btn"
            title="Clear search"
            aria-label="Clear session search"
          >
            ×
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="filter-pill-group" role="group" aria-label="Filter sessions by status">
        {(['all', 'active', 'failed', 'risk'] as const).map((key) => {
          const count = counts[key];
          return (
            <button
              type="button"
              key={key}
              onClick={() => onStatusFilterChange(key)}
              aria-pressed={statusFilter === key}
              className={`filter-pill ${statusFilter === key ? 'active' : ''}`}
            >
              <span>{key.charAt(0).toUpperCase() + key.slice(1)}</span>
              <span className="pill-count">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Session Cards Scroll Container */}
      <div className="session-card-list">
        {filteredAndSortedSessions.length === 0 ? (
          <EmptyState
            compact
            icon={<Inbox size={18} />}
            title="No matching sessions"
            description={search || statusFilter !== 'all' ? 'Try adjusting your search query or status filter.' : 'No agent sessions have been recorded yet.'}
            action={
              (search || statusFilter !== 'all') ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    onSearchChange('');
                    onStatusFilterChange('all');
                  }}
                >
                  Reset Filters
                </button>
              ) : undefined
            }
          />
        ) : (
          (() => {
            const renderCard = (s: SessionSummary) => {
              const isSelected = selectedSessionId === s.session_id;
              const relTime = formatRelativeTime(s.end_time || s.start_time);
              const agentStyle = getAgentColor(s.agent);

              let statusClass = 'dot-completed';
              if (s.is_active || s.status === 'active') statusClass = 'dot-active';
              else if (s.status === 'failed' || s.failed_calls > 0) statusClass = 'dot-failed';
              else if (s.status === 'risk' || s.risks_count > 0) statusClass = 'dot-risk';

              return (
                <div
                  key={s.session_id}
                  className={`session-card ${isSelected ? 'active' : ''}`}
                  onClick={() => onSelectSession(s.session_id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectSession(s.session_id);
                    }
                  }}
                >
                  <div className="session-card-top">
                    <div className="session-id-group">
                      <span className={`status-dot-sm ${statusClass}`} />
                      <span className="session-short-id">{s.short_session_id}</span>
                    </div>
                    <div className="session-badges-group">
                      <span className={`badge-agent-sm ${agentStyle.text}`}>
                        {s.agent}
                      </span>
                      {s.primary_model && (
                        <span className="badge-model-sm-list" title={`Primary model: ${s.primary_model}`}>
                          {formatModelName(s.primary_model)}
                        </span>
                      )}
                    </div>
                  </div>

                  {s.title && (
                    <div className="session-card-title" title={s.title}>
                      {s.title}
                    </div>
                  )}

                  <div className="session-card-bottom">
                    <span className="session-time" title={s.start_time}>
                      {relTime}
                    </span>
                    <span className="session-meta">
                      {s.total_calls} calls • {formatTokens(s.total_tokens)}
                      {s.reliability_score !== undefined && (
                        <> • {s.reliability_score}/100</>
                      )}
                    </span>
                  </div>
                  {(childrenByParent[s.session_id]?.length || 0) > 0 && (
                    <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed var(--border)' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedParents((prev) => ({ ...prev, [s.session_id]: !prev[s.session_id] }));
                        }}
                      >
                        {expandedParents[s.session_id] ? '▾' : '▸'} {childrenByParent[s.session_id].length} subagent session(s)
                      </button>
                      {expandedParents[s.session_id] && (
                        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4, paddingLeft: 10 }}>
                          {childrenByParent[s.session_id].map((child) => (
                            <div
                              key={child.session_id}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectSession(child.session_id);
                              }}
                              style={{
                                fontSize: 11,
                                padding: '4px 6px',
                                borderRadius: 6,
                                border: '1px solid var(--border)',
                                cursor: 'pointer',
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: 6,
                              }}
                            >
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                ↳ {child.short_session_id} {child.title || child.agent}
                              </span>
                              <span style={{ opacity: 0.7, whiteSpace: 'nowrap' }}>{child.total_calls} calls</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            };

            const shouldGroup = statusFilter === 'all' && !search && sortBy === 'recent';
            if (!shouldGroup) {
              return filteredAndSortedSessions.map(renderCard);
            }

            const activeList: SessionSummary[] = [];
            const attentionList: SessionSummary[] = [];
            const completedList: SessionSummary[] = [];
            for (const s of filteredAndSortedSessions) {
              if (s.is_active || s.status === 'active' || s.pending_calls > 0) {
                activeList.push(s);
              } else if (s.status === 'failed' || s.failed_calls > 0 || s.status === 'risk' || s.risks_count > 0) {
                attentionList.push(s);
              } else {
                completedList.push(s);
              }
            }

            const sections = [
              { title: 'Active / Live', color: 'var(--success, #10b981)', items: activeList },
              { title: 'Attention Needed', color: 'var(--warn, #f59e0b)', items: attentionList },
              { title: 'Completed', color: 'var(--text-muted)', items: completedList },
            ].filter((sec) => sec.items.length > 0);

            return sections.map((sec) => (
              <div key={sec.title} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: sec.color,
                    padding: '4px 4px 2px',
                  }}
                >
                  {sec.title} ({sec.items.length})
                </div>
                {sec.items.map(renderCard)}
              </div>
            ));
          })()
        )}
      </div>
    </div>
  );
};
