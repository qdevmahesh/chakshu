'use client';

import React from 'react';
import {
  LayoutDashboard,
  Layers,
  Terminal,
  ShieldAlert,
  Brain,
  Award,
  Upload,
  Cpu,
  Settings,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Database,
  Radio,
  Keyboard,
  X,
} from 'lucide-react';
import { ChakshuIcon } from './ChakshuIcon';
import { MainView, normalizePrimaryView } from '../lib/router';
import { UIMeta } from '../lib/types';

interface SidebarProps {
  currentView: MainView;
  onNavigate: (view: MainView) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenSearch: () => void;
  onOpenShortcuts: () => void;
  meta: UIMeta | null;
  connectionError: boolean;
  isLive: boolean;
  securityAlertCount: number;
  pendingApprovalCount: number;
  activeSessionCount: number;
}

interface SidebarNavItem {
  id: MainView;
  label: string;
  tooltip: string;
  shortcut: string;
  icon: React.ReactNode;
  badge?: number;
  badgeTone?: 'danger' | 'warn' | 'accent' | 'neutral';
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenSearch,
  onOpenShortcuts,
  meta,
  connectionError,
  isLive,
  securityAlertCount,
  pendingApprovalCount,
  activeSessionCount,
}) => {
  const activeView = normalizePrimaryView(currentView);
  const securityBadgeTotal = securityAlertCount + pendingApprovalCount;

  const workspaceItems: SidebarNavItem[] = [
    {
      id: 'overview',
      label: 'Overview',
      tooltip: 'Dashboard overview, metrics, and agent activity (G O)',
      shortcut: 'G O',
      icon: <LayoutDashboard size={16} aria-hidden="true" />,
    },
    {
      id: 'sessions',
      label: 'Sessions',
      tooltip: 'Explore and investigate agent sessions (G S)',
      shortcut: 'G S',
      icon: <Layers size={16} aria-hidden="true" />,
      badge: activeSessionCount > 0 ? activeSessionCount : undefined,
      badgeTone: 'accent',
    },
    {
      id: 'calls',
      label: 'Traces & Tool Calls',
      tooltip: 'Inspect tool calls, commands, and execution payloads (G T)',
      shortcut: 'G T',
      icon: <Terminal size={16} aria-hidden="true" />,
    },
    {
      id: 'security',
      label: 'Security & Approvals',
      tooltip: 'Security alerts, incidents, and human-in-the-loop approvals (G A)',
      shortcut: 'G A',
      icon: <ShieldAlert size={16} aria-hidden="true" />,
      badge: securityBadgeTotal > 0 ? securityBadgeTotal : undefined,
      badgeTone: securityAlertCount > 0 ? 'danger' : 'warn',
    },
    {
      id: 'memory',
      label: 'Memory Analytics',
      tooltip: 'Persistent memory banks, saturation, and decision ledger (G M)',
      shortcut: 'G M',
      icon: <Brain size={16} aria-hidden="true" />,
    },
    {
      id: 'skills',
      label: 'Skill Evaluation',
      tooltip: 'Skill benchmarks, trajectories, and execution scoring (G E)',
      shortcut: 'G E',
      icon: <Award size={16} aria-hidden="true" />,
    },
    {
      id: 'imports',
      label: 'Session Imports',
      tooltip: 'Drag-and-drop JSONL session import and validation (G I)',
      shortcut: 'G I',
      icon: <Upload size={16} aria-hidden="true" />,
    },
  ];

  const configItems: SidebarNavItem[] = [
    {
      id: 'sources',
      label: 'Agent Sources',
      tooltip: 'Connected agent harnesses, plugins, and workspace intelligence',
      shortcut: 'G C',
      icon: <Cpu size={16} aria-hidden="true" />,
    },
    {
      id: 'intel',
      label: 'Context Graph',
      tooltip: 'Unified code & context intelligence graph',
      shortcut: 'G N',
      icon: <Network size={16} aria-hidden="true" />,
    },
    {
      id: 'settings',
      label: 'Settings',
      tooltip: 'Theme, polling, storage status, and preferences',
      shortcut: 'G ,',
      icon: <Settings size={16} aria-hidden="true" />,
    },
  ];

  const handleNav = (id: MainView) => {
    onNavigate(id);
    onCloseMobile();
  };

  const renderGroup = (title: string, items: SidebarNavItem[]) => (
    <div className="sb-group">
      {!collapsed && <div className="sb-group-label">{title}</div>}
      <div className="sb-nav-list" role="list">
        {items.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              onClick={() => handleNav(item.id)}
              className={`sb-nav-item ${isActive ? 'active' : ''}`}
              title={collapsed ? `${item.label} — ${item.tooltip}` : item.tooltip}
              aria-current={isActive ? 'page' : undefined}
              aria-label={item.label}
            >
              <span className="sb-nav-icon">{item.icon}</span>
              {!collapsed && <span className="sb-nav-label">{item.label}</span>}
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={`sb-badge sb-badge-${item.badgeTone || 'neutral'} ${collapsed ? 'sb-badge-dot' : ''}`}
                  aria-label={`${item.badge} alerts`}
                >
                  {collapsed ? '' : item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  const runtimeOk = !connectionError;
  const daemonActive = Boolean(meta?.daemon_running);

  return (
    <>
      {mobileOpen && (
        <div
          className="sb-mobile-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`app-sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
        aria-label="Primary navigation"
      >
        {/* Brand Row */}
        <div className="sb-header">
          <button
            type="button"
            className="sb-brand-btn"
            onClick={() => handleNav('overview')}
            title="Chakshu — Local-First AI Agent Observability"
          >
            <span className="sb-brand-icon">
              <ChakshuIcon size={20} />
            </span>
            {!collapsed && (
              <span className="sb-brand-text">
                <span className="sb-brand-name">CHAKSHU</span>
                <span className="sb-brand-tag">LOCAL</span>
              </span>
            )}
          </button>

          <button
            type="button"
            className="sb-collapse-btn sb-desktop-only"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar ([)' : 'Collapse sidebar ([)'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>

          <button
            type="button"
            className="sb-collapse-btn sb-mobile-only"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={16} />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="sb-nav-scroll" aria-label="Workspace navigation">
          {renderGroup('WORKSPACE', workspaceItems)}
          {renderGroup('CONFIGURATION', configItems)}
        </nav>

        {/* Footer: Local Runtime & SQLite Status */}
        <div className="sb-footer">
          <button
            type="button"
            className="sb-shortcuts-btn"
            onClick={() => {
              onOpenShortcuts();
              onCloseMobile();
            }}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            <Keyboard size={14} aria-hidden="true" />
            {!collapsed && (
              <>
                <span>Shortcuts</span>
                <kbd className="sb-kbd">?</kbd>
              </>
            )}
          </button>

          <div
            className={`sb-status-card ${runtimeOk ? 'ok' : 'error'}`}
            title={
              runtimeOk
                ? `Local SQLite connected • ${meta?.total_events ?? 0} events • Daemon ${daemonActive ? 'running' : 'standby'}`
                : 'Local API server unreachable'
            }
          >
            <div className="sb-status-row">
              <span
                className={`status-dot ${connectionError ? 'dot-error' : isLive ? 'dot-live' : 'dot-paused'}`}
                aria-hidden="true"
              />
              {!collapsed && (
                <span className="sb-status-title">
                  {connectionError ? 'Runtime Offline' : daemonActive ? 'Daemon Active' : 'Local Connected'}
                </span>
              )}
              {!collapsed && daemonActive && !connectionError && (
                <Radio size={11} className="pulse-icon text-success" aria-hidden="true" />
              )}
            </div>
            {!collapsed && (
              <div className="sb-status-meta">
                <Database size={11} aria-hidden="true" />
                <span>
                  SQLite • {(meta?.total_events ?? 0).toLocaleString()} events
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};
