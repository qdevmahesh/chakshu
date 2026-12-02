'use client';

import React, { useEffect, useState } from 'react';
import { EvaluationRun } from '../../lib/types';
import {
  fetchEvaluationRunDetail,
  submitHumanFeedback,
  exportEvaluationReportJSON,
} from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import {
  X,
  Download,
  Lightbulb,
  MessageSquarePlus,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface RunReportDrawerProps {
  runId: string | null;
  onClose: () => void;
  onUpdated: () => void;
}

export const RunReportDrawer: React.FC<RunReportDrawerProps> = ({ runId, onClose, onUpdated }) => {
  const [run, setRun] = useState<EvaluationRun | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [fbVerdict, setFbVerdict] = useState<'PASS' | 'PARTIAL' | 'FAIL'>('PASS');
  const [fbReward, setFbReward] = useState<number>(5);
  const [fbPenalty, setFbPenalty] = useState<number>(0);
  const [fbCallId, setFbCallId] = useState<string>('');
  const [fbComment, setFbComment] = useState<string>('');
  const [showFeedback, setShowFeedback] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!runId) {
      setRun(null);
      return;
    }
    setLoading(true);
    fetchEvaluationRunDetail(runId)
      .then((r) => setRun(r))
      .catch(() => setRun(null))
      .finally(() => setLoading(false));
  }, [runId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!runId) return null;

  const handleExport = async () => {
    if (!run) return;
    try {
      const data = await exportEvaluationReportJSON(run.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chakshu-report-${run.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setMsg(err?.message || 'Export failed.');
    }
  };

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!run) return;
    setBusy(true);
    try {
      const updated = await submitHumanFeedback(run.id, {
        target_call_id: fbCallId || undefined,
        verdict: fbVerdict,
        reward_points: Number(fbReward) || 0,
        penalty_points: Number(fbPenalty) || 0,
        comment: fbComment,
      });
      setRun(updated);
      setFbComment('');
      setShowFeedback(false);
      setMsg('Human review saved.');
      onUpdated();
      setTimeout(() => setMsg(null), 3000);
    } catch (err: any) {
      setMsg(err?.message || 'Failed to save human review.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="si-drawer-backdrop" onClick={onClose}>
      <div className="si-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="si-card-header" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
          <div>
            <div className="si-title-row">
              <h3 className="si-card-title">
                {run ? `${run.skill_name || 'No-Skill Baseline'} — Evaluation Report` : 'Evaluation Report'}
              </h3>
              {run && (
                <>
                  <span
                    className={`si-pill ${
                      run.status === 'PASS' ? 'si-chip-ok' : run.status === 'FAIL' ? 'si-chip-danger' : ''
                    }`}
                  >
                    {run.status === 'PASS' ? 'Passed' : run.status === 'FAIL' ? 'Failed' : run.status}
                  </span>
                  <span className={`si-pill ${run.security_verdict === 'CLEAN' ? 'si-chip-ok' : 'si-chip-danger'}`}>
                    {run.security_verdict === 'CLEAN' ? <ShieldCheck size={11} /> : <ShieldAlert size={11} />}{' '}
                    Security: {run.security_verdict}
                  </span>
                </>
              )}
            </div>
            {run && (
              <p className="si-card-sub">
                {run.scenario_name ? `Scenario: ${run.scenario_name} · ` : ''}
                {run.agent} ({run.model}) · {formatDateTime(run.created_at)}
              </p>
            )}
          </div>
          <div className="si-btn-row">
            {run && (
              <>
                <button className="btn-secondary" onClick={() => setShowFeedback(!showFeedback)}>
                  <MessageSquarePlus size={13} /> Add Review
                </button>
                <button className="si-btn-primary" onClick={handleExport}>
                  <Download size={13} /> Export JSON
                </button>
              </>
            )}
            <button className="btn-secondary" onClick={onClose} aria-label="Close report">
              <X size={14} />
            </button>
          </div>
        </div>

        {loading || !run ? (
          <div className="si-empty-state" style={{ marginTop: 16 }}>
            {loading ? 'Loading report...' : 'Report not found.'}
          </div>
        ) : (
          <div className="si-section-stack" style={{ marginTop: 14 }}>
            {msg && (
              <div className="si-banner si-banner-success">
                <CheckCircle2 size={15} /> <span>{msg}</span>
              </div>
            )}

            {/* Plain-English Verdict Summary */}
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
                <CheckCircle2 size={16} />
              ) : (
                <AlertTriangle size={16} />
              )}
              <div>
                <strong>
                  {run.status === 'PASS'
                    ? `Passed (${run.score !== null ? run.score.toFixed(0) : '—'}/100)`
                    : run.status === 'FAIL'
                    ? `Failed (${run.score !== null ? run.score.toFixed(0) : '—'}/100)`
                    : `${run.status} (${run.score !== null ? run.score.toFixed(0) : 'N/A'})`}
                </strong>
                {' — '}
                <span>
                  {run.status === 'PASS'
                    ? `Agent followed expected steps across ${run.tool_call_count} action(s)`
                    : run.breakdown.required_gate_failed
                    ? `Mandatory requirement failed: ${(run.breakdown.failed_required_rules || []).join(', ')}`
                    : `Some quality checks did not pass`}
                  {run.security_verdict === 'CLEAN'
                    ? ' with zero security issues.'
                    : ` · Security verdict: ${run.security_verdict} (tracked separately).`}
                </span>
              </div>
            </div>

            {/* Top Metrics */}
            <div className="si-kpi-grid">
              <div className="si-kpi-card">
                <div className="si-muted-xs">Quality Score</div>
                <div className="si-kpi-val">{run.score !== null ? run.score.toFixed(1) : 'N/A'}</div>
                <div className="si-muted-xs">
                  Pass threshold: {run.breakdown.pass_threshold}%
                </div>
              </div>
              <div className="si-kpi-card">
                <div className="si-muted-xs">Points Earned / Penalty</div>
                <div className="si-kpi-val" style={{ fontSize: 18 }}>
                  +{run.breakdown.earned_rewards} / -{run.breakdown.applied_penalties}
                </div>
                <div className="si-muted-xs">Max applicable: {run.breakdown.applicable_max_rewards}</div>
              </div>
              <div className="si-kpi-card">
                <div className="si-muted-xs">Execution Stats</div>
                <div className="si-kpi-val" style={{ fontSize: 18 }}>
                  {run.tool_call_count} actions · {run.duration_ms}ms
                </div>
                <div className="si-muted-xs">
                  {run.tokens_available ? `${run.total_tokens} tokens` : 'Token counts unrecorded'}
                </div>
              </div>
            </div>

            {/* Optional Human Review Form */}
            {showFeedback && (
              <form className="si-form-panel" onSubmit={handleFeedback}>
                <h4 style={{ marginBottom: 8 }}>Human Reviewer Judgment</h4>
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
                    <label className="si-label">Reward (+pts)</label>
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
                    <label className="si-label">Specific Tool Call</label>
                    <select value={fbCallId} onChange={(e) => setFbCallId(e.target.value)} className="si-input">
                      <option value="">Entire execution</option>
                      {(run.calls_snapshot || []).map((c) => (
                        <option key={c.call_id} value={c.call_id}>
                          #{c.step_index} {c.tool}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <input
                    required
                    value={fbComment}
                    onChange={(e) => setFbComment(e.target.value)}
                    placeholder="Explain what worked or needs fixing..."
                    className="si-input"
                  />
                  <button type="submit" className="si-btn-primary" disabled={busy}>
                    Save Review
                  </button>
                </div>
              </form>
            )}

            {/* Actionable Recommendations */}
            {(run.recommendations || []).length > 0 && (
              <div className="si-card">
                <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                  <Lightbulb size={15} className="text-accent" /> What to Improve
                </h4>
                {run.recommendations!.map((rec) => (
                  <div key={rec.id} className="si-insight-card" style={{ marginBottom: 6 }}>
                    <div className="si-title-row">
                      <span className="si-chip si-chip-warn">{rec.severity.toUpperCase()}</span>
                      <strong>{rec.title}</strong>
                    </div>
                    <p className="si-muted-xs" style={{ marginTop: 4 }}>{rec.description}</p>
                    <div className="si-muted-xs" style={{ marginTop: 4 }}>
                      <strong>Fix:</strong> {rec.recommended_change}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Dimension Bars */}
            <div className="si-card">
              <h4 className="si-card-title" style={{ marginBottom: 8 }}>Quality Dimensions</h4>
              <div className="si-dim-grid">
                {(run.breakdown.dimensions || []).map((d) => (
                  <div key={d.dimension} className="si-dim-card">
                    <div className="si-title-row" style={{ justifyContent: 'space-between' }}>
                      <strong>{d.name}</strong>
                      <span>{d.score !== null ? `${d.score.toFixed(0)}/100` : 'N/A'}</span>
                    </div>
                    <div className="si-progress-track">
                      <div
                        className={`si-progress-fill ${d.status === 'FAIL' ? 'fail' : 'pass'}`}
                        style={{ width: `${d.score ?? 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Rule Judgments */}
            <div className="si-card">
              <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                Checks & Evidence ({(run.judgments || []).length})
              </h4>
              <div className="si-table-wrap">
                <table className="si-table">
                  <thead>
                    <tr>
                      <th>Check</th>
                      <th>Source</th>
                      <th>Result</th>
                      <th>Points</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(run.judgments || []).map((j) => (
                      <tr key={j.id}>
                        <td><strong>{j.rule_name}</strong></td>
                        <td>
                          <span className={`si-pill ${j.method === 'llm_judge' ? 'si-pill-accent' : ''}`}>
                            {j.method === 'llm_judge' ? 'LLM Judge' : j.method === 'human' ? 'Human' : 'Deterministic'}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`si-pill ${
                              j.status === 'PASS' ? 'si-chip-ok' : j.status === 'FAIL' ? 'si-chip-danger' : ''
                            }`}
                          >
                            {j.status === 'NOT_APPLICABLE'
                              ? 'Excluded'
                              : j.status === 'UNOBSERVABLE'
                              ? 'Not Captured'
                              : j.status}
                          </span>
                        </td>
                        <td>
                          {j.earned_reward > 0
                            ? `+${j.earned_reward}`
                            : j.applied_penalty > 0
                            ? `-${j.applied_penalty}`
                            : '0'}
                        </td>
                        <td className="si-muted-xs">{j.explanation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Attributed Execution Steps */}
            {(run.calls_snapshot || []).length > 0 && (
              <div className="si-card">
                <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                  Captured Session Steps ({run.calls_snapshot!.length})
                </h4>
                <div className="si-timeline-list">
                  {run.calls_snapshot!.map((cs) => (
                    <div key={cs.call_id} className="si-timeline-item">
                      <div className="si-timeline-top">
                        <div className="si-title-row">
                          <span className="si-step-num">#{cs.step_index}</span>
                          <strong className="si-mono">{cs.tool}</strong>
                          <span className={`si-pill ${cs.status === 'fail' ? 'si-chip-danger' : 'si-chip-ok'}`}>
                            {cs.status}
                          </span>
                        </div>
                        <span className="si-muted-xs">{cs.duration_ms}ms</span>
                      </div>
                      {cs.input_preview && <pre className="si-code-preview">{cs.input_preview}</pre>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
