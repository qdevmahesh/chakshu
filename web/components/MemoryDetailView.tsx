'use client';

import React, { useState } from 'react';
import { SessionMemoryDetail, UICall } from '../lib/types';
import { formatTokens, formatCost } from '../lib/format';
import { PersistentMemoryTable } from './PersistentMemoryTable';
import { MemoryGraphView } from './MemoryGraphView';
import {
  Brain,
  CheckCircle2,
  TrendingUp,
  Flame,
  FileCode,
  Layers,
  AlertTriangle,
  Lightbulb,
  FileText,
  PenTool,
  Scissors,
  Network,
} from 'lucide-react';

interface MemoryDetailViewProps {
  memory?: SessionMemoryDetail;
  calls: UICall[];
  agent: string;
  primaryModel?: string;
  onJumpToTrace?: (query: string) => void;
  onViewSource?: (sessionId: string, callId: string, step?: number) => void;
}

export const MemoryDetailView: React.FC<MemoryDetailViewProps> = ({
  memory,
  calls,
  agent,
  primaryModel,
  onJumpToTrace,
  onViewSource,
}) => {
  const [selectedTrajectoryStep, setSelectedTrajectoryStep] = useState<number | null>(null);

  if (!memory || !memory.context_report) {
    return (
      <div className="session-empty-selection" style={{ padding: '40px 20px', textAlign: 'center' }}>
        <Brain size={36} className="text-muted" style={{ opacity: 0.5, marginBottom: 12 }} />
        <div className="empty-title">Memory Metrics Initializing</div>
        <div className="empty-desc">
          Telemetry data for this session is being analyzed. Tool calls will generate context trajectory and working memory metrics automatically.
        </div>
      </div>
    );
  }

  const context_report = memory.context_report;
  const trajectory = memory.trajectory || [];
  const bloat_hotspots = memory.bloat_hotspots || [];
  const persistent_rules = memory.persistent_rules || [];
  const files_in_context = memory.files_in_context || [];
  const redundant_read_tokens = memory.redundant_read_tokens || 0;
  const memory_mutations = memory.memory_mutations || [];
  const compaction_events = memory.compaction_events || [];
  const conflicts = memory.conflicts || [];
  const recommendations = memory.recommendations || [];
  const composition = memory.composition || {
    tool_output_tokens: 0,
    tool_output_percent: 0,
    rules_system_tokens: 0,
    rules_system_percent: 0,
    user_prompt_tokens: 0,
    user_prompt_percent: 0,
    agent_output_tokens: 0,
    agent_output_percent: 0,
    total_tokens: 0,
  };

  const saturation = context_report.utilization_percent || 0;
  const isCritical = context_report.status === 'critical' || saturation >= 75;
  const isElevated = context_report.status === 'elevated' || (saturation >= 50 && saturation < 75);

  const saturationColor = isCritical ? 'var(--danger)' : isElevated ? 'var(--warn)' : 'var(--success)';
  const saturationBg = isCritical ? 'var(--danger-subtle)' : isElevated ? 'var(--warn-subtle)' : 'var(--success-subtle)';

  // Calculate maximum trajectory tokens for sparkline height normalization
  const maxTrajectory = Math.max(
    context_report.context_capacity_tokens || 100000,
    ...(trajectory.length > 0 ? trajectory.map((t) => t.cumulative_tokens || 0) : [0])
  );

  return (
    <div className="memory-analytics-view" style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '16px 0' }}>
      {/* Actionable Recommendations & Cross-Memory Conflicts */}
      {(recommendations.length > 0 || conflicts.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          {recommendations.length > 0 && (
            <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px' }}>
              <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, color: 'var(--accent)' }}>
                <Lightbulb size={15} /> Context Optimization Insights
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
          {conflicts.length > 0 && (
            <div style={{ background: 'var(--warn-subtle)', border: '1px solid var(--warn)', borderRadius: 12, padding: '14px 16px' }}>
              <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, color: 'var(--warn)' }}>
                <AlertTriangle size={15} /> Cross-Memory Conflicts
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {conflicts.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 1. Context Saturation & Health Banner */}
      <div
        className="memory-card"
        style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--border)',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: saturationBg,
                color: saturationColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Brain size={18} />
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                Working Context Window Saturation
                <span
                  style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 12,
                    fontWeight: 600,
                    background: saturationBg,
                    color: saturationColor,
                  }}
                >
                  {isCritical ? 'Critical Fatigue' : isElevated ? 'Elevated Pressure' : 'Optimal Capacity'}
                </span>
                {context_report.estimated_tokens ? (
                  <span className="badge-subtle">~Estimated</span>
                ) : (
                  <span className="badge-subtle text-success">API Measured</span>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Target Model: <b style={{ color: 'var(--text)' }}>{context_report.model || primaryModel || agent}</b> • Context Window Limit: <b>{formatTokens(context_report.context_capacity_tokens)}</b>
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: saturationColor }}>
              {saturation.toFixed(1)}%
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {formatTokens(context_report.current_context_tokens)} used
            </div>
          </div>
        </div>

        {/* Progress Gauge */}
        <div style={{ width: '100%', height: 10, background: 'var(--border)', borderRadius: 6, overflow: 'hidden', position: 'relative', marginBottom: 12 }}>
          <div
            style={{
              width: `${Math.min(100, Math.max(2, saturation))}%`,
              height: '100%',
              background: saturationColor,
              borderRadius: 6,
              transition: 'width 0.4s ease',
            }}
          />
        </div>

        {/* Metrics Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginTop: 14 }}>
          <div style={{ background: 'var(--bg-secondary)', padding: '10px 14px', borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Peak Context</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>{formatTokens(context_report.peak_context_tokens)}</div>
            <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>Highest turn memory</div>
          </div>
          <div style={{ background: 'var(--bg-secondary)', padding: '10px 14px', borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Turns to Exhaustion</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2, color: isCritical ? 'var(--danger)' : 'var(--text)' }}>
              {context_report.turns_to_exhaustion >= 0 ? `~${context_report.turns_to_exhaustion} turns` : 'Full Headroom'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>At current consumption rate</div>
          </div>
          <div style={{ background: 'var(--bg-secondary)', padding: '10px 14px', borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Compaction Events</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2, color: context_report.compaction_events_count > 0 ? 'var(--accent)' : 'var(--text)' }}>
              {context_report.compaction_events_count} detected
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>Context sliding window resets</div>
          </div>
          <div style={{ background: 'var(--bg-secondary)', padding: '10px 14px', borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Persistent Rules Tax</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2, color: 'var(--warn)' }}>
              {formatCost(memory.total_rule_tax_usd)} <span style={{ fontSize: 11, fontWeight: 500 }}>/ 100 turns</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{formatTokens(memory.total_rule_tokens)} persistent tokens</div>
          </div>
        </div>
      </div>

      {/* 2. Trajectory Timeline & Composition Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
        {/* Context Composition Breakdown */}
        <div
          className="memory-card"
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            padding: '20px',
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={16} className="text-accent" />
            Working Memory Composition
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Tool Payloads */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--accent)' }} />
                  Tool Outputs & File Ingestions
                </span>
                <b>{formatTokens(composition.tool_output_tokens)} ({composition.tool_output_percent}%)</b>
              </div>
              <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ width: `${composition.tool_output_percent}%`, height: '100%', background: 'var(--accent)' }} />
              </div>
            </div>

            {/* Persistent Rules */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--purple)' }} />
                  Persistent Rules & System Prompt
                </span>
                <b>{formatTokens(composition.rules_system_tokens)} ({composition.rules_system_percent}%)</b>
              </div>
              <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ width: `${composition.rules_system_percent}%`, height: '100%', background: 'var(--purple)' }} />
              </div>
            </div>

            {/* User Prompts */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--warn)' }} />
                  User Instructions & Prompts
                </span>
                <b>{formatTokens(composition.user_prompt_tokens)} ({composition.user_prompt_percent}%)</b>
              </div>
              <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ width: `${composition.user_prompt_percent}%`, height: '100%', background: 'var(--warn)' }} />
              </div>
            </div>

            {/* Assistant Output */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--success)' }} />
                  Assistant Generation & Responses
                </span>
                <b>{formatTokens(composition.agent_output_tokens)} ({composition.agent_output_percent}%)</b>
              </div>
              <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ width: `${composition.agent_output_percent}%`, height: '100%', background: 'var(--success)' }} />
              </div>
            </div>
          </div>

          <div style={{ marginTop: 16, padding: '10px 12px', background: 'var(--bg-secondary)', borderRadius: 8, fontSize: 12, color: 'var(--text-muted)' }}>
            💡 <b>Insight:</b> Tool outputs and read files typically constitute the largest share of memory expansion. Keep payloads compact to avoid context saturation.
          </div>
        </div>

        {/* Memory Bloat Hotspots (Spikes) */}
        <div
          className="memory-card"
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            padding: '20px',
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={16} className="text-danger" />
            Context Bloat Hotspots (Largest Ingestions)
          </div>

          {bloat_hotspots.length === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              <CheckCircle2 size={24} style={{ color: 'var(--success)', margin: '0 auto 8px' }} />
              No severe memory injection spikes detected in this session trace.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {bloat_hotspots.map((h, i) => (
                <div
                  key={i}
                  onClick={() => onJumpToTrace?.(h.target || h.tool)}
                  title={onJumpToTrace ? 'Click to inspect this step in Execution Trace' : undefined}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    background: 'var(--bg-secondary)',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle)',
                    cursor: onJumpToTrace ? 'pointer' : 'default',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="badge-subtle">Turn #{h.step_index}</span>
                      <code>{h.tool}</code>
                      {h.target && (
                        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }} title={h.target}>
                          {h.target.length > 42 ? h.target.slice(0, 39) + '...' : h.target}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2 }}>{h.spike_reason || 'High volume payload'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--danger)' }}>+{formatTokens(h.turn_tokens)}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{formatTokens(h.cumulative_tokens)} cum.</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3. Turn-by-Turn Context Trajectory Sparkline */}
      {trajectory.length > 0 && (
        <div
          className="memory-card"
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            padding: '20px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <TrendingUp size={16} className="text-accent" />
              Context Memory Growth Curve ({trajectory.length} Turns)
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Hover over a turn to inspect token expansion
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              height: 120,
              gap: 3,
              padding: '10px 0 0',
              borderBottom: '1px solid var(--border)',
              overflowX: 'auto',
            }}
          >
            {trajectory.map((pt, idx) => {
              const heightPct = Math.min(100, Math.max(8, (pt.cumulative_tokens / maxTrajectory) * 100));
              const isSelected = selectedTrajectoryStep === pt.step_index;
              const barColor = pt.is_spike ? 'var(--danger)' : isSelected ? 'var(--warn)' : 'var(--accent)';

              return (
                <div
                  key={idx}
                  onMouseEnter={() => setSelectedTrajectoryStep(pt.step_index)}
                  onMouseLeave={() => setSelectedTrajectoryStep(null)}
                  style={{
                    flex: '1 0 12px',
                    height: `${heightPct}%`,
                    background: barColor,
                    borderRadius: '3px 3px 0 0',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    position: 'relative',
                    opacity: selectedTrajectoryStep && !isSelected ? 0.4 : 0.85,
                  }}
                  title={`Turn #${pt.step_index} (${pt.tool}): +${formatTokens(pt.turn_tokens)} tokens (Total: ${formatTokens(pt.cumulative_tokens)})`}
                />
              );
            })}
          </div>

          {/* Selected Step Detail Panel */}
          {selectedTrajectoryStep && (
            <div style={{ marginTop: 12, padding: '8px 12px', background: 'var(--bg-secondary)', borderRadius: 8, fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              {(() => {
                const pt = trajectory.find((t) => t.step_index === selectedTrajectoryStep);
                if (!pt) return null;
                return (
                  <>
                    <div>
                      <b>Turn #{pt.step_index}:</b> <code>{pt.tool}</code>
                      {pt.target && <span style={{ color: 'var(--text-muted)' }}> ({pt.target})</span>}
                      {' '}• Added: <b style={{ color: pt.is_spike ? 'var(--danger)' : 'var(--accent)' }}>+{formatTokens(pt.turn_tokens)} tokens</b>
                    </div>
                    <div>
                      Cumulative Context: <b>{formatTokens(pt.cumulative_tokens)}</b>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* 3b. Files in Working Context & In-Session Memory Mutations / Compaction */}
      {(files_in_context.length > 0 || memory_mutations.length > 0 || compaction_events.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          {files_in_context.length > 0 && (
            <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FileText size={16} className="text-accent" />
                  Files in Working Context ({files_in_context.length})
                </div>
                {redundant_read_tokens > 0 && (
                  <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, background: 'var(--warn-subtle)', color: 'var(--warn)', fontWeight: 600 }}>
                    {formatTokens(redundant_read_tokens)} redundant
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                {files_in_context.slice(0, 12).map((f, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: 'var(--bg-secondary)', borderRadius: 8, fontSize: 12 }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '65%' }} title={f.path}>
                      <code>{f.path}</code>
                      <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>
                        Turns #{f.first_turn}{f.last_turn !== f.first_turn ? `–#${f.last_turn}` : ''} • {f.read_count}x read
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700 }}>{formatTokens(f.tokens)}</div>
                      {f.redundant_tokens > 0 && (
                        <div style={{ fontSize: 10, color: 'var(--warn)' }}>+{formatTokens(f.redundant_tokens)} re-read</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(memory_mutations.length > 0 || compaction_events.length > 0) && (
            <div className="memory-card" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {memory_mutations.length > 0 && (
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <PenTool size={16} className="text-purple" />
                    In-Session Memory Updates ({memory_mutations.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {memory_mutations.map((m, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--bg-secondary)', borderRadius: 8, fontSize: 12 }}>
                        <span>
                          <span className="badge-subtle">Turn #{m.step_index}</span> <code>{m.target_path || m.tool}</code>
                        </span>
                        <span style={{ textTransform: 'capitalize', fontWeight: 600, color: 'var(--accent)' }}>{m.action}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {compaction_events.length > 0 && (
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Scissors size={16} className="text-warn" />
                    Context Compaction Events ({compaction_events.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {compaction_events.map((ce, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--bg-secondary)', borderRadius: 8, fontSize: 12 }}>
                        <span>
                          <span className="badge-subtle">Turn #{ce.step_index}</span> {formatTokens(ce.before_tokens)} → {formatTokens(ce.after_tokens)}
                        </span>
                        <span style={{ color: 'var(--warn)', fontWeight: 600 }}>-{formatTokens(ce.dropped_tokens)} dropped</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. Discovered Persistent Knowledge & Rule Memories */}
      <div
        className="memory-card"
        style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--border)',
          borderRadius: '12px',
          padding: '20px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileCode size={16} className="text-purple" />
            Session-Scoped Persistent Memory &amp; Rules ({persistent_rules.length} Sources)
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Applicable prompt tax: <b style={{ color: 'var(--warn)' }}>{formatCost(memory.total_rule_tax_usd)} / 100 turns</b>
          </div>
        </div>

        <PersistentMemoryTable
          items={persistent_rules}
          showSessionMatch={true}
          emptyMessage="No persistent memory or rule files found in this session's workspace or global paths."
        />
      </div>

      {/* 5. Session Neural Mind Map */}
      {memory.session_id && (
        <div
          className="memory-card"
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            padding: '20px',
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Network size={16} className="text-accent" />
            Session Memory Mind Map
          </div>
          <MemoryGraphView sessionId={memory.session_id} height={460} onViewSource={onViewSource} />
        </div>
      )}
    </div>
  );
};
