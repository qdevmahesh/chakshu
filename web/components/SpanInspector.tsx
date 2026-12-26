'use client';

import React, { useMemo, useState } from 'react';
import { UICall } from '../lib/types';
import {
  formatDuration,
  formatTokens,
  formatTimeOnly,
  formatModelName,
  collapseHome,
} from '../lib/format';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Copy,
  Check,
  Terminal,
  MessageSquare,
  Sparkles,
  GitBranch,
  ChevronLeft,
  ChevronRight,
  Cpu,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { useToast } from './ui/Toast';

export type SpanRunType = 'llm' | 'tool' | 'skill' | 'subagent';

export function getSpanRunType(call: UICall): SpanRunType {
  if (call.kind === 'message') return 'llm';
  if (call.kind === 'skill') return 'skill';
  const toolLower = (call.tool || '').toLowerCase();
  const underlyingLower = (call.underlying_tool || '').toLowerCase();
  if (
    toolLower === 'invoke_subagent' ||
    toolLower === 'agent' ||
    toolLower === 'task' ||
    toolLower === 'subagent' ||
    toolLower === 'spawn_agent' ||
    toolLower === 'collab_spawn' ||
    underlyingLower === 'invoke_subagent' ||
    underlyingLower === 'spawn_agent'
  ) {
    return 'subagent';
  }
  return 'tool';
}

export function SpanTypeIcon({ type, size = 12 }: { type: SpanRunType; size?: number }) {
  switch (type) {
    case 'llm':
      return <MessageSquare size={size} aria-hidden="true" />;
    case 'skill':
      return <Sparkles size={size} aria-hidden="true" />;
    case 'subagent':
      return <GitBranch size={size} aria-hidden="true" />;
    default:
      return <Terminal size={size} aria-hidden="true" />;
  }
}

export function getSpanTypeLabel(type: SpanRunType): string {
  switch (type) {
    case 'llm':
      return 'LLM';
    case 'skill':
      return 'Skill';
    case 'subagent':
      return 'Subagent';
    default:
      return 'Tool';
  }
}

function tryFormatJSON(raw: string): { formatted: string; isJson: boolean } {
  if (!raw) return { formatted: '', isJson: false };
  const trimmed = raw.trim();
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) {
    return { formatted: raw, isJson: false };
  }
  try {
    const parsed = JSON.parse(trimmed);
    return { formatted: JSON.stringify(parsed, null, 2), isJson: true };
  } catch {
    return { formatted: raw, isJson: false };
  }
}

interface SpanInspectorProps {
  call: UICall | null;
  stepNumber?: number;
  totalSteps?: number;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onNavigateToSession?: (sessionId: string) => void;
}

export const SpanInspector: React.FC<SpanInspectorProps> = ({
  call,
  stepNumber,
  totalSteps,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  onNavigateToSession,
}) => {
  const [activeTab, setActiveTab] = useState<'io' | 'input' | 'output' | 'meta'>('io');
  const [prettyJson, setPrettyJson] = useState<boolean>(true);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const { showToast } = useToast();

  const rawInput = call?.unwrapped_payload || call?.input || '';
  const rawOutput = call?.output || '';

  const formattedInput = useMemo(() => tryFormatJSON(rawInput), [rawInput]);
  const formattedOutput = useMemo(() => tryFormatJSON(rawOutput), [rawOutput]);

  if (!call) {
    return (
      <div className="ls-inspector-empty">
        <Terminal size={24} className="text-muted" aria-hidden="true" />
        <div className="ls-inspector-empty-title">Select a span to inspect</div>
        <p className="ls-inspector-empty-desc">
          Click any step in the span tree on the left, or press <code>J</code> / <code>K</code> to step through execution.
        </p>
      </div>
    );
  }

  const runType = getSpanRunType(call);
  const status = (call.status || '').toLowerCase();
  const isOk = status === 'success' || status === 'ok';
  const isFail = status === 'failed' || status === 'fail' || status === 'error';
  const hasRisk = Boolean(call.risks && call.risks.length > 0);
  const totalTok = call.tokens || (call.input_tokens || 0) + (call.output_tokens || 0);

  let childSessionId: string | null = null;
  if (runType === 'subagent') {
    const src = `${call.output || ''}\n${call.input || ''}`;
    const m = src.match(/"(?:conversationId|conversation_id|agentId|agent_id|thread_id|session_id)"\s*:\s*"([^"]+)"/);
    if (m && m[1] && m[1] !== call.session_id) {
      childSessionId = m[1];
    }
  }

  const handleCopy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedField(label);
    showToast(`${label} copied to clipboard`, 'success');
    setTimeout(() => setCopiedField(null), 1500);
  };

  const displayInput = prettyJson && formattedInput.isJson ? formattedInput.formatted : rawInput;
  const displayOutput = prettyJson && formattedOutput.isJson ? formattedOutput.formatted : rawOutput;

  return (
    <div className="ls-inspector">
      {/* Header */}
      <div className="ls-inspector-header">
        <div className="ls-inspector-title-row">
          <span className={`ls-type-pill ls-type-${runType}`}>
            <SpanTypeIcon type={runType} size={11} />
            <span>{getSpanTypeLabel(runType)}</span>
          </span>
          <span className="ls-inspector-tool" title={call.tool}>
            {call.tool}
          </span>
          {stepNumber !== undefined && (
            <span className="step-badge">
              #{stepNumber}{totalSteps ? ` / ${totalSteps}` : ''}
            </span>
          )}
        </div>

        <div className="ls-inspector-nav">
          <button
            type="button"
            className="btn-page"
            onClick={onPrev}
            disabled={!hasPrev}
            title="Previous span (K)"
            aria-label="Previous span"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            className="btn-page"
            onClick={onNext}
            disabled={!hasNext}
            title="Next span (J)"
            aria-label="Next span"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Telemetry Strip */}
      <div className="ls-inspector-telemetry">
        {isOk && (
          <span className="badge badge-ok">
            <CheckCircle2 size={11} aria-hidden="true" /> {formatDuration(call.duration_ms)}
          </span>
        )}
        {isFail && (
          <span className="badge badge-fail">
            <XCircle size={11} aria-hidden="true" /> {call.exit_code !== undefined ? `exit=${call.exit_code}` : 'failed'}
          </span>
        )}
        {!isOk && !isFail && (
          <span className="badge badge-pending">
            <Clock size={11} aria-hidden="true" /> {status || 'pending'}
          </span>
        )}

        {totalTok > 0 && (
          <span className="badge-subtle" title={`Input: ${call.input_tokens || 0} • Output: ${call.output_tokens || 0}`}>
            {formatTokens(totalTok)} tok
          </span>
        )}

        {call.model && (
          <span className="badge-model-sm" title={call.model}>
            <Cpu size={10} aria-hidden="true" /> {formatModelName(call.model)}
          </span>
        )}

        <span className="ls-inspector-time">{formatTimeOnly(call.timestamp)}</span>

        {childSessionId && onNavigateToSession && (
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '2px 8px', fontSize: 11, marginLeft: 'auto' }}
            onClick={() => onNavigateToSession(childSessionId!)}
          >
            <ExternalLink size={11} aria-hidden="true" /> Open Subagent
          </button>
        )}
      </div>

      {/* Risk Alert if present */}
      {hasRisk && (
        <div className="ls-risk-callout" role="alert">
          <AlertTriangle size={13} aria-hidden="true" />
          <span>{call.risks!.join(' • ')}</span>
        </div>
      )}

      {/* Tabs & Pretty JSON Toggle */}
      <div className="ls-inspector-tabs-bar">
        <div className="ls-inspector-tabs" role="tablist" aria-label="Span details">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'io'}
            className={`ls-tab-btn ${activeTab === 'io' ? 'active' : ''}`}
            onClick={() => setActiveTab('io')}
          >
            Input & Output
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'input'}
            className={`ls-tab-btn ${activeTab === 'input' ? 'active' : ''}`}
            onClick={() => setActiveTab('input')}
          >
            Input
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'output'}
            className={`ls-tab-btn ${activeTab === 'output' ? 'active' : ''}`}
            onClick={() => setActiveTab('output')}
          >
            Output
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'meta'}
            className={`ls-tab-btn ${activeTab === 'meta' ? 'active' : ''}`}
            onClick={() => setActiveTab('meta')}
          >
            Metadata
          </button>
        </div>

        {(formattedInput.isJson || formattedOutput.isJson) && activeTab !== 'meta' && (
          <button
            type="button"
            className={`btn-subtle-opt ${prettyJson ? 'active' : ''}`}
            onClick={() => setPrettyJson((v) => !v)}
            title="Toggle formatted JSON"
          >
            {prettyJson ? 'Pretty JSON' : 'Raw'}
          </button>
        )}
      </div>

      {/* Tab Body */}
      <div className="ls-inspector-body">
        {(activeTab === 'io' || activeTab === 'input') && (
          <div className="ls-io-section">
            <div className="ls-io-header">
              <span className="ls-io-label">INPUT</span>
              {rawInput && (
                <button
                  type="button"
                  className="btn-copy-id"
                  onClick={() => handleCopy('Input', displayInput)}
                >
                  {copiedField === 'Input' ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                  <span>{copiedField === 'Input' ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
            <pre className="ls-code-block">
              {displayInput || '(No input payload)'}
            </pre>
          </div>
        )}

        {(activeTab === 'io' || activeTab === 'output') && (
          <div className="ls-io-section">
            <div className="ls-io-header">
              <span className="ls-io-label">OUTPUT</span>
              {rawOutput && (
                <button
                  type="button"
                  className="btn-copy-id"
                  onClick={() => handleCopy('Output', displayOutput)}
                >
                  {copiedField === 'Output' ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                  <span>{copiedField === 'Output' ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
            <pre className="ls-code-block">
              {displayOutput || '(No output recorded)'}
            </pre>
          </div>
        )}

        {activeTab === 'meta' && (
          <div className="ls-meta-grid">
            <div className="ls-meta-row">
              <span>Call ID</span>
              <code>{call.id}</code>
            </div>
            <div className="ls-meta-row">
              <span>Agent</span>
              <code>{call.agent}</code>
            </div>
            <div className="ls-meta-row">
              <span>Kind</span>
              <code>{call.kind || 'tool'}</code>
            </div>
            <div className="ls-meta-row">
              <span>Tool</span>
              <code>{call.tool}</code>
            </div>
            {call.underlying_tool && (
              <div className="ls-meta-row">
                <span>Underlying Tool</span>
                <code>{call.underlying_tool}</code>
              </div>
            )}
            {call.model && (
              <div className="ls-meta-row">
                <span>Model</span>
                <code>{call.model}</code>
              </div>
            )}
            {call.cwd && (
              <div className="ls-meta-row">
                <span>Working Dir</span>
                <code>{collapseHome(call.cwd)}</code>
              </div>
            )}
            <div className="ls-meta-row">
              <span>Duration</span>
              <code>{formatDuration(call.duration_ms)}</code>
            </div>
            <div className="ls-meta-row">
              <span>Tokens (In / Out)</span>
              <code>{call.input_tokens || 0} / {call.output_tokens || 0}</code>
            </div>
            {call.exit_code !== undefined && (
              <div className="ls-meta-row">
                <span>Exit Code</span>
                <code>{call.exit_code}</code>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
