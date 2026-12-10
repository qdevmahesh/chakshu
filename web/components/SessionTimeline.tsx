'use client';

import React, { useMemo, useState } from 'react';
import { SessionDetail, UICall, FileSnapshotRecord } from '../lib/types';
import {
  formatDateTime,
  formatDuration,
  formatTokens,
  formatCost,
  formatModelName,
  collapseHome,
} from '../lib/format';
import {
  MessageSquare,
  Bot,
  Terminal,
  Zap,
  ShieldAlert,
  KeyRound,
  UserCheck,
  Brain,
  CheckCircle2,
  XCircle,
  Clock,
  FileCode,
  Search,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { CallModal } from './CallModal';

interface SessionTimelineProps {
  detail: SessionDetail;
  snapshots?: FileSnapshotRecord[];
  onNavigateToSession?: (sessionId: string) => void;
}

type TimelineFilter = 'all' | 'messages' | 'tools' | 'security' | 'approvals' | 'decisions';

interface TimelineEntry {
  id: string;
  timestamp: string;
  tsMs: number;
  category: 'message' | 'tool' | 'security' | 'approval' | 'decision';
  title: string;
  subtitle?: string;
  body?: string;
  status?: string;
  badge?: string;
  call?: UICall;
}

export const SessionTimeline: React.FC<SessionTimelineProps> = ({
  detail,
  snapshots = [],
  onNavigateToSession,
}) => {
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [inspectedCall, setInspectedCall] = useState<UICall | null>(null);

  const entries = useMemo(() => {
    const items: TimelineEntry[] = [];

    for (const c of detail.calls || []) {
      const tsMs = c.timestamp ? new Date(c.timestamp).getTime() : 0;
      if (c.kind === 'message') {
        const isUser = c.tool === 'user_prompt';
        const isSystem = c.tool === 'system_event';
        items.push({
          id: `call-${c.id}`,
          timestamp: c.timestamp,
          tsMs,
          category: 'message',
          title: isUser ? 'User Prompt' : isSystem ? 'System Event' : 'Assistant Response',
          subtitle: c.model ? formatModelName(c.model) : c.agent,
          body: c.input || c.unwrapped_payload || c.output || '',
          status: c.status,
          badge: c.tokens ? `${formatTokens(c.tokens)} tok` : undefined,
          call: c,
        });
      } else {
        const isSkill = c.kind === 'skill';
        items.push({
          id: `call-${c.id}`,
          timestamp: c.timestamp,
          tsMs,
          category: 'tool',
          title: isSkill ? `Skill: ${c.tool}` : `Tool: ${c.tool}`,
          subtitle: c.unwrapped_payload || c.input || '',
          body: c.output || '',
          status: c.status || 'pending',
          badge: c.duration_ms ? formatDuration(c.duration_ms) : undefined,
          call: c,
        });
      }
    }

    for (const acc of detail.credential_accesses || []) {
      const tsMs = acc.timestamp ? new Date(acc.timestamp).getTime() : 0;
      items.push({
        id: `cred-${acc.call_id || ''}-${acc.variable}-${acc.timestamp}`,
        timestamp: acc.timestamp,
        tsMs,
        category: 'security',
        title: `Credential / Secret Access: ${acc.variable || acc.access_type || 'Secret'}`,
        subtitle: `via ${acc.tool || 'unknown'} (${acc.access_type || acc.type || 'access'})`,
        status: acc.status,
        badge: acc.access_type || acc.type || 'secret',
      });
    }

    for (const ap of detail.approvals || []) {
      const ts = ap.requested_at || ap.decided_at || '';
      const tsMs = ts ? new Date(ts).getTime() : 0;
      items.push({
        id: `appr-${ap.id}`,
        timestamp: ts,
        tsMs,
        category: 'approval',
        title: `Human Approval (${ap.decision || ap.lifecycle_status}): ${ap.tool_name}`,
        subtitle: ap.requested_action || ap.target_resource || '',
        body: ap.approval_reason || (ap.risk_reasons || []).join('; '),
        status: ap.decision === 'denied' || ap.decision === 'rejected' ? 'failed' : 'success',
        badge: ap.risk_level ? `${ap.risk_level} risk` : undefined,
      });
    }

    for (const mut of detail.memory?.memory_mutations || []) {
      const tsMs = mut.timestamp ? new Date(mut.timestamp).getTime() : 0;
      items.push({
        id: `mut-${mut.call_id}-${mut.target_path}`,
        timestamp: mut.timestamp,
        tsMs,
        category: 'decision',
        title: `Memory Update (${mut.action}): ${collapseHome(mut.target_path)}`,
        subtitle: `via ${mut.tool}`,
        badge: `step ${mut.step_index}`,
      });
    }

    for (const cmp of detail.memory?.compaction_events || []) {
      const tsMs = cmp.timestamp ? new Date(cmp.timestamp).getTime() : 0;
      items.push({
        id: `cmp-${cmp.step_index}-${cmp.timestamp}`,
        timestamp: cmp.timestamp,
        tsMs,
        category: 'decision',
        title: `Context Compaction (Step ${cmp.step_index})`,
        subtitle: `${formatTokens(cmp.before_tokens)} → ${formatTokens(cmp.after_tokens)} tokens`,
        badge: `-${formatTokens(cmp.dropped_tokens)}`,
      });
    }

    items.sort((a, b) => a.tsMs - b.tsMs);
    return items;
  }, [detail]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (filter === 'messages' && e.category !== 'message') return false;
      if (filter === 'tools' && e.category !== 'tool') return false;
      if (filter === 'security' && e.category !== 'security') return false;
      if (filter === 'approvals' && e.category !== 'approval') return false;
      if (filter === 'decisions' && e.category !== 'decision') return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.subtitle || '').toLowerCase().includes(q) ||
        (e.body || '').toLowerCase().includes(q)
      );
    });
  }, [entries, filter, query]);

  const counts = useMemo(() => {
    const c = { all: entries.length, messages: 0, tools: 0, security: 0, approvals: 0, decisions: 0 };
    for (const e of entries) {
      if (e.category === 'message') c.messages++;
      else if (e.category === 'tool') c.tools++;
      else if (e.category === 'security') c.security++;
      else if (e.category === 'approval') c.approvals++;
      else if (e.category === 'decision') c.decisions++;
    }
    return c;
  }, [entries]);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderIcon = (e: TimelineEntry) => {
    if (e.category === 'message') {
      return e.title === 'User Prompt' ? (
        <MessageSquare size={14} className="text-accent" />
      ) : (
        <Bot size={14} style={{ color: '#a78bfa' }} />
      );
    }
    if (e.category === 'tool') {
      return e.title.startsWith('Skill:') ? (
        <Zap size={14} style={{ color: '#f59e0b' }} />
      ) : (
        <Terminal size={14} className="text-accent" />
      );
    }
    if (e.category === 'security') return <KeyRound size={14} style={{ color: '#f87171' }} />;
    if (e.category === 'approval') return <UserCheck size={14} style={{ color: '#34d399' }} />;
    return <Brain size={14} style={{ color: '#60a5fa' }} />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Executive Session Overview */}
      <div
        style={{
          padding: 14,
          borderRadius: 10,
          border: '1px solid var(--border, #263044)',
          background: 'rgba(255,255,255,0.02)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 10,
          fontSize: 12,
        }}
      >
        <div>
          <div className="text-muted" style={{ fontSize: 11 }}>Duration</div>
          <div style={{ fontWeight: 700 }}>{formatDuration(detail.summary.wall_duration_ms || detail.summary.active_duration_ms)}</div>
        </div>
        <div>
          <div className="text-muted" style={{ fontSize: 11 }}>Tokens & Cost</div>
          <div style={{ fontWeight: 700 }}>
            {formatTokens(detail.summary.total_tokens)} • {formatCost(detail.summary.estimated_cost)}
          </div>
        </div>
        <div>
          <div className="text-muted" style={{ fontSize: 11 }}>Files Touched / Snapshots</div>
          <div style={{ fontWeight: 700 }}>
            {detail.files?.length || 0} files • {snapshots.length} snapshots
          </div>
        </div>
        <div>
          <div className="text-muted" style={{ fontSize: 11 }}>Risks & Approvals</div>
          <div style={{ fontWeight: 700 }}>
            {detail.risks?.length || 0} risks • {detail.approvals_count || 0} approvals
          </div>
        </div>
        {detail.source_files && detail.source_files.length > 0 && (
          <div style={{ gridColumn: '1 / -1', borderTop: '1px solid var(--border, #263044)', paddingTop: 8 }}>
            <span className="text-muted" style={{ fontSize: 11, marginRight: 6 }}>Source Transcript(s):</span>
            {detail.source_files.map((src) => (
              <code key={src} style={{ fontSize: 11, marginRight: 8 }}>
                <FileCode size={11} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 3 }} />
                {collapseHome(src)}
              </code>
            ))}
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(
            [
              ['all', `All (${counts.all})`],
              ['messages', `Prompts & Replies (${counts.messages})`],
              ['tools', `Tools & Skills (${counts.tools})`],
              ['security', `Secrets & Risks (${counts.security})`],
              ['approvals', `Approvals (${counts.approvals})`],
              ['decisions', `Decisions (${counts.decisions})`],
            ] as [TimelineFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`btn-secondary ${filter === key ? 'active' : ''}`}
              style={{
                fontSize: 11,
                padding: '4px 10px',
                borderColor: filter === key ? 'var(--accent, #38bdf8)' : undefined,
                background: filter === key ? 'rgba(56, 189, 248, 0.14)' : undefined,
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative', minWidth: 210 }}>
          <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', opacity: 0.6 }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter session events..."
            style={{
              width: '100%',
              padding: '5px 10px 5px 28px',
              borderRadius: 8,
              border: '1px solid var(--border, #334155)',
              background: 'var(--bg-subtle, #0b0f19)',
              color: 'inherit',
              fontSize: 12,
            }}
          />
        </div>
      </div>

      {/* Chronological Stream */}
      {filteredEntries.length === 0 ? (
        <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
          No timeline events match the current filter.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filteredEntries.map((entry, idx) => {
            const isOpen = !!expanded[entry.id];
            const hasBody = Boolean(entry.body && entry.body.trim().length > 0);
            return (
              <div
                key={`${entry.id}-${idx}`}
                style={{
                  border: '1px solid var(--border, #263044)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  background: 'var(--bg-card, rgba(255,255,255,0.02))',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0, flex: 1 }}>
                    <span style={{ marginTop: 2 }}>{renderIcon(entry)}</span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: 13 }}>{entry.title}</span>
                        {entry.status === 'failed' ? (
                          <span className="badge badge-fail" style={{ fontSize: 10 }}>
                            <XCircle size={10} /> failed
                          </span>
                        ) : entry.status === 'success' ? (
                          <span className="badge badge-ok" style={{ fontSize: 10 }}>
                            <CheckCircle2 size={10} /> ok
                          </span>
                        ) : entry.status ? (
                          <span className="badge badge-pending" style={{ fontSize: 10 }}>
                            <Clock size={10} /> {entry.status}
                          </span>
                        ) : null}
                        {entry.badge && (
                          <span className="badge-subtle" style={{ fontSize: 10 }}>
                            {entry.badge}
                          </span>
                        )}
                      </div>
                      {entry.subtitle && (
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--text-muted, #94a3b8)',
                            marginTop: 2,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: isOpen ? 'pre-wrap' : 'nowrap',
                          }}
                        >
                          {entry.subtitle}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {entry.timestamp && (
                      <span className="text-muted" style={{ fontSize: 11 }}>
                        {formatDateTime(entry.timestamp)}
                      </span>
                    )}
                    {entry.call && (
                      <button
                        type="button"
                        className="btn-copy-id"
                        onClick={() => setInspectedCall(entry.call!)}
                        title="Inspect full raw call JSON"
                      >
                        Inspect
                      </button>
                    )}
                    {hasBody && (
                      <button
                        type="button"
                        className="btn-copy-id"
                        onClick={() => toggleExpand(entry.id)}
                        aria-label="Toggle details"
                      >
                        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      </button>
                    )}
                  </div>
                </div>

                {hasBody && isOpen && (
                  <pre
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: 8,
                      background: 'rgba(0,0,0,0.28)',
                      fontSize: 11,
                      lineHeight: 1.5,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      maxHeight: 320,
                      overflowY: 'auto',
                    }}
                  >
                    {entry.body}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}

      {inspectedCall && (
        <CallModal
          call={inspectedCall}
          onClose={() => setInspectedCall(null)}
          onNavigateToSession={(sid) => {
            setInspectedCall(null);
            onNavigateToSession?.(sid);
          }}
        />
      )}
    </div>
  );
};
