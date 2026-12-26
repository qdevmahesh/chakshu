'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { UICall } from '../lib/types';
import { formatDuration, formatTokens, getPayloadPreview } from '../lib/format';
import { TraceItem } from './TraceItem';
import { TraceToolbar } from './TraceToolbar';
import { SpanInspector, getSpanRunType, SpanTypeIcon, getSpanTypeLabel } from './SpanInspector';
import { CheckCircle2, XCircle, Clock, Columns2, List, Layers } from 'lucide-react';

interface TraceListProps {
  calls: UICall[];
  sessionIsActive?: boolean;
  onNavigateToSession?: (sessionId: string) => void;
  initialSearch?: string;
}

function parallelBatchKey(call: UICall): string | null {
  if (call.kind === 'message') return null;
  const geminiMatch = (call.id || '').match(/^(.*gemini-step-\d+)-\d+$/);
  if (geminiMatch) return geminiMatch[1];
  if (call.timestamp) return `ts:${call.timestamp.slice(0, 19)}`;
  return null;
}

export const TraceList: React.FC<TraceListProps> = ({
  calls,
  sessionIsActive,
  onNavigateToSession,
  initialSearch = '',
}) => {
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [hideChatTurns, setHideChatTurns] = useState<boolean>(false);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [filterType, setFilterType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>(initialSearch);

  useEffect(() => {
    if (initialSearch) {
      setSearchQuery(initialSearch);
    }
  }, [initialSearch]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [viewMode, setViewMode] = useState<'list' | 'waterfall' | 'split'>('list');
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);

  const hasRunningCalls = (calls || []).some((c) => {
    const st = (c.status || '').toLowerCase();
    return st === 'pending' || st === '' || (st === 'stale' && !!sessionIsActive);
  });

  useEffect(() => {
    if (!hasRunningCalls) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasRunningCalls]);

  useEffect(() => {
    setPage(0);
  }, [hideChatTurns, sortOrder, filterType, searchQuery, calls]);

  const toggleStep = (id: string) => {
    setExpandedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleAll = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    if (expand) {
      calls.forEach((c) => {
        next[c.id] = true;
      });
    }
    setExpandedSteps(next);
  };

  // Single-pass aggregation + chronological step indexing
  const { skillsCount, toolsCount, skillCounts, toolCounts, uniqueSkills, uniqueTools, indexedCalls } = useMemo(() => {
    let skills = 0;
    let tools = 0;
    const sCounts: Record<string, number> = {};
    const tCounts: Record<string, number> = {};
    const list = calls || [];
    const indexed = new Array<{ call: UICall; stepNumber: number }>(list.length);

    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.kind === 'skill') {
        skills++;
        sCounts[c.tool] = (sCounts[c.tool] || 0) + 1;
      } else if (c.kind === 'tool') {
        tools++;
        tCounts[c.tool] = (tCounts[c.tool] || 0) + 1;
      }
      indexed[i] = { call: c, stepNumber: i + 1 };
    }

    return {
      skillsCount: skills,
      toolsCount: tools,
      skillCounts: sCounts,
      toolCounts: tCounts,
      uniqueSkills: Object.keys(sCounts).sort(),
      uniqueTools: Object.keys(tCounts).sort(),
      indexedCalls: indexed,
    };
  }, [calls]);

  // Memoize filtering + sorting so pagedCalls retains stable references
  const orderedCalls = useMemo(() => {
    let displayed = hideChatTurns
      ? indexedCalls.filter(({ call }) => call.kind !== 'message')
      : indexedCalls;

    if (filterType === 'skills') {
      displayed = displayed.filter(({ call }) => call.kind === 'skill');
    } else if (filterType === 'tools') {
      displayed = displayed.filter(({ call }) => call.kind === 'tool');
    } else if (filterType.startsWith('skill:')) {
      const skillName = filterType.slice(6);
      displayed = displayed.filter(({ call }) => call.kind === 'skill' && call.tool === skillName);
    } else if (filterType.startsWith('tool:')) {
      const toolName = filterType.slice(5);
      displayed = displayed.filter(({ call }) => call.kind === 'tool' && call.tool === toolName);
    }

    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      displayed = displayed.filter(({ call }) => {
        const idMatch = (call.id || '').toLowerCase().includes(q);
        const toolMatch = (call.tool || '').toLowerCase().includes(q);
        const inputMatch = (call.unwrapped_payload || call.input || '').toLowerCase().includes(q);
        const outputMatch = (call.output || '').toLowerCase().includes(q);
        const modelMatch = (call.model || '').toLowerCase().includes(q);
        return idMatch || toolMatch || inputMatch || outputMatch || modelMatch;
      });
    }

    return sortOrder === 'asc' ? displayed : [...displayed].reverse();
  }, [indexedCalls, hideChatTurns, filterType, searchQuery, sortOrder]);

  const pageCount = Math.max(1, Math.ceil(orderedCalls.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageStart = safePage * pageSize;
  const pagedCalls = useMemo(
    () => orderedCalls.slice(pageStart, pageStart + pageSize),
    [orderedCalls, pageStart, pageSize],
  );

  useEffect(() => {
    setFocusedIdx(-1);
  }, [safePage, searchQuery, filterType, sortOrder]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (pagedCalls.length === 0) return;
      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        setFocusedIdx((prev) => {
          const next = Math.min(pagedCalls.length - 1, prev + 1);
          if (viewMode === 'split' && pagedCalls[next]) {
            setSelectedSpanId(pagedCalls[next].call.id);
          }
          return next;
        });
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        setFocusedIdx((prev) => {
          const next = Math.max(0, prev - 1);
          if (viewMode === 'split' && pagedCalls[next]) {
            setSelectedSpanId(pagedCalls[next].call.id);
          }
          return next;
        });
      } else if (e.key === 'Enter' && focusedIdx >= 0 && focusedIdx < pagedCalls.length) {
        e.preventDefault();
        if (viewMode === 'split') {
          setSelectedSpanId(pagedCalls[focusedIdx].call.id);
        } else {
          toggleStep(pagedCalls[focusedIdx].call.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pagedCalls, focusedIdx, viewMode]);

  const maxDurationMs = useMemo(() => {
    let m = 1;
    for (const { call } of pagedCalls) {
      if ((call.duration_ms || 0) > m) m = call.duration_ms || 0;
    }
    return m;
  }, [pagedCalls]);

  const traceSummary = useMemo(() => {
    let totalMs = 0;
    let totalTok = 0;
    let errorCount = 0;
    let chatCount = 0;
    for (const { call } of orderedCalls) {
      totalMs += call.duration_ms || 0;
      totalTok += call.tokens || (call.input_tokens || 0) + (call.output_tokens || 0);
      const st = (call.status || '').toLowerCase();
      if (st === 'failed' || st === 'fail' || st === 'error') errorCount++;
      if (call.kind === 'message') chatCount++;
    }
    return { totalMs, totalTok, errorCount, chatCount };
  }, [orderedCalls]);

  const activeSplitIdx = useMemo(() => {
    if (pagedCalls.length === 0) return -1;
    const idx = selectedSpanId ? pagedCalls.findIndex((p) => p.call.id === selectedSpanId) : -1;
    return idx >= 0 ? idx : 0;
  }, [pagedCalls, selectedSpanId]);

  return (
    <div className="trace-list-container">
      {/* Modular Trace Toolbar */}
      <TraceToolbar
        totalCount={calls.length}
        filteredCount={orderedCalls.length}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        filterType={filterType}
        onFilterTypeChange={setFilterType}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        hideChatTurns={hideChatTurns}
        onToggleHideChatTurns={() => setHideChatTurns(!hideChatTurns)}
        onExpandAll={() => toggleAll(true)}
        onCollapseAll={() => toggleAll(false)}
        skillsCount={skillsCount}
        toolsCount={toolsCount}
        uniqueSkills={uniqueSkills}
        skillCounts={skillCounts}
        uniqueTools={uniqueTools}
        toolCounts={toolCounts}
      />

      {/* Trace Summary Pill Strip */}
      {orderedCalls.length > 0 && (
        <div className="ls-trace-summary">
          <div className="ls-summary-pills">
            <span className="ls-summary-pill">
              Latency <strong>{formatDuration(traceSummary.totalMs)}</strong>
            </span>
            <span className="ls-summary-pill">
              Tokens <strong>{formatTokens(traceSummary.totalTok)}</strong>
            </span>
            <span className={`ls-summary-pill ${traceSummary.errorCount > 0 ? 'is-error' : ''}`}>
              Errors <strong>{traceSummary.errorCount}</strong>
            </span>
            {toolsCount > 0 && (
              <span className="ls-summary-pill">
                Tools <strong>{toolsCount}</strong>
              </span>
            )}
            {skillsCount > 0 && (
              <span className="ls-summary-pill">
                Skills <strong>{skillsCount}</strong>
              </span>
            )}
            {traceSummary.chatCount > 0 && (
              <span className="ls-summary-pill">
                LLM Turns <strong>{traceSummary.chatCount}</strong>
              </span>
            )}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            <code>J</code>/<code>K</code> step • <code>Enter</code> {viewMode === 'split' ? 'inspect' : 'expand'}
          </div>
        </div>
      )}

      {/* View Mode Strip */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          marginBottom: 8,
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Trace view mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            className={`nav-tab-btn ${viewMode === 'list' ? 'active' : ''}`}
            style={{ fontSize: 11.5, padding: '4px 10px' }}
          >
            <List size={12} aria-hidden="true" /> Trace List
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'split'}
            onClick={() => setViewMode('split')}
            className={`nav-tab-btn ${viewMode === 'split' ? 'active' : ''}`}
            style={{ fontSize: 11.5, padding: '4px 10px' }}
          >
            <Columns2 size={12} aria-hidden="true" /> Split Inspector
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'waterfall'}
            onClick={() => setViewMode('waterfall')}
            className={`nav-tab-btn ${viewMode === 'waterfall' ? 'active' : ''}`}
            style={{ fontSize: 11.5, padding: '4px 10px' }}
          >
            <Layers size={12} aria-hidden="true" /> Turn Waterfall
          </button>
        </div>
      </div>

      {/* Trace items */}
      <div className="trace-items-wrapper">
        {orderedCalls.length === 0 ? (
          <div
            className="empty-trace-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              padding: 24,
            }}
          >
            <span>No execution steps match the active filters or search.</span>
            {(filterType !== 'all' || searchQuery.trim() !== '') && (
              <button
                onClick={() => {
                  setFilterType('all');
                  setSearchQuery('');
                }}
                className="btn-subtle"
              >
                Reset Filters & Search
              </button>
            )}
          </div>
        ) : viewMode === 'split' ? (
          <div className="ls-split-layout">
            <div className="ls-span-tree" role="listbox" aria-label="Execution spans">
              {pagedCalls.map(({ call, stepNumber }, idx) => {
                const runType = getSpanRunType(call);
                const isSelected = idx === activeSplitIdx;
                const dur = call.duration_ms || 0;
                const pct = Math.max(4, Math.min(100, Math.round((dur / maxDurationMs) * 100)));
                const st = (call.status || '').toLowerCase();
                const isFail = st === 'failed' || st === 'fail' || st === 'error';
                const isOk = st === 'success' || st === 'ok';
                const barColor = isFail
                  ? 'var(--danger)'
                  : !isOk
                  ? 'var(--warn)'
                  : runType === 'llm'
                  ? 'var(--purple)'
                  : 'var(--accent)';
                const preview = getPayloadPreview(call.tool, call.kind, call.unwrapped_payload, call.input);

                return (
                  <div
                    key={call.id}
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={0}
                    className={`ls-span-row ${isSelected ? 'is-selected' : ''} ${runType !== 'llm' ? 'is-child' : ''}`}
                    onClick={() => {
                      setSelectedSpanId(call.id);
                      setFocusedIdx(idx);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedSpanId(call.id);
                        setFocusedIdx(idx);
                      }
                    }}
                  >
                    <div className="ls-span-left">
                      <span className={`ls-type-pill ls-type-${runType}`} title={getSpanTypeLabel(runType)}>
                        <SpanTypeIcon type={runType} size={10} />
                      </span>
                      <span className="ls-span-name">{call.tool}</span>
                      {preview && <span className="ls-span-preview">{preview}</span>}
                    </div>
                    <div className="ls-span-right">
                      {isFail ? (
                        <XCircle size={12} className="text-danger" aria-label="Failed" />
                      ) : isOk ? (
                        <CheckCircle2 size={12} className="text-success" aria-label="Succeeded" />
                      ) : (
                        <Clock size={12} className="text-muted" aria-label="Pending" />
                      )}
                      <div className="ls-latency-track" title={`${formatDuration(dur)}`}>
                        <div className="ls-latency-fill" style={{ width: `${pct}%`, background: barColor }} />
                      </div>
                      <span className="ls-span-dur">{formatDuration(dur)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <SpanInspector
              call={activeSplitIdx >= 0 ? pagedCalls[activeSplitIdx].call : null}
              stepNumber={activeSplitIdx >= 0 ? pagedCalls[activeSplitIdx].stepNumber : undefined}
              totalSteps={orderedCalls.length}
              hasPrev={activeSplitIdx > 0}
              hasNext={activeSplitIdx >= 0 && activeSplitIdx < pagedCalls.length - 1}
              onPrev={() => {
                if (activeSplitIdx > 0) {
                  const prevIdx = activeSplitIdx - 1;
                  setSelectedSpanId(pagedCalls[prevIdx].call.id);
                  setFocusedIdx(prevIdx);
                }
              }}
              onNext={() => {
                if (activeSplitIdx >= 0 && activeSplitIdx < pagedCalls.length - 1) {
                  const nextIdx = activeSplitIdx + 1;
                  setSelectedSpanId(pagedCalls[nextIdx].call.id);
                  setFocusedIdx(nextIdx);
                }
              }}
              onNavigateToSession={onNavigateToSession}
            />
          </div>
        ) : viewMode === 'waterfall' ? (
          (() => {
            type TurnGroup = {
              turnNumber: number;
              prompt?: typeof pagedCalls[number];
              steps: typeof pagedCalls;
              totalTokens: number;
              totalDurationMs: number;
            };
            const turns: TurnGroup[] = [];
            let current: TurnGroup = { turnNumber: 0, steps: [], totalTokens: 0, totalDurationMs: 0 };
            pagedCalls.forEach((entry) => {
              if (entry.call.kind === 'message') {
                if (current.prompt || current.steps.length > 0) turns.push(current);
                current = {
                  turnNumber: turns.length + 1,
                  prompt: entry,
                  steps: [],
                  totalTokens: entry.call.tokens || ((entry.call.input_tokens || 0) + (entry.call.output_tokens || 0)),
                  totalDurationMs: entry.call.duration_ms || 0,
                };
              } else {
                current.steps.push(entry);
                current.totalTokens += entry.call.tokens || ((entry.call.input_tokens || 0) + (entry.call.output_tokens || 0));
                current.totalDurationMs += entry.call.duration_ms || 0;
              }
            });
            if (current.prompt || current.steps.length > 0) turns.push(current);

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {turns.map((t) => (
                  <div
                    key={`turn-${t.turnNumber}`}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      background: 'var(--card-bg)',
                      padding: '10px 12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span className="badge-tag">Turn {t.turnNumber}</span>
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: 460,
                          }}
                        >
                          {t.prompt ? (t.prompt.call.unwrapped_payload || t.prompt.call.input || t.prompt.call.tool) : 'Tool Execution Sequence'}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {t.steps.length} calls • {t.totalTokens.toLocaleString()} tok • {t.totalDurationMs}ms
                      </div>
                    </div>

                    {t.steps.map(({ call, stepNumber }) => {
                      const dur = call.duration_ms || 0;
                      const pct = Math.max(4, Math.min(100, Math.round((dur / maxDurationMs) * 100)));
                      const st = (call.status || '').toLowerCase();
                      const barColor =
                        st === 'fail' || st === 'error'
                          ? 'var(--danger, #ef4444)'
                          : st === 'pending'
                          ? 'var(--warn, #f59e0b)'
                          : 'var(--accent, #38bdf8)';
                      const isExpanded = !!expandedSteps[call.id];
                      return (
                        <div key={call.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div
                            onClick={() => toggleStep(call.id)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleStep(call.id);
                              }
                            }}
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '48px 160px 1fr 70px',
                              alignItems: 'center',
                              gap: 8,
                              padding: '5px 8px',
                              borderRadius: 6,
                              background: 'var(--bg-secondary, rgba(15,23,42,0.4))',
                              cursor: 'pointer',
                              fontSize: 11.5,
                            }}
                          >
                            <span style={{ color: 'var(--text-muted)' }}>#{stepNumber}</span>
                            <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {call.tool}
                            </span>
                            <div style={{ height: 8, background: 'rgba(148,163,184,0.14)', borderRadius: 4, overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: barColor, borderRadius: 4 }} />
                            </div>
                            <span style={{ textAlign: 'right', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {dur}ms
                            </span>
                          </div>
                          {isExpanded && (
                            <div style={{ paddingLeft: 12 }}>
                              <TraceItem
                                call={call}
                                index={stepNumber - 1}
                                stepNumber={stepNumber}
                                isExpanded={true}
                                onToggle={() => toggleStep(call.id)}
                                nowMs={nowMs}
                                sessionIsActive={sessionIsActive}
                                onNavigateToSession={onNavigateToSession}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            );
          })()
        ) : (
          (() => {
            const groups: { key: string | null; items: typeof pagedCalls }[] = [];
            pagedCalls.forEach((entry) => {
              const bKey = parallelBatchKey(entry.call);
              const last = groups[groups.length - 1];
              if (bKey && last && last.key === bKey) {
                last.items.push(entry);
              } else {
                groups.push({ key: bKey, items: [entry] });
              }
            });

            let flatIdx = 0;
            return groups.map((g, gIdx) => {
              if (g.items.length > 1) {
                return (
                  <div
                    key={`batch-${g.key}-${gIdx}`}
                    style={{
                      borderLeft: '2px solid var(--accent)',
                      paddingLeft: 10,
                      margin: '6px 0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--accent)',
                        opacity: 0.9,
                        paddingLeft: 2,
                      }}
                    >
                      Parallel Batch ({g.items.length} concurrent calls)
                    </div>
                    {g.items.map(({ call, stepNumber }) => {
                      const idx = flatIdx++;
                      return (
                        <TraceItem
                          key={call.id}
                          call={call}
                          index={pageStart + idx}
                          stepNumber={stepNumber}
                          isExpanded={!!expandedSteps[call.id]}
                          onToggle={() => toggleStep(call.id)}
                          nowMs={nowMs}
                          sessionIsActive={sessionIsActive}
                          onNavigateToSession={onNavigateToSession}
                        />
                      );
                    })}
                  </div>
                );
              }

              const { call, stepNumber } = g.items[0];
              const idx = flatIdx++;
              return (
                <TraceItem
                  key={call.id}
                  call={call}
                  index={pageStart + idx}
                  stepNumber={stepNumber}
                  isExpanded={!!expandedSteps[call.id]}
                  onToggle={() => toggleStep(call.id)}
                  nowMs={nowMs}
                  sessionIsActive={sessionIsActive}
                  onNavigateToSession={onNavigateToSession}
                />
              );
            });
          })()
        )}
      </div>

      {orderedCalls.length > 0 && (
        <div className="session-trace-pagination" aria-label="Trace pagination">
          <span>{pageStart + 1}–{Math.min(pageStart + pageSize, orderedCalls.length)} of {orderedCalls.length} steps</span>
          <div className="pagination-group">
            <label>
              Per page
              <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))} className="page-size-select">
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
            <div className="page-buttons">
              <button className="btn-page" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={safePage === 0}>Previous</button>
              <span className="pagination-text">Page {safePage + 1} / {pageCount}</span>
              <button className="btn-page" onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))} disabled={safePage >= pageCount - 1}>Next</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
