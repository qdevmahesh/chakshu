'use client';

import React, { useState } from 'react';
import {
  EvaluationProfile,
  JudgeConfig,
  LocalAgentOption,
  LocalEnvKeyOption,
} from '../../lib/types';
import {
  createEvaluationProfile,
  updateEvaluationProfile,
  createEvaluationRule,
  deleteEvaluationRule,
  saveJudgeConfig,
  testJudgeConfig,
} from '../../lib/api';
import {
  SectionCard,
  SubTabBar,
} from './SkillUIComponents';
import { humanizeDimension, humanizeConditionType } from './skillUtils';
import {
  Sliders,
  Sparkles,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface SkillSettingsTabProps {
  profiles: EvaluationProfile[];
  judgeCfg: JudgeConfig;
  localAgents: LocalAgentOption[];
  localEnvKeys: LocalEnvKeyOption[];
  onJudgeCfgChange: (cfg: JudgeConfig) => void;
  onLocalAgentsChange: (agents: LocalAgentOption[]) => void;
  onChanged: () => void;
}

export const SkillSettingsTab: React.FC<SkillSettingsTabProps> = ({
  profiles,
  judgeCfg,
  localAgents,
  localEnvKeys,
  onJudgeCfgChange,
  onLocalAgentsChange,
  onChanged,
}) => {
  const [subTab, setSubTab] = useState<'rubrics' | 'judge'>('rubrics');
  const [activeProfileId, setActiveProfileId] = useState<string>(
    profiles[0]?.id || 'profile_default_v1'
  );
  const [newProfileName, setNewProfileName] = useState('');
  const [showCustomRuleForm, setShowCustomRuleForm] = useState(false);

  // Rule form state
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleDim, setNewRuleDim] = useState('instruction_adherence');
  const [newRuleCondType, setNewRuleCondType] = useState('required_tool');
  const [newRuleTool, setNewRuleTool] = useState('run_command');
  const [newRuleArg, setNewRuleArg] = useState('go test');
  const [newRuleReward, setNewRuleReward] = useState(15);
  const [newRulePenalty, setNewRulePenalty] = useState(15);
  const [newRuleSeverity, setNewRuleSeverity] = useState('high');
  const [newRuleRequired, setNewRuleRequired] = useState(false);

  // Judge form state
  const [judgeAPIKeyInput, setJudgeAPIKeyInput] = useState('');
  const [judgeTestResult, setJudgeTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [judgeBusy, setJudgeBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile || !newRuleName.trim()) return;
    setErrMsg(null);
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
            newRuleCondType === 'required_tool' ||
            newRuleCondType === 'forbidden_tool' ||
            newRuleCondType === 'arg_validation'
              ? newRuleArg.trim() || undefined
              : undefined,
          output_contains:
            newRuleCondType === 'output_condition' ? newRuleArg.trim() || undefined : undefined,
          min_count: newRuleCondType === 'required_tool' ? 1 : undefined,
          max_retries: newRuleCondType === 'retry_threshold' ? 2 : undefined,
        },
        reward_points: Number(newRuleReward) || 0,
        penalty_points: Number(newRulePenalty) || 0,
        severity: newRuleSeverity,
        required: newRuleRequired,
      });
      setNewRuleName('');
      setShowCustomRuleForm(false);
      onChanged();
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to add scoring rule.');
    }
  };

  return (
    <div className="si-section-stack">
      <SubTabBar<'rubrics' | 'judge'>
        ariaLabel="Evaluation settings sections"
        activeTab={subTab}
        onChange={setSubTab}
        tabs={[
          { id: 'rubrics', label: 'Scoring Rubrics & Rules', count: profiles.length, icon: <Sliders size={14} /> },
          { id: 'judge', label: 'LLM-as-a-Judge', icon: <Sparkles size={14} /> },
        ]}
      />

      {errMsg && (
        <div className="si-banner si-banner-danger">
          <AlertTriangle size={15} /> <span>{errMsg}</span>
        </div>
      )}

      {subTab === 'rubrics' ? (
        <div className="si-split-layout">
          <div className="si-side-list">
            <div className="si-side-header">
              <span>Evaluation Profiles</span>
              <span>{profiles.length}</span>
            </div>
            <div className="si-side-scroll">
              {profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`si-side-item ${activeProfile?.id === p.id ? 'active' : ''}`}
                  onClick={() => setActiveProfileId(p.id)}
                >
                  <div className="si-side-item-top">
                    <strong style={{ fontSize: 13.5 }}>{p.name}</strong>
                    <span className="si-badge si-badge-neutral">v{p.version}</span>
                  </div>
                  <div className="si-muted-xs">
                    Pass &ge; {p.pass_threshold}% · {(p.rules || []).length} rule
                    {(p.rules || []).length === 1 ? '' : 's'}
                  </div>
                </button>
              ))}
            </div>
            <form
              style={{ padding: 12, borderTop: '1px solid var(--border)' }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newProfileName.trim()) return;
                const created = await createEvaluationProfile({
                  name: newProfileName.trim(),
                  pass_threshold: 70,
                });
                setNewProfileName('');
                setActiveProfileId(created.id);
                onChanged();
              }}
            >
              <input
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
                placeholder="New profile name…"
                className="si-input"
              />
              <button type="submit" className="btn-secondary" style={{ marginTop: 8, width: '100%', justifyContent: 'center' }}>
                <Plus size={13} /> Create Profile
              </button>
            </form>
          </div>

          {activeProfile && (
            <div className="si-main-detail">
              <SectionCard
                title={`${activeProfile.name} (v${activeProfile.version})`}
                description={activeProfile.description || 'Deterministic evaluation rubric and scoring weights.'}
                actions={
                  <span className="si-badge si-badge-accent">
                    Pass Threshold: {activeProfile.pass_threshold}%
                  </span>
                }
              >
                <div style={{ marginBottom: 16 }}>
                  <div className="si-label" style={{ marginBottom: 8 }}>
                    Scoring Dimensions &amp; Relative Weights
                  </div>
                  <div className="si-dim-grid">
                    {(activeProfile.dimensions || []).map((dim, idx) => (
                      <div key={dim.key} className="si-dim-card">
                        <div className="si-title-row" style={{ justifyContent: 'space-between' }}>
                          <strong style={{ fontSize: 13.5 }}>{dim.name}</strong>
                          {dim.is_security ? (
                            <span className="si-badge si-badge-neutral">Separate Axis</span>
                          ) : (
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                              <span className="si-muted-xs">Weight</span>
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
                                  onChanged();
                                }}
                                className="si-input"
                                style={{ width: 64, padding: '4px 6px' }}
                              />
                            </label>
                          )}
                        </div>
                        <p className="si-muted-xs" style={{ marginTop: 6 }}>{dim.description}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Rules Header & Add Button */}
                <div className="si-surface-header" style={{ marginBottom: 10, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                  <div>
                    <h4 className="si-card-title">
                      Deterministic Scoring Rules ({(activeProfile.rules || []).length})
                    </h4>
                    <p className="si-card-sub">
                      Rules award points when satisfied and deduct points when violated.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary si-btn-sm"
                    onClick={() => setShowCustomRuleForm((v) => !v)}
                  >
                    <Plus size={13} /> {showCustomRuleForm ? 'Cancel' : 'Add Custom Rule'}
                  </button>
                </div>

                {showCustomRuleForm && (
                  <form className="si-form-panel" style={{ marginBottom: 14 }} onSubmit={handleAddRule}>
                    <div className="si-form-grid">
                      <div>
                        <label className="si-label">Rule Name *</label>
                        <input
                          required
                          value={newRuleName}
                          onChange={(e) => setNewRuleName(e.target.value)}
                          placeholder="e.g. Run unit tests before finishing"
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
                          <option value="tool_status">Clean Tool Execution</option>
                          <option value="arg_validation">Argument Check</option>
                          <option value="output_condition">Expected Output Match</option>
                          <option value="retry_threshold">Retry Limit</option>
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
                        <label className="si-label">Argument / Output Match</label>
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
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
                        <label className="si-checkbox-label">
                          <input
                            type="checkbox"
                            checked={newRuleRequired}
                            onChange={(e) => setNewRuleRequired(e.target.checked)}
                          />
                          Required Gate
                        </label>
                        <button type="submit" className="si-btn-primary si-btn-sm">
                          <Plus size={13} /> Add Rule
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                <div className="si-table-wrap">
                  <table className="si-table">
                    <thead>
                      <tr>
                        <th>Rule</th>
                        <th>Dimension</th>
                        <th>Check Type</th>
                        <th>Points</th>
                        <th>Severity</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {(activeProfile.rules || []).map((r) => (
                        <tr key={r.id}>
                          <td>
                            <div className="si-title-row">
                              <span className="si-cell-title">{r.name}</span>
                              {r.required && <span className="si-badge si-badge-danger">Required</span>}
                            </div>
                            {r.description && <div className="si-cell-sub">{r.description}</div>}
                          </td>
                          <td className="si-muted">{humanizeDimension(r.dimension)}</td>
                          <td className="si-muted">{humanizeConditionType(r.condition.type)}</td>
                          <td className="si-tabular" style={{ fontWeight: 600 }}>
                            <span className="text-success">+{r.reward_points}</span> /{' '}
                            <span className="text-danger">-{r.penalty_points}</span>
                          </td>
                          <td className="si-muted" style={{ textTransform: 'capitalize' }}>
                            {r.severity}
                          </td>
                          <td className="si-align-right">
                            {!r.id.startsWith('rule_builtin_') && (
                              <button
                                type="button"
                                className="btn-secondary si-btn-sm"
                                aria-label={`Delete rule ${r.name}`}
                                onClick={async () => {
                                  await deleteEvaluationRule(r.id);
                                  onChanged();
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
              </SectionCard>
            </div>
          )}
        </div>
      ) : (
        <SectionCard
          title="Optional LLM-as-a-Judge"
          description="Deterministic rules always run offline. Optionally enable qualitative AI grading using a local CLI agent or LLM API."
          actions={
            <span
              className={`si-badge ${
                judgeCfg.enabled && judgeCfg.consent_granted ? 'si-badge-success' : 'si-badge-neutral'
              }`}
            >
              {judgeCfg.enabled && judgeCfg.consent_granted ? 'Enabled' : 'Offline Deterministic (Default)'}
            </span>
          }
        >
          {(localAgents.some((a) => a.available) || localEnvKeys.some((k) => k.available)) && (
            <div style={{ marginBottom: 16 }}>
              <div className="si-label">Detected Locally (uses existing CLI auth or env vars)</div>
              <div className="si-chip-wrap">
                {localAgents
                  .filter((ag) => ag.available)
                  .map((ag) => (
                    <button
                      key={ag.id}
                      type="button"
                      className="btn-secondary si-btn-sm"
                      onClick={() =>
                        onJudgeCfgChange({
                          ...judgeCfg,
                          provider: 'local_agent',
                          agent_cli: ag.id,
                          enabled: true,
                          consent_granted: true,
                        })
                      }
                    >
                      Use {ag.name}
                    </button>
                  ))}
                {localEnvKeys
                  .filter((ek) => ek.available)
                  .map((ek) => (
                    <button
                      key={ek.env_var}
                      type="button"
                      className="btn-secondary si-btn-sm"
                      onClick={() =>
                        onJudgeCfgChange({
                          ...judgeCfg,
                          provider: ek.provider_hint,
                          api_key_env: ek.env_var,
                          enabled: true,
                          consent_granted: true,
                        })
                      }
                    >
                      Use {ek.env_var}
                    </button>
                  ))}
              </div>
            </div>
          )}

          <div className="si-form-panel" style={{ marginTop: 0 }}>
            <div className="si-actions-row" style={{ marginBottom: 14, gap: 18 }}>
              <label className="si-checkbox-label">
                <input
                  type="checkbox"
                  checked={judgeCfg.enabled}
                  onChange={(e) => onJudgeCfgChange({ ...judgeCfg, enabled: e.target.checked })}
                />
                <strong>Enable Optional LLM Judge</strong>
              </label>
              <label className="si-checkbox-label">
                <input
                  type="checkbox"
                  checked={judgeCfg.consent_granted}
                  onChange={(e) => onJudgeCfgChange({ ...judgeCfg, consent_granted: e.target.checked })}
                />
                Consent to send redacted execution summaries to selected judge
              </label>
            </div>

            <div className="si-form-grid">
              <div>
                <label className="si-label">Judge Provider</label>
                <select
                  value={judgeCfg.provider}
                  onChange={(e) => onJudgeCfgChange({ ...judgeCfg, provider: e.target.value })}
                  className="si-input"
                >
                  <option value="local_agent">Local Agent CLI (Claude Code, agy, Codex, Gemini)</option>
                  <option value="openai_compatible">Local Ollama / OpenAI-Compatible API</option>
                  <option value="anthropic">Anthropic Messages API</option>
                  <option value="gemini">Google Gemini API</option>
                </select>
              </div>

              {judgeCfg.provider === 'local_agent' ? (
                <div>
                  <label className="si-label">Local Agent CLI</label>
                  <select
                    value={judgeCfg.agent_cli}
                    onChange={(e) => onJudgeCfgChange({ ...judgeCfg, agent_cli: e.target.value })}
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
                        {ag.name} {ag.available ? '— Installed' : '(not found on PATH)'}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div>
                    <label className="si-label">Endpoint URL</label>
                    <input
                      value={judgeCfg.endpoint_url}
                      onChange={(e) => onJudgeCfgChange({ ...judgeCfg, endpoint_url: e.target.value })}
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
                      onChange={(e) => onJudgeCfgChange({ ...judgeCfg, model: e.target.value })}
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
                      onChange={(e) => onJudgeCfgChange({ ...judgeCfg, api_key_env: e.target.value })}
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
                      placeholder="sk-…"
                      className="si-input"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="si-actions-row" style={{ marginTop: 14 }}>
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
                Test Connection
              </button>
              <button
                type="button"
                className="si-btn-primary"
                disabled={judgeBusy}
                onClick={async () => {
                  setJudgeBusy(true);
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
                    onJudgeCfgChange(res.config);
                    onLocalAgentsChange(res.available_local_agents || []);
                    setJudgeAPIKeyInput('');
                    setJudgeTestResult({ ok: true, message: 'Judge settings saved.' });
                  } catch (err: any) {
                    setJudgeTestResult({ ok: false, message: err.message });
                  } finally {
                    setJudgeBusy(false);
                  }
                }}
              >
                Save Settings
              </button>
              <button
                type="button"
                className="si-btn-ghost"
                disabled={judgeBusy}
                onClick={async () => {
                  setJudgeBusy(true);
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
                    onJudgeCfgChange(res.config);
                    onLocalAgentsChange(res.available_local_agents || []);
                    setJudgeAPIKeyInput('');
                    setJudgeTestResult({ ok: true, message: 'Reset to offline deterministic scoring.' });
                  } catch (err: any) {
                    setJudgeTestResult({ ok: false, message: err.message });
                  } finally {
                    setJudgeBusy(false);
                  }
                }}
              >
                Disable Judge
              </button>
            </div>

            {judgeTestResult && (
              <div
                className={`si-banner ${judgeTestResult.ok ? 'si-banner-success' : 'si-banner-danger'}`}
                style={{ marginTop: 12 }}
              >
                {judgeTestResult.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                <span>{judgeTestResult.message}</span>
              </div>
            )}
          </div>
        </SectionCard>
      )}
    </div>
  );
};
