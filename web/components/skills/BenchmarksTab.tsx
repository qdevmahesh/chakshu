'use client';

import React, { useMemo, useState } from 'react';
import {
  BenchmarkSuite,
  SkillRecord,
  EvaluationProfile,
  SessionSummary,
  EvaluationRun,
} from '../../lib/types';
import { attachExecution } from '../../lib/api';
import { BenchmarkStudioTab } from './BenchmarkStudioTab';
import { ComparisonDashboardTab } from './ExecutionsAndCompareTabs';
import { SubTabBar, SectionCard, DisclosureSection } from './SkillUIComponents';
import {
  Layers,
  GitCompare,
  Play,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';

interface BenchmarksTabProps {
  suites: BenchmarkSuite[];
  templates: BenchmarkSuite[];
  skills: SkillRecord[];
  profiles: EvaluationProfile[];
  sessions: SessionSummary[];
  runs: EvaluationRun[];
  initialSubView?: 'suites' | 'compare';
  onChanged: () => void;
  onOpenReport: (runId: string) => void;
}

export const BenchmarksTab: React.FC<BenchmarksTabProps> = ({
  suites,
  templates,
  skills,
  profiles,
  sessions,
  runs,
  initialSubView = 'suites',
  onChanged,
  onOpenReport,
}) => {
  const [subView, setSubView] = useState<'suites' | 'compare'>(initialSubView);

  // Guided Benchmark Runner state
  const [selectedSkillId, setSelectedSkillId] = useState<string>(skills[0]?.id || '');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.session_id || '');
  const [selectedSuiteId, setSelectedSuiteId] = useState<string>(suites[0]?.id || '');
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    suites[0]?.scenarios?.[0]?.id || ''
  );
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    profiles[0]?.id || 'profile_default_v1'
  );
  const [executionMode, setExecutionMode] = useState<'skill' | 'baseline'>('skill');
  const [running, setRunning] = useState(false);
  const [runnerMsg, setRunnerMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const selectedSuite = useMemo(
    () => suites.find((s) => s.id === selectedSuiteId) || null,
    [suites, selectedSuiteId]
  );

  const handleRunGuidedBenchmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSessionId) return;
    setRunning(true);
    setRunnerMsg(null);
    try {
      const res = await attachExecution({
        session_id: selectedSessionId,
        suite_id: selectedSuiteId || undefined,
        scenario_id: selectedScenarioId || undefined,
        skill_id: executionMode === 'skill' ? selectedSkillId || undefined : undefined,
        execution_type: executionMode,
        evaluate_now: true,
      });
      onChanged();
      const createdRun = res?.run as EvaluationRun | undefined;
      if (createdRun?.id) {
        setRunnerMsg({
          tone: 'ok',
          text: `Benchmark completed: ${createdRun.status} (${
            createdRun.score !== null ? `${createdRun.score.toFixed(1)}/100` : 'N/A'
          }).`,
        });
        onOpenReport(createdRun.id);
      } else {
        setRunnerMsg({
          tone: 'ok',
          text: 'Session attached to benchmark scenario.',
        });
      }
    } catch (err: any) {
      setRunnerMsg({ tone: 'err', text: err?.message || 'Failed to run benchmark.' });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="si-section-stack">
      <div className="si-filter-bar">
        <SubTabBar<'suites' | 'compare'>
          ariaLabel="Benchmark views"
          activeTab={subView}
          onChange={setSubView}
          tabs={[
            { id: 'suites', label: 'Suites & Runner', count: suites.length, icon: <Layers size={14} /> },
            { id: 'compare', label: 'Compare Revisions & Baselines', icon: <GitCompare size={14} /> },
          ]}
        />
        {subView === 'suites' && (
          <button
            type="button"
            className="btn-secondary si-btn-sm"
            onClick={() => setSubView('compare')}
          >
            <GitCompare size={13} /> Compare Revisions
          </button>
        )}
      </div>

      {subView === 'suites' ? (
        <>
          {/* Clear 7-step Workflow Overview + Guided Runner */}
          <SectionCard
            title={
              <>
                <Sparkles size={15} className="text-accent" /> Run a Skill Benchmark
              </>
            }
            description="Evaluate a captured agent session against a repeatable dataset and scoring rubric, then review results and compare revisions."
          >
            <div className="si-workflow-bar" style={{ marginBottom: 16 }}>
              {[
                ['1', 'Select Skill', 'Choose skill or baseline'],
                ['2', 'Agent / Session', 'Pick captured transcript'],
                ['3', 'Dataset & Suite', 'Select test scenario'],
                ['4', 'Criteria', 'Scoring rubric'],
                ['5', 'Run Benchmark', 'Score without re-running'],
                ['6', 'Review Results', 'Inspect checks & evidence'],
                ['7', 'Compare', 'Track revision deltas'],
              ].map(([num, title, sub]) => (
                <div key={num} className="si-workflow-step">
                  <span className="si-workflow-num">{num}</span>
                  <div>
                    <div className="si-workflow-title">{title}</div>
                    <div className="si-workflow-sub">{sub}</div>
                  </div>
                </div>
              ))}
            </div>

            {runnerMsg && (
              <div
                className={`si-banner ${runnerMsg.tone === 'err' ? 'si-banner-danger' : 'si-banner-success'}`}
                style={{ marginBottom: 12 }}
              >
                {runnerMsg.tone === 'err' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
                <span>{runnerMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleRunGuidedBenchmark}>
              <div className="si-form-grid">
                <div>
                  <label className="si-label">1. Skill &amp; Mode</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      aria-label="Execution mode"
                      value={executionMode}
                      onChange={(e) => setExecutionMode(e.target.value as 'skill' | 'baseline')}
                      className="si-input"
                      style={{ width: 115 }}
                    >
                      <option value="skill">With Skill</option>
                      <option value="baseline">Baseline</option>
                    </select>
                    {executionMode === 'skill' && (
                      <select
                        aria-label="Target skill"
                        value={selectedSkillId}
                        onChange={(e) => setSelectedSkillId(e.target.value)}
                        className="si-input"
                      >
                        <option value="">Auto-detect</option>
                        {skills.map((sk) => (
                          <option key={sk.id} value={sk.id}>
                            {sk.skill_name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <span className="si-help">
                    Compare a skill-enabled run against a no-skill baseline control.
                  </span>
                </div>

                <div>
                  <label className="si-label">2. Agent / Captured Session *</label>
                  <select
                    required
                    aria-label="Captured session"
                    value={selectedSessionId}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="si-input"
                  >
                    <option value="">Choose a session…</option>
                    {sessions.map((s) => (
                      <option key={s.session_id} value={s.session_id}>
                        {s.agent} ({s.primary_model || 'default'}) · {s.total_calls} calls · {s.title || s.short_session_id}
                      </option>
                    ))}
                  </select>
                  <span className="si-help">
                    Chakshu scores captured transcripts passively without re-executing commands.
                  </span>
                </div>

                <div>
                  <label className="si-label">3. Evaluation Dataset (Suite &amp; Scenario)</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      aria-label="Benchmark suite"
                      value={selectedSuiteId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedSuiteId(nextId);
                        const found = suites.find((s) => s.id === nextId);
                        setSelectedScenarioId(found?.scenarios?.[0]?.id || '');
                      }}
                      className="si-input"
                    >
                      <option value="">Ad-hoc (no suite)</option>
                      {suites.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                    {selectedSuite && (selectedSuite.scenarios || []).length > 0 && (
                      <select
                        aria-label="Benchmark scenario"
                        value={selectedScenarioId}
                        onChange={(e) => setSelectedScenarioId(e.target.value)}
                        className="si-input"
                      >
                        <option value="">All / unscoped</option>
                        {(selectedSuite.scenarios || []).map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <span className="si-help">
                    Suites group repeatable prompts with required/forbidden action checks.
                  </span>
                </div>

                <div>
                  <label className="si-label">4. Evaluation Criteria (Rubric)</label>
                  <select
                    aria-label="Evaluation profile"
                    value={selectedProfileId}
                    onChange={(e) => setSelectedProfileId(e.target.value)}
                    className="si-input"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Pass &ge; {p.pass_threshold}%)
                      </option>
                    ))}
                  </select>
                  <span className="si-help">
                    Defines dimension weights and deterministic pass/fail gates.
                  </span>
                </div>
              </div>

              <div className="si-actions-row" style={{ marginTop: 14 }}>
                <button
                  type="submit"
                  className="si-btn-primary"
                  disabled={running || !selectedSessionId}
                >
                  <Play size={13} /> {running ? 'Running Benchmark…' : '5. Run Benchmark'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setSubView('compare')}
                >
                  <GitCompare size={13} /> 7. Compare Revisions
                </button>
              </div>
            </form>
          </SectionCard>

          {/* Existing Suite Management Studio */}
          <DisclosureSection
            title="Manage Benchmark Suites, Scenarios & Templates"
            subtitle={`${suites.length} suite${suites.length === 1 ? '' : 's'} · Import/Export YAML & JSON`}
            defaultOpen={true}
          >
            <BenchmarkStudioTab
              suites={suites}
              templates={templates}
              skills={skills}
              profiles={profiles}
              sessions={sessions}
              runs={runs}
              onChanged={onChanged}
              onOpenReport={onOpenReport}
            />
          </DisclosureSection>
        </>
      ) : (
        <ComparisonDashboardTab suites={suites} skills={skills} runs={runs} />
      )}
    </div>
  );
};
