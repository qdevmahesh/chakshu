'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import { Search, X, ArrowRight, Terminal, Zap } from 'lucide-react';
import { SearchResult, UICall } from '../lib/types';
import { MainView } from '../lib/router';
import { searchCalls } from '../lib/api';
import { SUPPORTED_HARNESSES } from '../lib/agents';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectCall: (call: UICall) => void;
  onNavigateToSession: (sessionId: string) => void;
  onNavigate?: (view: MainView) => void;
  onToggleLive?: () => void;
  onToggleTheme?: () => void;
  onRefresh?: () => void;
  isLive?: boolean;
  theme?: 'dark' | 'light';
}

function renderSnippet(snippet: string): React.ReactNode {
  if (!snippet) return null;
  const parts = snippet.split(/(\[\[.*?\]\])/g);
  return parts.map((part, i) => {
    if (part.startsWith('[[') && part.endsWith(']]')) {
      return (
        <mark
          key={i}
          style={{
            background: 'rgba(59, 130, 246, 0.25)',
            color: 'inherit',
            padding: '0 2px',
            borderRadius: '2px',
            fontWeight: 600,
          }}
        >
          {part.slice(2, -2)}
        </mark>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  onSelectCall,
  onNavigateToSession,
  onNavigate,
  onToggleLive,
  onToggleTheme,
  onRefresh,
  isLive,
  theme,
}) => {
  const [query, setQuery] = useState('');
  const [agent, setAgent] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedActionIdx, setSelectedActionIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const actions = useMemo(() => {
    const list: { id: string; label: string; hint: string; run: () => void }[] = [];
    if (onNavigate) {
      list.push(
        { id: 'nav-overview', label: 'Go to Overview Dashboard', hint: 'G O', run: () => onNavigate('overview') },
        { id: 'nav-sessions', label: 'Go to Sessions Explorer', hint: 'G S', run: () => onNavigate('sessions') },
        { id: 'nav-calls', label: 'Go to Traces & Tool Calls', hint: 'G T', run: () => onNavigate('calls') },
        { id: 'nav-security', label: 'Go to Security & Approvals', hint: 'G A', run: () => onNavigate('security') },
        { id: 'nav-memory', label: 'Go to Memory Analytics', hint: 'G M', run: () => onNavigate('memory') },
        { id: 'nav-skills', label: 'Go to Skill Evaluation', hint: 'G E', run: () => onNavigate('skills') },
        { id: 'nav-imports', label: 'Go to Session Imports', hint: 'G I', run: () => onNavigate('imports') },
        { id: 'nav-sources', label: 'Go to Agent Sources & Plugins', hint: 'G C', run: () => onNavigate('sources') },
        { id: 'nav-intel', label: 'Go to Context & Code Graph', hint: 'G N', run: () => onNavigate('intel') },
        { id: 'nav-settings', label: 'Go to Settings', hint: 'G ,', run: () => onNavigate('settings') },
      );
    }
    if (onToggleLive) {
      list.push({
        id: 'act-live',
        label: isLive ? 'Pause Live Tail' : 'Resume Live Tail',
        hint: 'streaming',
        run: onToggleLive,
      });
    }
    if (onToggleTheme) {
      list.push({
        id: 'act-theme',
        label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`,
        hint: 'appearance',
        run: onToggleTheme,
      });
    }
    if (onRefresh) {
      list.push({
        id: 'act-refresh',
        label: 'Refresh Telemetry Now',
        hint: 'sync',
        run: onRefresh,
      });
    }
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q));
  }, [onNavigate, onToggleLive, onToggleTheme, onRefresh, isLive, theme, query]);

  useEffect(() => {
    setSelectedActionIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setTotal(0);
      setError(null);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const resp = await searchCalls({ q: trimmed, agent: agent || undefined, limit: 30 });
        setResults(resp.results || []);
        setTotal(resp.total || 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Search failed');
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [open, query, agent]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.55)',
        zIndex: 1000,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        paddingTop: '8vh',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global search and command palette"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(760px, 92vw)',
          maxHeight: '76vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-card, #111827)',
          border: '1px solid var(--border-color, #2d3748)',
          borderRadius: '10px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 14px',
            borderBottom: '1px solid var(--border-color, #2d3748)',
          }}
        >
          <Search size={16} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && actions.length > 0) {
                e.preventDefault();
                setSelectedActionIdx((i) => (i + 1) % Math.min(actions.length, 6));
              } else if (e.key === 'ArrowUp' && actions.length > 0) {
                e.preventDefault();
                const count = Math.min(actions.length, 6);
                setSelectedActionIdx((i) => (i - 1 + count) % count);
              } else if (e.key === 'Enter' && actions.length > 0 && results.length === 0) {
                e.preventDefault();
                const act = actions[selectedActionIdx];
                if (act) {
                  act.run();
                  onClose();
                }
              }
            }}
            placeholder="Type a command or search across all agent sessions, prompts, and outputs..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'inherit',
              fontSize: '14px',
            }}
          />
          <select
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            style={{
              background: 'var(--bg-subtle, #1f2937)',
              color: 'inherit',
              border: '1px solid var(--border-color, #2d3748)',
              borderRadius: '6px',
              padding: '4px 8px',
              fontSize: '12px',
            }}
          >
            <option value="">All agents</option>
            {SUPPORTED_HARNESSES.map((h) => (
              <option key={h.value} value={h.value}>{h.label}</option>
            ))}
          </select>
          <button
            onClick={onClose}
            className="btn-icon"
            aria-label="Close search"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: '10px 14px', flex: 1 }}>
          {actions.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                Quick Actions
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {actions.slice(0, 6).map((act, idx) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      act.run();
                      onClose();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '7px 10px',
                      borderRadius: 7,
                      border: `1px solid ${idx === selectedActionIdx ? 'var(--accent, #60a5fa)' : 'transparent'}`,
                      background: idx === selectedActionIdx ? 'rgba(96, 165, 250, 0.12)' : 'var(--bg-subtle, rgba(255,255,255,0.03))',
                      color: 'inherit',
                      cursor: 'pointer',
                      fontSize: 12.5,
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Zap size={13} className="text-accent" />
                      {act.label}
                    </span>
                    <span style={{ fontSize: 11, opacity: 0.6 }}>{act.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {!query.trim() && (
            <div style={{ padding: '12px 8px', textAlign: 'center', opacity: 0.65, fontSize: '12px' }}>
              Start typing to search across Claude Code, Codex, and Gemini transcripts (FTS5).
            </div>
          )}
          {loading && (
            <div style={{ padding: '16px 8px', fontSize: '13px', opacity: 0.75 }}>Searching...</div>
          )}
          {error && (
            <div style={{ padding: '12px', color: '#ef4444', fontSize: '13px' }}>{error}</div>
          )}
          {!loading && query.trim() && results.length === 0 && !error && (
            <div style={{ padding: '24px 8px', textAlign: 'center', opacity: 0.7, fontSize: '13px' }}>
              No matches found for &ldquo;{query.trim()}&rdquo;.
            </div>
          )}
          {results.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '12px', opacity: 0.7 }}>
                {total} match{total === 1 ? '' : 'es'} (showing {results.length})
              </div>
              {results.map((hit) => (
                <div
                  key={hit.call.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color, #2d3748)',
                    background: 'var(--bg-subtle, rgba(255,255,255,0.03))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="badge-tag">{hit.call.agent}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                        <Terminal size={12} /> {hit.call.tool}
                      </span>
                      <span style={{ opacity: 0.65 }}>{hit.call.short_session_id || hit.call.session_id}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ opacity: 0.6 }}>{hit.call.timestamp ? new Date(hit.call.timestamp).toLocaleString() : ''}</span>
                      <button
                        className="btn-secondary"
                        style={{ padding: '2px 8px', fontSize: '11px' }}
                        onClick={() => {
                          onSelectCall(hit.call);
                          onClose();
                        }}
                      >
                        Inspect
                      </button>
                      {hit.call.session_id && (
                        <button
                          className="btn-secondary"
                          style={{ padding: '2px 8px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          onClick={() => {
                            onNavigateToSession(hit.call.session_id);
                            onClose();
                          }}
                        >
                          Session <ArrowRight size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div style={{ fontSize: '12px', fontFamily: 'monospace', opacity: 0.9, wordBreak: 'break-word' }}>
                    {renderSnippet(hit.snippet || hit.call.unwrapped_payload || hit.call.input)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
