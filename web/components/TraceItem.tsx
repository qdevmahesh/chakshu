'use client';

import React, { useState } from 'react';
import { UICall } from '../lib/types';
import {
  formatDuration,
  formatTokens,
  formatTimeOnly,
  formatModelName,
  getPayloadPreview,
  collapseHome,
} from '../lib/format';
import {
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Copy,
  Check,
  Terminal,
  MessageSquare,
  Sparkles,
  Cpu,
  GitBranch,
  ArrowRight,
} from 'lucide-react';

interface TraceItemProps {
  call: UICall;
  index: number;
  stepNumber?: number;
  isExpanded: boolean;
  onToggle: () => void;
  nowMs?: number;
  sessionIsActive?: boolean;
  onNavigateToSession?: (sessionId: string) => void;
}

export const TraceItem: React.FC<TraceItemProps> = ({
  call,
  index,
  stepNumber,
  isExpanded,
  onToggle,
  nowMs,
  sessionIsActive,
  onNavigateToSession,
}) => {
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);

  const status = (call.status || '').toLowerCase();
  const isOk = status === 'success' || status === 'ok';
  const isFail = status === 'failed' || status === 'fail';
  const isStale = status === 'stale';
  const isPending = status === 'pending' || status === '';
  const isRunning = isPending || (isStale && !!sessionIsActive);
  const hasRisk = call.risks && call.risks.length > 0;
  const timeStr = formatTimeOnly(call.timestamp);
  const preview = getPayloadPreview(call.tool, call.kind, call.unwrapped_payload, call.input);

  const callMs = call.timestamp ? new Date(call.timestamp).getTime() : 0;
  const elapsedMs = isRunning && nowMs && callMs > 0 ? Math.max(0, nowMs - callMs) : 0;
  const isLongJob = isRunning && elapsedMs >= 5 * 60 * 1000;

  const toolLower = (call.tool || '').toLowerCase();
  const underlyingLower = (call.underlying_tool || '').toLowerCase();
  const isSubagent =
    toolLower === 'invoke_subagent' ||
    toolLower === 'agent' ||
    toolLower === 'task' ||
    toolLower === 'subagent' ||
    toolLower === 'spawn_agent' ||
    toolLower === 'collab_spawn' ||
    underlyingLower === 'invoke_subagent' ||
    underlyingLower === 'spawn_agent';

  let childSessionId: string | null = null;
  if (isSubagent) {
    const src = `${call.output || ''}\n${call.input || ''}`;
    const m = src.match(/"(?:conversationId|conversation_id|agentId|agent_id|thread_id|session_id)"\s*:\s*"([^"]+)"/);
    if (m && m[1] && m[1] !== call.session_id) {
      childSessionId = m[1];
    }
  }

  const copyText = (text: string, type: 'payload' | 'output') => {
    navigator.clipboard.writeText(text);
    if (type === 'payload') {
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1500);
    } else {
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 1500);
    }
  };

  return (
    <div className={`trace-item ${isExpanded ? 'expanded' : ''} ${hasRisk ? 'has-risk' : ''}`}>
      {/* Row Header */}
      <div className="trace-header" onClick={onToggle} role="button" tabIndex={0}>
        <div className="trace-header-left">
          <span className="step-badge">#{stepNumber !== undefined ? stepNumber : index + 1}</span>

          {/* Status badge */}
          {isOk && (
            <span className="badge badge-ok">
              <CheckCircle2 size={11} /> {formatDuration(call.duration_ms)}
            </span>
          )}
          {isFail && (
            <span className="badge badge-fail">
              <XCircle size={11} /> {call.exit_code !== undefined ? `exit=${call.exit_code}` : 'fail'}
            </span>
          )}
          {isRunning && (
            <span className="badge badge-pending" title={isLongJob ? 'Long-running active job (>5m)' : 'Currently running'}>
              <Clock size={11} />{' '}
              {elapsedMs > 0
                ? `${isLongJob ? 'Long Running' : 'Running'} ${formatDuration(elapsedMs)}`
                : 'in flight'}
            </span>
          )}
          {isStale && !isRunning && (
            <span className="badge badge-pending" style={{ opacity: 0.7 }} title="Uncompleted call in inactive session">
              <Clock size={11} /> stale
            </span>
          )}

          {/* Tool / Kind badge */}
          {call.kind === 'message' ? (
            <span className="badge badge-message">
              <MessageSquare size={10} /> {call.tool}
            </span>
          ) : call.kind === 'skill' ? (
            <span className="badge badge-skill">
              <Sparkles size={10} /> {call.tool}
              {call.underlying_tool && <span className="via-text">via {call.underlying_tool}</span>}
            </span>
          ) : (
            <span className="tool-name">{call.tool}</span>
          )}

          {isSubagent && (
            <span className="badge badge-skill" title="Spawns or runs a subagent">
              <GitBranch size={10} /> Subagent
            </span>
          )}
          {childSessionId && onNavigateToSession && (
            <button
              className="btn-secondary"
              style={{ padding: '1px 6px', fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 3 }}
              onClick={(e) => {
                e.stopPropagation();
                onNavigateToSession(childSessionId!);
              }}
              title={`Open subagent session ${childSessionId}`}
            >
              Subagent Trace <ArrowRight size={10} />
            </button>
          )}

          {/* Tokens pill */}
          {(call.tokens !== undefined && call.tokens > 0) ||
           (call.input_tokens !== undefined && call.input_tokens > 0) ? (
            <span className="badge-tokens" title={`Input: ${call.input_tokens ?? 0}, Output: ${call.output_tokens ?? 0}`}>
              ~{formatTokens(call.tokens || ((call.input_tokens || 0) + (call.output_tokens || 0)))}
            </span>
          ) : null}

          {/* Model tag */}
          <span className="badge-model-sm" title={`Model: ${call.model || 'Agent default'}`}>
            <Cpu size={10} style={{ marginRight: 3, verticalAlign: 'middle' }} />
            {call.model ? formatModelName(call.model) : 'Model'}
          </span>

          {/* Risk flag */}
          {hasRisk && (
            <span className="badge badge-risk">
              <AlertTriangle size={10} /> Risk
            </span>
          )}

          {/* Clean command/payload preview */}
          <span className="trace-cmd-summary" title={preview}>
            {preview}
          </span>
        </div>

        <div className="trace-header-right">
          <span className="trace-time">{timeStr}</span>
          {isExpanded ? <ChevronUp size={14} className="text-accent" /> : <ChevronDown size={14} />}
        </div>
      </div>

      {/* Expandable Deep Dive Body */}
      {isExpanded && (
        <div className="trace-body">
          {hasRisk && (
            <div className="risk-banner">
              <div className="risk-banner-title">
                <AlertTriangle size={14} /> SECURITY ANOMALY DETECTED
              </div>
              <div className="risk-banner-content">
                {call.risks?.map((r, i) => (
                  <div key={i} className="risk-line">
                    • {r}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unwrapped Command / Payload */}
          <div className="detail-section">
            <div className="detail-section-header">
              <span>COMMAND / PAYLOAD</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  copyText(call.unwrapped_payload || call.input, 'payload');
                }}
                className="copy-btn-sm"
              >
                {copiedPayload ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                <span>{copiedPayload ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="detail-box">{call.unwrapped_payload || call.input}</pre>
          </div>

          {/* Model info */}
          <div className="detail-section">
            <div className="detail-section-header">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Cpu size={12} className="text-accent" />
                <span>LLM MODEL</span>
              </span>
            </div>
            <div className="detail-box model-text">
              {call.model ? (
                <>
                  <b>{formatModelName(call.model)}</b>
                  <span className="text-dim text-xs" style={{ marginLeft: 8 }}>({call.model})</span>
                </>
              ) : (
                <span className="text-muted">Agent default model</span>
              )}
            </div>
          </div>

          {/* Working Directory */}
          {call.cwd && (
            <div className="detail-section">
              <div className="detail-section-header">
                <span>WORKING DIRECTORY</span>
              </div>
              <div className="detail-box path-text">{collapseHome(call.cwd)}</div>
            </div>
          )}

          {/* Terminal Output */}
          {call.output && (
            <div className="detail-section">
              <div className="detail-section-header">
                <span>TERMINAL OUTPUT</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    copyText(call.output || '', 'output');
                  }}
                  className="copy-btn-sm"
                >
                  {copiedOutput ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                  <span>{copiedOutput ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="detail-box output-box">{call.output}</pre>
            </div>
          )}

          {/* Raw JSON input */}
          <div className="detail-section">
            <div className="detail-section-header">
              <span>RAW JSON INPUT</span>
            </div>
            <pre className="detail-box raw-box">{call.input}</pre>
          </div>
        </div>
      )}
    </div>
  );
};
