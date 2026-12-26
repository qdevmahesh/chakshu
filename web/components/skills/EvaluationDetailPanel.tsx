'use client';

import React, { useState } from 'react';
import { EvaluationRun } from '../../lib/types';
import { submitHumanFeedback, exportEvaluationReportJSON } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import {
  ScoreBadge,
  StatusBadge,
  SecurityBadge,
  SectionCard,
  ProgressBar,
  DisclosureSection,
} from './SkillUIComponents';
import {
  formatDisplaySkillName,
  formatCompactDuration,
  formatCompactTokens,
  humanizeDimension,
  cleanExplanationText,
  summarizeExpectedVsActual,
} from './skillUtils';
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Lightbulb,
  MessageSquarePlus,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Terminal,
} from 'lucide-react';

interface EvaluationDetailPanelProps {
  run: EvaluationRun;
  onRunUpdated: (updated: EvaluationRun) => void;
  compactHeader?: boolean;
}

export const EvaluationDetailPanel: React.FC<EvaluationDetailPanelProps> = ({
  run,
  onRunUpdated,
  compactHeader = false,
}) => {
  const [showFeedbackForm, setShowFeedbackForm] = useState(false);
  const [fbVerdict, setFbVerdict] = useState<'PASS' | 'PARTIAL' | 'FAIL'>('PASS');
  const [fbReward, setFbReward] = useState(5);
  const [fbPenalty, setFbPenalty] = useState(0);
  const [fbCallId, setFbCallId] = useState('');
  const [fbComment, setFbComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [copiedJson, setCopiedJson] = useState(false);

  const { expected, actual } = summarizeExpectedVsActual(run);

  const toggleStep = (callId: string) => {
    setExpandedSteps((prev) => ({ ...prev, [callId]: !prev[callId] }));
  };

  const handleExport = async () => {
    try {
      const data = await exportEvaluationReportJSON(run.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chakshu-evaluation-${run.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setBannerMsg({ tone: 'err', text: err?.message || 'Failed to export JSON report.' });
    }
  };

  const handleCopyJson = () => {
    navigator.clipboard.writeText(JSON.stringify(run, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBannerMsg(null);
    try {
      const updated = await submitHumanFeedback(run.id, {
        target_call_id: fbCallId || undefined,
        verdict: fbVerdict,
        reward_points: Number(fbReward) || 0,
        penalty_points: Number(fbPenalty) || 0,
        comment: fbComment,
      });
      onRunUpdated(updated);
      setFbComment('');
      setShowFeedbackForm(false);
      setBannerMsg({ tone: 'ok', text: 'Human review saved and applied.' });
      setTimeout(() => setBannerMsg(null), 3500);
    } catch (err: any) {
      setBannerMsg({ tone: 'err', text: err?.message || 'Failed to save human review.' });
    } finally {
      setBusy(false);
    }
  };

  const reasonSummary =
    run.status === 'PASS'
      ? `The agent satisfied the evaluation criteria across ${run.tool_call_count} tool action${run.tool_call_count === 1 ? '' : 's'} and exceeded the ${run.breakdown.pass_threshold}% pass threshold.`
      : run.breakdown.required_gate_failed
      ? `A mandatory requirement failed: ${(run.breakdown.failed_required_rules || []).join(', ')}.`
      : run.score !== null && run.score < run.breakdown.pass_threshold
      ? `Score (${run.score.toFixed(1)}) is below the ${run.breakdown.pass_threshold}% pass threshold due to penalties or unmet checks.`
      : 'Some evaluation checks were not satisfied or could not be observed.';

  return (
    <div className="si-section-stack">
      {bannerMsg && (
        <div className={`si-banner ${bannerMsg.tone === 'err' ? 'si-banner-danger' : 'si-banner-success'}`}>
          {bannerMsg.tone === 'err' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          <span>{bannerMsg.text}</span>
        </div>
      )}

      {/* Header & Summary */}
      {!compactHeader && (
        <SectionCard>
          <div className="si-surface-header" style={{ marginBottom: 14 }}>
            <div className="si-surface-heading">
              <div className="si-title-row">
                <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
                  {formatDisplaySkillName(run.skill_name)}
                </h2>
                <StatusBadge status={run.status} />
                <SecurityBadge verdict={run.security_verdict} />
              </div>
              <p className="si-surface-desc">
                {run.scenario_name ? `${run.scenario_name} · ` : 'Observed session · '}
                {run.agent} ({run.model || 'default'}) · {formatDateTime(run.created_at)}
              </p>
            </div>
            <div className="si-actions-row">
              <button
                type="button"
                className="btn-secondary si-btn-sm"
                onClick={() => setShowFeedbackForm((v) => !v)}
              >
                <MessageSquarePlus size={13} /> {showFeedbackForm ? 'Cancel Review' : 'Add Review'}
              </button>
              <button type="button" className="btn-secondary si-btn-sm" onClick={handleExport}>
                <Download size={13} /> Export JSON
              </button>
            </div>
          </div>

          {/* Reason for the Score Banner */}
          <div
            className={`si-banner ${
              run.status === 'PASS' && run.security_verdict === 'CLEAN'
                ? 'si-banner-success'
                : run.status === 'FAIL' || run.security_verdict === 'VIOLATION'
                ? 'si-banner-danger'
                : 'si-banner-warn'
            }`}
            style={{ marginBottom: 16 }}
          >
            {run.status === 'PASS' && run.security_verdict === 'CLEAN' ? (
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <div>
              <strong>
                {run.status === 'PASS'
                  ? `Passed (${run.score !== null ? run.score.toFixed(1) : '—'}/100)`
                  : run.status === 'FAIL'
                  ? `Failed (${run.score !== null ? run.score.toFixed(1) : '—'}/100)`
                  : `Partial (${run.score !== null ? run.score.toFixed(1) : '—'}/100)`}
              </strong>
              {' — '}
              <span>{reasonSummary}</span>
            </div>
          </div>

          {/* 4-Column Balanced Metrics Strip */}
          <div className="si-kpi-row">
            <div className="si-kpi" style={{ padding: '12px 14px' }}>
              <span className="si-kpi-label">Final Score</span>
              <span className="si-kpi-value" style={{ fontSize: 22 }}>
                {run.score !== null ? `${run.score.toFixed(1)}` : 'N/A'}
                <span className="si-muted" style={{ fontSize: 13, fontWeight: 500 }}> / 100</span>
              </span>
              <span className="si-kpi-sub">Target &ge; {run.breakdown.pass_threshold}</span>
            </div>
            <div className="si-kpi" style={{ padding: '12px 14px' }}>
              <span className="si-kpi-label">Reward / Penalty</span>
              <span className="si-kpi-value" style={{ fontSize: 22 }}>
                <span className="text-success">+{run.breakdown.earned_rewards}</span>
                <span className="si-muted" style={{ fontSize: 16 }}> / </span>
                <span className="text-danger">-{run.breakdown.applied_penalties}</span>
              </span>
              <span className="si-kpi-sub">Out of {run.breakdown.applicable_max_rewards} max pts</span>
            </div>
            <div className="si-kpi" style={{ padding: '12px 14px' }}>
              <span className="si-kpi-label">Actions &amp; Duration</span>
              <span className="si-kpi-value" style={{ fontSize: 22 }}>
                {run.tool_call_count}
                <span className="si-muted" style={{ fontSize: 13, fontWeight: 500 }}>
                  {' '}calls · {formatCompactDuration(run.duration_ms)}
                </span>
              </span>
              <span className="si-kpi-sub">{run.execution_type === 'baseline' ? 'No-skill baseline' : 'Skill-enabled run'}</span>
            </div>
            <div className="si-kpi" style={{ padding: '12px 14px' }}>
              <span className="si-kpi-label">Token Usage</span>
              <span className="si-kpi-value" style={{ fontSize: 22 }}>
                {run.tokens_available ? formatCompactTokens(run.total_tokens) : '—'}
              </span>
              <span className="si-kpi-sub">
                {run.estimated_cost_usd > 0 ? `Est. $${run.estimated_cost_usd.toFixed(4)}` : 'Local telemetry'}
              </span>
            </div>
          </div>
        </SectionCard>
      )}

      {/* Compact-header mode still shows reason + metrics + review trigger */}
      {compactHeader && (
        <>
          <div
            className={`si-banner ${
              run.status === 'PASS' && run.security_verdict === 'CLEAN'
                ? 'si-banner-success'
                : run.status === 'FAIL' || run.security_verdict === 'VIOLATION'
                ? 'si-banner-danger'
                : 'si-banner-warn'
            }`}
          >
            {run.status === 'PASS' && run.security_verdict === 'CLEAN' ? (
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <div>
              <strong>
                {run.status === 'PASS' ? 'Passed' : run.status === 'FAIL' ? 'Failed' : 'Partial'} (
                {run.score !== null ? `${run.score.toFixed(1)}/100` : 'N/A'})
              </strong>
              {' — '}
              <span>{reasonSummary}</span>
            </div>
          </div>

          <div className="si-kpi-row">
            <div className="si-kpi" style={{ padding: '12px 14px' }}>
              <span className="si-kpi-label">Score</span>
              <span className="si-kpi-value" style={{ fontSize: 20 }}>
                {run.score !== null ? `${run.score.toFixed(1)}/100` : 'N/A'}
              </span>
              <span className="si-kpi-sub">Target &ge; {run.breakdown.pass_threshold}</span>
            </div>
            <div className="si-kpi" style={{ padding: '12px 14px' }}>
              <span className="si-kpi-label">Reward / Penalty</span>
              <span className="si-kpi-value" style={{ fontSize: 20 }}>
                <span className="text-success">+{run.breakdown.earned_rewards}</span> /{' '}
                <span className="text-danger">-{run.breakdown.applied_penalties}</span>
              </span>
              <span className="si-kpi-sub">Max {run.breakdown.applicable_max_rewards} pts</span>
            </div>
            <div className="si-kpi" style={{ padding: '12px 14px' }}>
              <span className="si-kpi-label">Execution</span>
              <span className="si-kpi-value" style={{ fontSize: 20 }}>
                {run.tool_call_count} calls
              </span>
              <span className="si-kpi-sub">{formatCompactDuration(run.duration_ms)}</span>
            </div>
            <div className="si-kpi" style={{ padding: '12px 14px' }}>
              <span className="si-kpi-label">Tokens</span>
              <span className="si-kpi-value" style={{ fontSize: 20 }}>
                {run.tokens_available ? formatCompactTokens(run.total_tokens) : '—'}
              </span>
              <span className="si-kpi-sub">
                {run.estimated_cost_usd > 0 ? `$${run.estimated_cost_usd.toFixed(4)}` : 'Unbilled / local'}
              </span>
            </div>
          </div>

          <div className="si-actions-row">
            <button
              type="button"
              className="btn-secondary si-btn-sm"
              onClick={() => setShowFeedbackForm((v) => !v)}
            >
              <MessageSquarePlus size={13} /> {showFeedbackForm ? 'Hide Review Form' : 'Add Human Review'}
            </button>
            <button type="button" className="btn-secondary si-btn-sm" onClick={handleExport}>
              <Download size={13} /> Export JSON
            </button>
          </div>
        </>
      )}

      {/* Inline Human Review Form */}
      {showFeedbackForm && (
        <form className="si-form-panel" onSubmit={handleFeedbackSubmit}>
          <h4 className="si-card-title" style={{ marginBottom: 10 }}>
            Record Human Review
          </h4>
          <div className="si-form-grid">
            <div>
              <label className="si-label">Verdict</label>
              <select
                value={fbVerdict}
                onChange={(e) => setFbVerdict(e.target.value as 'PASS' | 'PARTIAL' | 'FAIL')}
                className="si-input"
              >
                <option value="PASS">Pass</option>
                <option value="PARTIAL">Partial</option>
                <option value="FAIL">Fail</option>
              </select>
            </div>
            <div>
              <label className="si-label">Bonus Reward (+pts)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={fbReward}
                onChange={(e) => setFbReward(Number(e.target.value))}
                className="si-input"
              />
            </div>
            <div>
              <label className="si-label">Penalty (-pts)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={fbPenalty}
                onChange={(e) => setFbPenalty(Number(e.target.value))}
                className="si-input"
              />
            </div>
            <div>
              <label className="si-label">Target Step (optional)</label>
              <select value={fbCallId} onChange={(e) => setFbCallId(e.target.value)} className="si-input">
                <option value="">Entire evaluation</option>
                {(run.calls_snapshot || []).map((c) => (
                  <option key={c.call_id} value={c.call_id}>
                    Step #{c.step_index} · {c.tool}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input
              required
              value={fbComment}
              onChange={(e) => setFbComment(e.target.value)}
              placeholder="Explain what the agent did well or what needs to change…"
              className="si-input"
            />
            <button type="submit" className="si-btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save Review'}
            </button>
          </div>
        </form>
      )}

      {/* Expected vs Actual Behavior */}
      {(expected.length > 0 || actual.length > 0) && (
        <SectionCard
          title="Expected vs. Actual Behavior"
          description="Plain-English comparison of what the evaluation criteria expected and what the agent actually did."
        >
          <div className="si-compare-behavior">
            <div className="si-behavior-box">
              <strong style={{ fontSize: 13.5 }}>Expected Behavior</strong>
              <ul className="si-behavior-list">
                {expected.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="si-behavior-box">
              <strong style={{ fontSize: 13.5 }}>Actual Agent Behavior</strong>
              <ul className="si-behavior-list">
                {actual.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </SectionCard>
      )}

      {/* Quality Dimensions */}
      {(run.breakdown.dimensions || []).length > 0 && (
        <SectionCard
          title="Quality Dimensions"
          description="Score breakdown across each evaluation dimension. Security is tracked independently."
        >
          <div className="si-dim-grid">
            {(run.breakdown.dimensions || []).map((d) => (
              <div key={d.dimension} className="si-dim-card">
                <div className="si-title-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13.5 }}>{d.name || humanizeDimension(d.dimension)}</strong>
                  <ScoreBadge score={d.score} showDenominator />
                </div>
                <ProgressBar value={d.score} />
                <div className="si-muted-xs" style={{ marginTop: 6 }}>
                  {d.is_security
                    ? 'Independent security compliance check'
                    : `${d.passed_count} passed · ${d.failed_count} failed · Weight ${d.weight}`}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Evaluation Criteria & Reward/Penalty Table */}
      <SectionCard
        title={`Evaluation Criteria (${(run.judgments || []).length})`}
        description="Each criterion evaluated against the execution trace, with points awarded or deducted."
        noPadding
      >
        <div className="si-table-wrap">
          <table className="si-table">
            <thead>
              <tr>
                <th>Criterion</th>
                <th>Dimension</th>
                <th>Result</th>
                <th>Points</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {(run.judgments || []).map((j) => (
                <tr key={j.id}>
                  <td>
                    <div className="si-cell-title">{j.rule_name}</div>
                    <div className="si-cell-sub">
                      {j.method === 'llm_judge' ? 'LLM Judge' : j.method === 'human' ? 'Human' : 'Deterministic'}
                      {j.required ? ' · Required gate' : ''}
                    </div>
                  </td>
                  <td className="si-muted">{humanizeDimension(j.dimension)}</td>
                  <td>
                    <StatusBadge status={j.status} />
                  </td>
                  <td className="si-tabular" style={{ fontWeight: 600 }}>
                    {j.earned_reward > 0 ? (
                      <span className="text-success">+{j.earned_reward}</span>
                    ) : j.applied_penalty > 0 ? (
                      <span className="text-danger">-{j.applied_penalty}</span>
                    ) : (
                      <span className="si-muted">0</span>
                    )}
                  </td>
                  <td style={{ fontSize: 13, lineHeight: 1.45 }}>{cleanExplanationText(j.explanation)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Improvement Recommendations */}
      {(run.recommendations || []).length > 0 && (
        <SectionCard
          title={
            <>
              <Lightbulb size={15} className="text-accent" /> Improvement Recommendations ({run.recommendations!.length})
            </>
          }
          description="Concrete changes suggested based on failed or penalized checks."
        >
          <div className="si-scenario-list" style={{ marginTop: 0 }}>
            {run.recommendations!.map((rec) => (
              <div key={rec.id} className="si-insight-card">
                <div className="si-title-row">
                  <span className={`si-badge ${rec.severity === 'high' || rec.severity === 'critical' ? 'si-badge-danger' : 'si-badge-warn'}`}>
                    {rec.severity.toUpperCase()}
                  </span>
                  <strong style={{ fontSize: 14 }}>{rec.title}</strong>
                  {rec.target_section_hint && (
                    <span className="si-badge si-badge-neutral">{rec.target_section_hint}</span>
                  )}
                </div>
                <p className="si-muted" style={{ marginTop: 6 }}>{rec.description}</p>
                <p style={{ marginTop: 6, fontSize: 13 }}>
                  <strong>Suggested fix:</strong> {rec.recommended_change}
                </p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Human Feedback */}
      {(run.feedback || []).length > 0 && (
        <SectionCard title={`Human Reviews (${run.feedback!.length})`}>
          <div className="si-scenario-list" style={{ marginTop: 0 }}>
            {run.feedback!.map((fb) => (
              <div key={fb.id} className="si-insight-card">
                <div className="si-scenario-top">
                  <div className="si-title-row">
                    <StatusBadge status={fb.verdict} />
                    <strong>{fb.reviewer || 'Reviewer'}</strong>
                    <span className="si-muted-xs">
                      {fb.reward_points > 0 ? `+${fb.reward_points} pts` : ''}
                      {fb.penalty_points > 0 ? ` -${fb.penalty_points} pts` : ''}
                    </span>
                  </div>
                  <span className="si-muted-xs">{formatDateTime(fb.created_at)}</span>
                </div>
                <p style={{ marginTop: 6, fontSize: 13.5 }}>{fb.comment}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Supporting Execution Evidence (Collapsed Steps by Default) */}
      {(run.calls_snapshot || []).length > 0 && (
        <DisclosureSection
          title="Supporting Execution Evidence"
          subtitle={`${run.calls_snapshot!.length} captured tool step${run.calls_snapshot!.length === 1 ? '' : 's'} — click any step to inspect payload`}
          badge={<Terminal size={13} />}
        >
          <div className="si-timeline-list">
            {run.calls_snapshot!.map((cs) => {
              const isOpen = !!expandedSteps[cs.call_id];
              return (
                <div key={cs.call_id} className="si-timeline-item" style={{ padding: '10px 12px' }}>
                  <button
                    type="button"
                    onClick={() => toggleStep(cs.call_id)}
                    style={{
                      width: '100%',
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <div className="si-title-row">
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <span className="si-step-num">#{cs.step_index}</span>
                      <strong className="si-mono" style={{ fontSize: 13 }}>{cs.tool}</strong>
                      <StatusBadge status={cs.status === 'fail' ? 'FAIL' : 'PASS'} label={cs.status} />
                    </div>
                    <span className="si-muted-xs si-tabular">{formatCompactDuration(cs.duration_ms)}</span>
                  </button>
                  {isOpen && (
                    <div style={{ marginTop: 8 }}>
                      {cs.input_preview && (
                        <>
                          <div className="si-mono-label">Input</div>
                          <pre className="si-code-preview">{cs.input_preview}</pre>
                        </>
                      )}
                      {cs.output_preview && (
                        <>
                          <div className="si-mono-label" style={{ marginTop: 8 }}>Output</div>
                          <pre className="si-code-preview">{cs.output_preview}</pre>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </DisclosureSection>
      )}

      {/* Progressive Disclosure: Raw Technical Details & JSON */}
      <DisclosureSection
        title="Technical Details & Raw JSON"
        subtitle="Internal IDs, engine version, rule coverage, and full JSON payload"
      >
        <div className="si-section-stack" style={{ gap: 12 }}>
          <div className="si-meta-kv">
            <div className="si-meta-kv-item">
              <span>Run ID</span>
              <code>{run.id}</code>
            </div>
            <div className="si-meta-kv-item">
              <span>Execution ID</span>
              <code>{run.execution_id}</code>
            </div>
            <div className="si-meta-kv-item">
              <span>Session ID</span>
              <code>{run.session_id}</code>
            </div>
            <div className="si-meta-kv-item">
              <span>Scoring Engine</span>
              <code>{run.scoring_version}</code>
            </div>
            <div className="si-meta-kv-item">
              <span>Rule Coverage</span>
              <code>
                {run.breakdown.applicable_rules_count} applicable · {run.breakdown.unobservable_rules_count} unobservable · {run.breakdown.excluded_rules_count} excluded
              </code>
            </div>
            {run.skill_fingerprint && (
              <div className="si-meta-kv-item">
                <span>Skill Fingerprint</span>
                <code>{run.skill_fingerprint}</code>
              </div>
            )}
          </div>

          <div className="si-actions-row">
            <button type="button" className="btn-secondary si-btn-sm" onClick={handleCopyJson}>
              {copiedJson ? <Check size={13} /> : <Copy size={13} />}
              {copiedJson ? 'Copied JSON' : 'Copy Raw JSON'}
            </button>
            <button type="button" className="btn-secondary si-btn-sm" onClick={handleExport}>
              <Download size={13} /> Download Report JSON
            </button>
          </div>
        </div>
      </DisclosureSection>
    </div>
  );
};
