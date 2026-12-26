'use client';

import React, { useEffect, useState } from 'react';
import { UICall } from '../lib/types';
import {
  formatDuration,
  formatTokens,
  formatDateTime,
  formatModelName,
  collapseHome,
  getAgentColor,
} from '../lib/format';
import {
  X,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Terminal,
  Cpu,
} from 'lucide-react';

interface CallModalProps {
  call: UICall | null;
  onClose: () => void;
  onNavigateToSession: (sessionId: string) => void;
}

export const CallModal: React.FC<CallModalProps> = ({
  call,
  onClose,
  onNavigateToSession,
}) => {
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [activeTab, setActiveTab] = useState<'payload' | 'output' | 'raw'>('payload');

  useEffect(() => {
    setActiveTab('payload');
  }, [call?.id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!call) return null;

  const agentStyle = getAgentColor(call.agent);
  const status = (call.status || '').toLowerCase();
  const isOk = status === 'success' || status === 'ok';
  const isFail = status === 'failed' || status === 'fail';
  const isStale = status === 'stale';
  const hasRisk = call.risks && call.risks.length > 0;

  const copyText = (text: string, type: 'payload' | 'output') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    if (type === 'payload') {
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1500);
    } else {
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 1500);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-label={`Inspect ${call.tool} call`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="modal-header">
          <div className="modal-title-group">
            <span className={`badge badge-agent ${agentStyle.text}`}>{call.agent}</span>
            <span className="modal-tool-name">{call.tool}</span>

            {isOk && (
              <span className="badge badge-ok">
                <CheckCircle2 size={11} /> {formatDuration(call.duration_ms)}
              </span>
            )}
            {isFail && (
              <span className="badge badge-fail">
                <XCircle size={11} /> Exit {call.exit_code ?? 'fail'} ({formatDuration(call.duration_ms)})
              </span>
            )}
            {!isOk && !isFail && (
              <span className="badge badge-pending">
                <Clock size={11} /> {isStale ? 'stale' : 'in flight'}
              </span>
            )}
          </div>

          <div className="modal-header-actions">
            <button
              onClick={() => {
                onClose();
                onNavigateToSession(call.session_id);
              }}
              className="btn-jump-session"
              title="Open full session trace"
            >
              <ExternalLink size={12} />
              <span>Jump to Session</span>
            </button>
            <button onClick={onClose} className="btn-close-modal" aria-label="Close modal">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Security Warning */}
        {hasRisk && (
          <div className="modal-risk-banner">
            <div className="risk-title">
              <AlertTriangle size={15} /> SECURITY WARNING
            </div>
            <div className="risk-body">
              {call.risks?.map((r, i) => (
                <div key={i} className="risk-line">
                  • {r}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Metadata info grid */}
        <div className="modal-meta-grid">
          <div className="meta-item">
            <span className="meta-label">Time:</span>
            <span className="meta-value">{formatDateTime(call.timestamp)}</span>
          </div>
          <div className="meta-item">
            <span className="meta-label">Session:</span>
            <span className="meta-value font-mono">{call.short_session_id}</span>
          </div>
          {call.model && (
            <div className="meta-item">
              <span className="meta-label">Model:</span>
              <span className="meta-value font-mono">
                {call.model} <span className="text-muted text-xs">({formatModelName(call.model)})</span>
              </span>
            </div>
          )}
          {call.cwd && (
            <div className="meta-item full-width">
              <span className="meta-label">CWD:</span>
              <span className="meta-value font-mono">{collapseHome(call.cwd)}</span>
            </div>
          )}
          {(call.tokens !== undefined && call.tokens > 0) ||
           (call.input_tokens !== undefined && call.input_tokens > 0) ? (
            <div className="meta-item">
              <span className="meta-label">Tokens:</span>
              <span className="meta-value">
                {formatTokens(call.tokens || ((call.input_tokens || 0) + (call.output_tokens || 0)))}
                {call.input_tokens !== undefined && (
                  <span className="text-muted text-xs">
                    {' '}(in: {formatTokens(call.input_tokens)}, out: {formatTokens(call.output_tokens)})
                  </span>
                )}
              </span>
            </div>
          ) : null}
        </div>

        {/* Modal Tabs */}
        <div className="modal-tab-row">
          <button
            className={`modal-tab-btn ${activeTab === 'payload' ? 'active' : ''}`}
            onClick={() => setActiveTab('payload')}
          >
            Payload / Command
          </button>
          {call.output && (
            <button
              className={`modal-tab-btn ${activeTab === 'output' ? 'active' : ''}`}
              onClick={() => setActiveTab('output')}
            >
              Output Preview
            </button>
          )}
          <button
            className={`modal-tab-btn ${activeTab === 'raw' ? 'active' : ''}`}
            onClick={() => setActiveTab('raw')}
          >
            Raw JSON Input
          </button>
        </div>

        {/* Active Tab Content */}
        <div className="modal-tab-content">
          {activeTab === 'payload' && (
            <div>
              <div className="content-toolbar">
                <span className="content-hint">Unwrapped executable instruction</span>
                <button
                  onClick={() => copyText(call.unwrapped_payload || call.input, 'payload')}
                  className="copy-btn-sm"
                >
                  {copiedPayload ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                  <span>{copiedPayload ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="modal-code-box">{call.unwrapped_payload || call.input}</pre>
            </div>
          )}

          {activeTab === 'output' && call.output && (
            <div>
              <div className="content-toolbar">
                <span className="content-hint">Terminal output captured</span>
                <button
                  onClick={() => copyText(call.output || '', 'output')}
                  className="copy-btn-sm"
                >
                  {copiedOutput ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                  <span>{copiedOutput ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="modal-code-box output-scroll">{call.output}</pre>
            </div>
          )}

          {activeTab === 'raw' && (
            <div>
              <div className="content-toolbar">
                <span className="content-hint">Full JSON payload sent by agent adapter</span>
              </div>
              <pre className="modal-code-box raw-scroll">{call.input}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
