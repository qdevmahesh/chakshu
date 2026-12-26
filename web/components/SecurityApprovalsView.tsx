'use client';

import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import {
  UICall,
  Summary,
  SessionSummary,
  Incident,
  ApprovalEvent,
} from '../lib/types';
import {
  fetchIncidents,
  resolveIncident,
  fetchApprovals,
} from '../lib/api';
import { SecuritySubTab } from '../lib/router';
import { formatRelativeTime, formatDateTime } from '../lib/format';
import {
  ShieldAlert,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ExternalLink,
  ShieldCheck,
  Terminal,
  Clock,
} from 'lucide-react';
import { SkeletonCardGrid, SkeletonTable } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';
import { useToast } from './ui/Toast';

const AuditView = dynamic(
  () => import('./AuditView').then((m) => m.AuditView),
  { ssr: false, loading: () => <SkeletonTable rows={5} cols={4} /> }
);

const ApprovalsAnalyticsView = dynamic(
  () => import('./ApprovalsAnalyticsView').then((m) => m.ApprovalsAnalyticsView),
  { ssr: false, loading: () => <SkeletonCardGrid count={4} /> }
);

interface SecurityApprovalsViewProps {
  subTab: SecuritySubTab;
  onSubTabChange: (tab: SecuritySubTab) => void;
  auditCalls: UICall[];
  stats: Summary | null;
  sessions: SessionSummary[];
  refreshTick: number;
  onSelectCall: (call: UICall) => void;
  onNavigateToSession: (sessionId: string) => void;
  onRefresh: () => void;
}

interface ReviewDecision {
  status: 'approved' | 'rejected';
  note: string;
  at: string;
}

const REVIEW_STORAGE_KEY = 'chakshu-approval-reviews-v1';

function getRecommendedAction(category: string, severity: string): string {
  const c = (category || '').toLowerCase();
  if (c.includes('secret') || c.includes('cred')) {
    return 'Inspect the session trace, rotate any exposed credentials, and add secret-redaction rules.';
  }
  if (c.includes('destruct') || c.includes('rm') || c.includes('delete')) {
    return 'Verify affected files in the Session Rollback tab and restore snapshots if needed.';
  }
  if (c.includes('loop') || c.includes('burn') || c.includes('runaway')) {
    return 'Review running agent processes in the Audit tab and terminate runaway loops.';
  }
  if (severity === 'CRITICAL' || severity === 'HIGH') {
    return 'Inspect the full tool invocation and confirm whether the agent had authorization.';
  }
  return 'Review the event context and mark resolved once verified.';
}

export const SecurityApprovalsView: React.FC<SecurityApprovalsViewProps> = ({
  subTab,
  onSubTabChange,
  auditCalls,
  stats,
  sessions,
  refreshTick,
  onSelectCall,
  onNavigateToSession,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [approvals, setApprovals] = useState<ApprovalEvent[]>([]);
  const [approvalsTotal, setApprovalsTotal] = useState<number>(0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Record<string, ReviewDecision>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(REVIEW_STORAGE_KEY);
      if (raw) setReviews(JSON.parse(raw));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchIncidents().catch(() => []),
      fetchApprovals({ limit: 20, order: 'desc' }).catch(() => ({ items: [], total: 0 })),
    ]).then(([inc, app]) => {
      if (cancelled) return;
      setIncidents(inc || []);
      setApprovals(app.items || []);
      setApprovalsTotal(app.total ?? (app.items || []).length);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const openIncidents = useMemo(
    () => incidents.filter((i) => i.status !== 'RESOLVED' && i.status !== 'MITIGATED'),
    [incidents]
  );
  const resolvedCount = incidents.length - openIncidents.length;

  const handleResolveIncident = async (inc: Incident) => {
    setBusyId(inc.id);
    try {
      const note = (notes[inc.id] || '').trim() || 'Reviewed and resolved via Chakshu UI';
      await resolveIncident(inc.id, note);
      setIncidents((prev) =>
        prev.map((x) => (x.id === inc.id ? { ...x, status: 'RESOLVED' } : x))
      );
      showToast('Incident marked as resolved', 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to resolve incident', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordApprovalReview = (ap: ApprovalEvent, decision: 'approved' | 'rejected') => {
    const entry: ReviewDecision = {
      status: decision,
      note: (notes[ap.id] || '').trim(),
      at: new Date().toISOString(),
    };
    setReviews((prev) => {
      const next = { ...prev, [ap.id]: entry };
      try {
        localStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    showToast(
      decision === 'approved' ? 'Approval review recorded as Approved' : 'Approval review recorded as Rejected',
      decision === 'approved' ? 'success' : 'info'
    );
  };

  const activeTopTab =
    subTab === 'approvals'
      ? 'approvals'
      : subTab === 'overview'
      ? 'overview'
      : 'audit';

  return (
    <div className="sec-page">
      <div className="ov-header">
        <div>
          <h1 className="ov-title">Security & Human Approvals</h1>
          <p className="ov-subtitle">
            Investigate risky agent actions, triage security incidents, and review human-in-the-loop approval decisions.
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="ds-subtabs" role="tablist" aria-label="Security and approval views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTopTab === 'overview'}
          className={`ds-subtab ${activeTopTab === 'overview' ? 'active' : ''}`}
          onClick={() => onSubTabChange('overview')}
        >
          <ShieldAlert size={14} /> Triage & Action Cards ({openIncidents.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTopTab === 'approvals'}
          className={`ds-subtab ${activeTopTab === 'approvals' ? 'active' : ''}`}
          onClick={() => onSubTabChange('approvals')}
        >
          <UserCheck size={14} /> Human Approvals Analytics ({approvalsTotal.toLocaleString()})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTopTab === 'audit'}
          className={`ds-subtab ${activeTopTab === 'audit' ? 'active' : ''}`}
          onClick={() => onSubTabChange('threats')}
        >
          <ShieldCheck size={14} /> Full Security Audit ({auditCalls.length})
        </button>
      </div>

      {activeTopTab === 'overview' && (
        <>
          {/* Summary Strip (only on Triage tab; Approvals & Audit have dedicated KPI dashboards) */}
          <div className="sec-kpi-strip">
            <div className="sec-kpi-card danger">
              <span className="sec-kpi-label">Critical Risks</span>
              <span className="sec-kpi-val">{stats?.CriticalRisks ?? 0}</span>
            </div>
            <div className="sec-kpi-card warn">
              <span className="sec-kpi-label">High Risk</span>
              <span className="sec-kpi-val">{stats?.HighRisks ?? 0}</span>
            </div>
            <div className="sec-kpi-card info">
              <span className="sec-kpi-label">Medium Risk</span>
              <span className="sec-kpi-val">{stats?.MediumRisks ?? 0}</span>
            </div>
            <div className="sec-kpi-card success">
              <span className="sec-kpi-label">Resolved Incidents</span>
              <span className="sec-kpi-val">{resolvedCount}</span>
            </div>
            <div className="sec-kpi-card neutral">
              <span className="sec-kpi-label">Total Approvals</span>
              <span className="sec-kpi-val">{approvalsTotal.toLocaleString()}</span>
            </div>
          </div>

          <div className="sec-triage-grid">
          {/* Open Incidents */}
          <section className="ds-card">
            <div className="ds-card-header">
              <div>
                <h2 className="ds-card-title">Active Security Incidents</h2>
                <p className="ds-card-desc">Plain-language alerts with recommended next actions.</p>
              </div>
              <span className="status-pill status-pill-danger">{openIncidents.length} open</span>
            </div>

            {openIncidents.length === 0 ? (
              <EmptyState
                compact
                icon={<CheckCircle2 size={20} className="text-success" />}
                title="No active security incidents"
                description="Your local agents have no unresolved security incidents."
              />
            ) : (
              <div className="sec-card-stack">
                {openIncidents.map((inc) => (
                  <div key={inc.id} className={`sec-action-card sev-${(inc.severity || 'medium').toLowerCase()}`}>
                    <div className="sec-action-top">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className={`status-pill ${inc.severity === 'CRITICAL' || inc.severity === 'HIGH' ? 'status-pill-danger' : 'status-pill-warn'}`}>
                          <AlertTriangle size={11} /> {inc.severity}
                        </span>
                        <strong style={{ fontSize: 13.5 }}>{inc.title || inc.threat_category}</strong>
                      </div>
                      <span className="text-xs text-muted" title={formatDateTime(inc.created_at)}>
                        {formatRelativeTime(inc.created_at)}
                      </span>
                    </div>

                    <p className="sec-action-desc">{inc.summary}</p>

                    <div className="sec-action-meta">
                      {inc.agent && <span>Agent: <b>{inc.agent}</b></span>}
                      {inc.tool && <span>Tool: <code>{inc.tool}</code></span>}
                      {inc.session_id && (
                        <button
                          type="button"
                          className="btn-ghost-sm"
                          onClick={() => onNavigateToSession(inc.session_id)}
                        >
                          Session {inc.session_id.slice(0, 8)} <ExternalLink size={11} />
                        </button>
                      )}
                    </div>

                    <div className="sec-rec-box">
                      <strong>Recommended next action:</strong> {getRecommendedAction(inc.threat_category, inc.severity)}
                    </div>

                    <div className="sec-action-controls">
                      <input
                        type="text"
                        placeholder="Optional resolution note…"
                        value={notes[inc.id] || ''}
                        onChange={(e) => setNotes((p) => ({ ...p, [inc.id]: e.target.value }))}
                        className="sec-note-input"
                        aria-label="Resolution note"
                      />
                      <button
                        type="button"
                        className="btn-approve-action"
                        disabled={busyId === inc.id}
                        onClick={() => handleResolveIncident(inc)}
                      >
                        <CheckCircle2 size={13} />
                        <span>{busyId === inc.id ? 'Resolving…' : 'Mark Resolved'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Human Approval Cards */}
          <section className="ds-card">
            <div className="ds-card-header">
              <div>
                <h2 className="ds-card-title">Human Approval Review Cards</h2>
                <p className="ds-card-desc">
                  Inspect agent approval requests and record your audit sign-off.
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => onSubTabChange('approvals')}
              >
                Full analytics →
              </button>
            </div>

            {approvals.length === 0 ? (
              <EmptyState
                compact
                icon={<UserCheck size={20} />}
                title="No approval events recorded"
                description="When agents request human confirmation for sensitive tools, approval cards will appear here."
              />
            ) : (
              <div className="sec-card-stack">
                {approvals.slice(0, 6).map((ap) => {
                  const review = reviews[ap.id];
                  const risk = (ap.risk_level || 'low').toLowerCase();
                  return (
                    <div key={ap.id} className="sec-action-card">
                      <div className="sec-action-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className={`status-pill ${risk === 'critical' || risk === 'high' ? 'status-pill-danger' : risk === 'medium' ? 'status-pill-warn' : 'status-pill-info'}`}>
                            {ap.risk_level || 'LOW'} RISK
                          </span>
                          <code className="inv-tool-name">{ap.tool_name || ap.action_category || 'Tool Action'}</code>
                        </div>
                        <span className="text-xs text-muted">
                          <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                          {formatRelativeTime(ap.requested_at || ap.decided_at)}
                        </span>
                      </div>

                      <div className="sec-action-meta">
                        <span>Agent: <b>{ap.agent_name || 'unknown'}</b></span>
                        <span>Harness status: <b>{ap.decision || ap.lifecycle_status || 'observed'}</b></span>
                        {ap.session_id && (
                          <button
                            type="button"
                            className="btn-ghost-sm"
                            onClick={() => onNavigateToSession(ap.session_id)}
                          >
                            Inspect Session <ExternalLink size={11} />
                          </button>
                        )}
                      </div>

                      {(ap.requested_action || ap.redacted_arguments || ap.target_resource) && (
                        <pre className="inv-code-pre" style={{ maxHeight: 90, margin: '6px 0' }}>
                          <Terminal size={11} style={{ marginRight: 5 }} />
                          {ap.requested_action || ap.redacted_arguments || ap.target_resource}
                        </pre>
                      )}

                      {ap.risk_reasons && ap.risk_reasons.length > 0 && (
                        <div className="sec-rec-box">
                          <strong>Why flagged:</strong> {ap.risk_reasons.join('; ')}
                        </div>
                      )}

                      {review ? (
                        <div className={`sec-review-done ${review.status}`}>
                          {review.status === 'approved' ? (
                            <CheckCircle2 size={14} className="text-success" />
                          ) : (
                            <XCircle size={14} className="text-danger" />
                          )}
                          <span>
                            Audit review: <b>{review.status === 'approved' ? 'Approved' : 'Rejected'}</b>
                            {review.note ? ` — "${review.note}"` : ''}
                          </span>
                        </div>
                      ) : (
                        <div className="sec-action-controls">
                          <input
                            type="text"
                            placeholder="Optional review reason or comment…"
                            value={notes[ap.id] || ''}
                            onChange={(e) => setNotes((p) => ({ ...p, [ap.id]: e.target.value }))}
                            className="sec-note-input"
                            aria-label="Approval review comment"
                          />
                          <button
                            type="button"
                            className="btn-approve-action"
                            onClick={() => handleRecordApprovalReview(ap, 'approved')}
                          >
                            <CheckCircle2 size={13} /> Approve
                          </button>
                          <button
                            type="button"
                            className="btn-reject-action"
                            onClick={() => handleRecordApprovalReview(ap, 'rejected')}
                          >
                            <XCircle size={13} /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
        </>
      )}

      {activeTopTab === 'approvals' && (
        <ApprovalsAnalyticsView
          sessions={sessions}
          refreshTick={refreshTick}
          onNavigateToSession={onNavigateToSession}
        />
      )}

      {activeTopTab === 'audit' && (
        <AuditView
          auditCalls={auditCalls}
          stats={stats}
          refreshTick={refreshTick}
          onSelectCall={onSelectCall}
          onNavigateToSession={onNavigateToSession}
        />
      )}
    </div>
  );
};
