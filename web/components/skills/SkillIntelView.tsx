'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  SkillIntelOverview,
  SkillRecord,
  SkillDetailResponse,
  BenchmarkSuite,
  ExecutionAssociation,
  CandidateInvocation,
  EvaluationProfile,
  EvaluationRun,
  SessionSummary,
  JudgeConfig,
  LocalAgentOption,
  LocalEnvKeyOption,
} from '../../lib/types';
import {
  fetchSkillIntelOverview,
  fetchSkills,
  fetchSkillDetail,
  fetchBenchmarkSuites,
  fetchBenchmarkTemplates,
  fetchEvaluationExecutions,
  fetchEvaluationProfiles,
  createEvaluationProfile,
  updateEvaluationProfile,
  createEvaluationRule,
  deleteEvaluationRule,
  fetchEvaluationRuns,
  fetchEvaluationRunDetail,
  exportEvaluationReportJSON,
  autoEvaluateSkills,
  createBenchmarkSuite,
  fetchJudgeConfig,
  saveJudgeConfig,
  testJudgeConfig,
} from '../../lib/api';
import { SkillIntelSubTab } from '../../lib/router';
import { formatDateTime } from '../../lib/format';
import { BenchmarkStudioTab } from './BenchmarkStudioTab';
import { ExecutionsInspectorTab, ComparisonDashboardTab } from './ExecutionsAndCompareTabs';
import { RunReportDrawer } from './RunReportDrawer';
import {
  Award,
  BookOpen,
  Layers,
  GitCompare,
  Sliders,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Download,
  Plus,
  Trash2,
  Lightbulb,
  Play,
} from 'lucide-react';

interface SkillIntelViewProps {
  subTab: SkillIntelSubTab;
  selectedItemId?: string;
  onSubTabChange: (tab: SkillIntelSubTab, itemId?: string) => void;
  sessions: SessionSummary[];
  refreshTick?: number;
}

export const SkillIntelView: React.FC<SkillIntelViewProps> = ({
  subTab,
  selectedItemId,
  onSubTabChange,
  sessions,
  refreshTick = 0,
}) => {
  const [overview, setOverview] = useState<SkillIntelOverview | null>(null);
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [selectedSkillId, setSelectedSkillId] = useState<string>(selectedItemId || '');
  const [skillDetail, setSkillDetail] = useState<SkillDetailResponse | null>(null);

  const [suites, setSuites] = useState<BenchmarkSuite[]>([]);
  const [templates, setTemplates] = useState<BenchmarkSuite[]>([]);
  const [executions, setExecutions] = useState<ExecutionAssociation[]>([]);
  const [candidates, setCandidates] = useState<CandidateInvocation[]>([]);
  const [profiles, setProfiles] = useState<EvaluationProfile[]>([]);
  const [runs, setRuns] = useState<EvaluationRun[]>([]);
  const [selectedRunDetail, setSelectedRunDetail] = useState<EvaluationRun | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [scanning, setScanning] = useState<boolean>(false);
  const [autoEvaluating, setAutoEvaluating] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [drawerRunId, setDrawerRunId] = useState<string | null>(null);
  const [skillSearch, setSkillSearch] = useState<string>('');
  const [scorecardFilter, setScorecardFilter] = useState<'all' | 'passed' | 'needs_work' | 'untested'>('all');
  const [inspectedVersionId, setInspectedVersionId] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Profile & Rule Creation State
  const [activeProfileId, setActiveProfileId] = useState<string>('profile_default_v1');
  const [newProfileName, setNewProfileName] = useState<string>('');
  const [newRuleName, setNewRuleName] = useState<string>('');
  const [newRuleDim, setNewRuleDim] = useState<string>('instruction_adherence');
  const [newRuleCondType, setNewRuleCondType] = useState<string>('required_tool');
  const [newRuleTool, setNewRuleTool] = useState<string>('run_command');
  const [newRuleArg, setNewRuleArg] = useState<string>('go test');
  const [newRuleReward, setNewRuleReward] = useState<number>(15);
  const [newRulePenalty, setNewRulePenalty] = useState<number>(15);
  const [newRuleSeverity, setNewRuleSeverity] = useState<string>('high');
  const [newRuleRequired, setNewRuleRequired] = useState<boolean>(false);
  const [showCustomRuleForm, setShowCustomRuleForm] = useState<boolean>(false);

  // Optional LLM-as-a-Judge State
  const [judgeCfg, setJudgeCfg] = useState<JudgeConfig>({
    id: 'default',
    enabled: false,
    consent_granted: false,
    provider: 'local_agent',
    agent_cli: 'claude',
    endpoint_url: '',
    model: '',
    api_key_env: '',
    has_api_key: false,
  });
  const [localAgents, setLocalAgents] = useState<LocalAgentOption[]>([]);
  const [localEnvKeys, setLocalEnvKeys] = useState<LocalEnvKeyOption[]>([]);
  const [judgeAPIKeyInput, setJudgeAPIKeyInput] = useState<string>('');
  const [judgeTestResult, setJudgeTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [judgeBusy, setJudgeBusy] = useState<boolean>(false);

  const loadAll = useCallback(async (scan = false) => {
    if (scan) setScanning(true);
    try {
      const [ov, skList, stList, tplList, exData, profList, runList, jRes] = await Promise.all([
        fetchSkillIntelOverview(scan),
        fetchSkills(scan),
        fetchBenchmarkSuites(),
        fetchBenchmarkTemplates(),
        fetchEvaluationExecutions({ include_candidates: true }),
        fetchEvaluationProfiles(),
        fetchEvaluationRuns(),
        fetchJudgeConfig().catch(() => null),
      ]);
      setOverview(ov);
      setSkills(skList || []);
      setSuites(stList || []);
      setTemplates(tplList || []);
      setExecutions(exData.items || []);
      setCandidates(exData.candidate_invocations || []);
      setProfiles(profList || []);
      setRuns(runList || []);
      if (jRes) {
        setJudgeCfg(jRes.config);
        setLocalAgents(jRes.available_local_agents || []);
        setLocalEnvKeys(jRes.available_env_keys || []);
      }
      setErrMsg(null);
    } catch (err: any) {
      setErrMsg(err.message || 'Failed to load Skill Intelligence telemetry');
    } finally {
      setLoading(false);
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll, refreshTick]);

  // Load selected skill details
  const effectiveSkillId = selectedSkillId || skills[0]?.id || '';
  useEffect(() => {
    setInspectedVersionId(null);
    if (subTab === 'catalog' && effectiveSkillId) {
      fetchSkillDetail(effectiveSkillId)
        .then(setSkillDetail)
        .catch(() => setSkillDetail(null));
    }
  }, [subTab, effectiveSkillId, skills.length]);

  // Load selected report details
  const effectiveRunId = (subTab === 'reports' && selectedItemId) || selectedRunDetail?.id || runs[0]?.id || '';
  useEffect(() => {
    if (subTab === 'reports' && effectiveRunId) {
      fetchEvaluationRunDetail(effectiveRunId)
        .then(setSelectedRunDetail)
        .catch(() => {});
    }
  }, [subTab, effectiveRunId, runs.length]);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;

  const handleDownloadReportJSON = async (runId: string) => {
    const data = await exportEvaluationReportJSON(runId);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chakshu-eval-report-${runId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile || !newRuleName.trim()) return;
    try {
      await createEvaluationRule(activeProfile.id, {
        name: newRuleName.trim(),
        dimension: newRuleDim,
        method: 'deterministic',
        scope: 'execution',
        condition: {
          type: newRuleCondType,
          tool_names: newRuleTool.trim() ? [newRuleTool.trim()] : undefined,
          arg_contains:
            newRuleCondType === 'required_tool' || newRuleCondType === 'forbidden_tool' || newRuleCondType === 'arg_validation'
              ? newRuleArg.trim() || undefined
              : undefined,
          output_contains: newRuleCondType === 'output_condition' ? newRuleArg.trim() || undefined : undefined,
          min_count: newRuleCondType === 'required_tool' ? 1 : undefined,
          max_retries: newRuleCondType === 'retry_threshold' ? 2 : undefined,
        },
        reward_points: Number(newRuleReward) || 0,
        penalty_points: Number(newRulePenalty) || 0,
        severity: newRuleSeverity,
        required: newRuleRequired,
      });
      setNewRuleName('');
      loadAll(false);
    } catch (err: any) {
      setErrMsg(err.message);
    }
  };

  const handleAutoEvaluate = async (targetSkillId?: string) => {
    setAutoEvaluating(true);
    setErrMsg(null);
    try {
      const res = await autoEvaluateSkills({ skill_id: targetSkillId, limit: 5 });
      await loadAll(false);
      if (targetSkillId && subTab === 'catalog') {
        fetchSkillDetail(targetSkillId).then(setSkillDetail).catch(() => {});
      }
      if (res.evaluated_count > 0) {
        setStatusBanner(`Evaluated ${res.evaluated_count} captured skill session(s).`);
        if (res.runs[0]?.id) {
          setDrawerRunId(res.runs[0].id);
        }
      } else {
        setStatusBanner('No new un-evaluated skill invocations found in recent transcripts.');
      }
      setTimeout(() => setStatusBanner(null), 5000);
    } catch (err: any) {
      setErrMsg(err.message || 'Auto-evaluation failed');
    } finally {
      setAutoEvaluating(false);
    }
  };

  return (
    <div className="si-root">
      {/* Streamlined 5-Tab Sub-Navigation */}
      <div className="si-subnav-bar">
        <div className="si-subnav-tabs">
          <button
            className={`si-subtab-btn ${subTab === 'overview' ? 'active' : ''}`}
            onClick={() => onSubTabChange('overview')}
          >
            <Award size={14} /> Overview
          </button>
          <button
            className={`si-subtab-btn ${subTab === 'catalog' ? 'active' : ''}`}
            onClick={() => onSubTabChange('catalog')}
          >
            <BookOpen size={14} /> Skills ({skills.length})
          </button>
          <button
            className={`si-subtab-btn ${subTab === 'studio' ? 'active' : ''}`}
            onClick={() => onSubTabChange('studio')}
          >
            <Layers size={14} /> Benchmarks ({suites.length})
          </button>
          <button
            className={`si-subtab-btn ${subTab === 'comparisons' ? 'active' : ''}`}
            onClick={() => onSubTabChange('comparisons')}
          >
            <GitCompare size={14} /> Compare
          </button>
          <button
            className={`si-subtab-btn ${subTab === 'profiles' ? 'active' : ''}`}
            onClick={() => onSubTabChange('profiles')}
          >
            <Sliders size={14} /> Scoring &amp; Judge
          </button>
        </div>

        <div className="si-btn-row">
          {candidates.length > 0 && (
            <button
              className="si-btn-primary"
              onClick={() => handleAutoEvaluate()}
              disabled={autoEvaluating}
              title="Automatically evaluate recent detected skill sessions using the default rubric"
            >
              <Play size={13} />
              <span>{autoEvaluating ? 'Evaluating...' : `Evaluate Observed (${candidates.length})`}</span>
            </button>
          )}
          <button className="btn-secondary" onClick={() => loadAll(true)} disabled={scanning}>
            <RefreshCw size={13} className={scanning ? 'spin-icon' : ''} />
            <span>{scanning ? 'Scanning...' : 'Rescan Skills'}</span>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="si-banner si-banner-success">
          <CheckCircle2 size={15} /> <span>{statusBanner}</span>
        </div>
      )}

      {errMsg && (
        <div className="si-banner si-banner-danger">
          <AlertTriangle size={15} /> <span>{errMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="si-empty-state">Loading Skill Intelligence & Benchmarking telemetry...</div>
      ) : (
        <>
          {/* 1. OVERVIEW */}
          {subTab === 'overview' && overview && (
            <div className="si-section-stack">
              <div className="si-hero-strip">
                <div>
                  <h2 className="si-hero-title">Skill Intelligence & Benchmarking</h2>
                  <p className="si-card-sub">
                    Prove that your AI agent skills work through repeatable benchmarks and real execution evidence.
                  </p>
                </div>
                <div className="si-btn-row">
                  <button className="btn-secondary" onClick={() => onSubTabChange('catalog')}>
                    Browse Skills
                  </button>
                  <button className="si-btn-primary" onClick={() => onSubTabChange('studio')}>
                    Open Benchmark Studio
                  </button>
                </div>
              </div>

              {/* Guided Quick Start when no runs exist yet */}
              {overview.total_evaluation_runs === 0 && (
                <div className="si-card">
                  <h4 className="si-card-title" style={{ marginBottom: 10 }}>
                    Quick Start — Measure a Skill in 3 Simple Steps
                  </h4>
                  <div className="si-stepper-grid">
                    <div className="si-step-card">
                      <div className="si-step-pill">Step 1</div>
                      <strong>Discover Skills</strong>
                      <p className="si-muted-xs">
                        {overview.total_skills} skill(s) discovered across your workspace and agent folders.
                      </p>
                      <button className="btn-secondary" onClick={() => onSubTabChange('catalog')}>
                        Inspect Skills
                      </button>
                    </div>
                    <div className="si-step-card">
                      <div className="si-step-pill">Step 2</div>
                      <strong>Evaluate Observed Sessions</strong>
                      <p className="si-muted-xs">
                        {candidates.length > 0
                          ? `${candidates.length} skill invocation(s) found in your captured transcripts.`
                          : 'Use any skill in Codex, Claude Code, or Gemini CLI to capture real runs.'}
                      </p>
                      <button
                        className="si-btn-primary"
                        disabled={autoEvaluating || candidates.length === 0}
                        onClick={() => handleAutoEvaluate()}
                      >
                        <Play size={12} /> {autoEvaluating ? 'Evaluating...' : 'Auto-Evaluate Runs'}
                      </button>
                    </div>
                    <div className="si-step-card">
                      <div className="si-step-pill">Step 3</div>
                      <strong>Create a Benchmark Suite</strong>
                      <p className="si-muted-xs">
                        Start from the built-in Code Review or Test Suite template in one click.
                      </p>
                      <button
                        className="btn-secondary"
                        onClick={async () => {
                          await createBenchmarkSuite({
                            template_id: 'tpl_code_review',
                            target_skill: skills[0]?.id || '',
                          });
                          await loadAll(false);
                          onSubTabChange('studio');
                        }}
                      >
                        Create Code Review Suite
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* KPI Cards */}
              <div className="si-kpi-grid">
                <div className="si-kpi-card">
                  <div className="si-muted-xs">Discovered Skills</div>
                  <div className="si-kpi-val">{overview.total_skills}</div>
                  <div className="si-muted-xs">{overview.total_skill_versions} content-fingerprinted revisions</div>
                </div>
                <div className="si-kpi-card">
                  <div className="si-muted-xs">Benchmark Suites</div>
                  <div className="si-kpi-val">{overview.total_suites}</div>
                  <div className="si-muted-xs">{overview.total_executions} associated session executions</div>
                </div>
                <div className="si-kpi-card">
                  <div className="si-muted-xs">Evaluation Runs</div>
                  <div className="si-kpi-val">{overview.total_evaluation_runs}</div>
                  <div className="si-muted-xs">Pass Rate: {overview.pass_rate.toFixed(0)}%</div>
                </div>
                <div className="si-kpi-card">
                  <div className="si-muted-xs">Average Quality Score</div>
                  <div className="si-kpi-val">
                    {overview.average_score !== null ? overview.average_score.toFixed(1) : '—'}
                  </div>
                  <div className="si-muted-xs">
                    {judgeCfg.enabled && judgeCfg.consent_granted
                      ? `LLM Judge: ${judgeCfg.provider === 'local_agent' ? judgeCfg.agent_cli : judgeCfg.provider}`
                      : 'Offline Deterministic'}
                  </div>
                </div>
              </div>

              {/* 1-Click Skill Scorecard */}
              {skills.length > 0 && (
                <div className="si-card">
                  <div className="si-card-header">
                    <div>
                      <h4 className="si-card-title">Skill Scorecard ({skills.length})</h4>
                      <p className="si-card-sub">
                        Inspect any skill, evaluate observed agent sessions, or open its latest report in one click.
                      </p>
                    </div>
                    <div className="si-btn-row">
                      <input
                        value={skillSearch}
                        onChange={(e) => setSkillSearch(e.target.value)}
                        placeholder="Filter skills..."
                        className="si-input"
                        style={{ width: 170 }}
                      />
                      {(['all', 'passed', 'needs_work', 'untested'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          className={`si-pill ${scorecardFilter === f ? 'si-pill-accent' : ''}`}
                          style={{ cursor: 'pointer', padding: '5px 10px' }}
                          onClick={() => setScorecardFilter(f)}
                        >
                          {f === 'all' ? 'All' : f === 'passed' ? 'Passed' : f === 'needs_work' ? 'Needs Work' : 'Untested'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="si-table-wrap">
                    <table className="si-table">
                      <thead>
                        <tr>
                          <th>Skill</th>
                          <th>Revisions</th>
                          <th>Latest Score</th>
                          <th>Status</th>
                          <th>Quick Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {skills
                          .filter((sk) => {
                            if (skillSearch.trim()) {
                              const q = skillSearch.toLowerCase();
                              if (!`${sk.skill_name} ${sk.description || ''}`.toLowerCase().includes(q)) return false;
                            }
                            if (scorecardFilter !== 'all') {
                              const skRuns = runs.filter(
                                (r) => r.skill_id === sk.id || r.skill_name.toLowerCase() === sk.skill_name.toLowerCase()
                              );
                              const latest = skRuns[0];
                              if (scorecardFilter === 'untested' && latest) return false;
                              if (scorecardFilter === 'passed' && latest?.status !== 'PASS') return false;
                              if (scorecardFilter === 'needs_work' && (!latest || latest.status === 'PASS')) return false;
                            }
                            return true;
                          })
                          .map((sk) => {
                          const skRuns = runs.filter(
                            (r) => r.skill_id === sk.id || r.skill_name.toLowerCase() === sk.skill_name.toLowerCase()
                          );
                          const latest = skRuns[0];
                          const detCount = candidates.filter(
                            (c) => c.skill_name.toLowerCase() === sk.skill_name.toLowerCase()
                          ).length;
                          return (
                            <tr key={sk.id}>
                              <td>
                                <strong
                                  style={{ cursor: 'pointer' }}
                                  onClick={() => {
                                    setSelectedSkillId(sk.id);
                                    onSubTabChange('catalog', sk.id);
                                  }}
                                >
                                  {sk.skill_name}
                                </strong>
                                {sk.description && <div className="si-muted-xs">{sk.description}</div>}
                              </td>
                              <td>{sk.version_count || 1}</td>
                              <td>
                                {latest && latest.score !== null ? (
                                  <strong>{latest.score.toFixed(0)}/100</strong>
                                ) : (
                                  <span className="si-muted-xs">Not run</span>
                                )}
                              </td>
                              <td>
                                {latest ? (
                                  <span
                                    className={`si-pill ${
                                      latest.status === 'PASS'
                                        ? 'si-chip-ok'
                                        : latest.status === 'FAIL'
                                        ? 'si-chip-danger'
                                        : ''
                                    }`}
                                  >
                                    {latest.status === 'PASS' ? 'Passed' : latest.status === 'FAIL' ? 'Needs Work' : latest.status}
                                  </span>
                                ) : (
                                  <span className="si-pill">Untested</span>
                                )}
                              </td>
                              <td>
                                <div className="si-btn-row">
                                  {latest && (
                                    <button className="btn-secondary" onClick={() => setDrawerRunId(latest.id)}>
                                      View Report
                                    </button>
                                  )}
                                  {detCount > 0 && (
                                    <button
                                      className="si-btn-primary"
                                      disabled={autoEvaluating}
                                      onClick={() => handleAutoEvaluate(sk.id)}
                                    >
                                      <Play size={12} /> Evaluate ({detCount})
                                    </button>
                                  )}
                                  {!latest && detCount === 0 && (
                                    <button
                                      className="btn-secondary"
                                      onClick={() => {
                                        setSelectedSkillId(sk.id);
                                        onSubTabChange('catalog', sk.id);
                                      }}
                                    >
                                      Inspect
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Regression Alerts */}
              {overview.regression_alerts.length > 0 && (
                <div className="si-card">
                  <div className="si-title-row" style={{ marginBottom: 8 }}>
                    <ShieldAlert size={16} className="text-danger" />
                    <h4 className="si-card-title">Regression Alerts ({overview.regression_alerts.length})</h4>
                  </div>
                  {overview.regression_alerts.map((reg, i) => (
                    <div key={i} className="si-regression-row">
                      <span className="si-chip si-chip-danger">{reg.severity.toUpperCase()}</span>
                      <span>{reg.summary}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Skills Needing Improvement + Actionable Insights */}
              <div className="si-compare-grid">
                <div className="si-card">
                  <h4 className="si-card-title" style={{ marginBottom: 10 }}>
                    Skills Needing Benchmarks or Improvement ({overview.skills_needing_improvement.length})
                  </h4>
                  {overview.skills_needing_improvement.length === 0 ? (
                    <p className="si-muted-xs">All discovered skills are benchmarked and meeting thresholds.</p>
                  ) : (
                    <div className="si-list-compact">
                      {overview.skills_needing_improvement.slice(0, 8).map((item) => (
                        <div
                          key={item.skill_id}
                          className="si-compact-row"
                          onClick={() => {
                            setSelectedSkillId(item.skill_id);
                            onSubTabChange('catalog', item.skill_id);
                          }}
                        >
                          <div>
                            <strong>{item.skill_name}</strong>{' '}
                            {item.latest_version_label && <span className="si-pill">{item.latest_version_label}</span>}
                            <div className="si-muted-xs">{item.reason}</div>
                          </div>
                          <span
                            className={`si-pill ${
                              item.status === 'regressed'
                                ? 'si-chip-danger'
                                : item.status === 'untested'
                                ? ''
                                : 'si-chip-warn'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="si-card">
                  <h4 className="si-card-title" style={{ marginBottom: 10 }}>
                    Recent Evaluation Runs
                  </h4>
                  {overview.recent_runs.length === 0 ? (
                    <p className="si-muted-xs">
                      No evaluations recorded yet. Create a suite in Benchmark Studio and attach a session to evaluate.
                    </p>
                  ) : (
                    <div className="si-list-compact">
                      {overview.recent_runs.slice(0, 6).map((r) => (
                        <div
                          key={r.id}
                          className="si-compact-row"
                          onClick={() => setDrawerRunId(r.id)}
                        >
                          <div>
                            <strong>{r.skill_name || 'Baseline Run'}</strong>
                            {r.scenario_name && <span className="si-muted-xs"> · {r.scenario_name}</span>}
                            <div className="si-muted-xs">
                              {r.agent} ({r.model}) · Security: {r.security_verdict}
                            </div>
                          </div>
                          <div className="si-title-row">
                            <strong>{r.score !== null ? r.score.toFixed(1) : 'N/A'}</strong>
                            <span
                              className={`si-pill ${
                                r.status === 'PASS' ? 'si-chip-ok' : r.status === 'FAIL' ? 'si-chip-danger' : ''
                              }`}
                            >
                              {r.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. SKILLS & SKILL DETAILS */}
          {subTab === 'catalog' && (
            <div className="si-split-layout">
              <div className="si-side-list">
                <div className="si-side-header">Discovered Skills ({skills.length})</div>
                <div style={{ padding: 8, borderBottom: '1px solid var(--border)' }}>
                  <input
                    value={skillSearch}
                    onChange={(e) => setSkillSearch(e.target.value)}
                    placeholder="Search skills..."
                    className="si-input"
                  />
                </div>
                {skills.length === 0 ? (
                  <div className="si-muted-xs" style={{ padding: 14 }}>
                    No SKILL.md files discovered yet. Click Rescan Skills above.
                  </div>
                ) : (
                  skills
                    .filter((sk) => {
                      if (!skillSearch.trim()) return true;
                      return `${sk.skill_name} ${sk.description || ''}`.toLowerCase().includes(skillSearch.toLowerCase());
                    })
                    .map((sk) => (
                    <div
                      key={sk.id}
                      className={`si-side-item ${effectiveSkillId === sk.id ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedSkillId(sk.id);
                        onSubTabChange('catalog', sk.id);
                      }}
                    >
                      <div className="si-side-item-top">
                        <strong>{sk.skill_name}</strong>
                        <span className="si-pill">{sk.version_count || 1} rev</span>
                      </div>
                      <div className="si-muted-xs">
                        {sk.scope || 'workspace'} · {sk.trust_status} ·{' '}
                        {(sk.content_fingerprint || sk.sha256_hash || '').slice(0, 8)}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="si-main-detail">
                {!skillDetail ? (
                  <div className="si-empty-state">Select a discovered skill to inspect revisions and execution history.</div>
                ) : (
                  <div className="si-section-stack">
                    <div className="si-card">
                      <div className="si-card-header">
                        <div>
                          <div className="si-title-row">
                            <h3 className="si-card-title">{skillDetail.skill.skill_name}</h3>
                            <span className="si-pill si-mono">ID: {skillDetail.skill.id}</span>
                            <span
                              className={`si-pill ${
                                skillDetail.skill.trust_status === 'verified' ? 'si-chip-ok' : 'si-chip-warn'
                              }`}
                            >
                              {skillDetail.skill.trust_status}
                            </span>
                            {skillDetail.latest_version && (
                              <span className="si-pill si-pill-accent">
                                {skillDetail.latest_version.version_label}
                              </span>
                            )}
                          </div>
                          <p className="si-card-sub">
                            {skillDetail.skill.description || skillDetail.skill.manifest_path}
                          </p>
                        </div>
                        <div className="si-btn-row">
                          {skillDetail.detected_invocations.length > 0 && (
                            <button
                              className="si-btn-primary"
                              disabled={autoEvaluating}
                              onClick={() => handleAutoEvaluate(skillDetail.skill.id)}
                            >
                              <Play size={13} />
                              {autoEvaluating
                                ? 'Evaluating...'
                                : `Evaluate Observed (${skillDetail.detected_invocations.length})`}
                            </button>
                          )}
                          <div className="si-kpi-mini-row">
                            <div>
                              <div className="si-muted-xs">Avg Score</div>
                              <strong>
                                {skillDetail.average_score !== null ? skillDetail.average_score.toFixed(1) : 'Untested'}
                              </strong>
                            </div>
                            <div>
                              <div className="si-muted-xs">Pass Rate</div>
                              <strong>{skillDetail.pass_rate.toFixed(0)}%</strong>
                            </div>
                            <div>
                              <div className="si-muted-xs">Revisions</div>
                              <strong>{skillDetail.versions.length}</strong>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="si-muted-xs" style={{ marginTop: 8 }}>
                        <strong>Manifest:</strong> <span className="si-mono">{skillDetail.skill.manifest_path}</span> ·{' '}
                        <strong>Observed Agents:</strong> {skillDetail.agents_used.join(', ') || 'None yet'} ·{' '}
                        <strong>Models:</strong> {skillDetail.models_used.join(', ') || 'None yet'}
                      </div>

                      {/* Score Trend */}
                      {skillDetail.score_trend.length > 0 && (
                        <div style={{ marginTop: 14 }}>
                          <div className="si-mono-label">BENCHMARK PERFORMANCE TREND</div>
                          <div className="si-trend-bars">
                            {skillDetail.score_trend.map((pt) => (
                              <div
                                key={pt.run_id}
                                className="si-trend-col"
                                title={`${pt.scenario_name || pt.run_id}: ${pt.score.toFixed(1)} (${pt.status})`}
                              >
                                <div
                                  className={`si-trend-fill ${pt.status === 'FAIL' ? 'fail' : 'pass'}`}
                                  style={{ height: `${Math.max(8, pt.score)}%` }}
                                />
                                <span className="si-muted-xs">{Math.round(pt.score)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Evaluation History directly inside Skill Details */}
                    {skillDetail.benchmark_runs.length > 0 && (
                      <div className="si-card">
                        <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                          Evaluation History ({skillDetail.benchmark_runs.length})
                        </h4>
                        <div className="si-list-compact">
                          {skillDetail.benchmark_runs.slice(0, 8).map((r) => (
                            <div
                              key={r.id}
                              className="si-compact-row"
                              onClick={() => setDrawerRunId(r.id)}
                            >
                              <div>
                                <strong>{r.scenario_name || 'Observed Session Run'}</strong>
                                <div className="si-muted-xs">
                                  {r.agent} ({r.model}) · {formatDateTime(r.created_at)}
                                </div>
                              </div>
                              <div className="si-title-row">
                                <strong>{r.score !== null ? r.score.toFixed(1) : 'N/A'}</strong>
                                <span
                                  className={`si-pill ${
                                    r.status === 'PASS' ? 'si-chip-ok' : r.status === 'FAIL' ? 'si-chip-danger' : ''
                                  }`}
                                >
                                  {r.status}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Version History & Content Fingerprints (click a row to inspect that revision) */}
                    <div className="si-card">
                      <h4 className="si-card-title" style={{ marginBottom: 10 }}>
                        Content-Addressed Revision History ({skillDetail.versions.length})
                      </h4>
                      <div className="si-table-wrap">
                        <table className="si-table">
                          <thead>
                            <tr>
                              <th>Revision</th>
                              <th>Content Fingerprint</th>
                              <th>Companion Files</th>
                              <th>Change Summary</th>
                              <th>Discovered</th>
                            </tr>
                          </thead>
                          <tbody>
                            {skillDetail.versions.map((v) => {
                              const isSelected = (inspectedVersionId || skillDetail.latest_version?.id) === v.id;
                              return (
                              <tr
                                key={v.id}
                                onClick={() => setInspectedVersionId(v.id)}
                                style={{
                                  cursor: 'pointer',
                                  background: isSelected ? 'var(--accent-subtle)' : undefined,
                                }}
                              >
                                <td>
                                  <strong>{v.version_label}</strong>
                                </td>
                                <td className="si-mono">{v.content_fingerprint.slice(0, 16)}…</td>
                                <td>{(v.companion_files || []).length} file(s)</td>
                                <td>{v.change_summary || 'Initial revision'}</td>
                                <td className="si-muted-xs">{formatDateTime(v.discovered_at)}</td>
                              </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Skill Instructions Inspector (shows selected revision or latest) */}
                    {(() => {
                      const shownVer =
                        skillDetail.versions.find((v) => v.id === inspectedVersionId) || skillDetail.latest_version;
                      if (!shownVer?.instructions) return null;
                      return (
                        <div className="si-card">
                          <div className="si-card-header">
                            <h4 className="si-card-title">
                              Skill Instructions — {shownVer.version_label} ({shownVer.line_count} lines)
                            </h4>
                            <span className="si-pill si-mono">fp:{shownVer.content_fingerprint.slice(0, 10)}</span>
                          </div>
                          <pre className="si-code-block">{shownVer.instructions}</pre>
                        </div>
                      );
                    })()}

                    {/* Actionable Skill Insights */}
                    {skillDetail.insights && skillDetail.insights.length > 0 && (
                      <div className="si-card">
                        <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                          <Lightbulb size={15} className="text-accent" /> Improvement Recommendations
                        </h4>
                        {skillDetail.insights.map((ins) => (
                          <div key={ins.id} className="si-insight-card">
                            <div className="si-title-row">
                              <span className="si-chip si-chip-warn">{ins.severity.toUpperCase()}</span>
                              <strong>{ins.title}</strong>
                            </div>
                            <p className="si-muted-xs" style={{ marginTop: 4 }}>{ins.description}</p>
                            <div className="si-muted-xs" style={{ marginTop: 4 }}>
                              <strong>Suggested Update:</strong> {ins.recommended_change}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. BENCHMARK STUDIO */}
          {subTab === 'studio' && (
            <BenchmarkStudioTab
              suites={suites}
              templates={templates}
              skills={skills}
              profiles={profiles}
              sessions={sessions}
              runs={runs}
              onChanged={() => loadAll(false)}
              onOpenReport={(rid) => setDrawerRunId(rid)}
            />
          )}

          {/* 4. EXECUTIONS INSPECTOR (retained for direct hash deep links) */}
          {subTab === 'executions' && (
            <ExecutionsInspectorTab
              executions={executions}
              candidates={candidates}
              sessions={sessions}
              suites={suites}
              skills={skills}
              onChanged={() => loadAll(false)}
              onInspectRunReport={(rid) => setDrawerRunId(rid)}
            />
          )}

          {/* 5. COMPARISONS */}
          {subTab === 'comparisons' && <ComparisonDashboardTab suites={suites} skills={skills} runs={runs} />}

          {/* 6. SCORING & OPTIONAL LLM JUDGE */}
          {subTab === 'profiles' && (
            <div className="si-section-stack">
              {/* Optional LLM-as-a-Judge Configuration Card */}
              <div className="si-card">
                <div className="si-card-header">
                  <div>
                    <div className="si-title-row">
                      <h3 className="si-card-title">Optional LLM-as-a-Judge</h3>
                      <span className={`si-pill ${judgeCfg.enabled && judgeCfg.consent_granted ? 'si-chip-ok' : ''}`}>
                        {judgeCfg.enabled && judgeCfg.consent_granted ? 'Enabled' : 'Disabled (Default)'}
                      </span>
                    </div>
                    <p className="si-card-sub">
                      Deterministic rules always run offline. Optionally add qualitative AI grading using a locally installed agent CLI or LLM API.
                    </p>
                  </div>
                </div>

                <div className="si-form-panel" style={{ marginTop: 8 }}>
                  {/* 1-Click Use Locally Available Auth / Keys */}
                  {(localAgents.some((a) => a.available) || localEnvKeys.some((k) => k.available)) && (
                    <div style={{ marginBottom: 12 }}>
                      <div className="si-mono-label" style={{ marginBottom: 6 }}>
                        DETECTED LOCALLY ON YOUR MACHINE (USES EXISTING AUTH / ENV — NO KEY COPYING)
                      </div>
                      <div className="si-chip-wrap">
                        {localAgents
                          .filter((ag) => ag.available)
                          .map((ag) => (
                            <button
                              key={ag.id}
                              type="button"
                              className="btn-secondary"
                              onClick={() =>
                                setJudgeCfg({
                                  ...judgeCfg,
                                  provider: 'local_agent',
                                  agent_cli: ag.id,
                                  enabled: true,
                                  consent_granted: true,
                                })
                              }
                            >
                              ✓ Use {ag.name}
                            </button>
                          ))}
                        {localEnvKeys
                          .filter((ek) => ek.available)
                          .map((ek) => (
                            <button
                              key={ek.env_var}
                              type="button"
                              className="btn-secondary"
                              onClick={() =>
                                setJudgeCfg({
                                  ...judgeCfg,
                                  provider: ek.provider_hint,
                                  api_key_env: ek.env_var,
                                  enabled: true,
                                  consent_granted: true,
                                })
                              }
                            >
                              ✓ Use {ek.env_var} (from env)
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  <div className="si-btn-row" style={{ marginBottom: 12 }}>
                    <label className="si-checkbox-label">
                      <input
                        type="checkbox"
                        checked={judgeCfg.enabled}
                        onChange={(e) => setJudgeCfg({ ...judgeCfg, enabled: e.target.checked })}
                      />
                      <strong>Enable Optional LLM Judge</strong>
                    </label>
                    <label className="si-checkbox-label">
                      <input
                        type="checkbox"
                        checked={judgeCfg.consent_granted}
                        onChange={(e) => setJudgeCfg({ ...judgeCfg, consent_granted: e.target.checked })}
                      />
                      I consent to sending redacted execution summaries to the selected judge
                    </label>
                  </div>

                  <div className="si-form-grid">
                    <div>
                      <label className="si-label">Judge Provider</label>
                      <select
                        value={judgeCfg.provider}
                        onChange={(e) => setJudgeCfg({ ...judgeCfg, provider: e.target.value })}
                        className="si-input"
                      >
                        <option value="local_agent">1. Local Agent CLI (Claude Code, agy, Codex, Gemini)</option>
                        <option value="openai_compatible">2. Local Ollama / OpenAI-Compatible API</option>
                        <option value="anthropic">3. Anthropic Messages API</option>
                        <option value="gemini">4. Google Gemini API</option>
                      </select>
                    </div>

                    {judgeCfg.provider === 'local_agent' && (
                      <div>
                        <label className="si-label">Select Local Agent CLI</label>
                        <select
                          value={judgeCfg.agent_cli}
                          onChange={(e) => setJudgeCfg({ ...judgeCfg, agent_cli: e.target.value })}
                          className="si-input"
                        >
                          {(localAgents.length > 0
                            ? localAgents
                            : [
                                { id: 'claude', name: 'Claude Code (claude)', available: false },
                                { id: 'agy', name: 'Antigravity CLI (agy)', available: false },
                                { id: 'codex', name: 'OpenAI Codex (codex)', available: false },
                                { id: 'gemini', name: 'Gemini CLI (gemini)', available: false },
                              ]
                          ).map((ag) => (
                            <option key={ag.id} value={ag.id}>
                              {ag.name} {ag.available ? '✓ Installed' : '(not found on PATH)'}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {judgeCfg.provider !== 'local_agent' && (
                      <>
                        <div>
                          <label className="si-label">Endpoint URL</label>
                          <input
                            value={judgeCfg.endpoint_url}
                            onChange={(e) => setJudgeCfg({ ...judgeCfg, endpoint_url: e.target.value })}
                            placeholder={
                              judgeCfg.provider === 'openai_compatible'
                                ? 'http://localhost:11434/v1/chat/completions'
                                : judgeCfg.provider === 'anthropic'
                                ? 'https://api.anthropic.com/v1/messages'
                                : 'Default Gemini endpoint'
                            }
                            className="si-input"
                          />
                        </div>
                        <div>
                          <label className="si-label">Model Name</label>
                          <input
                            value={judgeCfg.model}
                            onChange={(e) => setJudgeCfg({ ...judgeCfg, model: e.target.value })}
                            placeholder={
                              judgeCfg.provider === 'openai_compatible'
                                ? 'llama3.1 or gpt-4o-mini'
                                : judgeCfg.provider === 'anthropic'
                                ? 'claude-3-5-sonnet-latest'
                                : 'gemini-2.5-flash'
                            }
                            className="si-input"
                          />
                        </div>
                        <div>
                          <label className="si-label">API Key Env Var (optional)</label>
                          <input
                            value={judgeCfg.api_key_env}
                            onChange={(e) => setJudgeCfg({ ...judgeCfg, api_key_env: e.target.value })}
                            placeholder="OPENAI_API_KEY / ANTHROPIC_API_KEY"
                            className="si-input"
                          />
                        </div>
                        <div>
                          <label className="si-label">
                            API Key {judgeCfg.has_api_key ? '(Saved — leave blank to keep)' : '(optional for localhost)'}
                          </label>
                          <input
                            type="password"
                            value={judgeAPIKeyInput}
                            onChange={(e) => setJudgeAPIKeyInput(e.target.value)}
                            placeholder="sk-..."
                            className="si-input"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <div className="si-btn-row" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={judgeBusy}
                      onClick={async () => {
                        setJudgeBusy(true);
                        setJudgeTestResult(null);
                        try {
                          const res = await testJudgeConfig({
                            provider: judgeCfg.provider,
                            agent_cli: judgeCfg.agent_cli,
                            endpoint_url: judgeCfg.endpoint_url,
                            model: judgeCfg.model,
                            api_key_env: judgeCfg.api_key_env,
                            api_key: judgeAPIKeyInput || undefined,
                          });
                          setJudgeTestResult(res);
                        } catch (err: any) {
                          setJudgeTestResult({ ok: false, message: err.message });
                        } finally {
                          setJudgeBusy(false);
                        }
                      }}
                    >
                      Test Judge
                    </button>
                    <button
                      type="button"
                      className="si-btn-primary"
                      disabled={judgeBusy}
                      onClick={async () => {
                        setJudgeBusy(true);
                        setErrMsg(null);
                        try {
                          const res = await saveJudgeConfig({
                            enabled: judgeCfg.enabled,
                            consent_granted: judgeCfg.consent_granted,
                            provider: judgeCfg.provider,
                            agent_cli: judgeCfg.agent_cli,
                            endpoint_url: judgeCfg.endpoint_url,
                            model: judgeCfg.model,
                            api_key_env: judgeCfg.api_key_env,
                            api_key: judgeAPIKeyInput || undefined,
                          });
                          setJudgeCfg(res.config);
                          setLocalAgents(res.available_local_agents || []);
                          setJudgeAPIKeyInput('');
                          setJudgeTestResult({ ok: true, message: 'Judge settings saved.' });
                        } catch (err: any) {
                          setJudgeTestResult({ ok: false, message: err.message });
                        } finally {
                          setJudgeBusy(false);
                        }
                      }}
                    >
                      Save Judge Settings
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={judgeBusy}
                      title="Disable LLM Judge and reset to offline deterministic scoring"
                      onClick={async () => {
                        setJudgeBusy(true);
                        setErrMsg(null);
                        try {
                          const res = await saveJudgeConfig({
                            enabled: false,
                            consent_granted: false,
                            provider: 'local_agent',
                            agent_cli: '',
                            endpoint_url: '',
                            model: '',
                            api_key_env: '',
                          });
                          setJudgeCfg(res.config);
                          setLocalAgents(res.available_local_agents || []);
                          setJudgeAPIKeyInput('');
                          setJudgeTestResult({ ok: true, message: 'Judge reset to offline deterministic mode.' });
                        } catch (err: any) {
                          setJudgeTestResult({ ok: false, message: err.message });
                        } finally {
                          setJudgeBusy(false);
                        }
                      }}
                    >
                      Reset / Disable Judge
                    </button>
                  </div>

                  {judgeTestResult && (
                    <div
                      className={`si-banner ${judgeTestResult.ok ? 'si-banner-success' : 'si-banner-danger'}`}
                      style={{ marginTop: 10 }}
                    >
                      {judgeTestResult.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                      <span>{judgeTestResult.message}</span>
                    </div>
                  )}
                </div>
              </div>

            <div className="si-split-layout">
              <div className="si-side-list">
                <div className="si-side-header">Evaluation Profiles ({profiles.length})</div>
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className={`si-side-item ${activeProfile?.id === p.id ? 'active' : ''}`}
                    onClick={() => setActiveProfileId(p.id)}
                  >
                    <div className="si-side-item-top">
                      <strong>{p.name}</strong>
                      <span className="si-pill">v{p.version}</span>
                    </div>
                    <div className="si-muted-xs">
                      Pass &ge; {p.pass_threshold}% · {(p.rules || []).length} rules
                    </div>
                  </div>
                ))}
                <form
                  style={{ padding: 10, borderTop: '1px solid var(--border)' }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newProfileName.trim()) return;
                    const created = await createEvaluationProfile({
                      name: newProfileName.trim(),
                      pass_threshold: 70,
                    });
                    setNewProfileName('');
                    setActiveProfileId(created.id);
                    loadAll(false);
                  }}
                >
                  <input
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    placeholder="New profile name..."
                    className="si-input"
                  />
                  <button type="submit" className="btn-secondary" style={{ marginTop: 6, width: '100%' }}>
                    <Plus size={12} /> Create Profile
                  </button>
                </form>
              </div>

              {activeProfile && (
                <div className="si-main-detail">
                  <div className="si-card">
                    <div className="si-card-header">
                      <div>
                        <h3 className="si-card-title">
                          {activeProfile.name} (v{activeProfile.version})
                        </h3>
                        <p className="si-card-sub">{activeProfile.description}</p>
                      </div>
                      <span className="si-pill">Pass Threshold: {activeProfile.pass_threshold}%</span>
                    </div>

                    {/* Dimension Weights */}
                    <h4 style={{ margin: '12px 0 8px' }}>Scoring Dimensions & Weights</h4>
                    <div className="si-dim-grid">
                      {(activeProfile.dimensions || []).map((dim, idx) => (
                        <div key={dim.key} className="si-dim-card">
                          <div className="si-title-row" style={{ justifyContent: 'space-between' }}>
                            <strong>{dim.name}</strong>
                            {dim.is_security ? (
                              <span className="si-pill">Separate Verdict</span>
                            ) : (
                              <input
                                type="number"
                                step="0.1"
                                min="0.1"
                                max="10"
                                value={dim.weight}
                                onChange={async (e) => {
                                  const nextDims = [...activeProfile.dimensions];
                                  nextDims[idx] = { ...dim, weight: Number(e.target.value) || 1 };
                                  await updateEvaluationProfile(activeProfile.id, { dimensions: nextDims });
                                  loadAll(false);
                                }}
                                className="si-input"
                                style={{ width: 70, padding: '3px 6px' }}
                              />
                            )}
                          </div>
                          <div className="si-muted-xs" style={{ marginTop: 4 }}>{dim.description}</div>
                        </div>
                      ))}
                    </div>

                    {/* Add Deterministic Reward/Penalty Rule (Collapsible for simplicity) */}
                    <div style={{ marginTop: 14 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setShowCustomRuleForm(!showCustomRuleForm)}
                      >
                        <Plus size={13} /> {showCustomRuleForm ? 'Hide Custom Rule Form' : 'Add Custom Scoring Rule'}
                      </button>
                    </div>

                    {showCustomRuleForm && (
                    <form className="si-form-panel" style={{ marginTop: 10 }} onSubmit={handleAddRule}>
                      <h4 style={{ marginBottom: 8 }}>Add Deterministic Reward & Penalty Rule</h4>
                      <div className="si-form-grid">
                        <div>
                          <label className="si-label">Rule Name *</label>
                          <input
                            required
                            value={newRuleName}
                            onChange={(e) => setNewRuleName(e.target.value)}
                            placeholder="Required test execution"
                            className="si-input"
                          />
                        </div>
                        <div>
                          <label className="si-label">Dimension</label>
                          <select
                            value={newRuleDim}
                            onChange={(e) => setNewRuleDim(e.target.value)}
                            className="si-input"
                          >
                            <option value="instruction_adherence">Instruction Adherence</option>
                            <option value="tool_correctness">Tool Correctness</option>
                            <option value="output_quality">Output Quality</option>
                            <option value="task_completion">Task Completion</option>
                            <option value="execution_efficiency">Execution Efficiency</option>
                            <option value="security_compliance">Security Compliance (Separate)</option>
                          </select>
                        </div>
                        <div>
                          <label className="si-label">Condition Type</label>
                          <select
                            value={newRuleCondType}
                            onChange={(e) => setNewRuleCondType(e.target.value)}
                            className="si-input"
                          >
                            <option value="required_tool">Required Tool Call</option>
                            <option value="forbidden_tool">Forbidden Tool Call</option>
                            <option value="tool_status">Tool Execution Status</option>
                            <option value="arg_validation">Argument Validation</option>
                            <option value="output_condition">Expected Output Condition</option>
                            <option value="retry_threshold">Retry Count Limit</option>
                          </select>
                        </div>
                        <div>
                          <label className="si-label">Target Tool</label>
                          <input
                            value={newRuleTool}
                            onChange={(e) => setNewRuleTool(e.target.value)}
                            placeholder="run_command"
                            className="si-input"
                          />
                        </div>
                        <div>
                          <label className="si-label">Arg / Output Substring</label>
                          <input
                            value={newRuleArg}
                            onChange={(e) => setNewRuleArg(e.target.value)}
                            placeholder="go test"
                            className="si-input"
                          />
                        </div>
                        <div>
                          <label className="si-label">Reward (+pts) / Penalty (-pts)</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              type="number"
                              min={0}
                              value={newRuleReward}
                              onChange={(e) => setNewRuleReward(Number(e.target.value))}
                              className="si-input"
                            />
                            <input
                              type="number"
                              min={0}
                              value={newRulePenalty}
                              onChange={(e) => setNewRulePenalty(Number(e.target.value))}
                              className="si-input"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="si-label">Severity</label>
                          <select
                            value={newRuleSeverity}
                            onChange={(e) => setNewRuleSeverity(e.target.value)}
                            className="si-input"
                          >
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                            <option value="critical">Critical</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 18 }}>
                          <label className="si-checkbox-label">
                            <input
                              type="checkbox"
                              checked={newRuleRequired}
                              onChange={(e) => setNewRuleRequired(e.target.checked)}
                            />
                            Required Gate
                          </label>
                          <button type="submit" className="si-btn-primary">
                            <Plus size={13} /> Add Rule
                          </button>
                        </div>
                      </div>
                    </form>
                    )}

                    {/* Configured Rules Table */}
                    <div className="si-table-wrap" style={{ marginTop: 14 }}>
                      <table className="si-table">
                        <thead>
                          <tr>
                            <th>Rule</th>
                            <th>Dimension</th>
                            <th>Condition</th>
                            <th>Reward / Penalty</th>
                            <th>Severity</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {(activeProfile.rules || []).map((r) => (
                            <tr key={r.id}>
                              <td>
                                <strong>{r.name}</strong>
                                {r.required && <span className="si-pill si-chip-danger" style={{ marginLeft: 6 }}>REQUIRED</span>}
                                {r.description && <div className="si-muted-xs">{r.description}</div>}
                              </td>
                              <td>{r.dimension}</td>
                              <td className="si-mono">{r.condition.type}</td>
                              <td>
                                <span className="text-success">+{r.reward_points}</span> /{' '}
                                <span className="text-danger">-{r.penalty_points}</span>
                              </td>
                              <td>{r.severity}</td>
                              <td>
                                {!r.id.startsWith('rule_builtin_') && (
                                  <button
                                    className="btn-secondary"
                                    onClick={async () => {
                                      await deleteEvaluationRule(r.id);
                                      loadAll(false);
                                    }}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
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
            </div>
          )}

          {/* 7. EXPLAINABLE EVALUATION REPORTS */}
          {subTab === 'reports' && (
            <div className="si-split-layout">
              <div className="si-side-list">
                <div className="si-side-header">Historical Reports ({runs.length})</div>
                {runs.length === 0 ? (
                  <div className="si-muted-xs" style={{ padding: 14 }}>
                    No evaluation reports generated yet.
                  </div>
                ) : (
                  runs.map((r) => (
                    <div
                      key={r.id}
                      className={`si-side-item ${selectedRunDetail?.id === r.id ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedRunDetail(r);
                        onSubTabChange('reports', r.id);
                      }}
                    >
                      <div className="si-side-item-top">
                        <strong>{r.skill_name || 'Baseline'}</strong>
                        <span
                          className={`si-pill ${
                            r.status === 'PASS' ? 'si-chip-ok' : r.status === 'FAIL' ? 'si-chip-danger' : ''
                          }`}
                        >
                          {r.score !== null ? `${r.score.toFixed(0)} · ${r.status}` : r.status}
                        </span>
                      </div>
                      <div className="si-muted-xs">
                        {r.scenario_name || r.id.slice(0, 14)} · {r.agent}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="si-main-detail">
                {!selectedRunDetail ? (
                  <div className="si-empty-state">Select an evaluation run to inspect its explainable report.</div>
                ) : (
                  <div className="si-section-stack">
                    <div className="si-card">
                      <div className="si-card-header">
                        <div>
                          <div className="si-title-row">
                            <h3 className="si-card-title">
                              Evaluation Report — {selectedRunDetail.skill_name || 'Baseline Execution'}
                            </h3>
                            <span
                              className={`si-pill ${
                                selectedRunDetail.status === 'PASS'
                                  ? 'si-chip-ok'
                                  : selectedRunDetail.status === 'FAIL'
                                  ? 'si-chip-danger'
                                  : ''
                              }`}
                            >
                              {selectedRunDetail.status}
                            </span>
                            <span
                              className={`si-pill ${
                                selectedRunDetail.security_verdict === 'CLEAN' ? 'si-chip-ok' : 'si-chip-danger'
                              }`}
                            >
                              Security Verdict: {selectedRunDetail.security_verdict}
                            </span>
                          </div>
                          <p className="si-card-sub">
                            Scenario: <strong>{selectedRunDetail.scenario_name || 'Ad-hoc'}</strong> · Agent:{' '}
                            {selectedRunDetail.agent} ({selectedRunDetail.model}) · Scoring:{' '}
                            <span className="si-mono">{selectedRunDetail.scoring_version}</span>
                          </p>
                        </div>
                        <button
                          className="si-btn-primary"
                          onClick={() => handleDownloadReportJSON(selectedRunDetail.id)}
                        >
                          <Download size={13} /> Export JSON Report
                        </button>
                      </div>

                      <div className="si-kpi-grid" style={{ marginTop: 12 }}>
                        <div className="si-kpi-card">
                          <div className="si-muted-xs">Normalized Quality Score</div>
                          <div className="si-kpi-val">
                            {selectedRunDetail.score !== null ? selectedRunDetail.score.toFixed(1) : 'UNEVALUATED'}
                          </div>
                          <div className="si-muted-xs">
                            Deterministic:{' '}
                            {selectedRunDetail.breakdown.deterministic_score !== null
                              ? selectedRunDetail.breakdown.deterministic_score.toFixed(1)
                              : '—'}
                          </div>
                        </div>
                        <div className="si-kpi-card">
                          <div className="si-muted-xs">Rewards / Penalties</div>
                          <div className="si-kpi-val" style={{ fontSize: 18 }}>
                            +{selectedRunDetail.breakdown.earned_rewards} / -
                            {selectedRunDetail.breakdown.applied_penalties}
                          </div>
                          <div className="si-muted-xs">
                            Applicable Max: {selectedRunDetail.breakdown.applicable_max_rewards}
                          </div>
                        </div>
                        <div className="si-kpi-card">
                          <div className="si-muted-xs">Rule Coverage</div>
                          <div className="si-kpi-val" style={{ fontSize: 18 }}>
                            {selectedRunDetail.breakdown.applicable_rules_count} applicable
                          </div>
                          <div className="si-muted-xs">
                            {selectedRunDetail.breakdown.unobservable_rules_count} unobservable ·{' '}
                            {selectedRunDetail.breakdown.excluded_rules_count} N/A
                          </div>
                        </div>
                        <div className="si-kpi-card">
                          <div className="si-muted-xs">Execution Telemetry</div>
                          <div className="si-kpi-val" style={{ fontSize: 18 }}>
                            {selectedRunDetail.tool_call_count} calls · {selectedRunDetail.duration_ms}ms
                          </div>
                          <div className="si-muted-xs">
                            {selectedRunDetail.tokens_available
                              ? `${selectedRunDetail.total_tokens} tokens`
                              : 'Token counts unrecorded'}
                          </div>
                        </div>
                      </div>

                      {/* Dimension Breakdown */}
                      <h4 style={{ margin: '14px 0 8px' }}>Dimension Breakdown</h4>
                      <div className="si-dim-grid">
                        {(selectedRunDetail.breakdown.dimensions || []).map((d) => (
                          <div key={d.dimension} className="si-dim-card">
                            <div className="si-title-row" style={{ justifyContent: 'space-between' }}>
                              <strong>{d.name}</strong>
                              <span>{d.score !== null ? `${d.score.toFixed(0)}/100` : d.status}</span>
                            </div>
                            <div className="si-progress-track">
                              <div
                                className={`si-progress-fill ${d.status === 'FAIL' ? 'fail' : 'pass'}`}
                                style={{ width: `${d.score ?? 0}%` }}
                              />
                            </div>
                            <div className="si-muted-xs">
                              {d.is_security
                                ? 'Independent security compliance axis'
                                : `Weight: ${d.weight} · Pass: ${d.passed_count} · Fail: ${d.failed_count}`}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Action-Level & Execution-Level Judgments */}
                    <div className="si-card">
                      <h4 className="si-card-title" style={{ marginBottom: 10 }}>
                        Explainable Rule Judgments ({(selectedRunDetail.judgments || []).length})
                      </h4>
                      <div className="si-table-wrap">
                        <table className="si-table">
                          <thead>
                            <tr>
                              <th>Rule</th>
                              <th>Dimension</th>
                              <th>Status</th>
                              <th>Points</th>
                              <th>Explanation & Evidence</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(selectedRunDetail.judgments || []).map((j) => (
                              <tr key={j.id}>
                                <td>
                                  <strong>{j.rule_name}</strong>
                                  {j.required && (
                                    <span className="si-pill si-chip-danger" style={{ marginLeft: 6 }}>
                                      REQUIRED
                                    </span>
                                  )}
                                </td>
                                <td>{j.dimension}</td>
                                <td>
                                  <span
                                    className={`si-pill ${
                                      j.status === 'PASS'
                                        ? 'si-chip-ok'
                                        : j.status === 'FAIL'
                                        ? 'si-chip-danger'
                                        : ''
                                    }`}
                                  >
                                    {j.status}
                                  </span>
                                </td>
                                <td>
                                  {j.earned_reward > 0
                                    ? `+${j.earned_reward}`
                                    : j.applied_penalty > 0
                                    ? `-${j.applied_penalty}`
                                    : '0'}
                                </td>
                                <td className="si-muted-xs">
                                  {j.explanation}
                                  {j.target_call_id && <span className="si-mono"> [{j.target_call_id}]</span>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Human Feedback Log */}
                    {(selectedRunDetail.feedback || []).length > 0 && (
                      <div className="si-card">
                        <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                          Human Reviewer Feedback ({selectedRunDetail.feedback!.length})
                        </h4>
                        {selectedRunDetail.feedback!.map((fb) => (
                          <div key={fb.id} className="si-insight-card">
                            <div className="si-title-row">
                              <span className="si-pill">{fb.verdict}</span>
                              <span>
                                +{fb.reward_points} / -{fb.penalty_points} pts by <strong>{fb.reviewer}</strong>
                              </span>
                            </div>
                            <p className="si-muted-xs" style={{ marginTop: 4 }}>{fb.comment}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Improvement Recommendations */}
                    {(selectedRunDetail.recommendations || []).length > 0 && (
                      <div className="si-card">
                        <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                          <Lightbulb size={15} className="text-accent" /> Actionable Skill Improvement Insights
                        </h4>
                        {selectedRunDetail.recommendations!.map((rec) => (
                          <div key={rec.id} className="si-insight-card">
                            <div className="si-title-row">
                              <span className="si-chip si-chip-warn">{rec.severity.toUpperCase()}</span>
                              <strong>{rec.title}</strong>
                              {rec.target_section_hint && <span className="si-pill">{rec.target_section_hint}</span>}
                            </div>
                            <p className="si-muted-xs" style={{ marginTop: 4 }}>{rec.description}</p>
                            <div className="si-muted-xs" style={{ marginTop: 4 }}>
                              <strong>Recommendation:</strong> {rec.recommended_change}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
      <RunReportDrawer
        runId={drawerRunId}
        onClose={() => setDrawerRunId(null)}
        onUpdated={() => loadAll(false)}
      />
    </div>
  );
};
