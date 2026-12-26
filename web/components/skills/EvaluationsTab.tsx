'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  EvaluationRun,
  ExecutionAssociation,
  CandidateInvocation,
  SessionSummary,
  BenchmarkSuite,
  SkillRecord,
} from '../../lib/types';
import { fetchEvaluationRunDetail } from '../../lib/api';
import { formatRelativeTime } from '../../lib/format';
import { EmptyState } from '../ui/EmptyState';
import { SkeletonTable } from '../ui/Skeleton';
import {
  ScoreBadge,
  StatusBadge,
  SubTabBar,
  SectionCard,
} from './SkillUIComponents';
import { EvaluationDetailPanel } from './EvaluationDetailPanel';
import { ExecutionsInspectorTab } from './ExecutionsAndCompareTabs';
import { formatDisplaySkillName } from './skillUtils';
import { Search, History, Link2 } from 'lucide-react';

interface EvaluationsTabProps {
  runs: EvaluationRun[];
  executions: ExecutionAssociation[];
  candidates: CandidateInvocation[];
  sessions: SessionSummary[];
  suites: BenchmarkSuite[];
  skills: SkillRecord[];
  initialRunId?: string;
  initialSubView?: 'history' | 'sessions';
  onSelectRunId: (runId: string) => void;
  onChanged: () => void;
  onOpenRunDrawer: (runId: string) => void;
}

export const EvaluationsTab: React.FC<EvaluationsTabProps> = ({
  runs,
  executions,
  candidates,
  sessions,
  suites,
  skills,
  initialRunId,
  initialSubView = 'history',
  onSelectRunId,
  onChanged,
  onOpenRunDrawer,
}) => {
  const [subView, setSubView] = useState<'history' | 'sessions'>(initialSubView);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'PASS' | 'PARTIAL' | 'FAIL'>('all');
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [selectedRunId, setSelectedRunId] = useState<string>(initialRunId || runs[0]?.id || '');
  const [detailRun, setDetailRun] = useState<EvaluationRun | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const agents = useMemo(
    () => Array.from(new Set(runs.map((r) => r.agent).filter(Boolean))).sort(),
    [runs]
  );

  const filteredRuns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return runs.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (agentFilter !== 'all' && r.agent !== agentFilter) return false;
      if (q) {
        const hay = `${r.skill_name || ''} ${r.scenario_name || ''} ${r.agent} ${r.model}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [runs, search, statusFilter, agentFilter]);

  const effectiveRunId =
    (selectedRunId && filteredRuns.some((r) => r.id === selectedRunId) ? selectedRunId : '') ||
    filteredRuns[0]?.id ||
    '';

  useEffect(() => {
    if (!effectiveRunId || subView !== 'history') {
      if (!effectiveRunId) setDetailRun(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    fetchEvaluationRunDetail(effectiveRunId)
      .then((res) => {
        if (!cancelled) setDetailRun(res);
      })
      .catch(() => {
        if (!cancelled) setDetailRun(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveRunId, subView]);

  return (
    <div className="si-section-stack">
      <div className="si-filter-bar">
        <SubTabBar<'history' | 'sessions'>
          ariaLabel="Evaluation views"
          activeTab={subView}
          onChange={setSubView}
          tabs={[
            { id: 'history', label: 'Evaluation History', count: runs.length, icon: <History size={14} /> },
            {
              id: 'sessions',
              label: 'Captured Sessions & Attribution',
              count: executions.length,
              icon: <Link2 size={14} />,
            },
          ]}
        />
      </div>

      {subView === 'history' ? (
        runs.length === 0 ? (
          <EmptyState
            icon={<History size={28} />}
            title="No evaluations recorded yet"
            description="Evaluate an observed session or run a benchmark suite to inspect detailed scoring, criteria, and recommendations."
            action={
              <button type="button" className="btn-secondary" onClick={() => setSubView('sessions')}>
                Attach a Captured Session
              </button>
            }
          />
        ) : (
          <>
            {/* Filter Controls */}
            <div className="si-filter-bar">
              <div className="si-filter-group">
                <div className="si-search-wrap">
                  <Search size={14} className="si-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by skill, scenario, model…"
                    className="si-search-input"
                    aria-label="Filter evaluations"
                  />
                </div>
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | 'PASS' | 'PARTIAL' | 'FAIL')}
                  className="si-select"
                >
                  <option value="all">All Results ({runs.length})</option>
                  <option value="PASS">Passed</option>
                  <option value="PARTIAL">Partial</option>
                  <option value="FAIL">Failed</option>
                </select>
                <select
                  aria-label="Filter by agent"
                  value={agentFilter}
                  onChange={(e) => setAgentFilter(e.target.value)}
                  className="si-select"
                >
                  <option value="all">All Agents</option>
                  {agents.map((ag) => (
                    <option key={ag} value={ag}>
                      {ag}
                    </option>
                  ))}
                </select>
              </div>
              <span className="si-muted">
                {filteredRuns.length} evaluation{filteredRuns.length === 1 ? '' : 's'}
              </span>
            </div>

            {/* Master-Detail Evaluation Inspector */}
            <div className="si-split-layout">
              <div className="si-side-list">
                <div className="si-side-header">
                  <span>Evaluations</span>
                  <span>{filteredRuns.length}</span>
                </div>
                <div className="si-side-scroll">
                  {filteredRuns.length === 0 ? (
                    <div style={{ padding: 20 }} className="si-muted">
                      No evaluations match your filters.
                    </div>
                  ) : (
                    filteredRuns.map((r) => {
                      const active = r.id === effectiveRunId;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          className={`si-side-item ${active ? 'active' : ''}`}
                          onClick={() => {
                            setSelectedRunId(r.id);
                            onSelectRunId(r.id);
                          }}
                        >
                          <div className="si-side-item-top">
                            <strong style={{ fontSize: 13.5 }}>
                              {formatDisplaySkillName(r.skill_name)}
                            </strong>
                            <ScoreBadge score={r.score} />
                          </div>
                          <div className="si-side-item-top" style={{ marginTop: 2 }}>
                            <span className="si-muted-xs">
                              {r.scenario_name || r.agent} · {formatRelativeTime(r.created_at)}
                            </span>
                            <StatusBadge status={r.status} />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="si-main-detail">
                {detailLoading && !detailRun ? (
                  <SectionCard>
                    <SkeletonTable rows={6} cols={4} />
                  </SectionCard>
                ) : !detailRun ? (
                  <EmptyState
                    compact
                    title="Select an evaluation to inspect"
                    description="Choose any evaluation run on the left to inspect expected vs. actual behavior, scoring criteria, and evidence."
                  />
                ) : (
                  <EvaluationDetailPanel
                    run={detailRun}
                    onRunUpdated={(updated) => {
                      setDetailRun(updated);
                      onChanged();
                    }}
                  />
                )}
              </div>
            </div>
          </>
        )
      ) : (
        <ExecutionsInspectorTab
          executions={executions}
          candidates={candidates}
          sessions={sessions}
          suites={suites}
          skills={skills}
          onChanged={onChanged}
          onInspectRunReport={onOpenRunDrawer}
        />
      )}
    </div>
  );
};
