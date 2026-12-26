'use client';

import React, { useState, useEffect } from 'react';
import {
  ExecutionAssociation,
  CandidateInvocation,
  SessionSummary,
  BenchmarkSuite,
  SkillRecord,
  SkillVersion,
  UICall,
  EvaluationRun,
  ComparisonReport,
} from '../../lib/types';
import {
  attachExecution,
  detachExecution,
  fetchExecutionDetail,
  startEvaluationRun,
  submitHumanFeedback,
  compareEvaluations,
  fetchSkillVersions,
} from '../../lib/api';
import { formatDuration } from '../../lib/format';
import {
  Play,
  Link2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  GitCompare,
  MessageSquarePlus,
  Terminal,
  Copy,
  Download,
} from 'lucide-react';

interface ExecutionsTabProps {
  executions: ExecutionAssociation[];
  candidates: CandidateInvocation[];
  sessions: SessionSummary[];
  suites: BenchmarkSuite[];
  skills: SkillRecord[];
  onChanged: () => void;
  onInspectRunReport: (runId: string) => void;
}

export const ExecutionsInspectorTab: React.FC<ExecutionsTabProps> = ({
  executions,
  candidates,
  sessions,
  suites,
  skills,
  onChanged,
  onInspectRunReport,
}) => {
  const [selectedExecId, setSelectedExecId] = useState<string>(executions[0]?.id || '');
  const [detailCalls, setDetailCalls] = useState<UICall[]>([]);
  const [execRuns, setExecRuns] = useState<EvaluationRun[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  // Attach form
  const [sessionId, setSessionId] = useState<string>(sessions[0]?.session_id || '');
  const [suiteId, setSuiteId] = useState<string>(suites[0]?.id || '');
  const [scenarioId, setScenarioId] = useState<string>(suites[0]?.scenarios?.[0]?.id || '');
  const [skillId, setSkillId] = useState<string>(skills[0]?.id || '');
  const [execType, setExecType] = useState<'skill' | 'baseline'>('skill');
  const [label, setLabel] = useState<string>('');

  // Manual Human Feedback Form
  const [fbVerdict, setFbVerdict] = useState<'PASS' | 'PARTIAL' | 'FAIL'>('PASS');
  const [fbReward, setFbReward] = useState<number>(5);
  const [fbPenalty, setFbPenalty] = useState<number>(0);
  const [fbCallId, setFbCallId] = useState<string>('');
  const [fbComment, setFbComment] = useState<string>('');
  const [enableLLMJudge, setEnableLLMJudge] = useState<boolean>(false);

  const activeExec = executions.find((e) => e.id === selectedExecId) || executions[0] || null;
  const selectedSuiteObj = suites.find((s) => s.id === suiteId);

  useEffect(() => {
    if (!activeExec) {
      setDetailCalls([]);
      setExecRuns([]);
      return;
    }
    fetchExecutionDetail(activeExec.id)
      .then((res) => {
        setDetailCalls(res.window_calls || []);
        setExecRuns(res.runs || []);
      })
      .catch(() => {});
  }, [activeExec?.id]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 4000);
  };

  const handleAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId) return;
    setBusy(true);
    try {
      const created = await attachExecution({
        session_id: sessionId,
        suite_id: suiteId || undefined,
        scenario_id: scenarioId || undefined,
        skill_id: execType === 'skill' ? skillId || undefined : undefined,
        execution_type: execType,
        label: label.trim() || undefined,
      });
      setSelectedExecId(created.id);
      setLabel('');
      onChanged();
      notify('ok', `Attached execution ${created.id} (${created.attributed_call_ids.length} scoped events).`);
    } catch (err: any) {
      notify('err', err.message || 'Failed to attach session');
    } finally {
      setBusy(false);
    }
  };

  const handleEvaluate = async (execId: string) => {
    setBusy(true);
    try {
      const run: EvaluationRun = await startEvaluationRun({
        execution_id: execId,
        enable_llm_judge: enableLLMJudge,
      });
      onChanged();
      const updated = await fetchExecutionDetail(execId);
      setExecRuns(updated.runs || []);
      notify(
        'ok',
        `Evaluation complete: ${run.status} (Score: ${run.score !== null ? run.score.toFixed(1) : 'N/A'}, Security: ${run.security_verdict})`
      );
    } catch (err: any) {
      notify('err', err.message || 'Evaluation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleHumanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetRun = execRuns[0];
    if (!targetRun) return;
    setBusy(true);
    try {
      await submitHumanFeedback(targetRun.id, {
        target_call_id: fbCallId || undefined,
        verdict: fbVerdict,
        reward_points: Number(fbReward) || 0,
        penalty_points: Number(fbPenalty) || 0,
        comment: fbComment,
      });
      setFbComment('');
      if (activeExec) {
        const updated = await fetchExecutionDetail(activeExec.id);
        setExecRuns(updated.runs || []);
      }
      onChanged();
      notify('ok', 'Recorded human judgment while preserving deterministic results.');
    } catch (err: any) {
      notify('err', err.message || 'Human feedback submission failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="si-section-stack">
      {statusMsg && (
        <div className={`si-banner ${statusMsg.type === 'err' ? 'si-banner-danger' : 'si-banner-success'}`}>
          {statusMsg.type === 'err' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Attach Execution Card */}
      <div className="si-card">
        <h3 className="si-card-title">Associate Captured Session with Benchmark Scenario</h3>
        <p className="si-card-sub">
          Attribute real execution windows from Codex, Claude Code, or Gemini CLI transcripts without re-executing commands.
        </p>
        <form className="si-form-grid" style={{ marginTop: 12 }} onSubmit={handleAttach}>
          <div>
            <label className="si-label">Captured Session *</label>
            <select value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="si-input" required>
              <option value="">-- Choose session --</option>
              {sessions.map((s) => (
                <option key={s.session_id} value={s.session_id}>
                  {s.short_session_id} · {s.agent} · {s.total_calls} calls · {s.title || 'Session'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="si-label">Benchmark Suite</label>
            <select
              value={suiteId}
              onChange={(e) => {
                setSuiteId(e.target.value);
                const found = suites.find((st) => st.id === e.target.value);
                setScenarioId(found?.scenarios?.[0]?.id || '');
              }}
              className="si-input"
            >
              <option value="">Ad-hoc (No Suite)</option>
              {suites.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="si-label">Scenario</label>
            <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)} className="si-input">
              <option value="">Unscoped</option>
              {(selectedSuiteObj?.scenarios || []).map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="si-label">Execution Mode & Skill</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                value={execType}
                onChange={(e) => setExecType(e.target.value as 'skill' | 'baseline')}
                className="si-input"
                style={{ width: 120 }}
              >
                <option value="skill">Skill</option>
                <option value="baseline">Baseline</option>
              </select>
              {execType === 'skill' && (
                <select value={skillId} onChange={(e) => setSkillId(e.target.value)} className="si-input">
                  <option value="">Auto-detect skill</option>
                  {skills.map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {sk.skill_name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          <div>
            <label className="si-label">Run Label (optional)</label>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Trial #1"
              className="si-input"
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="si-btn-primary" disabled={busy || !sessionId}>
              <Link2 size={13} /> Associate Execution
            </button>
          </div>
        </form>

        {/* Auto-discovered Skill Invocations */}
        {candidates.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div className="si-mono-label" style={{ marginBottom: 6 }}>
              AUTO-DETECTED SKILL INVOCATION WINDOWS IN CAPTURED TRANSCRIPTS ({candidates.length})
            </div>
            <div className="si-chip-wrap">
              {candidates.slice(0, 8).map((c) => (
                <button
                  key={`${c.session_id}-${c.trigger_call_id}`}
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const created = await attachExecution({
                      session_id: c.session_id,
                      suite_id: suiteId || undefined,
                      scenario_id: scenarioId || undefined,
                      skill_name: c.skill_name,
                      trigger_call_id: c.trigger_call_id,
                      execution_type: 'skill',
                    });
                    setSelectedExecId(created.id);
                    onChanged();
                    notify('ok', `Attached detected "${c.skill_name}" window from ${c.short_session_id}.`);
                  }}
                >
                  <Terminal size={12} /> {c.skill_name} · {c.short_session_id} ({c.agent}) · {c.window_action_count}/
                  {c.total_session_calls} calls · {Math.round(c.attribution_confidence * 100)}% conf
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Execution Inspector Split */}
      {executions.length === 0 ? (
        <div className="si-empty-state">
          <Link2 size={28} className="text-accent" />
          <h4>No Associated Executions Yet</h4>
          <p>Select a captured session above or click an auto-detected skill invocation chip to inspect and evaluate it.</p>
        </div>
      ) : (
        <div className="si-split-layout">
          <div className="si-side-list">
            <div className="si-side-header">Associated Executions ({executions.length})</div>
            {executions.map((ex) => (
              <div
                key={ex.id}
                className={`si-side-item ${activeExec?.id === ex.id ? 'active' : ''}`}
                onClick={() => setSelectedExecId(ex.id)}
              >
                <div className="si-side-item-top">
                  <strong>{ex.skill_name || (ex.execution_type === 'baseline' ? 'No-Skill Baseline' : ex.short_session_id)}</strong>
                  <span className={`si-pill ${ex.execution_type === 'baseline' ? '' : 'si-pill-accent'}`}>
                    {ex.execution_type}
                  </span>
                </div>
                <div className="si-muted-xs">
                  {ex.short_session_id} · {ex.agent} · {ex.total_calls} actions ·{' '}
                  {Math.round(ex.attribution_confidence * 100)}% conf
                </div>
              </div>
            ))}
          </div>

          {activeExec && (
            <div className="si-main-detail">
              <div className="si-card">
                <div className="si-card-header">
                  <div>
                    <div className="si-title-row">
                      <h3 className="si-card-title">
                        Execution Inspector — {activeExec.skill_name || 'Baseline Window'} ({activeExec.short_session_id})
                      </h3>
                      <span className="si-pill">
                        Attribution: {activeExec.attribution_method} ({Math.round(activeExec.attribution_confidence * 100)}%)
                      </span>
                      {activeExec.skill_fingerprint && (
                        <span className="si-pill si-mono">fp:{activeExec.skill_fingerprint.slice(0, 8)}</span>
                      )}
                    </div>
                    <p className="si-card-sub">
                      Agent: <strong>{activeExec.agent}</strong> · Model: <strong>{activeExec.model}</strong> · Duration:{' '}
                      {formatDuration(activeExec.duration_ms)} · Scoped Actions: {activeExec.total_calls} (Failed:{' '}
                      {activeExec.failed_calls})
                    </p>
                  </div>
                  <div className="si-btn-row">
                    <label className="si-checkbox-label" title="Opt-in LLM-as-a-Judge (disabled by default unless configured)">
                      <input
                        type="checkbox"
                        checked={enableLLMJudge}
                        onChange={(e) => setEnableLLMJudge(e.target.checked)}
                      />
                      LLM Judge (opt-in)
                    </label>
                    <button className="si-btn-primary" disabled={busy} onClick={() => handleEvaluate(activeExec.id)}>
                      <Play size={13} /> Evaluate Execution
                    </button>
                    <button
                      className="btn-secondary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await detachExecution(activeExec.id);
                          onChanged();
                        } catch (err: any) {
                          setStatusMsg({ type: 'err', text: err?.message || 'Failed to detach execution' });
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Latest Score Summary + Human Feedback */}
                {execRuns.length > 0 && (
                  <div className="si-eval-summary-box">
                    <div className="si-card-header" style={{ marginBottom: 8 }}>
                      <div className="si-title-row">
                        <strong>Latest Run: {execRuns[0].status}</strong>
                        <span className="si-score-badge">
                          Score: {execRuns[0].score != null ? execRuns[0].score.toFixed(1) : 'UNEVALUATED'}
                        </span>
                        <span
                          className={`si-pill ${
                            execRuns[0].security_verdict === 'VIOLATION'
                              ? 'si-chip-danger'
                              : execRuns[0].security_verdict === 'WARNING'
                              ? 'si-chip-warn'
                              : 'si-chip-ok'
                          }`}
                        >
                          Security: {execRuns[0].security_verdict}
                        </span>
                      </div>
                      <button className="btn-secondary" onClick={() => onInspectRunReport(execRuns[0].id)}>
                        Open Full Report
                      </button>
                    </div>

                    <form className="si-human-form" onSubmit={handleHumanSubmit}>
                      <div className="si-mono-label">
                        <MessageSquarePlus size={12} /> MANUAL HUMAN SCORING & EVIDENCE REVIEW
                      </div>
                      <div className="si-form-grid" style={{ marginTop: 6 }}>
                        <div>
                          <label className="si-label">Verdict</label>
                          <select
                            value={fbVerdict}
                            onChange={(e) => setFbVerdict(e.target.value as 'PASS' | 'PARTIAL' | 'FAIL')}
                            className="si-input"
                          >
                            <option value="PASS">PASS</option>
                            <option value="PARTIAL">PARTIAL</option>
                            <option value="FAIL">FAIL</option>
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
                          <label className="si-label">Evidence Call (optional)</label>
                          <select value={fbCallId} onChange={(e) => setFbCallId(e.target.value)} className="si-input">
                            <option value="">Execution-wide</option>
                            {(activeExec.calls || []).map((c) => (
                              <option key={c.call_id} value={c.call_id}>
                                #{c.step_index} {c.tool} ({c.call_id})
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
                          placeholder="Add reviewer judgment rationale & evidence observations..."
                          className="si-input"
                        />
                        <button type="submit" className="si-btn-primary" disabled={busy}>
                          Submit Human Feedback
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* Attributed Execution Timeline (collapsible payloads) */}
                <h4 style={{ margin: '14px 0 8px' }}>
                  Attributed Execution Steps ({(activeExec.calls || []).length})
                </h4>
                <div className="si-timeline-list">
                  {(activeExec.calls || []).map((cs) => {
                    const full = detailCalls.find((d) => d.id === cs.call_id);
                    const hasPayload = Boolean(full?.unwrapped_payload || cs.input_preview || cs.output_preview);
                    return (
                      <details key={cs.call_id} className="si-timeline-item">
                        <summary className="si-timeline-top" style={{ cursor: hasPayload ? 'pointer' : 'default', listStyle: 'none' }}>
                          <div className="si-title-row">
                            <span className="si-step-num">#{cs.step_index}</span>
                            <strong className="si-mono">{cs.tool}</strong>
                            <span className="si-pill">{cs.attribution_role}</span>
                            <span className={`si-pill ${cs.status === 'fail' ? 'si-chip-danger' : 'si-chip-ok'}`}>
                              {cs.status}
                            </span>
                            <span className="si-muted-xs">{cs.duration_ms}ms</span>
                          </div>
                          <span className="si-muted-xs">
                            {Math.round(cs.attribution_confidence * 100)}% conf{hasPayload ? ' · Inspect' : ''}
                          </span>
                        </summary>
                        {(full?.unwrapped_payload || cs.input_preview) && (
                          <pre className="si-code-preview">{full?.unwrapped_payload || cs.input_preview}</pre>
                        )}
                        {cs.output_preview && (
                          <div className="si-muted-xs" style={{ marginTop: 6 }}>
                            <strong>Output:</strong> {cs.output_preview}
                          </div>
                        )}
                        {(cs.security_risks || []).length > 0 && (
                          <div className="si-chip-wrap" style={{ marginTop: 6 }}>
                            {cs.security_risks!.map((rk, idx) => (
                              <span key={idx} className="si-chip si-chip-danger">
                                {rk}
                              </span>
                            ))}
                          </div>
                        )}
                      </details>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface ComparisonTabProps {
  suites: BenchmarkSuite[];
  skills: SkillRecord[];
  runs: EvaluationRun[];
}

export const ComparisonDashboardTab: React.FC<ComparisonTabProps> = ({ suites, skills, runs }) => {
  const [mode, setMode] = useState<string>('version_vs_version');
  const [suiteId, setSuiteId] = useState<string>(suites[0]?.id || '');
  const [skillId, setSkillId] = useState<string>(skills[0]?.id || '');
  const [skillB, setSkillB] = useState<string>(skills[1]?.id || skills[0]?.id || '');
  const [versions, setVersions] = useState<SkillVersion[]>([]);
  const [versionA, setVersionA] = useState<string>('');
  const [versionB, setVersionB] = useState<string>('');
  const [runA, setRunA] = useState<string>(runs[1]?.id || runs[0]?.id || '');
  const [runB, setRunB] = useState<string>(runs[0]?.id || '');
  const [agentA, setAgentA] = useState<string>('claude-code');
  const [agentB, setAgentB] = useState<string>('gemini');

  const [report, setReport] = useState<ComparisonReport | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [showCustomCompare, setShowCustomCompare] = useState<boolean>(false);
  const [copiedPR, setCopiedPR] = useState<boolean>(false);

  useEffect(() => {
    if (!skillId) return;
    fetchSkillVersions(skillId)
      .then((vers) => {
        setVersions(vers || []);
        if (vers.length >= 2) {
          setVersionA(vers[1].id);
          setVersionB(vers[0].id);
        } else if (vers.length === 1) {
          setVersionA(vers[0].id);
          setVersionB(vers[0].id);
        }
      })
      .catch(() => {});
  }, [skillId]);

  const executeCompare = async (override?: Partial<Parameters<typeof compareEvaluations>[0]>) => {
    setBusy(true);
    setErrMsg(null);
    const activeMode = override?.mode || mode;
    try {
      const rep = await compareEvaluations({
        mode: activeMode,
        suite_id: override?.suite_id !== undefined ? override.suite_id : suiteId || undefined,
        skill_id: override?.skill_id !== undefined ? override.skill_id : skillId || undefined,
        skill_b: activeMode === 'skill_vs_skill' ? override?.skill_b || skillB : undefined,
        version_a: activeMode === 'version_vs_version' ? override?.version_a || versionA : undefined,
        version_b: activeMode === 'version_vs_version' ? override?.version_b || versionB : undefined,
        run_ids_a: override?.run_ids_a || (activeMode === 'run_vs_run' && runA ? [runA] : undefined),
        run_ids_b: override?.run_ids_b || (activeMode === 'run_vs_run' && runB ? [runB] : undefined),
        agent_a: activeMode === 'agent_model' ? agentA : undefined,
        agent_b: activeMode === 'agent_model' ? agentB : undefined,
      });
      setReport(rep);
    } catch (err: any) {
      setErrMsg(err.message || 'Comparison failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeCompare();
  };

  const multiRevSkill = skills.find((sk) => (sk.version_count || 0) >= 2) || skills[0];

  return (
    <div className="si-section-stack">
      <div className="si-card">
        <div className="si-card-header">
          <div>
            <h3 className="si-card-title">Compare Versions & Baselines</h3>
            <p className="si-card-sub">
              Pick a 1-click preset below or open Custom Setup for fine-grained cohorts.
            </p>
          </div>
          <button className="btn-secondary" onClick={() => setShowCustomCompare(!showCustomCompare)}>
            {showCustomCompare ? 'Hide Custom Setup' : 'Custom Setup'}
          </button>
        </div>

        {/* 1-Click Presets */}
        <div className="si-btn-row" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="si-btn-primary"
            disabled={busy || !multiRevSkill}
            onClick={async () => {
              if (!multiRevSkill) return;
              setMode('version_vs_version');
              setSkillId(multiRevSkill.id);
              const vers = await fetchSkillVersions(multiRevSkill.id).catch(() => []);
              if (vers.length >= 2) {
                setVersionA(vers[1].id);
                setVersionB(vers[0].id);
                await executeCompare({
                  mode: 'version_vs_version',
                  skill_id: multiRevSkill.id,
                  version_a: vers[1].id,
                  version_b: vers[0].id,
                  suite_id: '',
                });
              } else {
                setErrMsg(`Skill "${multiRevSkill.skill_name}" only has ${vers.length} revision so far. Edit SKILL.md and rescan to compare revisions.`);
              }
            }}
          >
            <GitCompare size={13} /> Latest vs Previous Revision
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={busy || !skillId}
            onClick={() => {
              setMode('skill_vs_baseline');
              executeCompare({ mode: 'skill_vs_baseline', skill_id: skillId, suite_id: suiteId || '' });
            }}
          >
            Skill vs No-Skill Baseline
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={busy || runs.length < 2}
            onClick={() => {
              setMode('run_vs_run');
              setRunA(runs[1].id);
              setRunB(runs[0].id);
              executeCompare({
                mode: 'run_vs_run',
                run_ids_a: [runs[1].id],
                run_ids_b: [runs[0].id],
              });
            }}
          >
            Compare Latest 2 Runs
          </button>
        </div>

        {showCustomCompare && (
        <form className="si-form-grid" style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }} onSubmit={handleCompare}>
          <div>
            <label className="si-label">Comparison Mode</label>
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="si-input">
              <option value="version_vs_version">Skill Version A vs Version B</option>
              <option value="skill_vs_baseline">Skill-Enabled vs No-Skill Baseline</option>
              <option value="skill_vs_skill">Skill Implementation A vs B</option>
              <option value="run_vs_run">Execution Run A vs Run B</option>
              <option value="agent_model">Agent / Model Cohort A vs B</option>
            </select>
          </div>

          {mode !== 'run_vs_run' && (
            <div>
              <label className="si-label">Benchmark Suite Scope</label>
              <select value={suiteId} onChange={(e) => setSuiteId(e.target.value)} className="si-input">
                <option value="">All Suites</option>
                {suites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(mode === 'version_vs_version' || mode === 'skill_vs_baseline' || mode === 'skill_vs_skill') && (
            <div>
              <label className="si-label">{mode === 'skill_vs_skill' ? 'Skill A' : 'Target Skill'}</label>
              <select value={skillId} onChange={(e) => setSkillId(e.target.value)} className="si-input">
                {skills.map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.skill_name} ({sk.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'version_vs_version' && (
            <>
              <div>
                <label className="si-label">Baseline Revision (A)</label>
                <select value={versionA} onChange={(e) => setVersionA(e.target.value)} className="si-input">
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.version_label} · {v.content_fingerprint.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="si-label">Candidate Revision (B)</label>
                <select value={versionB} onChange={(e) => setVersionB(e.target.value)} className="si-input">
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.version_label} · {v.content_fingerprint.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {mode === 'skill_vs_skill' && (
            <div>
              <label className="si-label">Candidate Skill (B)</label>
              <select value={skillB} onChange={(e) => setSkillB(e.target.value)} className="si-input">
                {skills.map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.skill_name} ({sk.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'run_vs_run' && (
            <>
              <div>
                <label className="si-label">Run A (Baseline)</label>
                <select value={runA} onChange={(e) => setRunA(e.target.value)} className="si-input">
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      [{r.status} {r.score !== null ? r.score.toFixed(0) : 'N/A'}] {r.skill_name || 'Baseline'} · {r.agent}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="si-label">Run B (Candidate)</label>
                <select value={runB} onChange={(e) => setRunB(e.target.value)} className="si-input">
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      [{r.status} {r.score !== null ? r.score.toFixed(0) : 'N/A'}] {r.skill_name || 'Baseline'} · {r.agent}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {mode === 'agent_model' && (
            <>
              <div>
                <label className="si-label">Agent Cohort A</label>
                <input value={agentA} onChange={(e) => setAgentA(e.target.value)} className="si-input" />
              </div>
              <div>
                <label className="si-label">Agent Cohort B</label>
                <input value={agentB} onChange={(e) => setAgentB(e.target.value)} className="si-input" />
              </div>
            </>
          )}

          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="si-btn-primary" disabled={busy}>
              <GitCompare size={14} /> Run Comparison
            </button>
          </div>
        </form>
        )}
      </div>

      {errMsg && (
        <div className="si-banner si-banner-danger">
          <AlertTriangle size={15} /> <span>{errMsg}</span>
        </div>
      )}

      {!report && !errMsg && (
        <div className="si-empty-state">
          <GitCompare size={26} className="text-accent" />
          <strong style={{ color: 'var(--text)', fontSize: 14.5 }}>Choose a comparison to inspect deltas</strong>
          <p className="si-muted" style={{ maxWidth: 480 }}>
            Select one of the quick presets above to compare skill revisions, measure a skill against a no-skill baseline, or diff your latest two runs.
          </p>
        </div>
      )}

      {report && (
        <div className="si-section-stack">
          {/* Compatibility & Trial Honesty Banner */}
          <div
            className={`si-banner ${
              report.compatibility === 'INCOMPATIBLE'
                ? 'si-banner-danger'
                : report.compatibility === 'PARTIAL_CAVEATS'
                ? 'si-banner-warn'
                : 'si-banner-success'
            }`}
          >
            {report.compatibility === 'COMPATIBLE' ? <ShieldCheck size={16} /> : <AlertTriangle size={16} />}
            <div>
              <strong>
                Compatibility: {report.compatibility} · Outcome: {report.overall_outcome}
              </strong>
              <div className="si-muted-xs">{report.statistical_note}</div>
              {report.compatibility_warnings.map((w, i) => (
                <div key={i} className="si-muted-xs">
                  • {w}
                </div>
              ))}
            </div>
          </div>

          {/* Side-by-Side Aggregate Cards */}
          <div className="si-compare-grid">
            {[report.side_a, report.side_b].map((side, idx) => (
              <div key={idx} className="si-card">
                <div className="si-title-row" style={{ marginBottom: 8 }}>
                  <h4 className="si-card-title">{side.label}</h4>
                  <span className="si-pill">n = {side.sample_size} run(s)</span>
                </div>
                <div className="si-kpi-mini-grid">
                  <div>
                    <div className="si-muted-xs">Mean Quality Score</div>
                    <div className="si-kpi-val">
                      {side.mean_score !== null ? side.mean_score.toFixed(1) : 'UNEVALUATED'}
                    </div>
                  </div>
                  <div>
                    <div className="si-muted-xs">Task Success Rate</div>
                    <div className="si-kpi-val">{side.success_rate.toFixed(0)}%</div>
                  </div>
                  <div>
                    <div className="si-muted-xs">Mean Latency / Calls</div>
                    <div className="si-kpi-val" style={{ fontSize: 16 }}>
                      {Math.round(side.mean_duration_ms)}ms · {side.mean_tool_calls.toFixed(1)} calls
                    </div>
                  </div>
                  <div>
                    <div className="si-muted-xs">Tokens / Est. Cost</div>
                    <div className="si-kpi-val" style={{ fontSize: 16 }}>
                      {side.mean_tokens !== null ? `${Math.round(side.mean_tokens)} tok` : 'Missing'} · $
                      {side.mean_cost_usd.toFixed(4)}
                    </div>
                  </div>
                </div>
                <div className="si-muted-xs" style={{ marginTop: 8 }}>
                  Agents: {side.agents.join(', ') || 'none'} · Models: {side.models.join(', ') || 'none'} · Security
                  Violations: <strong>{side.security_violations}</strong> (kept separate from quality score)
                </div>
              </div>
            ))}
          </div>

          {/* Dimension Deltas */}
          {Object.keys(report.dimension_deltas).length > 0 && (
            <div className="si-card">
              <h4 className="si-card-title" style={{ marginBottom: 10 }}>
                Quality Dimension Comparison
              </h4>
              <div className="si-dim-grid">
                {Object.entries(report.dimension_deltas).map(([dim, delta]) => (
                  <div key={dim} className="si-dim-card">
                    <div className="si-muted-xs">{dim.replace(/_/g, ' ')}</div>
                    <div className="si-title-row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
                      <span>
                        {(report.side_a.dimension_scores[dim] ?? 0).toFixed(0)} →{' '}
                        {(report.side_b.dimension_scores[dim] ?? 0).toFixed(0)}
                      </span>
                      <strong className={delta < 0 ? 'text-danger' : delta > 0 ? 'text-success' : ''}>
                        {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Regressions */}
          {report.regressions.length > 0 && (
            <div className="si-card">
              <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                <ShieldAlert size={15} className="text-danger" /> Detected Regressions ({report.regressions.length})
              </h4>
              {report.regressions.map((reg, i) => (
                <div key={i} className="si-regression-row">
                  <span className="si-chip si-chip-danger">{reg.severity.toUpperCase()}</span>
                  <span>{reg.summary}</span>
                </div>
              ))}
            </div>
          )}

          {/* Paired Scenario Table + Export */}
          <div className="si-card">
            <div className="si-card-header">
              <h4 className="si-card-title">
                Paired Scenario-by-Scenario Comparison ({report.paired_count} paired)
              </h4>
              <div className="si-btn-row">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    const lines = [
                      `### Skill Benchmark Comparison: ${report.side_a.label} vs ${report.side_b.label}`,
                      `- **Outcome:** ${report.overall_outcome} (${report.compatibility})`,
                      `- **Mean Score:** ${report.side_a.mean_score?.toFixed(1) ?? 'N/A'} -> ${report.side_b.mean_score?.toFixed(1) ?? 'N/A'}`,
                      `- **Success Rate:** ${report.side_a.success_rate.toFixed(0)}% -> ${report.side_b.success_rate.toFixed(0)}%`,
                      `- **Statistical Note:** ${report.statistical_note}`,
                      '',
                      '| Scenario | Score A -> B | Delta | Latency Delta | Calls Delta | Outcome |',
                      '| :--- | :--- | :--- | :--- | :--- | :--- |',
                      ...report.paired_scenarios.map(
                        (r) =>
                          `| ${r.scenario_name} | ${r.score_a?.toFixed(1) ?? '-'} -> ${r.score_b?.toFixed(1) ?? '-'} | ${
                            r.score_delta !== null ? (r.score_delta > 0 ? `+${r.score_delta.toFixed(1)}` : r.score_delta.toFixed(1)) : '-'
                          } | ${r.duration_delta_ms > 0 ? `+${Math.round(r.duration_delta_ms)}ms` : `${Math.round(r.duration_delta_ms)}ms`} | ${
                            r.tool_calls_delta > 0 ? `+${r.tool_calls_delta.toFixed(1)}` : r.tool_calls_delta.toFixed(1)
                          } | ${r.outcome} |`
                      ),
                    ];
                    navigator.clipboard.writeText(lines.join('\n'));
                    setCopiedPR(true);
                    setTimeout(() => setCopiedPR(false), 2000);
                  }}
                >
                  <Copy size={12} /> {copiedPR ? 'Copied PR Markdown!' : 'Copy PR Markdown'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `chakshu-comparison-${report.mode}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  <Download size={12} /> Export JSON
                </button>
              </div>
            </div>
            <div className="si-table-wrap">
              <table className="si-table">
                <thead>
                  <tr>
                    <th>Scenario</th>
                    <th>Trials (A / B)</th>
                    <th>Score A → B</th>
                    <th>Delta</th>
                    <th>Success Rate</th>
                    <th>Latency Δ</th>
                    <th>Calls Δ</th>
                    <th>Security (A → B)</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {report.paired_scenarios.map((row) => (
                    <tr key={row.scenario_id}>
                      <td>
                        <strong>{row.scenario_name}</strong>
                        {row.regression_reason && <div className="si-muted-xs text-danger">{row.regression_reason}</div>}
                      </td>
                      <td>
                        {row.trials_a} / {row.trials_b}
                      </td>
                      <td>
                        {row.score_a !== null ? row.score_a.toFixed(1) : '—'} →{' '}
                        {row.score_b !== null ? row.score_b.toFixed(1) : '—'}
                      </td>
                      <td>
                        {row.score_delta !== null ? (
                          <strong className={row.score_delta < 0 ? 'text-danger' : row.score_delta > 0 ? 'text-success' : ''}>
                            {row.score_delta > 0 ? `+${row.score_delta.toFixed(1)}` : row.score_delta.toFixed(1)}
                          </strong>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {row.success_rate_a.toFixed(0)}% → {row.success_rate_b.toFixed(0)}%
                      </td>
                      <td className="si-muted-xs">
                        {row.duration_delta_ms > 0 ? `+${Math.round(row.duration_delta_ms)}ms` : `${Math.round(row.duration_delta_ms)}ms`}
                      </td>
                      <td className="si-muted-xs">
                        {row.tool_calls_delta > 0 ? `+${row.tool_calls_delta.toFixed(1)}` : row.tool_calls_delta.toFixed(1)}
                      </td>
                      <td>
                        {row.security_verdict_a || '—'} → {row.security_verdict_b || '—'}
                      </td>
                      <td>
                        <span
                          className={`si-pill ${
                            row.outcome === 'REGRESSED'
                              ? 'si-chip-danger'
                              : row.outcome === 'IMPROVED'
                              ? 'si-chip-ok'
                              : ''
                          }`}
                        >
                          {row.outcome}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
