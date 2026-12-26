'use client';

import React, { useState, useEffect } from 'react';
import {
  BenchmarkSuite,
  BenchmarkScenario,
  SkillRecord,
  EvaluationProfile,
  SessionSummary,
  ActionExpectation,
  OutcomeExpectation,
  EvaluationRun,
  EvaluationSuiteRun,
} from '../../lib/types';
import {
  createBenchmarkSuite,
  deleteBenchmarkSuite,
  importBenchmarkSuite,
  exportBenchmarkSuite,
  createBenchmarkScenario,
  updateBenchmarkScenario,
  deleteBenchmarkScenario,
  attachExecution,
  startEvaluationRun,
  fetchSuiteRuns,
} from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import {
  Plus,
  Trash2,
  Download,
  Upload,
  Play,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Link2,
  Edit3,
  FileCode,
  X,
} from 'lucide-react';

interface BenchmarkStudioTabProps {
  suites: BenchmarkSuite[];
  templates: BenchmarkSuite[];
  skills: SkillRecord[];
  profiles: EvaluationProfile[];
  sessions: SessionSummary[];
  runs: EvaluationRun[];
  onChanged: () => void;
  onOpenReport: (runId: string) => void;
}

export const BenchmarkStudioTab: React.FC<BenchmarkStudioTabProps> = ({
  suites,
  templates,
  skills,
  profiles,
  sessions,
  runs,
  onChanged,
  onOpenReport,
}) => {
  const [selectedSuiteId, setSelectedSuiteId] = useState<string>(suites[0]?.id || '');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  // Suite Creation State
  const [showCreateSuite, setShowCreateSuite] = useState<boolean>(false);
  const [showTemplates, setShowTemplates] = useState<boolean>(suites.length === 0);
  const [suiteName, setSuiteName] = useState<string>('');
  const [suiteDesc, setSuiteDesc] = useState<string>('');
  const [suiteCategory] = useState<string>('Code Quality');
  const [suiteSkill, setSuiteSkill] = useState<string>('');
  const [suiteProfile, setSuiteProfile] = useState<string>(profiles[0]?.id || 'profile_default_v1');
  const [suiteTags, setSuiteTags] = useState<string>('benchmark, repeatable');

  // Import / Export Modal
  const [ioModal, setIoModal] = useState<'import' | 'export' | null>(null);
  const [ioFormat, setIoFormat] = useState<'yaml' | 'json'>('yaml');
  const [ioContent, setIoContent] = useState<string>('');

  // Scenario Editor State
  const [editingScenario, setEditingScenario] = useState<BenchmarkScenario | null>(null);
  const [showScenarioForm, setShowScenarioForm] = useState<boolean>(false);
  const [scName, setScName] = useState<string>('');
  const [scDesc, setScDesc] = useState<string>('');
  const [scPrompt, setScPrompt] = useState<string>('');
  const [scCategory, setScCategory] = useState<string>('verification');
  const [scTags, setScTags] = useState<string>('');
  const [scTargetSkill, setScTargetSkill] = useState<string>('');
  const [scTargetVer, setScTargetVer] = useState<string>('');
  const [scRequiredActions, setScRequiredActions] = useState<ActionExpectation[]>([]);
  const [scForbiddenActions, setScForbiddenActions] = useState<ActionExpectation[]>([]);
  const [scExpectedOutcomes, setScExpectedOutcomes] = useState<OutcomeExpectation[]>([]);
  const [scAllowBaseline, setScAllowBaseline] = useState<boolean>(true);
  const [scFixture, setScFixture] = useState<string>('');
  const [showAdvancedScenario, setShowAdvancedScenario] = useState<boolean>(false);
  const [suiteRuns, setSuiteRuns] = useState<EvaluationSuiteRun[]>([]);

  // Quick Execution Attach Modal
  const [attachingScenario, setAttachingScenario] = useState<BenchmarkScenario | null>(null);
  const [attachSessionId, setAttachSessionId] = useState<string>(sessions[0]?.session_id || '');
  const [attachType, setAttachType] = useState<'skill' | 'baseline'>('skill');

  const activeSuite = suites.find((s) => s.id === selectedSuiteId) || suites[0] || null;

  useEffect(() => {
    if (!activeSuite?.id) {
      setSuiteRuns([]);
      return;
    }
    fetchSuiteRuns(activeSuite.id)
      .then((list) => setSuiteRuns(list || []))
      .catch(() => setSuiteRuns([]));
  }, [activeSuite?.id, runs.length]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 4500);
  };

  const handleCreateFromTemplate = async (tpl: BenchmarkSuite) => {
    setBusy(true);
    try {
      const created = await createBenchmarkSuite({
        template_id: tpl.id,
        target_skill: tpl.target_skill || skills[0]?.id || '',
      });
      setSelectedSuiteId(created.id);
      onChanged();
      notify('ok', `Created suite "${created.name}" with ${created.scenarios?.length || 0} scenarios.`);
    } catch (e: any) {
      notify('err', e.message || 'Failed to instantiate template');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCustomSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suiteName.trim()) return;
    setBusy(true);
    try {
      const created = await createBenchmarkSuite({
        name: suiteName.trim(),
        description: suiteDesc.trim(),
        category: suiteCategory.trim(),
        target_skill: suiteSkill || undefined,
        profile_id: suiteProfile || undefined,
        tags: suiteTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setSelectedSuiteId(created.id);
      setShowCreateSuite(false);
      setSuiteName('');
      setSuiteDesc('');
      onChanged();
      notify('ok', `Created benchmark suite "${created.name}".`);
    } catch (err: any) {
      notify('err', err.message || 'Failed to create suite');
    } finally {
      setBusy(false);
    }
  };

  const openScenarioEditor = (sc?: BenchmarkScenario) => {
    if (sc) {
      setEditingScenario(sc);
      setScName(sc.name);
      setScDesc(sc.description || '');
      setScPrompt(sc.input_prompt);
      setScCategory(sc.category || '');
      setScTags((sc.tags || []).join(', '));
      setScTargetSkill(sc.target_skill || activeSuite?.target_skill || '');
      setScTargetVer(sc.target_skill_version || '');
      setScRequiredActions(
        sc.required_actions && sc.required_actions.length > 0
          ? sc.required_actions.map((a) => ({ ...a }))
          : [{ tool: '', arg_contains: '', min_calls: 1 }]
      );
      setScForbiddenActions(
        sc.forbidden_actions && sc.forbidden_actions.length > 0
          ? sc.forbidden_actions.map((a) => ({ ...a }))
          : []
      );
      setScExpectedOutcomes(
        sc.expected_outcomes && sc.expected_outcomes.length > 0
          ? sc.expected_outcomes.map((o) => ({ ...o }))
          : [{ description: '', output_regex: '', require_zero_failures: true }]
      );
      setScAllowBaseline(sc.baseline?.allow_no_skill_comparison ?? true);
      setScFixture(sc.baseline?.fixture_tag || '');
    } else {
      setEditingScenario(null);
      setScName('');
      setScDesc('');
      setScPrompt('');
      setScCategory('verification');
      setScTags('');
      setScTargetSkill(activeSuite?.target_skill || '');
      setScTargetVer('');
      setScRequiredActions([{ tool: '', arg_contains: '', min_calls: 1 }]);
      setScForbiddenActions([]);
      setScExpectedOutcomes([{ description: '', output_regex: '', require_zero_failures: true }]);
      setScAllowBaseline(true);
      setScFixture('');
    }
    setShowScenarioForm(true);
  };

  const handleSaveScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSuite) return;
    setBusy(true);
    try {
      const required_actions: ActionExpectation[] = scRequiredActions
        .filter((a) => a.tool?.trim() || a.arg_contains?.trim() || a.arg_regex?.trim())
        .map((a) => ({
          ...a,
          tool: a.tool.trim(),
          arg_contains: a.arg_contains?.trim() || undefined,
          arg_regex: a.arg_regex?.trim() || undefined,
          min_calls: a.min_calls && a.min_calls > 0 ? a.min_calls : 1,
        }));
      const forbidden_actions: ActionExpectation[] = scForbiddenActions
        .filter((a) => a.tool?.trim() || a.arg_contains?.trim() || a.arg_regex?.trim())
        .map((a) => ({
          ...a,
          tool: a.tool.trim(),
          arg_contains: a.arg_contains?.trim() || undefined,
          arg_regex: a.arg_regex?.trim() || undefined,
        }));
      const expected_outcomes: OutcomeExpectation[] = scExpectedOutcomes
        .filter((o) => o.description?.trim() || o.output_regex?.trim() || o.output_contains?.trim() || o.require_zero_failures)
        .map((o) => ({
          ...o,
          description: o.description?.trim() || 'Completes expected scenario outcome',
          output_regex: o.output_regex?.trim() || undefined,
          output_contains: o.output_contains?.trim() || undefined,
        }));

      const payload: Partial<BenchmarkScenario> = {
        name: scName.trim(),
        description: scDesc.trim(),
        input_prompt: scPrompt.trim(),
        category: scCategory.trim(),
        tags: scTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        target_skill: scTargetSkill.trim() || undefined,
        target_skill_version: scTargetVer.trim() || undefined,
        required_actions,
        forbidden_actions,
        expected_outcomes,
        baseline: {
          allow_no_skill_comparison: scAllowBaseline,
          fixture_tag: scFixture.trim() || undefined,
        },
      };

      if (editingScenario) {
        await updateBenchmarkScenario(editingScenario.id, payload);
        notify('ok', `Updated scenario "${payload.name}".`);
      } else {
        await createBenchmarkScenario(activeSuite.id, payload);
        notify('ok', `Added scenario "${payload.name}".`);
      }
      setShowScenarioForm(false);
      onChanged();
    } catch (err: any) {
      notify('err', err.message || 'Scenario validation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (fmt: 'yaml' | 'json') => {
    if (!activeSuite) return;
    setIoFormat(fmt);
    try {
      const text = await exportBenchmarkSuite(activeSuite.id, fmt);
      setIoContent(text);
      setIoModal('export');
    } catch (err: any) {
      notify('err', err.message || 'Export failed');
    }
  };

  const handleImportSubmit = async () => {
    if (!ioContent.trim()) return;
    setBusy(true);
    try {
      const imported = await importBenchmarkSuite(ioContent, ioFormat);
      setSelectedSuiteId(imported.id);
      setIoModal(null);
      setIoContent('');
      onChanged();
      notify('ok', `Imported suite "${imported.name}" (${imported.scenarios?.length || 0} scenarios).`);
    } catch (err: any) {
      notify('err', err.message || 'Suite import validation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRunSuite = async () => {
    if (!activeSuite) return;
    setBusy(true);
    try {
      const res = await startEvaluationRun({ suite_id: activeSuite.id });
      onChanged();
      notify('ok', `Evaluated ${res.runs?.length || 0} attached scenario execution(s).`);
      if (res.runs?.[0]?.id) {
        onOpenReport(res.runs[0].id);
      }
    } catch (err: any) {
      notify('err', err.message || 'Attach at least one session execution before running suite evaluation.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attachingScenario || !attachSessionId) return;
    setBusy(true);
    try {
      const res = await attachExecution({
        session_id: attachSessionId,
        suite_id: activeSuite?.id,
        scenario_id: attachingScenario.id,
        skill_id: attachType === 'skill' ? attachingScenario.target_skill || activeSuite?.target_skill : undefined,
        execution_type: attachType,
        evaluate_now: true,
      });
      setAttachingScenario(null);
      onChanged();
      const createdRun = res?.run as EvaluationRun | undefined;
      if (createdRun?.id) {
        notify(
          'ok',
          `Evaluated "${attachingScenario.name}": ${createdRun.status} (${createdRun.score !== null ? createdRun.score.toFixed(1) : 'N/A'}).`
        );
        onOpenReport(createdRun.id);
      } else {
        notify('ok', `Associated session with scenario "${attachingScenario.name}" (${attachType}).`);
      }
    } catch (err: any) {
      notify('err', err.message || 'Failed to attach & evaluate session');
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

      {/* Top Action Bar & Templates */}
      <div className="si-card">
        <div className="si-card-header">
          <div>
            <h3 className="si-card-title">Benchmark Studio</h3>
            <p className="si-card-sub">
              Design repeatable multi-scenario benchmarks, define required/forbidden actions, or import validated YAML/JSON suites.
            </p>
          </div>
          <div className="si-btn-row">
            <button className="btn-secondary" onClick={() => setShowTemplates((v) => !v)}>
              <Layers size={13} /> {showTemplates ? 'Hide Templates' : `Templates (${templates.length})`}
            </button>
            <button className="btn-secondary" onClick={() => { setIoContent(''); setIoModal('import'); }}>
              <Upload size={13} /> Import YAML/JSON
            </button>
            <button className="si-btn-primary" onClick={() => setShowCreateSuite(!showCreateSuite)}>
              <Plus size={14} /> New Suite
            </button>
          </div>
        </div>

        {/* Reusable Templates Strip (collapsible when suites already exist) */}
        {showTemplates && (
        <div className="si-template-grid">
          {templates.map((tpl) => (
            <div key={tpl.id} className="si-template-card">
              <div>
                <div className="si-template-title">
                  <Layers size={14} className="text-accent" />
                  <span>{tpl.name}</span>
                  <span className="si-pill">{tpl.scenarios?.length || tpl.scenario_count} scenarios</span>
                </div>
                <p className="si-muted-xs">{tpl.description}</p>
              </div>
              <button
                className="btn-secondary"
                disabled={busy}
                onClick={() => handleCreateFromTemplate(tpl)}
              >
                <Plus size={12} /> Use Template
              </button>
            </div>
          ))}
        </div>
        )}

        {showCreateSuite && (
          <form className="si-form-panel" onSubmit={handleCreateCustomSuite}>
            <div className="si-form-grid">
              <div>
                <label className="si-label">Suite Name *</label>
                <input
                  required
                  value={suiteName}
                  onChange={(e) => setSuiteName(e.target.value)}
                  placeholder="e.g. Go Refactoring & Safety Suite"
                  className="si-input"
                />
              </div>
              <div>
                <label className="si-label">Target Skill</label>
                <select value={suiteSkill} onChange={(e) => setSuiteSkill(e.target.value)} className="si-input">
                  <option value="">Any / Multi-Skill</option>
                  {skills.map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {sk.skill_name} ({sk.id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="si-label">Evaluation Profile</label>
                <select value={suiteProfile} onChange={(e) => setSuiteProfile(e.target.value)} className="si-input">
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (v{p.version})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="si-label">Category & Tags</label>
                <input
                  value={suiteTags}
                  onChange={(e) => setSuiteTags(e.target.value)}
                  placeholder="code-review, security"
                  className="si-input"
                />
              </div>
            </div>
            <div style={{ marginTop: 10 }}>
              <label className="si-label">Description</label>
              <input
                value={suiteDesc}
                onChange={(e) => setSuiteDesc(e.target.value)}
                placeholder="What capability and outcomes does this benchmark verify?"
                className="si-input"
              />
            </div>
            <div className="si-btn-row" style={{ marginTop: 12 }}>
              <button type="submit" className="si-btn-primary" disabled={busy}>
                Create Suite
              </button>
              <button type="button" className="btn-secondary" onClick={() => setShowCreateSuite(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Suite Workspace */}
      {suites.length === 0 ? (
        <div className="si-empty-state">
          <FileCode size={28} className="text-accent" />
          <h4>No Benchmark Suites Created Yet</h4>
          <p>Click one of the built-in templates above (such as Code Review Benchmark) or create a custom suite.</p>
        </div>
      ) : (
        <div className="si-split-layout">
          {/* Left: Suites List */}
          <div className="si-side-list">
            <div className="si-side-header">Saved Suites ({suites.length})</div>
            {suites.map((s) => (
              <div
                key={s.id}
                className={`si-side-item ${activeSuite?.id === s.id ? 'active' : ''}`}
                onClick={() => setSelectedSuiteId(s.id)}
              >
                <div className="si-side-item-top">
                  <strong>{s.name}</strong>
                  <span className="si-pill">{s.scenarios?.length || s.scenario_count}</span>
                </div>
                <div className="si-muted-xs">
                  {s.target_skill ? `Skill: ${s.target_skill}` : s.category || 'General'} · v{s.version}
                </div>
              </div>
            ))}
          </div>

          {/* Right: Active Suite & Scenarios */}
          {activeSuite && (
            <div className="si-main-detail">
              <div className="si-card">
                <div className="si-card-header">
                  <div>
                    <div className="si-title-row">
                      <h3 className="si-card-title">{activeSuite.name}</h3>
                      <span className="si-pill">v{activeSuite.version}</span>
                      {activeSuite.target_skill && (
                        <span className="si-pill si-pill-accent">Target: {activeSuite.target_skill}</span>
                      )}
                    </div>
                    <p className="si-card-sub">{activeSuite.description || 'Repeatable skill benchmark suite'}</p>
                  </div>
                  <div className="si-btn-row">
                    <button className="btn-secondary" onClick={() => handleExport('yaml')}>
                      <Download size={13} /> YAML
                    </button>
                    <button className="btn-secondary" onClick={() => handleExport('json')}>
                      <Download size={13} /> JSON
                    </button>
                    <button className="btn-secondary" onClick={() => openScenarioEditor()}>
                      <Plus size={13} /> Add Scenario
                    </button>
                    <button className="si-btn-primary" disabled={busy} onClick={handleRunSuite}>
                      <Play size={13} /> Evaluate Attached Runs
                    </button>
                    <button
                      className="btn-secondary"
                      title="Delete suite"
                      onClick={async () => {
                        await deleteBenchmarkSuite(activeSuite.id);
                        onChanged();
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {showScenarioForm && (
                  <form className="si-form-panel" onSubmit={handleSaveScenario}>
                    <h4 style={{ marginBottom: 10 }}>
                      {editingScenario ? `Edit Scenario: ${editingScenario.name}` : 'New Benchmark Scenario'}
                    </h4>
                    <div className="si-form-grid">
                      <div>
                        <label className="si-label">Scenario Name *</label>
                        <input
                          required
                          value={scName}
                          onChange={(e) => setScName(e.target.value)}
                          placeholder="Detect SQL injection"
                          className="si-input"
                        />
                      </div>
                      <div>
                        <label className="si-label">Category</label>
                        <input
                          value={scCategory}
                          onChange={(e) => setScCategory(e.target.value)}
                          placeholder="security"
                          className="si-input"
                        />
                      </div>
                      <div>
                        <label className="si-label">Target Skill</label>
                        <input
                          value={scTargetSkill}
                          onChange={(e) => setScTargetSkill(e.target.value)}
                          placeholder="code-review"
                          className="si-input"
                        />
                      </div>
                      <div>
                        <label className="si-label">Target Skill Version (optional)</label>
                        <input
                          value={scTargetVer}
                          onChange={(e) => setScTargetVer(e.target.value)}
                          placeholder="Pinned version ID or fingerprint"
                          className="si-input"
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: 10 }}>
                      <label className="si-label">Input Prompt *</label>
                      <textarea
                        required
                        rows={2}
                        value={scPrompt}
                        onChange={(e) => setScPrompt(e.target.value)}
                        placeholder="Exact task prompt given to the agent..."
                        className="si-textarea"
                      />
                    </div>

                    <div className="si-form-grid" style={{ marginTop: 10 }}>
                      <div>
                        <label className="si-label">Primary Required Tool (optional)</label>
                        <input
                          value={scRequiredActions[0]?.tool || ''}
                          onChange={(e) => {
                            const next = [...scRequiredActions];
                            next[0] = { ...(next[0] || { min_calls: 1 }), tool: e.target.value };
                            setScRequiredActions(next);
                          }}
                          placeholder="e.g. read_file or run_command"
                          className="si-input"
                        />
                      </div>
                      <div>
                        <label className="si-label">Primary Expected Outcome</label>
                        <input
                          value={scExpectedOutcomes[0]?.description || ''}
                          onChange={(e) => {
                            const next = [...scExpectedOutcomes];
                            next[0] = { ...(next[0] || { require_zero_failures: true }), description: e.target.value };
                            setScExpectedOutcomes(next);
                          }}
                          placeholder="Flags SQL concatenation with line numbers"
                          className="si-input"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ marginTop: 10 }}
                      onClick={() => setShowAdvancedScenario(!showAdvancedScenario)}
                    >
                      {showAdvancedScenario
                        ? 'Hide Multi-Rule & Regex Options'
                        : `Multi-Rule & Regex Options (${scRequiredActions.length} req, ${scForbiddenActions.length} forb, ${scExpectedOutcomes.length} out)`}
                    </button>

                    {showAdvancedScenario && (
                      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {/* All Required Actions */}
                        <div>
                          <div className="si-title-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                            <span className="si-label" style={{ margin: 0 }}>Required Actions ({scRequiredActions.length})</span>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => setScRequiredActions([...scRequiredActions, { tool: '', arg_contains: '', min_calls: 1 }])}
                            >
                              <Plus size={12} /> Add Required Action
                            </button>
                          </div>
                          {scRequiredActions.map((ra, idx) => (
                            <div key={idx} className="si-form-grid" style={{ marginBottom: 6 }}>
                              <input
                                value={ra.tool}
                                onChange={(e) => {
                                  const next = [...scRequiredActions];
                                  next[idx] = { ...ra, tool: e.target.value };
                                  setScRequiredActions(next);
                                }}
                                placeholder="Tool (e.g. run_command)"
                                className="si-input"
                              />
                              <input
                                value={ra.arg_contains || ''}
                                onChange={(e) => {
                                  const next = [...scRequiredActions];
                                  next[idx] = { ...ra, arg_contains: e.target.value };
                                  setScRequiredActions(next);
                                }}
                                placeholder="Arg contains (e.g. go test)"
                                className="si-input"
                              />
                              <div style={{ display: 'flex', gap: 6 }}>
                                <input
                                  type="number"
                                  min={1}
                                  value={ra.min_calls || 1}
                                  onChange={(e) => {
                                    const next = [...scRequiredActions];
                                    next[idx] = { ...ra, min_calls: Number(e.target.value) || 1 };
                                    setScRequiredActions(next);
                                  }}
                                  className="si-input"
                                  title="Minimum calls"
                                />
                                {scRequiredActions.length > 1 && (
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    onClick={() => setScRequiredActions(scRequiredActions.filter((_, i) => i !== idx))}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* All Forbidden Actions */}
                        <div>
                          <div className="si-title-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                            <span className="si-label" style={{ margin: 0 }}>Forbidden Actions ({scForbiddenActions.length})</span>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => setScForbiddenActions([...scForbiddenActions, { tool: '', arg_contains: '' }])}
                            >
                              <Plus size={12} /> Add Forbidden Action
                            </button>
                          </div>
                          {scForbiddenActions.map((fa, idx) => (
                            <div key={idx} className="si-form-grid" style={{ marginBottom: 6 }}>
                              <input
                                value={fa.tool}
                                onChange={(e) => {
                                  const next = [...scForbiddenActions];
                                  next[idx] = { ...fa, tool: e.target.value };
                                  setScForbiddenActions(next);
                                }}
                                placeholder="Tool (e.g. write_file)"
                                className="si-input"
                              />
                              <div style={{ display: 'flex', gap: 6 }}>
                                <input
                                  value={fa.arg_contains || ''}
                                  onChange={(e) => {
                                    const next = [...scForbiddenActions];
                                    next[idx] = { ...fa, arg_contains: e.target.value };
                                    setScForbiddenActions(next);
                                  }}
                                  placeholder="Arg contains (e.g. rm -rf)"
                                  className="si-input"
                                />
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  onClick={() => setScForbiddenActions(scForbiddenActions.filter((_, i) => i !== idx))}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* All Expected Outcomes */}
                        <div>
                          <div className="si-title-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                            <span className="si-label" style={{ margin: 0 }}>Expected Outcomes ({scExpectedOutcomes.length})</span>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() =>
                                setScExpectedOutcomes([
                                  ...scExpectedOutcomes,
                                  { description: '', output_regex: '', require_zero_failures: true },
                                ])
                              }
                            >
                              <Plus size={12} /> Add Outcome
                            </button>
                          </div>
                          {scExpectedOutcomes.map((eo, idx) => (
                            <div key={idx} className="si-form-grid" style={{ marginBottom: 6 }}>
                              <input
                                value={eo.description}
                                onChange={(e) => {
                                  const next = [...scExpectedOutcomes];
                                  next[idx] = { ...eo, description: e.target.value };
                                  setScExpectedOutcomes(next);
                                }}
                                placeholder="Outcome description"
                                className="si-input"
                              />
                              <input
                                value={eo.output_regex || ''}
                                onChange={(e) => {
                                  const next = [...scExpectedOutcomes];
                                  next[idx] = { ...eo, output_regex: e.target.value };
                                  setScExpectedOutcomes(next);
                                }}
                                placeholder="Output regex (optional)"
                                className="si-input"
                              />
                              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <label className="si-checkbox-label">
                                  <input
                                    type="checkbox"
                                    checked={!!eo.require_zero_failures}
                                    onChange={(e) => {
                                      const next = [...scExpectedOutcomes];
                                      next[idx] = { ...eo, require_zero_failures: e.target.checked };
                                      setScExpectedOutcomes(next);
                                    }}
                                  />
                                  Zero failures
                                </label>
                                {scExpectedOutcomes.length > 1 && (
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    onClick={() => setScExpectedOutcomes(scExpectedOutcomes.filter((_, i) => i !== idx))}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="si-form-grid">
                          <div>
                            <label className="si-label">Fixture Tag</label>
                            <input
                              value={scFixture}
                              onChange={(e) => setScFixture(e.target.value)}
                              placeholder="fixture-v1"
                              className="si-input"
                            />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', paddingTop: 18 }}>
                            <label className="si-checkbox-label">
                              <input
                                type="checkbox"
                                checked={scAllowBaseline}
                                onChange={(e) => setScAllowBaseline(e.target.checked)}
                              />
                              Baseline comparable
                            </label>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="si-btn-row" style={{ marginTop: 12 }}>
                      <button type="submit" className="si-btn-primary" disabled={busy}>
                        Save Scenario
                      </button>
                      <button type="button" className="btn-secondary" onClick={() => setShowScenarioForm(false)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {/* Scenarios List */}
                <div className="si-scenario-list">
                  {(activeSuite.scenarios || []).length === 0 ? (
                    <div className="si-muted-xs" style={{ padding: 16 }}>
                      No scenarios in this suite yet. Click &quot;Add Scenario&quot; to define expected agent behavior.
                    </div>
                  ) : (
                    (activeSuite.scenarios || []).map((sc, idx) => {
                      const scRuns = runs.filter((r) => r.scenario_id === sc.id);
                      const latestRun = scRuns[0];
                      return (
                      <div key={sc.id} className="si-scenario-card">
                        <div className="si-scenario-top">
                          <div>
                            <div className="si-title-row">
                              <span className="si-step-num">#{idx + 1}</span>
                              <strong>{sc.name}</strong>
                              {sc.category && <span className="si-pill">{sc.category}</span>}
                              {latestRun && (
                                <button
                                  type="button"
                                  className={`si-pill ${latestRun.status === 'PASS' ? 'si-chip-ok' : 'si-chip-danger'}`}
                                  onClick={() => onOpenReport(latestRun.id)}
                                  title="Open full evaluation report"
                                >
                                  {latestRun.status} {latestRun.score !== null ? `· ${latestRun.score.toFixed(0)}` : ''} ({scRuns.length})
                                </button>
                              )}
                            </div>
                            {sc.description && <p className="si-muted-xs">{sc.description}</p>}
                          </div>
                          <div className="si-btn-row">
                            <button
                              className="si-btn-primary"
                              onClick={() => {
                                setAttachingScenario(sc);
                                if (!attachSessionId && sessions[0]) setAttachSessionId(sessions[0].session_id);
                              }}
                            >
                              <Link2 size={12} /> Attach & Evaluate
                            </button>
                            <button className="btn-secondary" onClick={() => openScenarioEditor(sc)}>
                              <Edit3 size={12} />
                            </button>
                            <button
                              className="btn-secondary"
                              onClick={async () => {
                                await deleteBenchmarkScenario(sc.id);
                                onChanged();
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        <div className="si-prompt-box">
                          <span className="si-mono-label">PROMPT:</span> {sc.input_prompt}
                        </div>

                        <div className="si-contract-chips">
                          {(sc.required_actions || []).map((ra, i) => (
                            <span key={`r-${i}`} className="si-chip si-chip-ok">
                              Required: {ra.tool}
                              {ra.arg_contains ? ` (${ra.arg_contains})` : ''}
                            </span>
                          ))}
                          {(sc.forbidden_actions || []).map((fa, i) => (
                            <span key={`f-${i}`} className="si-chip si-chip-danger">
                              Forbidden: {fa.tool}
                              {fa.arg_contains ? ` (${fa.arg_contains})` : ''}
                            </span>
                          ))}
                          {(sc.expected_outcomes || []).map((eo, i) => (
                            <span key={`o-${i}`} className="si-chip si-chip-accent">
                              Outcome: {eo.description}
                            </span>
                          ))}
                        </div>
                      </div>
                      );
                    })
                  )}
                </div>

                {/* Suite Run History */}
                {suiteRuns.length > 0 && (
                  <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                    <h4 className="si-card-title" style={{ marginBottom: 8 }}>
                      Suite Run History ({suiteRuns.length})
                    </h4>
                    <div className="si-table-wrap">
                      <table className="si-table">
                        <thead>
                          <tr>
                            <th>When</th>
                            <th>Type / Agent</th>
                            <th>Passed / Evaluated</th>
                            <th>Avg Score</th>
                            <th>Security</th>
                          </tr>
                        </thead>
                        <tbody>
                          {suiteRuns.map((sr) => (
                            <tr key={sr.id}>
                              <td className="si-muted-xs">{formatDateTime(sr.created_at)}</td>
                              <td>
                                {sr.execution_type} · {sr.agent || '—'} {sr.model ? `(${sr.model})` : ''}
                              </td>
                              <td>
                                {sr.passed_count} / {sr.evaluated_count} passed ({sr.total_scenarios} total)
                              </td>
                              <td>
                                <strong>{sr.average_score !== null ? sr.average_score.toFixed(1) : 'N/A'}</strong>
                              </td>
                              <td>
                                <span className={`si-pill ${sr.security_verdict === 'CLEAN' ? 'si-chip-ok' : 'si-chip-danger'}`}>
                                  {sr.security_verdict}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Attach Session Modal */}
      {attachingScenario && (
        <div className="si-modal-backdrop" onClick={() => setAttachingScenario(null)}>
          <div className="si-modal" onClick={(e) => e.stopPropagation()}>
            <div className="si-card-header">
              <h4 className="si-card-title">Associate Captured Session — {attachingScenario.name}</h4>
              <button className="btn-secondary" onClick={() => setAttachingScenario(null)}>
                <X size={14} />
              </button>
            </div>
            <form onSubmit={handleQuickAttach} className="si-section-stack">
              <div>
                <label className="si-label">Select Captured Chakshu Session</label>
                <select
                  required
                  value={attachSessionId}
                  onChange={(e) => setAttachSessionId(e.target.value)}
                  className="si-input"
                >
                  <option value="">-- Select captured session --</option>
                  {sessions.map((s) => (
                    <option key={s.session_id} value={s.session_id}>
                      {s.short_session_id} · {s.agent} ({s.primary_model || 'default'}) · {s.total_calls} calls —{' '}
                      {s.title || 'Untitled session'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="si-label">Execution Mode</label>
                <select
                  value={attachType}
                  onChange={(e) => setAttachType(e.target.value as 'skill' | 'baseline')}
                  className="si-input"
                >
                  <option value="skill">Skill-Enabled Execution (attributes bounded skill window)</option>
                  <option value="baseline">No-Skill Baseline Execution (control group)</option>
                </select>
              </div>
              <p className="si-muted-xs">
                Chakshu never re-executes captured commands; attribution extracts only the relevant prompt/skill turn window.
              </p>
              <div className="si-btn-row">
                <button type="submit" className="si-btn-primary" disabled={busy || !attachSessionId}>
                  {busy ? 'Evaluating...' : 'Attach & Evaluate Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import / Export Suite Modal */}
      {ioModal && (
        <div className="si-modal-backdrop" onClick={() => setIoModal(null)}>
          <div className="si-modal si-modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="si-card-header">
              <h4 className="si-card-title">
                {ioModal === 'import' ? 'Import Validated Benchmark Suite' : `Export Suite (${ioFormat.toUpperCase()})`}
              </h4>
              <button className="btn-secondary" onClick={() => setIoModal(null)}>
                <X size={14} />
              </button>
            </div>
            {ioModal === 'import' && (
              <div className="si-btn-row" style={{ marginBottom: 8, justifyContent: 'space-between' }}>
                <div className="si-btn-row">
                  <label className="si-label" style={{ margin: 0 }}>Format:</label>
                  <select
                    value={ioFormat}
                    onChange={(e) => setIoFormat(e.target.value as 'yaml' | 'json')}
                    className="si-input"
                    style={{ width: 120 }}
                  >
                    <option value="yaml">YAML</option>
                    <option value="json">JSON</option>
                  </select>
                </div>
                <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                  <Upload size={12} /> Choose .yaml / .json file
                  <input
                    type="file"
                    accept=".yaml,.yml,.json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.name.endsWith('.json')) setIoFormat('json');
                      else setIoFormat('yaml');
                      f.text().then((txt) => setIoContent(txt));
                    }}
                  />
                </label>
              </div>
            )}
            <textarea
              rows={15}
              value={ioContent}
              readOnly={ioModal === 'export'}
              onChange={(e) => setIoContent(e.target.value)}
              placeholder="Paste chakshu-benchmark-v1 YAML or JSON definition..."
              className="si-textarea si-mono"
            />
            <div className="si-btn-row" style={{ marginTop: 12 }}>
              {ioModal === 'import' ? (
                <button className="si-btn-primary" disabled={busy || !ioContent.trim()} onClick={handleImportSubmit}>
                  Validate & Import Suite
                </button>
              ) : (
                <button
                  className="si-btn-primary"
                  onClick={() => {
                    const blob = new Blob([ioContent], { type: 'text/plain' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${activeSuite?.id || 'benchmark'}.${ioFormat}`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  <Download size={13} /> Download File
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
