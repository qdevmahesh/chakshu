'use client';

import React, { useState } from 'react';
import { UIMeta } from '../lib/types';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import {
  Sun,
  Moon,
  Radio,
  Database,
  RefreshCw,
  Trash2,
  Keyboard,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useToast } from './ui/Toast';
import { ConfirmDialog } from './ui/ConfirmDialog';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  isLive: boolean;
  onToggleLive: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  meta: UIMeta | null;
  connectionError: boolean;
  onOpenShortcuts: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onToggleTheme,
  isLive,
  onToggleLive,
  onRefresh,
  isRefreshing,
  meta,
  connectionError,
  onOpenShortcuts,
}) => {
  const { showToast } = useToast();
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const handleResetLocalPrefs = () => {
    try {
      localStorage.removeItem('chakshu-sessions-filters-v1');
      localStorage.removeItem('chakshu-import-history-v1');
      localStorage.removeItem('chakshu-sidebar-collapsed');
      showToast('Saved UI filters and local preferences cleared', 'success');
    } catch {
      showToast('Failed to clear local preferences', 'error');
    }
    setConfirmClearOpen(false);
  };

  return (
    <div className="set-page">
      <div className="ov-header">
        <div>
          <h1 className="ov-title">Settings</h1>
          <p className="ov-subtitle">
            Manage dashboard appearance, live telemetry streaming, and local runtime diagnostics.
          </p>
        </div>
      </div>

      <div className="set-grid">
        {/* Appearance */}
        <section className="ds-card">
          <h2 className="ds-card-title">Appearance</h2>
          <p className="ds-card-desc">Choose a high-contrast developer theme for your workspace.</p>
          <div className="set-row">
            <div>
              <div className="set-row-title">Color Theme</div>
              <div className="text-xs text-muted">Currently using {theme === 'dark' ? 'Dark' : 'Light'} mode</div>
            </div>
            <button type="button" className="btn-secondary" onClick={onToggleTheme}>
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
          <div className="set-row">
            <div>
              <div className="set-row-title">Keyboard Shortcuts</div>
              <div className="text-xs text-muted">Navigate views, search, and step through traces without a mouse</div>
            </div>
            <button type="button" className="btn-secondary" onClick={onOpenShortcuts}>
              <Keyboard size={14} /> View Shortcuts
            </button>
          </div>
        </section>

        {/* Live Telemetry */}
        <section className="ds-card">
          <h2 className="ds-card-title">Live Telemetry & Sync</h2>
          <p className="ds-card-desc">Control real-time SSE updates and manual disk re-scanning.</p>
          <div className="set-row">
            <div>
              <div className="set-row-title">Live Stream Updates</div>
              <div className="text-xs text-muted">
                {isLive ? 'Automatically refreshes via SSE and 5s polling when tab is active.' : 'Live updates are paused.'}
              </div>
            </div>
            <button
              type="button"
              className={`btn-toggle-live ${isLive ? 'live-active' : ''}`}
              onClick={onToggleLive}
            >
              <span className={`status-dot ${isLive ? 'dot-live' : 'dot-paused'}`} />
              <span>{isLive ? 'Live On' : 'Paused'}</span>
            </button>
          </div>
          <div className="set-row">
            <div>
              <div className="set-row-title">Force Telemetry Rescan</div>
              <div className="text-xs text-muted">Re-scan local harness log directories into SQLite immediately</div>
            </div>
            <button type="button" className="btn-secondary" onClick={onRefresh} disabled={isRefreshing}>
              <RefreshCw size={13} className={isRefreshing ? 'spin-icon' : ''} />
              <span>{isRefreshing ? 'Syncing…' : 'Rescan Now'}</span>
            </button>
          </div>
        </section>

        {/* Local Runtime & Storage */}
        <section className="ds-card">
          <h2 className="ds-card-title">Local Runtime & Storage</h2>
          <p className="ds-card-desc">Zero-proxy, single-binary local SQLite observability status.</p>
          <dl className="inv-kv-list" style={{ marginTop: 12 }}>
            <div className="inv-kv-row">
              <dt>API Connection</dt>
              <dd>
                {connectionError ? (
                  <span className="status-pill status-pill-danger">
                    <AlertTriangle size={11} /> Offline
                  </span>
                ) : (
                  <span className="status-pill status-pill-success">
                    <CheckCircle2 size={11} /> Connected
                  </span>
                )}
              </dd>
            </div>
            <div className="inv-kv-row">
              <dt>Background Daemon</dt>
              <dd>
                {meta?.daemon_running ? (
                  <span className="status-pill status-pill-success">
                    <Radio size={11} /> Running
                  </span>
                ) : (
                  <span className="status-pill status-pill-neutral">Standby</span>
                )}
              </dd>
            </div>
            <div className="inv-kv-row">
              <dt>Indexed Events</dt>
              <dd className="mono-cell">
                <Database size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                {(meta?.total_events ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="inv-kv-row">
              <dt>Last Event Recorded</dt>
              <dd>{meta?.last_event ? `${formatDateTime(meta.last_event)} (${formatRelativeTime(meta.last_event)})` : '—'}</dd>
            </div>
            <div className="inv-kv-row">
              <dt>Privacy Mode</dt>
              <dd>
                <span className="status-pill status-pill-info">
                  <ShieldCheck size={11} /> Local-first · No external telemetry
                </span>
              </dd>
            </div>
          </dl>
        </section>

        {/* Local Browser Preferences */}
        <section className="ds-card">
          <h2 className="ds-card-title">Browser Preferences</h2>
          <p className="ds-card-desc">Reset saved table filters, sidebar state, and local import history.</p>
          <div className="set-row">
            <div>
              <div className="set-row-title">Reset Saved UI State</div>
              <div className="text-xs text-muted">Does not delete any SQLite sessions or telemetry data.</div>
            </div>
            <button
              type="button"
              className="btn-danger-outline"
              onClick={() => setConfirmClearOpen(true)}
            >
              <Trash2 size={13} /> Reset Preferences
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Reset browser UI preferences?"
        description="This will clear your saved session table filters, sidebar collapse preference, and browser import history. Your SQLite telemetry database will not be affected."
        confirmLabel="Reset Preferences"
        tone="danger"
        onConfirm={handleResetLocalPrefs}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};
