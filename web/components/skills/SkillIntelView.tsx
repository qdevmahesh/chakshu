'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  SkillIntelOverview,
  SkillRecord,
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
  fetchBenchmarkSuites,
  fetchBenchmarkTemplates,
  fetchEvaluationExecutions,
  fetchEvaluationProfiles,
  fetchEvaluationRuns,
  autoEvaluateSkills,
  createBenchmarkSuite,
  fetchJudgeConfig,
} from '../../lib/api';
import { SkillIntelSubTab, normalizeSkillTab } from '../../lib/router';
import { SkeletonCardGrid, SkeletonTable } from '../ui/Skeleton';
import { EmptyState } from '../ui/EmptyState';
import { SubTabBar } from './SkillUIComponents';
import { SkillOverviewTab } from './SkillOverviewTab';
import { SkillsCatalogTab } from './SkillsCatalogTab';
import { EvaluationsTab } from './EvaluationsTab';
import { BenchmarksTab } from './BenchmarksTab';
import { FeedbackTab } from './FeedbackTab';
import { RecommendationsTab } from './RecommendationsTab';
import { SkillSettingsTab } from './SkillSettingsTab';
import { RunReportDrawer } from './RunReportDrawer';
import {
  LayoutGrid,
  BookOpen,
  History,
  Layers,
  MessageSquare,
  Lightbulb,
  Settings,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';

interface SkillIntelViewProps {
  subTab: SkillIntelSubTab;
  selectedItemId?: string;
  onSubTabChange: (tab: SkillIntelSubTab, itemId?: string) => void;
  sessions: SessionSummary[];
  refreshTick?: number;
}

type CanonicalSkillTab =
  | 'overview'
  | 'skills'
  | 'evaluations'
  | 'benchmarks'
  | 'feedback'
  | 'recommendations'
  | 'settings';

export const SkillIntelView: React.FC<SkillIntelViewProps> = ({
  subTab,
  selectedItemId,
  onSubTabChange,
  sessions,
  refreshTick = 0,
}) => {
  const activeTab: CanonicalSkillTab = normalizeSkillTab(subTab);

  const [overview, setOverview] = useState<SkillIntelOverview | null>(null);
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [suites, setSuites] = useState<BenchmarkSuite[]>([]);
  const [templates, setTemplates] = useState<BenchmarkSuite[]>([]);
  const [executions, setExecutions] = useState<ExecutionAssociation[]>([]);
  const [candidates, setCandidates] = useState<CandidateInvocation[]>([]);
  const [profiles, setProfiles] = useState<EvaluationProfile[]>([]);
  const [runs, setRuns] = useState<EvaluationRun[]>([]);

  const [loading, setLoading] = useState<boolean>(true);
  const [scanning, setScanning] = useState<boolean>(false);
  const [autoEvaluating, setAutoEvaluating] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [drawerRunId, setDrawerRunId] = useState<string | null>(null);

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
      setErrMsg(err?.message || 'Failed to load Skill Intelligence telemetry.');
    } finally {
      setLoading(false);
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll, refreshTick]);

  const handleAutoEvaluate = async (targetSkillId?: string) => {
    setAutoEvaluating(true);
    setErrMsg(null);
    try {
      const res = await autoEvaluateSkills({ skill_id: targetSkillId, limit: 5 });
      await loadAll(false);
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
      setErrMsg(err?.message || 'Auto-evaluation failed.');
    } finally {
      setAutoEvaluating(false);
    }
  };

  const handleCreateStarterSuite = async () => {
    try {
      await createBenchmarkSuite({
        template_id: 'tpl_code_review',
        target_skill: skills[0]?.id || '',
      });
      await loadAll(false);
      onSubTabChange('benchmarks');
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to create starter benchmark suite.');
    }
  };

  const pendingReviewCount = useMemo(
    () => runs.filter((r) => (r.feedback || []).length === 0 && (r.status === 'FAIL' || r.status === 'PARTIAL')).length,
    [runs]
  );

  const recommendationCount = useMemo(() => {
    const ids = new Set<string>();
    for (const i of overview?.insights || []) ids.add(i.id);
    for (const r of runs) {
      for (const rec of r.recommendations || []) ids.add(rec.id);
    }
    return ids.size;
  }, [overview?.insights, runs]);

  return (
    <div className="si-root">
      {/* Clean 7-Section Information Architecture Navigation */}
      <div className="si-nav-shell">
        <SubTabBar<CanonicalSkillTab>
          ariaLabel="Skill Intelligence sections"
          activeTab={activeTab}
          onChange={(tab) => onSubTabChange(tab)}
          tabs={[
            { id: 'overview', label: 'Overview', icon: <LayoutGrid size={14} /> },
            { id: 'skills', label: 'Skills', count: skills.length, icon: <BookOpen size={14} /> },
            { id: 'evaluations', label: 'Evaluations', count: runs.length, icon: <History size={14} /> },
            { id: 'benchmarks', label: 'Benchmarks', count: suites.length, icon: <Layers size={14} /> },
            {
              id: 'feedback',
              label: 'Feedback',
              count: pendingReviewCount > 0 ? pendingReviewCount : undefined,
              icon: <MessageSquare size={14} />,
            },
            {
              id: 'recommendations',
              label: 'Recommendations',
              count: recommendationCount > 0 ? recommendationCount : undefined,
              icon: <Lightbulb size={14} />,
            },
            { id: 'settings', label: 'Settings', icon: <Settings size={14} /> },
          ]}
        />

        <div className="si-actions-row">
          <button
            type="button"
            className="btn-secondary si-btn-sm"
            onClick={() => loadAll(true)}
            disabled={scanning}
            title="Scan local directories for new or updated SKILL.md files"
          >
            <RefreshCw size={13} className={scanning ? 'spin-icon' : ''} />
            <span>{scanning ? 'Scanning…' : 'Rescan Skills'}</span>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="si-banner si-banner-success" role="status">
          <CheckCircle2 size={15} /> <span>{statusBanner}</span>
        </div>
      )}

      {errMsg && (
        <div className="si-banner si-banner-danger" role="alert">
          <AlertTriangle size={15} /> <span>{errMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="si-section-stack">
          <SkeletonCardGrid count={4} />
          <SkeletonTable rows={6} cols={5} />
        </div>
      ) : !overview ? (
        <EmptyState
          tone="error"
          icon={<AlertTriangle size={26} />}
          title="Unable to load Skill Intelligence"
          description={errMsg || 'Could not reach the local Chakshu evaluation service.'}
          action={
            <button type="button" className="si-btn-primary" onClick={() => loadAll(false)}>
              Retry
            </button>
          }
        />
      ) : (
        <>
          {activeTab === 'overview' && (
            <SkillOverviewTab
              overview={overview}
              skills={skills}
              runs={runs}
              candidates={candidates}
              judgeCfg={judgeCfg}
              autoEvaluating={autoEvaluating}
              onAutoEvaluate={handleAutoEvaluate}
              onNavigateTab={onSubTabChange}
              onOpenRunDrawer={(id) => setDrawerRunId(id)}
              onCreateStarterSuite={handleCreateStarterSuite}
            />
          )}

          {activeTab === 'skills' && (
            <SkillsCatalogTab
              skills={skills}
              runs={runs}
              suites={suites}
              candidates={candidates}
              selectedSkillId={selectedItemId}
              autoEvaluating={autoEvaluating}
              onSelectSkill={(id) => onSubTabChange('skills', id)}
              onAutoEvaluate={handleAutoEvaluate}
              onOpenRunDrawer={(id) => setDrawerRunId(id)}
              onNavigateTab={onSubTabChange}
            />
          )}

          {activeTab === 'evaluations' && (
            <EvaluationsTab
              runs={runs}
              executions={executions}
              candidates={candidates}
              sessions={sessions}
              suites={suites}
              skills={skills}
              initialRunId={selectedItemId}
              initialSubView={subTab === 'executions' ? 'sessions' : 'history'}
              onSelectRunId={(id) => onSubTabChange('evaluations', id)}
              onChanged={() => loadAll(false)}
              onOpenRunDrawer={(id) => setDrawerRunId(id)}
            />
          )}

          {activeTab === 'benchmarks' && (
            <BenchmarksTab
              suites={suites}
              templates={templates}
              skills={skills}
              profiles={profiles}
              sessions={sessions}
              runs={runs}
              initialSubView={subTab === 'comparisons' ? 'compare' : 'suites'}
              onChanged={() => loadAll(false)}
              onOpenReport={(id) => setDrawerRunId(id)}
            />
          )}

          {activeTab === 'feedback' && (
            <FeedbackTab
              runs={runs}
              onChanged={() => loadAll(false)}
              onOpenRunDrawer={(id) => setDrawerRunId(id)}
            />
          )}

          {activeTab === 'recommendations' && (
            <RecommendationsTab
              overview={overview}
              runs={runs}
              onNavigateTab={onSubTabChange}
              onOpenRunDrawer={(id) => setDrawerRunId(id)}
            />
          )}

          {activeTab === 'settings' && (
            <SkillSettingsTab
              profiles={profiles}
              judgeCfg={judgeCfg}
              localAgents={localAgents}
              localEnvKeys={localEnvKeys}
              onJudgeCfgChange={setJudgeCfg}
              onLocalAgentsChange={setLocalAgents}
              onChanged={() => loadAll(false)}
            />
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
