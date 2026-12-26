'use client';

import React, { useMemo, useState, useEffect, useRef } from 'react';
import { SessionDetail as SessionDetailType, UICall, SessionMemoryRecord } from '../lib/types';
import { fetchSessionDecisions } from '../lib/api';
import {
  formatDuration,
  formatTokens,
  formatCost,
  formatTimeOnly,
  formatDateTime,
  formatModelName,
  getPayloadPreview,
  collapseHome,
} from '../lib/format';
import { getSpanRunType, SpanTypeIcon, getSpanTypeLabel } from './SpanInspector';
import {
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Search,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  User,
  Bot,
  Terminal,
  GitBranch,
  Sparkles,
  ShieldAlert,
  Brain,
  Coins,
  Code2,
  FileText,
  Info,
  ExternalLink,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useToast } from './ui/Toast';
import { EmptyState } from './ui/EmptyState';

interface SessionInvestigationViewProps {
  detail: SessionDetailType;
  initialSearch?: string;
  onNavigateToSession?: (sessionId: string) => void;
}

type TimelineFilter = 'all' | 'tools' | 'messages' | 'errors' | 'risks';
type InspectorTab = 'details' | 'io' | 'metadata' | 'cost' | 'security' | 'memory';

function isUserMessage(call: UICall): boolean {
  if (call.kind !== 'message') return false;
  const t = (call.tool || '').toLowerCase();
  return t.includes('user') || t === 'prompt' || t === 'human';
}

function tryPrettyJSON(raw: string): { text: string; isJson: boolean } {
  if (!raw) return { text: '', isJson: false };
  const trimmed = raw.trim();
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) {
    return { text: raw, isJson: false };
  }
  try {
    return { text: JSON.stringify(JSON.parse(trimmed), null, 2), isJson: true };
  } catch {
    return { text: raw, isJson: false };
  }
}

function getParallelBatchKey(call: UICall): string | null {
  if (call.kind === 'message') return null;
  const m = (call.id || '').match(/^(.*gemini-step-\d+)-\d+$/);
  if (m) return m[1];
  if (call.timestamp) return `ts:${call.timestamp.slice(0, 19)}`;
  return null;
}

export const SessionInvestigationView: React.FC<SessionInvestigationViewProps> = ({
  detail,
  initialSearch = '',
  onNavigateToSession,
}) => {
  const { showToast } = useToast();
  const calls = detail.calls || [];
  const summary = detail.summary;

  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [search, setSearch] = useState(initialSearch);
  const [selectedId, setSelectedId] = useState<string | null>(() => calls[0]?.id || null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('io');
  const [rawJsonMode, setRawJsonMode] = useState(false);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<SessionMemoryRecord[]>([]);
  const centerCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  // Reset selection when session changes
  useEffect(() => {
    setSelectedId(calls[0]?.id || null);
    setExpandedCards({});
  }, [summary.session_id]);

  // Load related session memory decisions
  useEffect(() => {
    let cancelled = false;
    fetchSessionDecisions({ session: summary.session_id, limit: 40 })
      .then((res) => {
        if (!cancelled) setDecisions(res || []);
      })
      .catch(() => {
        if (!cancelled) setDecisions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [summary.session_id]);

  // Compute indexed calls + parallel batch nesting
  const indexedCalls = useMemo(() => {
    const batchCounts: Record<string, number> = {};
    for (const c of calls) {
      const k = getParallelBatchKey(c);
      if (k) batchCounts[k] = (batchCounts[k] || 0) + 1;
    }
    return calls.map((call, idx) => {
      const k = getParallelBatchKey(call);
      const isNested = Boolean(k && (batchCounts[k] || 0) > 1);
      return { call, stepNumber: idx + 1, isNested };
    });
  }, [calls]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return indexedCalls.filter(({ call }) => {
      const st = (call.status || '').toLowerCase();
      const isErr = st === 'failed' || st === 'fail' || st === 'error';
      const hasRisk = Boolean(call.risks && call.risks.length > 0);

      if (filter === 'tools' && call.kind === 'message') return false;
      if (filter === 'messages' && call.kind !== 'message') return false;
      if (filter === 'errors' && !isErr) return false;
      if (filter === 'risks' && !hasRisk) return false;

      if (q) {
        return (
          (call.tool || '').toLowerCase().includes(q) ||
          (call.id || '').toLowerCase().includes(q) ||
          (call.unwrapped_payload || call.input || '').toLowerCase().includes(q) ||
          (call.output || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [indexedCalls, filter, search]);

  const selectedIndex = useMemo(
    () => filteredItems.findIndex((item) => item.call.id === selectedId),
    [filteredItems, selectedId]
  );

  const selectedItem = selectedIndex >= 0 ? filteredItems[selectedIndex] : filteredItems[0] || null;
  const selectedCall = selectedItem?.call || null;

  // Keyboard navigation J / K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (filteredItems.length === 0) return;
      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        const nextIdx = Math.min(filteredItems.length - 1, Math.max(0, selectedIndex) + 1);
        const nextId = filteredItems[nextIdx].call.id;
        setSelectedId(nextId);
        centerCardRefs.current[nextId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        const prevIdx = Math.max(0, (selectedIndex >= 0 ? selectedIndex : 1) - 1);
        const prevId = filteredItems[prevIdx].call.id;
        setSelectedId(prevId);
        centerCardRefs.current[prevId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredItems, selectedIndex]);

  const maxDurationMs = useMemo(() => {
    let m = 1;
    for (const c of calls) {
      if ((c.duration_ms || 0) > m) m = c.duration_ms || 0;
    }
    return m;
  }, [calls]);

  const counts = useMemo(() => {
    let tools = 0;
    let messages = 0;
    let errors = 0;
    let risks = 0;
    for (const c of calls) {
      if (c.kind === 'message') messages++;
      else tools++;
      const st = (c.status || '').toLowerCase();
      if (st === 'failed' || st === 'fail' || st === 'error') errors++;
      if (c.risks && c.risks.length > 0) risks++;
    }
    return { all: calls.length, tools, messages, errors, risks };
  }, [calls]);

  const copyText = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(label);
    showToast(`${label} copied to clipboard`, 'success');
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const selectAndScroll = (id: string) => {
    setSelectedId(id);
    centerCardRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const toggleCardExpand = (id: string) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllExpanded = (expand: boolean) => {
    if (!expand) {
      setExpandedCards({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const item of filteredItems) next[item.call.id] = true;
    setExpandedCards(next);
  };

  // Related memory for selected call
  const relatedDecisions = useMemo(() => {
    if (!selectedCall) return decisions;
    const direct = decisions.filter((d) => d.source_call_id === selectedCall.id);
    const others = decisions.filter((d) => d.source_call_id !== selectedCall.id);
    return [...direct, ...others];
  }, [decisions, selectedCall]);

  // Subagent child session detection
  const childSessionId = useMemo(() => {
    if (!selectedCall) return null;
    if (getSpanRunType(selectedCall) !== 'subagent') return null;
    const src = `${selectedCall.output || ''}\n${selectedCall.input || ''}`;
    const m = src.match(/"(?:conversationId|conversation_id|agentId|agent_id|thread_id|session_id)"\s*:\s*"([^"]+)"/);
    return m && m[1] && m[1] !== selectedCall.session_id ? m[1] : null;
  }, [selectedCall]);

  const rawInput = selectedCall?.unwrapped_payload || selectedCall?.input || '';
  const rawOutput = selectedCall?.output || '';
  const prettyInput = useMemo(() => tryPrettyJSON(rawInput), [rawInput]);
  const prettyOutput = useMemo(() => tryPrettyJSON(rawOutput), [rawOutput]);

  if (calls.length === 0) {
    return (
      <EmptyState
        icon={<Terminal size={22} />}
        title="No events in this session"
        description="This session does not contain any recorded messages or tool calls yet."
      />
    );
  }

  return (
    <div className="inv-shell">
      {/* LEFT PANEL: Execution Timeline */}
      <aside className="inv-left" aria-label="Execution timeline">
        <div className="inv-panel-header">
          <div className="inv-panel-title">
            <span>Execution Timeline</span>
            <span className="inv-count-pill">{filteredItems.length}</span>
          </div>
          <span className="inv-kbd-tip" title="Use J and K keys to step through events">
            <kbd>J</kbd>/<kbd>K</kbd>
          </span>
        </div>

        <div className="inv-left-controls">
          <div className="inv-search-wrap">
            <Search size={12} className="search-icon" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter timeline…"
              aria-label="Filter timeline events"
              className="inv-search-input"
            />
          </div>

          <div className="inv-filter-pills" role="group" aria-label="Filter event types">
            {(
              [
                { id: 'all', label: 'All', count: counts.all },
                { id: 'tools', label: 'Tools', count: counts.tools },
                { id: 'messages', label: 'Chat', count: counts.messages },
                { id: 'errors', label: 'Errors', count: counts.errors },
                { id: 'risks', label: 'Risks', count: counts.risks },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`inv-pill ${filter === f.id ? 'active' : ''} ${f.id === 'errors' && f.count > 0 ? 'has-err' : ''}`}
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
              >
                <span>{f.label}</span>
                {f.count > 0 && <span className="inv-pill-num">{f.count}</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="inv-timeline-list" role="listbox" aria-label="Chronological events">
          {filteredItems.map(({ call, stepNumber, isNested }) => {
            const runType = getSpanRunType(call);
            const isSelected = selectedCall?.id === call.id;
            const st = (call.status || '').toLowerCase();
            const isFail = st === 'failed' || st === 'fail' || st === 'error';
            const isPending = st === 'pending' || st === '';
            const hasRisk = Boolean(call.risks && call.risks.length > 0);
            const barPct = Math.max(4, Math.min(100, Math.round(((call.duration_ms || 0) / maxDurationMs) * 100)));
            const userMsg = isUserMessage(call);

            return (
              <button
                key={call.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => selectAndScroll(call.id)}
                className={`inv-tl-row ${isSelected ? 'selected' : ''} ${isFail ? 'is-fail' : ''} ${isNested ? 'is-nested' : ''}`}
              >
                <div className="inv-tl-top">
                  <span className="inv-tl-step">#{stepNumber}</span>
                  <span className={`inv-tl-type type-${userMsg ? 'user' : runType}`}>
                    {userMsg ? <User size={10} /> : <SpanTypeIcon type={runType} size={10} />}
                  </span>
                  <span className="inv-tl-name" title={call.tool}>
                    {userMsg ? 'User' : call.kind === 'message' ? 'Assistant' : call.tool}
                  </span>
                  <span className="inv-tl-status">
                    {hasRisk && <AlertTriangle size={11} className="text-warn" aria-label="Security risk" />}
                    {isFail ? (
                      <XCircle size={11} className="text-danger" aria-label="Failed" />
                    ) : isPending ? (
                      <Clock size={11} className="text-accent" aria-label="Pending" />
                    ) : (
                      <CheckCircle2 size={11} className="text-success" aria-label="Success" />
                    )}
                  </span>
                </div>
                <div className="inv-tl-bottom">
                  <div className="inv-tl-bar-track">
                    <div
                      className={`inv-tl-bar-fill ${isFail ? 'fail' : ''}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  <span className="inv-tl-dur">{formatDuration(call.duration_ms || 0)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* CENTER PANEL: Readable Session Trajectory */}
      <section className="inv-center" aria-label="Readable session view">
        <div className="inv-panel-header">
          <div className="inv-panel-title">
            <span>Session Trajectory</span>
            <span className="text-muted text-xs">
              Readable view of prompts, tool calls, and responses
            </span>
          </div>
          <div className="inv-center-actions">
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => setAllExpanded(true)}
              title="Expand all tool cards"
            >
              <Maximize2 size={12} /> Expand
            </button>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => setAllExpanded(false)}
              title="Collapse all tool cards"
            >
              <Minimize2 size={12} /> Collapse
            </button>
          </div>
        </div>

        <div className="inv-center-scroll">
          {filteredItems.map(({ call, stepNumber, isNested }) => {
            const isSelected = selectedCall?.id === call.id;
            const isExpanded = Boolean(expandedCards[call.id]);
            const runType = getSpanRunType(call);
            const userMsg = isUserMessage(call);
            const isMsg = call.kind === 'message';
            const st = (call.status || '').toLowerCase();
            const isFail = st === 'failed' || st === 'fail' || st === 'error';
            const isPending = st === 'pending' || st === '';
            const hasRisk = Boolean(call.risks && call.risks.length > 0);
            const preview = getPayloadPreview(call.tool, call.kind, call.unwrapped_payload, call.input);
            const outputPreview = (call.output || '').trim();

            if (isMsg) {
              return (
                <div
                  key={call.id}
                  ref={(el) => {
                    centerCardRefs.current[call.id] = el;
                  }}
                  onClick={() => setSelectedId(call.id)}
                  className={`inv-msg-card ${userMsg ? 'inv-msg-user' : 'inv-msg-assistant'} ${isSelected ? 'selected' : ''}`}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(call.id);
                    }
                  }}
                >
                  <div className="inv-msg-header">
                    <div className="inv-msg-role">
                      {userMsg ? <User size={13} className="text-accent" /> : <Bot size={13} className="text-purple" />}
                      <span>{userMsg ? 'User Prompt' : 'Assistant Response'}</span>
                      <span className="inv-step-tag">#{stepNumber}</span>
                      {call.model && <span className="inv-model-pill">{formatModelName(call.model)}</span>}
                    </div>
                    <div className="inv-msg-meta">
                      <span>{formatTimeOnly(call.timestamp)}</span>
                      {(call.tokens || 0) > 0 && <span>· {formatTokens(call.tokens)}</span>}
                    </div>
                  </div>
                  <div className="inv-msg-body">
                    {(call.unwrapped_payload || call.input || call.output || '').slice(0, isExpanded ? 10000 : 600)}
                    {!isExpanded && (call.unwrapped_payload || call.input || call.output || '').length > 600 && (
                      <button
                        type="button"
                        className="inv-show-more"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCardExpand(call.id);
                        }}
                      >
                        Show full message
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            // Tool / Skill / Subagent Card
            return (
              <div
                key={call.id}
                ref={(el) => {
                  centerCardRefs.current[call.id] = el;
                }}
                className={`inv-tool-card ${isSelected ? 'selected' : ''} ${isFail ? 'is-fail' : ''} ${isNested ? 'is-nested' : ''}`}
                onClick={() => setSelectedId(call.id)}
              >
                <div className="inv-tool-header">
                  <button
                    type="button"
                    className="inv-expand-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCardExpand(call.id);
                      setSelectedId(call.id);
                    }}
                    aria-expanded={isExpanded}
                    aria-label={isExpanded ? 'Collapse tool details' : 'Expand tool details'}
                  >
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>

                  <span className={`ls-type-pill ls-type-${runType}`}>
                    <SpanTypeIcon type={runType} size={11} />
                    <span>{getSpanTypeLabel(runType)}</span>
                  </span>

                  <code className="inv-tool-name">{call.tool}</code>
                  <span className="inv-step-tag">#{stepNumber}</span>

                  <div className="inv-tool-right">
                    {hasRisk && (
                      <span className="status-pill status-pill-warn">
                        <AlertTriangle size={10} /> Risk
                      </span>
                    )}
                    {isFail ? (
                      <span className="status-pill status-pill-danger">
                        <XCircle size={10} /> Failed
                      </span>
                    ) : isPending ? (
                      <span className="status-pill status-pill-info">
                        <Clock size={10} /> Running
                      </span>
                    ) : (
                      <span className="status-pill status-pill-success">
                        <CheckCircle2 size={10} /> OK
                      </span>
                    )}
                    <span className="inv-tool-dur">{formatDuration(call.duration_ms || 0)}</span>
                  </div>
                </div>

                {preview && (
                  <div className="inv-tool-preview" title={preview}>
                    {preview.slice(0, 180)}
                    {preview.length > 180 ? '…' : ''}
                  </div>
                )}

                {isExpanded && (
                  <div className="inv-tool-expanded" onClick={(e) => e.stopPropagation()}>
                    <div className="inv-io-block">
                      <div className="inv-io-label">Input</div>
                      <pre className="inv-code-pre">{tryPrettyJSON(call.unwrapped_payload || call.input || '').text || '(empty)'}</pre>
                    </div>
                    {outputPreview && (
                      <div className="inv-io-block">
                        <div className="inv-io-label">Output</div>
                        <pre className="inv-code-pre">{tryPrettyJSON(outputPreview).text.slice(0, 2000)}</pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* RIGHT PANEL: Contextual Inspector */}
      <aside className="inv-right" aria-label="Contextual event inspector">
        {!selectedCall ? (
          <EmptyState
            compact
            icon={<Info size={18} />}
            title="Select an event"
            description="Click any event in the timeline or session trajectory to inspect its full details."
          />
        ) : (
          <>
            <div className="inv-inspector-head">
              <div className="inv-inspector-title-row">
                <span className={`ls-type-pill ls-type-${getSpanRunType(selectedCall)}`}>
                  <SpanTypeIcon type={getSpanRunType(selectedCall)} size={11} />
                  <span>{getSpanTypeLabel(getSpanRunType(selectedCall))}</span>
                </span>
                <code className="inv-inspector-tool" title={selectedCall.tool}>
                  {selectedCall.tool}
                </code>
              </div>
              <div className="inv-inspector-nav">
                <button
                  type="button"
                  className="btn-page"
                  disabled={selectedIndex <= 0}
                  onClick={() => {
                    if (selectedIndex > 0) selectAndScroll(filteredItems[selectedIndex - 1].call.id);
                  }}
                  title="Previous event (K)"
                  aria-label="Previous event"
                >
                  <ChevronLeft size={13} />
                </button>
                <span className="inv-step-counter">
                  {selectedIndex + 1}/{filteredItems.length}
                </span>
                <button
                  type="button"
                  className="btn-page"
                  disabled={selectedIndex < 0 || selectedIndex >= filteredItems.length - 1}
                  onClick={() => {
                    if (selectedIndex >= 0 && selectedIndex < filteredItems.length - 1) {
                      selectAndScroll(filteredItems[selectedIndex + 1].call.id);
                    }
                  }}
                  title="Next event (J)"
                  aria-label="Next event"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>

            {/* 6 Inspector Tabs */}
            <div className="inv-tabs" role="tablist" aria-label="Inspector sections">
              {(
                [
                  { id: 'io', label: 'I/O', icon: <FileText size={11} /> },
                  { id: 'details', label: 'Info', icon: <Info size={11} /> },
                  { id: 'metadata', label: 'JSON', icon: <Code2 size={11} /> },
                  { id: 'cost', label: 'Cost', icon: <Coins size={11} /> },
                  { id: 'security', label: 'Risks', icon: <ShieldAlert size={11} /> },
                  { id: 'memory', label: 'Mem', icon: <Brain size={11} /> },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === t.id}
                  className={`inv-tab-btn ${inspectorTab === t.id ? 'active' : ''}`}
                  onClick={() => setInspectorTab(t.id)}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            <div className="inv-inspector-body">
              {inspectorTab === 'io' && (
                <div className="inv-tab-pane">
                  <div className="inv-io-toolbar">
                    <span className="text-xs text-muted">
                      {rawJsonMode ? 'Raw payload' : 'Readable view'}
                    </span>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => setRawJsonMode((v) => !v)}
                    >
                      <Code2 size={11} />
                      <span>{rawJsonMode ? 'Readable' : 'Raw JSON'}</span>
                    </button>
                  </div>

                  <div className="inv-io-section">
                    <div className="inv-io-sec-head">
                      <span>Input</span>
                      <button
                        type="button"
                        className="btn-copy-xs"
                        onClick={() => copyText('Input', rawInput)}
                      >
                        {copiedKey === 'Input' ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                        <span>{copiedKey === 'Input' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="inv-code-pre">
                      {(rawJsonMode ? rawInput : prettyInput.text) || '(no input payload)'}
                    </pre>
                  </div>

                  <div className="inv-io-section">
                    <div className="inv-io-sec-head">
                      <span>Output</span>
                      {rawOutput && (
                        <button
                          type="button"
                          className="btn-copy-xs"
                          onClick={() => copyText('Output', rawOutput)}
                        >
                          {copiedKey === 'Output' ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                          <span>{copiedKey === 'Output' ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                    <pre className="inv-code-pre">
                      {(rawJsonMode ? rawOutput : prettyOutput.text) || '(no output captured)'}
                    </pre>
                  </div>
                </div>
              )}

              {inspectorTab === 'details' && (
                <div className="inv-tab-pane">
                  <dl className="inv-kv-list">
                    <div className="inv-kv-row">
                      <dt>Call ID</dt>
                      <dd className="inv-kv-copy">
                        <code className="mono-id">{selectedCall.id}</code>
                        <button
                          type="button"
                          className="icon-copy-inline"
                          onClick={() => copyText('Call ID', selectedCall.id)}
                          aria-label="Copy call ID"
                        >
                          {copiedKey === 'Call ID' ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                        </button>
                      </dd>
                    </div>
                    <div className="inv-kv-row">
                      <dt>Status</dt>
                      <dd>{selectedCall.status || 'ok'}</dd>
                    </div>
                    <div className="inv-kv-row">
                      <dt>Duration</dt>
                      <dd className="mono-cell">{formatDuration(selectedCall.duration_ms || 0)}</dd>
                    </div>
                    <div className="inv-kv-row">
                      <dt>Timestamp</dt>
                      <dd>{formatDateTime(selectedCall.timestamp)}</dd>
                    </div>
                    <div className="inv-kv-row">
                      <dt>Agent / Harness</dt>
                      <dd>{selectedCall.agent}</dd>
                    </div>
                    {selectedCall.model && (
                      <div className="inv-kv-row">
                        <dt>Model</dt>
                        <dd>{formatModelName(selectedCall.model)}</dd>
                      </div>
                    )}
                    {selectedCall.exit_code !== undefined && (
                      <div className="inv-kv-row">
                        <dt>Exit Code</dt>
                        <dd className="mono-cell">{selectedCall.exit_code}</dd>
                      </div>
                    )}
                    {selectedCall.cwd && (
                      <div className="inv-kv-row">
                        <dt>Working Dir</dt>
                        <dd className="mono-cell" title={selectedCall.cwd}>
                          {collapseHome(selectedCall.cwd)}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {childSessionId && onNavigateToSession && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}
                      onClick={() => onNavigateToSession(childSessionId)}
                    >
                      <GitBranch size={13} />
                      <span>Open Subagent Session ({childSessionId.slice(0, 8)})</span>
                      <ExternalLink size={12} />
                    </button>
                  )}
                </div>
              )}

              {inspectorTab === 'metadata' && (
                <div className="inv-tab-pane">
                  <div className="inv-io-sec-head">
                    <span>Raw Event JSON</span>
                    <button
                      type="button"
                      className="btn-copy-xs"
                      onClick={() => copyText('Event JSON', JSON.stringify(selectedCall, null, 2))}
                    >
                      {copiedKey === 'Event JSON' ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                      <span>{copiedKey === 'Event JSON' ? 'Copied' : 'Copy JSON'}</span>
                    </button>
                  </div>
                  <pre className="inv-code-pre">{JSON.stringify(selectedCall, null, 2)}</pre>
                </div>
              )}

              {inspectorTab === 'cost' && (
                <div className="inv-tab-pane">
                  <div className="inv-mini-grid">
                    <div className="inv-mini-stat">
                      <span className="inv-mini-lbl">Input Tokens</span>
                      <span className="inv-mini-val">{formatTokens(selectedCall.input_tokens || 0)}</span>
                    </div>
                    <div className="inv-mini-stat">
                      <span className="inv-mini-lbl">Output Tokens</span>
                      <span className="inv-mini-val">{formatTokens(selectedCall.output_tokens || 0)}</span>
                    </div>
                    <div className="inv-mini-stat">
                      <span className="inv-mini-lbl">Total Event Tokens</span>
                      <span className="inv-mini-val">
                        {formatTokens(selectedCall.tokens || (selectedCall.input_tokens || 0) + (selectedCall.output_tokens || 0))}
                      </span>
                    </div>
                    <div className="inv-mini-stat">
                      <span className="inv-mini-lbl">Session Total Cost</span>
                      <span className="inv-mini-val">{formatCost(summary.estimated_cost)}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted" style={{ marginTop: 10 }}>
                    Session total: {formatTokens(summary.total_tokens)} across {summary.total_calls} tool calls.
                  </p>
                </div>
              )}

              {inspectorTab === 'security' && (
                <div className="inv-tab-pane">
                  {(!selectedCall.risks || selectedCall.risks.length === 0) &&
                  (!selectedCall.credential_accesses || selectedCall.credential_accesses.length === 0) ? (
                    <div className="ov-ok-inline">
                      <CheckCircle2 size={14} className="text-success" />
                      <span>No security risks or credential accesses flagged on this event.</span>
                    </div>
                  ) : (
                    <div className="inv-sec-list">
                      {(selectedCall.risks || []).map((r, idx) => (
                        <div key={idx} className="inv-sec-item">
                          <AlertTriangle size={13} className="text-warn shrink-0" />
                          <span>{r}</span>
                        </div>
                      ))}
                      {(selectedCall.credential_accesses || []).map((c, idx) => (
                        <div key={`cred-${idx}`} className="inv-sec-item danger">
                          <ShieldAlert size={13} className="text-danger shrink-0" />
                          <div>
                            <strong>{c.variable}</strong> ({c.access_type || c.type || 'secret'})
                            <div className="text-xs text-muted">{c.redacted_value}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {inspectorTab === 'memory' && (
                <div className="inv-tab-pane">
                  {relatedDecisions.length === 0 ? (
                    <div className="ov-empty-inline">
                      <Brain size={14} className="text-muted" />
                      <span>No extracted decisions or constraints linked to this session yet.</span>
                    </div>
                  ) : (
                    <div className="inv-mem-list">
                      {relatedDecisions.slice(0, 12).map((d) => (
                        <div
                          key={d.id}
                          className={`inv-mem-card ${d.source_call_id === selectedCall.id ? 'linked' : ''}`}
                        >
                          <div className="inv-mem-head">
                            <span className="inv-mem-type">{d.memory_type}</span>
                            {d.source_call_id === selectedCall.id && (
                              <span className="status-pill status-pill-info">Direct match</span>
                            )}
                          </div>
                          <div className="inv-mem-title">{d.title}</div>
                          {d.summary && <div className="inv-mem-summary">{d.summary}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
