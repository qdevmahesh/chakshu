'use client';

import React from 'react';
import {
  Menu,
  RefreshCw,
  Check,
  Sun,
  Moon,
  Search,
  Upload,
  ChevronRight,
} from 'lucide-react';
import { MainView, normalizePrimaryView } from '../lib/router';

interface TopBarProps {
  currentView: MainView;
  selectedSessionId?: string | null;
  selectedSessionShortId?: string | null;
  onNavigate: (view: MainView) => void;
  onClearSession?: () => void;
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
  onOpenImport: () => void;
  isLive: boolean;
  onToggleLive: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  justRefreshed: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  connectionError: boolean;
  lastUpdated: Date | null;
}

const VIEW_LABELS: Record<string, { group: string; label: string }> = {
  overview: { group: 'Workspace', label: 'Overview' },
  sessions: { group: 'Workspace', label: 'Sessions' },
  calls: { group: 'Workspace', label: 'Traces & Tool Calls' },
  security: { group: 'Workspace', label: 'Security & Approvals' },
  memory: { group: 'Workspace', label: 'Memory Analytics' },
  skills: { group: 'Workspace', label: 'Skill Evaluation' },
  imports: { group: 'Workspace', label: 'Session Imports' },
  sources: { group: 'Configuration', label: 'Agent Sources' },
  intel: { group: 'Configuration', label: 'Context Graph' },
  settings: { group: 'Configuration', label: 'Settings' },
};

export const TopBar: React.FC<TopBarProps> = ({
  currentView,
  selectedSessionId,
  selectedSessionShortId,
  onNavigate,
  onClearSession,
  onOpenMobileMenu,
  onOpenSearch,
  onOpenImport,
  isLive,
  onToggleLive,
  onRefresh,
  isRefreshing,
  justRefreshed,
  theme,
  onToggleTheme,
  connectionError,
  lastUpdated,
}) => {
  const normView = normalizePrimaryView(currentView);
  const info = VIEW_LABELS[normView] || { group: 'Workspace', label: 'Overview' };
  const liveStatusText = connectionError ? 'Offline' : isLive ? 'Live' : 'Paused';

  return (
    <header className="app-topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="btn-icon sb-mobile-only"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={16} aria-hidden="true" />
        </button>

        <nav className="topbar-breadcrumb" aria-label="Breadcrumb">
          <span className="topbar-crumb-muted">{info.group}</span>
          <ChevronRight size={13} className="topbar-crumb-sep" aria-hidden="true" />
          {normView === 'sessions' && selectedSessionId ? (
            <>
              <button
                type="button"
                className="topbar-crumb-link"
                onClick={() => {
                  if (onClearSession) onClearSession();
                  else onNavigate('sessions');
                }}
              >
                Sessions
              </button>
              <ChevronRight size={13} className="topbar-crumb-sep" aria-hidden="true" />
              <span className="topbar-crumb-active topbar-crumb-mono">
                {selectedSessionShortId || selectedSessionId.slice(0, 10)}
              </span>
            </>
          ) : (
            <span className="topbar-crumb-active">{info.label}</span>
          )}
        </nav>
      </div>

      <div className="topbar-right">
        <button
          type="button"
          onClick={onOpenSearch}
          className="topbar-search-pill hide-sm"
          title="Global search & commands (⌘K / Ctrl+K)"
          aria-label="Open global search"
        >
          <Search size={13} aria-hidden="true" />
          <span>Search traces, sessions…</span>
          <kbd className="kbd-hint">⌘K</kbd>
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          className="btn-icon topbar-icon-btn sb-mobile-only"
          title="Global search (⌘K)"
          aria-label="Open global search"
        >
          <Search size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleLive}
          className={`btn-toggle-live topbar-btn ${isLive && !connectionError ? 'live-active' : ''}`}
          title={
            connectionError
              ? 'Connection error — click to retry'
              : `${isLive ? 'Pause' : 'Resume'} live stream (Updated ${lastUpdated ? lastUpdated.toLocaleTimeString() : 'just now'})`
          }
          aria-pressed={isLive}
        >
          <span
            aria-hidden="true"
            className={`status-dot ${connectionError ? 'dot-error' : isLive ? 'dot-live' : 'dot-paused'}`}
          />
          <span>{liveStatusText}</span>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className={`btn-secondary topbar-btn ${isRefreshing ? 'btn-refreshing' : ''} ${justRefreshed ? 'btn-just-refreshed' : ''}`}
          title="Refresh local telemetry from disk"
          aria-label="Refresh telemetry"
        >
          {justRefreshed ? (
            <Check size={13} className="text-success" aria-hidden="true" />
          ) : (
            <RefreshCw size={13} className={isRefreshing ? 'spin-icon text-accent' : ''} aria-hidden="true" />
          )}
          <span className="hide-sm">{isRefreshing ? 'Syncing…' : justRefreshed ? 'Synced' : 'Refresh'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenImport}
          className="btn-secondary topbar-btn"
          title="Import JSONL session transcript"
          aria-label="Import transcript"
        >
          <Upload size={13} aria-hidden="true" />
          <span className="hide-sm">Import</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="btn-icon topbar-icon-btn"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
};
