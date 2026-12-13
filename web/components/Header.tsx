'use client';

import React from 'react';
import {
  RefreshCw,
  ShieldAlert,
  Terminal,
  Activity,
  Play,
  Pause,
  Sun,
  Moon,
  Radio,
  Server,
  Layers,
  Package,
  Check,
  UserCheck,
  Award,
  Brain,
  Network,
  Search,
  Upload,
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
  selectedSessionId,
  onClearSessionScope,
  onOpenSearch,
  onOpenImport,
}) => {
  return (
    <header className="header-container">
      <div className="header-left">
        <div className="brand-logo" onClick={() => onNavigate('sessions')} style={{ cursor: 'pointer' }} title="Chakshu — Guardian Eye for AI Agents">
          <ChakshuIcon size={26} />
        </div>
        <div>
          <div className="brand-title">
            <span>CHAKSHU</span>
            <span className="badge-tag">OBSERVABILITY</span>
            {meta?.daemon_running && (
              <span className="badge-daemon" title="Background daemon is actively monitoring logs">
                <Radio size={10} className="pulse-icon" /> Daemon Active
              </span>
            )}
          </div>
          <div className="brand-subtitle">
            Local-first AI Agent Observability & Safety Audit
          </div>
        </div>
      </div>

      <div className="header-right">
        {/* Navigation Tabs (3-Pillar Grouping: Workspace | Explore | Governance) */}
        <nav className="nav-tabs" aria-label="Primary navigation">
          <button
            className={`nav-tab-btn ${currentView === 'sessions' ? 'active' : ''}`}
            onClick={() => onNavigate('sessions')}
            title="Workspace: Browse agent sessions, waterfall traces, and context"
          >
            <Activity size={14} /> Workspace
          </button>
          <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 2px', alignSelf: 'center' }} />
          <button
            className={`nav-tab-btn ${currentView === 'calls' ? 'active' : ''}`}
            onClick={() => onNavigate('calls')}
            title="Explore: All agent tool calls"
          >
            <Terminal size={14} /> Tool Calls
          </button>
          <button
            className={`nav-tab-btn ${currentView === 'memory' ? 'active' : ''}`}
            onClick={() => onNavigate('memory')}
            title="Explore: Global agent memory hierarchy & Neural Mind Map"
          >
            <Brain size={14} /> Memory
          </button>
          <button
            className={`nav-tab-btn ${currentView === 'intel' ? 'active' : ''}`}
            onClick={() => onNavigate('intel')}
            title="Explore: Unified Context Graph, Neurons, Code Graph, Knowledge & Impact"
          >
            <Network size={14} /> Intelligence
          </button>
          <button
            className={`nav-tab-btn ${currentView === 'skills' ? 'active' : ''}`}
            onClick={() => onNavigate('skills')}
            title="Explore: Skill Intelligence, benchmarks, and evaluation"
          >
            <Award size={14} /> Skills
          </button>
          <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 2px', alignSelf: 'center' }} />
          <button
            className={`nav-tab-btn ${currentView === 'approvals' ? 'active' : ''}`}
            onClick={() => onNavigate('approvals')}
            title="Governance: Human approval and intervention analytics"
          >
            <UserCheck size={14} /> Approvals
          </button>
          <button
            className={`nav-tab-btn ${currentView === 'audit' ? 'active' : ''}`}
            onClick={() => onNavigate('audit')}
            title="Governance: Security anomalies and safety risks"
          >
            <ShieldAlert size={14} /> Audit
          </button>
          <button
            className={`nav-tab-btn ${currentView === 'plugins' ? 'active' : ''}`}
            onClick={() => onNavigate('plugins')}
            title="Governance: Installed agent plugins and store inventory"
          >
            <Package size={14} /> Plugins
          </button>
        </nav>

        {/* Status / Freshness indicator */}
        <div className="connection-pill" title={connectionError ? 'Connection error' : `Updated ${lastUpdated ? lastUpdated.toLocaleTimeString() : 'just now'}`}>
          <span
            className={`status-dot ${connectionError ? 'dot-error' : isLive ? 'dot-live' : 'dot-paused'}`}
          />
          <span className="status-label">
            {connectionError ? 'Offline' : isLive ? 'Live' : 'Paused'}
          </span>
        </div>

        {/* Live / Pause Button */}
        <button
          onClick={onToggleLive}
          className={`btn-toggle-live ${isLive ? 'live-active' : ''}`}
          title={isLive ? 'Pause background polling' : 'Resume live polling'}
        >
          {isLive ? <Pause size={13} /> : <Play size={13} />}
          <span>{isLive ? 'Live' : 'Paused'}</span>
        </button>

        {/* Refresh Button */}
        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className={`btn-secondary ${isRefreshing ? 'btn-refreshing' : ''} ${justRefreshed ? 'btn-just-refreshed' : ''}`}
          title={isRefreshing ? 'Refreshing telemetry...' : 'Manually refresh telemetry'}
        >
          {justRefreshed ? (
            <Check size={13} className="text-success" />
          ) : (
            <RefreshCw size={13} className={isRefreshing ? 'spin-icon text-accent' : ''} />
          )}
          <span className="hide-sm">
            {isRefreshing ? 'Refreshing...' : justRefreshed ? 'Updated!' : 'Refresh'}
          </span>
        </button>

        {/* Global Search Button */}
        {onOpenSearch && (
          <button
            onClick={onOpenSearch}
            className="btn-secondary"
            title="Full-text search across all sessions (Cmd+K / Ctrl+K)"
          >
            <Search size={13} />
            <span className="hide-sm">Search</span>
          </button>
        )}

        {/* Import Transcript Button */}
        {onOpenImport && (
          <button
            onClick={onOpenImport}
            className="btn-secondary"
            title="Import a transcript file from any harness process"
          >
            <Upload size={13} />
            <span className="hide-sm">Import</span>
          </button>
        )}

        {/* Theme Toggle */}
        <button
          onClick={onToggleTheme}
          className="btn-icon"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  );
};
