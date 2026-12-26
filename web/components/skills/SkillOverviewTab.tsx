'use client';

import React, { useMemo, useState } from 'react';
import {
  SkillIntelOverview,
  SkillRecord,
  EvaluationRun,
  CandidateInvocation,
  JudgeConfig,
} from '../../lib/types';
import { SkillIntelSubTab } from '../../lib/router';
import { formatRelativeTime } from '../../lib/format';
import { EmptyState } from '../ui/EmptyState';
import {
  KpiCard,
  SectionCard,
  ScoreBadge,
  StatusBadge,
  SecurityBadge,
  ScoreTrendChart,
  TrendPoint,
} from './SkillUIComponents';
import {
  aggregateSkillsWithRuns,
  formatDisplaySkillName,
  formatCompactDuration,
  sanitizeSkillDescription,
  truncateText,
} from './skillUtils';
import {
  Award,
  Activity,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Play,
  Layers,
  ShieldAlert,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';

interface SkillOverviewTabProps {
  overview: SkillIntelOverview;
  skills: SkillRecord[];
  runs: EvaluationRun[];
  candidates: CandidateInvocation[];
  judgeCfg: JudgeConfig;
  autoEvaluating: boolean;
  onAutoEvaluate: (skillId?: string) => void;
  onNavigateTab: (tab: SkillIntelSubTab, itemId?: string) => void;
  onOpenRunDrawer: (runId: string) => void;
  onCreateStarterSuite: () => void;
}

export const SkillOverviewTab: React.FC<SkillOverviewTabProps> = ({
  overview,
  skills,
  runs,
  candidates,
  judgeCfg,
  autoEvaluating,
  onAutoEvaluate,
  onNavigateTab,
  onOpenRunDrawer,
  onCreateStarterSuite,
}) => {
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [timeRange, setTimeRange] = useState<'all' | '7d' | '30d'>('all');

  const availableAgents = useMemo(() => {
    return Array.from(new Set(runs.map((r) => r.agent).filter(Boolean))).sort();
  }, [runs]);

  const filteredRuns = useMemo(() => {
    const now = Date.now();
    const cutoff =
      timeRange === '7d'
        ? now - 7 * 86400 * 1000
        : timeRange === '30d'
        ? now - 30 * 86400 * 1000
        : 0;

    return runs.filter((r) => {
      if (agentFilter !== 'all' && r.agent !== agentFilter) return false;
      if (cutoff > 0) {
        const ts = Date.parse(r.created_at);
        if (!Number.isNaN(ts) && ts < cutoff) return false;
      }
      return true;
    });
  }, [runs, agentFilter, timeRange]);

  const aggregated = useMemo(
    () => aggregateSkillsWithRuns(skills, filteredRuns),
    [skills, filteredRuns]
  );

  const evaluatedSkills = useMemo(
    () => aggregated.filter((a) => a.evaluatedCount > 0),
    [aggregated]
  );

  const topSkills = useMemo(
    () =>
      [...evaluatedSkills]
        .filter((a) => (a.averageScore ?? 0) >= 70)
        .sort((a, b) => (b.averageScore ?? 0) - (a.averageScore ?? 0))
        .slice(0, 5),
    [evaluatedSkills]
  );

  const underperformingSkills = useMemo(
    () =>
      [...evaluatedSkills]
        .filter((a) => (a.averageScore ?? 100) < 70 || a.passRate < 50)
        .sort((a, b) => (a.averageScore ?? 100) - (b.averageScore ?? 100))
        .slice(0, 5),
    [evaluatedSkills]
  );

  const attentionCount = useMemo(
    () =>
      evaluatedSkills.filter((a) => (a.averageScore ?? 100) < 70 || a.latestStatus === 'FAIL')
        .length + overview.regression_alerts.length,
    [evaluatedSkills, overview.regression_alerts.length]
  );

  const avgScore = useMemo(() => {
    const scored = filteredRuns.filter((r) => r.score !== null && r.score !== undefined);
    if (scored.length === 0) return null;
    return scored.reduce((acc, r) => acc + (r.score ?? 0), 0) / scored.length;
  }, [filteredRuns]);

  const passRate = useMemo(() => {
    if (filteredRuns.length === 0) return 0;
    const passed = filteredRuns.filter((r) => r.status === 'PASS').length;
    return (passed / filteredRuns.length) * 100;
  }, [filteredRuns]);

  const trendPoints: TrendPoint[] = useMemo(() => {
    const scored = [...filteredRuns]
      .filter((r) => r.score !== null && r.score !== undefined)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .slice(-24);

    return scored.map((r) => ({
      id: r.id,
      label: formatDisplaySkillName(r.skill_name),
      score: r.score ?? 0,
      status: r.status,
      sublabel: `${r.agent}${r.model ? ` · ${r.model}` : ''} · ${formatRelativeTime(r.created_at)}`,
    }));
  }, [filteredRuns]);

  const untestedCount = Math.max(0, skills.length - evaluatedSkills.length);

  return (
    <div className="si-section-stack">
      {/* Contextual Filter Bar */}
      <div className="si-filter-bar">
        <div className="si-filter-group">
          <select
            aria-label="Filter by agent"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            className="si-select"
          >
            <option value="all">All Agents ({availableAgents.length || 0})</option>
            {availableAgents.map((ag) => (
              <option key={ag} value={ag}>
                {ag}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by time range"
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as 'all' | '7d' | '30d')}
            className="si-select"
          >
            <option value="all">All Time</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>

        <div className="si-actions-row">
          {candidates.length > 0 && (
            <button
              type="button"
              className="si-btn-primary"
              disabled={autoEvaluating}
              onClick={() => onAutoEvaluate()}
            >
              <Play size={13} />
              <span>{autoEvaluating ? 'Evaluating…' : `Evaluate Observed (${candidates.length})`}</span>
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onNavigateTab('benchmarks')}
          >
            <Layers size={13} /> Run Benchmark
          </button>
        </div>
      </div>

      {/* Primary KPI Hierarchy */}
      <div className="si-kpi-row">
        <KpiCard
          label="Skills Evaluated"
          value={`${evaluatedSkills.length} / ${skills.length}`}
          sublabel={
            untestedCount > 0
              ? `${untestedCount} discovered skill${untestedCount === 1 ? '' : 's'} not yet evaluated`
              : `${overview.total_skill_versions} tracked revisions`
          }
          icon={<Award size={16} />}
          onClick={() => onNavigateTab('skills')}
        />
        <KpiCard
          label="Average Skill Score"
          value={avgScore !== null ? `${avgScore.toFixed(1)}` : '—'}
          sublabel={
            avgScore !== null
              ? `Pass rate ${passRate.toFixed(0)}% · ${
                  judgeCfg.enabled && judgeCfg.consent_granted
                    ? `LLM Judge (${judgeCfg.provider === 'local_agent' ? judgeCfg.agent_cli : judgeCfg.provider})`
                    : 'Deterministic'
                }`
              : 'Run an evaluation to compute scores'
          }
          tone={avgScore === null ? 'neutral' : avgScore >= 70 ? 'success' : avgScore >= 50 ? 'warn' : 'danger'}
          icon={<CheckCircle2 size={16} />}
        />
        <KpiCard
          label="Evaluation Runs"
          value={filteredRuns.length}
          sublabel={
            overview.total_suites > 0
              ? `Across ${overview.total_suites} benchmark suite${overview.total_suites === 1 ? '' : 's'}`
              : 'From observed agent transcripts'
          }
          icon={<Activity size={16} />}
          onClick={() => onNavigateTab('evaluations')}
        />
        <KpiCard
          label="Skills Needing Attention"
          value={attentionCount}
          sublabel={
            overview.regression_alerts.length > 0
              ? `${overview.regression_alerts.length} regression alert${overview.regression_alerts.length === 1 ? '' : 's'}`
              : attentionCount > 0
              ? 'Scoring below 70 or failing checks'
              : 'All evaluated skills meet target'
          }
          tone={attentionCount > 0 ? 'warn' : 'success'}
          icon={<AlertTriangle size={16} />}
          onClick={() => onNavigateTab('recommendations')}
        />
      </div>

      {/* Regression Alerts (if any) */}
      {overview.regression_alerts.length > 0 && (
        <SectionCard
          title={
            <>
              <ShieldAlert size={16} className="text-danger" /> Regression Alerts ({overview.regression_alerts.length})
            </>
          }
          description="Recent skill revisions or runs that dropped below prior baseline performance."
        >
          <div>
            {overview.regression_alerts.map((reg, i) => (
              <div key={i} className="si-regression-row">
                <span className="si-badge si-badge-danger">{reg.severity.toUpperCase()}</span>
                <span>{reg.summary}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Guided Empty State when no runs exist */}
      {runs.length === 0 ? (
        <EmptyState
          icon={<Award size={28} />}
          title="No skill evaluations recorded yet"
          description="Evaluate observed agent sessions from your local transcripts or create a repeatable benchmark suite to measure skill quality."
          action={
            candidates.length > 0 ? (
              <button
                type="button"
                className="si-btn-primary"
                disabled={autoEvaluating}
                onClick={() => onAutoEvaluate()}
              >
                <Play size={13} /> Evaluate {candidates.length} Observed Session{candidates.length === 1 ? '' : 's'}
              </button>
            ) : (
              <button type="button" className="si-btn-primary" onClick={onCreateStarterSuite}>
                <Layers size={13} /> Create Starter Benchmark Suite
              </button>
            )
          }
          secondaryAction={
            <button type="button" className="btn-secondary" onClick={() => onNavigateTab('skills')}>
              Browse {skills.length} Discovered Skills
            </button>
          }
        />
      ) : (
        <>
          {/* Performance Trend Chart */}
          <SectionCard
            title="Performance Trend"
            description="Quality score trajectory across recent evaluation runs compared against the 70-point target."
            actions={
              <button
                type="button"
                className="si-btn-ghost si-btn-sm"
                onClick={() => onNavigateTab('evaluations')}
              >
                View all evaluations <ArrowRight size={13} />
              </button>
            }
          >
            <ScoreTrendChart
              points={trendPoints}
              threshold={70}
              height={165}
              onSelectPoint={(runId) => onOpenRunDrawer(runId)}
            />
          </SectionCard>

          {/* Top-Performing vs Underperforming Skills */}
          <div className="si-grid-2">
            <SectionCard
              title={
                <>
                  <TrendingUp size={15} className="text-success" /> Top-Performing Skills
                </>
              }
              description="Evaluated skills meeting or exceeding the 70-point quality bar."
              actions={
                <button
                  type="button"
                  className="si-btn-ghost si-btn-sm"
                  onClick={() => onNavigateTab('skills')}
                >
                  All skills <ArrowRight size={13} />
                </button>
              }
              noPadding
            >
              {topSkills.length === 0 ? (
                <div style={{ padding: 20 }}>
                  <EmptyState
                    compact
                    title="No skills above 70 yet"
                    description="Run benchmarks or review failing checks to improve skill performance."
                  />
                </div>
              ) : (
                <div className="si-table-wrap">
                  <table className="si-table">
                    <thead>
                      <tr>
                        <th>Skill</th>
                        <th>Runs</th>
                        <th className="si-align-right">Avg Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topSkills.map((item) => (
                        <tr
                          key={item.skill.id}
                          className="si-table-row-clickable"
                          onClick={() => onNavigateTab('skills', item.skill.id)}
                        >
                          <td>
                            <div className="si-cell-title">{item.skill.skill_name}</div>
                            <div className="si-cell-sub">
                              {truncateText(sanitizeSkillDescription(item.skill.description), 72)}
                            </div>
                          </td>
                          <td className="si-tabular si-muted">{item.runCount}</td>
                          <td className="si-align-right">
                            <ScoreBadge score={item.averageScore} showDenominator />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>

            <SectionCard
              title={
                <>
                  <TrendingDown size={15} className="text-danger" /> Underperforming Skills
                </>
              }
              description="Evaluated skills scoring below target that need prompt or rule refinement."
              actions={
                <button
                  type="button"
                  className="si-btn-ghost si-btn-sm"
                  onClick={() => onNavigateTab('recommendations')}
                >
                  Recommendations <ArrowRight size={13} />
                </button>
              }
              noPadding
            >
              {underperformingSkills.length === 0 ? (
                <div style={{ padding: 20 }}>
                  <EmptyState
                    compact
                    title="No underperforming skills"
                    description="All evaluated skills are currently passing quality thresholds."
                  />
                </div>
              ) : (
                <div className="si-table-wrap">
                  <table className="si-table">
                    <thead>
                      <tr>
                        <th>Skill</th>
                        <th>Pass Rate</th>
                        <th className="si-align-right">Avg Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {underperformingSkills.map((item) => (
                        <tr
                          key={item.skill.id}
                          className="si-table-row-clickable"
                          onClick={() => onNavigateTab('skills', item.skill.id)}
                        >
                          <td>
                            <div className="si-cell-title">{item.skill.skill_name}</div>
                            <div className="si-cell-sub">
                              {item.runCount} run{item.runCount === 1 ? '' : 's'}
                              {item.agents.length > 0 ? ` · ${item.agents.join(', ')}` : ''}
                            </div>
                          </td>
                          <td className="si-tabular si-muted">{item.passRate.toFixed(0)}%</td>
                          <td className="si-align-right">
                            <ScoreBadge score={item.averageScore} showDenominator />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </div>

          {/* Recent Evaluation Activity */}
          <SectionCard
            title="Recent Evaluation Activity"
            description="Latest skill evaluations across local agent sessions and benchmark suites. Click any row to inspect."
            actions={
              <button
                type="button"
                className="si-btn-ghost si-btn-sm"
                onClick={() => onNavigateTab('evaluations')}
              >
                Full history ({filteredRuns.length}) <ArrowRight size={13} />
              </button>
            }
            noPadding
          >
            <div className="si-table-wrap">
              <table className="si-table">
                <thead>
                  <tr>
                    <th>Skill / Scenario</th>
                    <th>Agent &amp; Model</th>
                    <th>Score</th>
                    <th>Status</th>
                    <th>Security</th>
                    <th>Duration</th>
                    <th className="si-align-right">When</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRuns.slice(0, 8).map((r) => (
                    <tr
                      key={r.id}
                      className="si-table-row-clickable"
                      onClick={() => onOpenRunDrawer(r.id)}
                    >
                      <td>
                        <div className="si-cell-title">{formatDisplaySkillName(r.skill_name)}</div>
                        <div className="si-cell-sub">{r.scenario_name || 'Observed session'}</div>
                      </td>
                      <td>
                        <div className="si-cell-title" style={{ fontWeight: 500 }}>
                          {r.agent || '—'}
                        </div>
                        <div className="si-cell-sub">{r.model || 'default'}</div>
                      </td>
                      <td>
                        <ScoreBadge score={r.score} showDenominator />
                      </td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      <td>
                        <SecurityBadge verdict={r.security_verdict} />
                      </td>
                      <td className="si-tabular si-muted">{formatCompactDuration(r.duration_ms)}</td>
                      <td className="si-align-right si-muted">{formatRelativeTime(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
};
