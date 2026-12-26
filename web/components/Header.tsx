'use client';

import React, { useState } from 'react';
import {
  RefreshCw,
  ShieldAlert,
  Terminal,
  Activity,
  Sun,
  Moon,
  Radio,
  Package,
  Check,
  UserCheck,
  Award,
  Brain,
  Network,
  Search,
  Upload,
  Menu,
  X,
} from 'lucide-react';
import { ChakshuIcon } from './ChakshuIcon';
import { MainView } from '../lib/router';
import { UIMeta } from '../lib/types';

interface HeaderProps {
  currentView: MainView;
  onNavigate: (view: MainView) => void;
  isLive: boolean;
  onToggleLive: () => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
  justRefreshed?: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  meta: UIMeta | null;
  connectionError: boolean;
  lastUpdated: Date | null;
  selectedSessionId?: string | null;
  onClearSessionScope?: () => void;
  onOpenSearch?: () => void;
  onOpenImport?: () => void;
}

interface NavItem {
  id: MainView;
  label: string;
  title: string;
  icon: React.ReactNode;
  group: 'workspace' | 'explore' | 'governance';
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'sessions',
    label: 'Workspace',
    title: 'Workspace: Browse agent sessions, waterfall traces, and context',
    icon: <Activity size={14} aria-hidden="true" />,
    group: 'workspace',
  },
  {
    id: 'calls',
    label: 'Tool Calls',
    title: 'Explore: All agent tool calls',
    icon: <Terminal size={14} aria-hidden="true" />,
    group: 'explore',
  },
  {
    id: 'memory',
    label: 'Memory',
    title: 'Explore: Global agent memory hierarchy & Neural Mind Map',
    icon: <Brain size={14} aria-hidden="true" />,
    group: 'explore',
  },
  {
    id: 'intel',
    label: 'Intelligence',
    title: 'Explore: Unified Context Graph, Neurons, Code Graph, Knowledge & Impact',
    icon: <Network size={14} aria-hidden="true" />,
    group: 'explore',
  },
  {
    id: 'skills',
    label: 'Skills',
    title: 'Explore: Skill Intelligence, benchmarks, and evaluation',
    icon: <Award size={14} aria-hidden="true" />,
    group: 'explore',
  },
  {
    id: 'approvals',
    label: 'Approvals',
    title: 'Governance: Human approval and intervention analytics',
    icon: <UserCheck size={14} aria-hidden="true" />,
    group: 'governance',
  },
  {
    id: 'audit',
    label: 'Audit',
    title: 'Governance: Security anomalies and safety risks',
    icon: <ShieldAlert size={14} aria-hidden="true" />,
    group: 'governance',
  },
  {
    id: 'plugins',
    label: 'Plugins',
    title: 'Governance: Installed agent plugins and store inventory',
    icon: <Package size={14} aria-hidden="true" />,
    group: 'governance',
  },
];

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  isLive,
  onToggleLive,
  onRefresh,
  isRefreshing = false,
  justRefreshed = false,
  theme,
  onToggleTheme,
  meta,
  connectionError,
  lastUpdated,
  onOpenSearch,
  onOpenImport,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelectNav = (view: MainView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
  };

  const liveStatusText = connectionError ? 'Offline' : isLive ? 'Live' : 'Paused';
  const liveTitle = connectionError
    ? 'Connection error — click to retry live polling'
    : `${isLive ? 'Pause' : 'Resume'} live polling (Updated ${lastUpdated ? lastUpdated.toLocaleTimeString() : 'just now'})`;

  return (
    <header className="header-container">
      <div className="header-left">
        <button
          type="button"
          className="brand-logo"
          onClick={() => handleSelectNav('sessions')}
          aria-label="Chakshu home"
          title="Chakshu — Guardian Eye for AI Agents"
          style={{ padding: 0 }}
        >
          <ChakshuIcon size={26} />
        </button>
        <div>
          <div className="brand-title">
            <span>CHAKSHU</span>
            <span className="badge-tag">OBSERVABILITY</span>
            {meta?.daemon_running && (
              <span className="badge-daemon" title="Background daemon is actively monitoring logs">
                <Radio size={10} className="pulse-icon" aria-hidden="true" /> Daemon Active
              </span>
            )}
          </div>
          <div className="brand-subtitle">
            Local-first AI Agent Observability & Safety Audit
          </div>
        </div>
      </div>

      <div className="header-right">
        {/* Desktop Navigation Tabs (3-Pillar Grouping: Workspace | Explore | Governance) */}
        <nav className="nav-tabs header-nav-desktop" aria-label="Primary navigation">
          {NAV_ITEMS.map((item, idx) => {
            const prevGroup = idx > 0 ? NAV_ITEMS[idx - 1].group : item.group;
            const showDivider = idx > 0 && prevGroup !== item.group;
            const isActive = currentView === item.id;
            return (
              <React.Fragment key={item.id}>
                {showDivider && <span className="nav-divider" aria-hidden="true" />}
                <button
                  type="button"
                  className={`nav-tab-btn ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelectNav(item.id)}
                  title={item.title}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {item.icon} {item.label}
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        {/* Unified Live Status & Polling Toggle */}
        <button
          type="button"
          onClick={onToggleLive}
          className={`btn-toggle-live ${isLive && !connectionError ? 'live-active' : ''}`}
          title={liveTitle}
          aria-pressed={isLive}
          aria-label={`Live polling status: ${liveStatusText}. Click to ${isLive ? 'pause' : 'resume'}.`}
        >
          <span
            aria-hidden="true"
            className={`status-dot ${connectionError ? 'dot-error' : isLive ? 'dot-live' : 'dot-paused'}`}
          />
          <span>{liveStatusText}</span>
        </button>

        {/* Refresh Button */}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className={`btn-secondary ${isRefreshing ? 'btn-refreshing' : ''} ${justRefreshed ? 'btn-just-refreshed' : ''}`}
          title={isRefreshing ? 'Refreshing telemetry...' : 'Manually refresh telemetry'}
          aria-label="Refresh telemetry"
        >
          {justRefreshed ? (
            <Check size={13} className="text-success" aria-hidden="true" />
          ) : (
            <RefreshCw size={13} className={isRefreshing ? 'spin-icon text-accent' : ''} aria-hidden="true" />
          )}
          <span className="hide-sm">
            {isRefreshing ? 'Refreshing...' : justRefreshed ? 'Updated' : 'Refresh'}
          </span>
        </button>

        {/* Global Search Button */}
        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            className="btn-secondary"
            title="Full-text search across all sessions (Cmd+K / Ctrl+K)"
            aria-label="Open global search"
          >
            <Search size={13} aria-hidden="true" />
            <span className="hide-sm">Search</span>
            <kbd className="kbd-hint hide-sm">⌘K</kbd>
          </button>
        )}

        {/* Import Transcript Button */}
        {onOpenImport && (
          <button
            type="button"
            onClick={onOpenImport}
            className="btn-secondary"
            title="Import a transcript file from any harness process"
            aria-label="Import transcript"
          >
            <Upload size={13} aria-hidden="true" />
            <span className="hide-sm">Import</span>
          </button>
        )}

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          className="btn-icon"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
        </button>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          className="btn-icon header-mobile-toggle"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileMenuOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
        </button>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav className="mobile-nav-drawer" aria-label="Mobile navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-tab-btn ${isActive ? 'active' : ''}`}
                onClick={() => handleSelectNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.icon} {item.label}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
};
