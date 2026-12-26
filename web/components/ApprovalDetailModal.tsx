'use client';

import React, { useEffect, useState } from 'react';
import { ApprovalDetailResponse, ApprovalEvent } from '../lib/types';
import { fetchApprovalDetail } from '../lib/api';
import { formatDateTime, formatDuration, collapseHome } from '../lib/format';
import {
  X,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Clock,
  HelpCircle,
  Terminal,
  GitBranch,
  AlertTriangle,
  KeyRound,
  Copy,
  Check,
  ExternalLink,
  Activity,
  FileText,
  Lock,
} from 'lucide-react';

interface ApprovalDetailModalProps {
  approval: ApprovalEvent | null;
  onClose: () => void;
  onNavigateToSession?: (sessionId: string) => void;
}

export function getRiskBadgeClass(risk: string): string {
  switch ((risk || '').toUpperCase()) {
    case 'CRITICAL':
      return 'appr-badge-risk-critical';
    case 'HIGH':
      return 'appr-badge-risk-high';
    case 'MEDIUM':
      return 'appr-badge-risk-medium';
    case 'LOW':
      return 'appr-badge-risk-low';
    default:
      return 'appr-badge-risk-info';
  }
}

export function getDecisionBadgeClass(decision: string, status?: string): string {
  const val = (decision || status || '').toUpperCase();
  if (val === 'APPROVED' || val === 'APPROVED_ALWAYS') return 'appr-badge-approved';
  if (val === 'REJECTED') return 'appr-badge-rejected';
  if (val === 'PENDING' || val === 'REQUESTED') return 'appr-badge-pending';
  if (val === 'CANCELLED' || val === 'TIMED_OUT' || val === 'EXPIRED') return 'appr-badge-cancelled';
  return 'appr-badge-unknown';
}

export function formatCategoryLabel(cat: string): string {
  switch ((cat || '').toUpperCase()) {
    case 'TERMINAL_SHELL':
      return 'Terminal & Shell';
    case 'FILESYSTEM':
      return 'Filesystem';
    case 'GIT':
      return 'Git Operations';
    case 'MCP_TOOL':
      return 'MCP & Tools';
    case 'NETWORK':
      return 'Network Access';
    case 'INFRASTRUCTURE_DB':
      return 'Infra & Database';
    case 'AGENT_PERMISSIONS':
      return 'Agent Permissions';
    default:
      return cat || 'Unknown';
  }
}

export function formatExecutionStatus(st: string): { label: string; cls: string } {
  switch ((st || '').toUpperCase()) {
    case 'EXECUTED_SUCCESS':
      return { label: 'Executed (OK)', cls: 'appr-exec-ok' };
    case 'EXECUTED_FAILED':
      return { label: 'Executed (Failed)', cls: 'appr-exec-fail' };
    case 'SKIPPED':
      return { label: 'Skipped', cls: 'appr-exec-skipped' };
    case 'NOT_EXECUTED':
      return { label: 'Not Executed', cls: 'appr-exec-skipped' };
    case 'PENDING':
      return { label: 'Pending', cls: 'appr-exec-pending' };
    default:
      return { label: 'Unknown', cls: 'appr-exec-unknown' };
  }
}

export const ApprovalDetailModal: React.FC<ApprovalDetailModalProps> = ({
  approval,
  onClose,
  onNavigateToSession,
}) => {
  const [detail, setDetail] = useState<ApprovalDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!approval) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchApprovalDetail(approval.id)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [approval]);

  useEffect(() => {
    if (!approval) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [approval, onClose]);

  if (!approval) return null;

  const ev = detail?.approval || approval;
  const execInfo = formatExecutionStatus(ev.execution_status);

  const handleCopy = (val: string, key: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content appr-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Approval event details"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="appr-modal-title-group">
            <div className="appr-modal-badges">
              <span className={`appr-pill ${getRiskBadgeClass(ev.risk_level)}`}>
                <ShieldAlert size={11} /> {ev.risk_level} RISK
              </span>
              <span className={`appr-pill ${getDecisionBadgeClass(ev.decision, ev.lifecycle_status)}`}>
                {ev.lifecycle_status === 'APPROVED' ? (
                  <CheckCircle2 size={11} />
                ) : ev.lifecycle_status === 'REJECTED' ? (
                  <XCircle size={11} />
                ) : ev.lifecycle_status === 'REQUESTED' ? (
                  <Clock size={11} />
                ) : (
                  <HelpCircle size={11} />
                )}
                {ev.decision || ev.lifecycle_status}
              </span>
              <span className={`appr-pill ${ev.evidence_type === 'INFERRED' ? 'appr-badge-inferred' : 'appr-badge-confirmed'}`}>
                {ev.evidence_type === 'INFERRED' ? 'Inferred Evidence' : 'Confirmed Evidence'}
              </span>
              <span className={`appr-pill ${execInfo.cls}`}>{execInfo.label}</span>
            </div>
            <h3>Approval Interaction Detail</h3>
            <div className="appr-modal-sub">
              <span>Agent: <b>{ev.agent_name}</b></span>
              {ev.model_name && <span>Model: <b>{ev.model_name}</b></span>}
              <span>Tool: <code>{ev.tool_name || 'unknown'}</code></span>
              <span>Category: <b>{formatCategoryLabel(ev.action_category)}</b></span>
            </div>
          </div>
          <div className="appr-modal-header-actions">
            {onNavigateToSession && ev.session_id && (
              <button
                className="btn-secondary"
                onClick={() => {
                  onNavigateToSession(ev.session_id);
                  onClose();
                }}
              >
                <ExternalLink size={12} /> Open Session
              </button>
            )}
            <button className="btn-icon" onClick={onClose} aria-label="Close modal">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body appr-modal-body">
          {/* 1. Requested Action */}
          <div className="appr-detail-section">
            <div className="appr-section-header">
              <span><Terminal size={13} /> Requested Action</span>
              <button
                className="btn-copy-id"
                onClick={() => handleCopy(ev.requested_action || '', 'action')}
              >
                {copiedKey === 'action' ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                <span>{copiedKey === 'action' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="appr-code-block">{ev.requested_action || '(no action description available)'}</pre>
          </div>

          {/* 2. Metadata Grid */}
          <div className="appr-meta-grid">
            <div className="appr-meta-cell">
              <span className="appr-meta-label">Approval Reason</span>
              <span className="appr-meta-val">{ev.approval_reason || 'Not provided by agent'}</span>
            </div>
            <div className="appr-meta-cell">
              <span className="appr-meta-label">Permission Mode</span>
              <span className="appr-meta-val"><code>{ev.permission_mode || 'default / unavailable'}</code></span>
            </div>
            <div className="appr-meta-cell">
              <span className="appr-meta-label">Decision Source</span>
              <span className="appr-meta-val"><code>{ev.decision_source || 'UNAVAILABLE'}</code></span>
            </div>
            <div className="appr-meta-cell">
              <span className="appr-meta-label">Approval Latency</span>
              <span className="appr-meta-val">{ev.latency_ms ? formatDuration(ev.latency_ms) : 'Unavailable'}</span>
            </div>
            <div className="appr-meta-cell">
              <span className="appr-meta-label">Requested At</span>
              <span className="appr-meta-val">{ev.requested_at ? formatDateTime(ev.requested_at) : '-'}</span>
            </div>
            <div className="appr-meta-cell">
              <span className="appr-meta-label">Decided At</span>
              <span className="appr-meta-val">{ev.decided_at ? formatDateTime(ev.decided_at) : 'Unresolved / Unavailable'}</span>
            </div>
            <div className="appr-meta-cell">
              <span className="appr-meta-label">Executed At</span>
              <span className="appr-meta-val">{ev.executed_at ? formatDateTime(ev.executed_at) : 'Not observed'}</span>
            </div>
            <div className="appr-meta-cell">
              <span className="appr-meta-label">Working Directory / Target</span>
              <span className="appr-meta-val" title={ev.target_resource || ev.cwd}>
                {collapseHome(ev.target_resource || ev.cwd || '-')}
              </span>
            </div>
          </div>

          {/* 3. Independent Risk Assessment */}
          {ev.risk_reasons && ev.risk_reasons.length > 0 && (
            <div className="appr-detail-section">
              <div className="appr-section-header">
                <span><AlertTriangle size={13} /> Risk Classification Factors (Independent of Human Decision)</span>
              </div>
              <div className="appr-reasons-list">
                {ev.risk_reasons.map((r, i) => (
                  <div key={i} className="appr-reason-item">
                    <span className={`appr-pill ${getRiskBadgeClass(ev.risk_level)}`}>{ev.risk_level}</span>
                    <span>{r}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. Redacted Arguments */}
          {ev.redacted_arguments && (
            <div className="appr-detail-section">
              <div className="appr-section-header">
                <span><Lock size={13} /> Tool Arguments (Secrets Redacted)</span>
                <button
                  className="btn-copy-id"
                  onClick={() => handleCopy(ev.redacted_arguments || '', 'args')}
                >
                  {copiedKey === 'args' ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                  <span>{copiedKey === 'args' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="appr-code-block">{ev.redacted_arguments}</pre>
            </div>
          )}

          {/* 5. Lifecycle Timeline */}
          <div className="appr-detail-section">
            <div className="appr-section-header">
              <span><Activity size={13} /> Approval Lifecycle Timeline</span>
            </div>
            {ev.transitions && ev.transitions.length > 0 ? (
              <div className="appr-lifecycle-steps">
                {ev.transitions.map((tr, idx) => (
                  <div key={idx} className="appr-lifecycle-step">
                    <div className="appr-lifecycle-dot" />
                    <div className="appr-lifecycle-content">
                      <div className="appr-lifecycle-top">
                        <strong>
                          {tr.from_status ? `${tr.from_status} → ${tr.to_status}` : tr.to_status}
                        </strong>
                        <span className="text-muted text-xs">{tr.timestamp ? formatDateTime(tr.timestamp) : ''}</span>
                      </div>
                      <div className="appr-lifecycle-sub">
                        {tr.source && <code>{tr.source}</code>}
                        {tr.note && <span>{tr.note}</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-muted text-xs">No intermediate lifecycle transitions recorded.</div>
            )}
          </div>

          {/* 6. Correlated Tool Execution & Security Findings */}
          {loading ? (
            <div className="text-muted text-xs">Loading correlated tool call and security findings...</div>
          ) : (
            <>
              {detail?.related_tool_call && (
                <div className="appr-detail-section">
                  <div className="appr-section-header">
                    <span><GitBranch size={13} /> Related Tool Call ({detail.related_tool_call.id})</span>
                    <span className={`badge ${detail.related_tool_call.status === 'fail' ? 'badge-fail' : 'badge-ok'}`}>
                      {detail.related_tool_call.status} • {formatDuration(detail.related_tool_call.duration_ms)}
                    </span>
                  </div>
                  <pre className="appr-code-block">{detail.related_tool_call.unwrapped_payload || detail.related_tool_call.input}</pre>
                  {detail.related_tool_call.output && (
                    <pre className="appr-code-block appr-code-output">{detail.related_tool_call.output}</pre>
                  )}
                </div>
              )}

              {detail && detail.related_security_findings && detail.related_security_findings.length > 0 && (
                <div className="appr-detail-section">
                  <div className="appr-section-header">
                    <span><ShieldAlert size={13} className="text-danger" /> Related Security Audit Findings ({detail.related_security_findings.length})</span>
                  </div>
                  <div className="appr-reasons-list">
                    {detail.related_security_findings.map((f, i) => (
                      <div key={i} className="appr-reason-item">
                        <span className={`appr-pill ${getRiskBadgeClass(f.level)}`}>{f.level.toUpperCase()}</span>
                        <span><b>[{f.category}]</b> {f.description}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detail && detail.related_credentials && detail.related_credentials.length > 0 && (
                <div className="appr-detail-section">
                  <div className="appr-section-header">
                    <span><KeyRound size={13} className="text-warning" /> Redacted Credentials Referenced ({detail.related_credentials.length})</span>
                  </div>
                  <div className="appr-reasons-list">
                    {detail.related_credentials.map((c, i) => (
                      <div key={i} className="appr-reason-item">
                        <span className="secret-var-pill">{c.variable}</span>
                        <code>{c.redacted_value}</code>
                        <span className="text-muted text-xs">{c.access_type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* 7. Raw Redacted Evidence */}
          <div className="appr-detail-section">
            <div className="appr-section-header">
              <span><FileText size={13} /> Decision & Provenance Evidence</span>
              <span className="text-muted text-xs">Source: <code>{ev.evidence_source || 'transcript'}</code></span>
            </div>
            {ev.raw_evidence ? (
              <pre className="appr-code-block appr-code-evidence">{ev.raw_evidence}</pre>
            ) : (
              <div className="text-muted text-xs">Raw transcript evidence unavailable.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
