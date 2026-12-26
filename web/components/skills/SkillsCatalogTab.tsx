'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  SkillRecord,
  SkillDetailResponse,
  EvaluationRun,
  BenchmarkSuite,
  CandidateInvocation,
} from '../../lib/types';
import { fetchSkillDetail } from '../../lib/api';
import { SkillIntelSubTab } from '../../lib/router';
import { formatDateTime, formatRelativeTime } from '../../lib/format';
import { EmptyState } from '../ui/EmptyState';
import { SkeletonTable } from '../ui/Skeleton';
import {
  ScoreBadge,
  StatusBadge,
  SecurityBadge,
  SectionCard,
  ScoreTrendChart,
  SubTabBar,
  DisclosureSection,
  TrendPoint,
} from './SkillUIComponents';
import {
  aggregateSkillsWithRuns,
  sanitizeSkillDescription,
  deriveSkillStrengthsAndWeaknesses,
  formatCompactDuration,
  truncateText,
} from './skillUtils';
import {
  Search,
  Play,
  Layers,
  BookOpen,
  History,
  GitBranch,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  Plus,
} from 'lucide-react';

type SkillDetailTab = 'overview' | 'evaluations' | 'benchmarks' | 'versions' | 'feedback';

interface SkillsCatalogTabProps {
  skills: SkillRecord[];
  runs: EvaluationRun[];
  suites: BenchmarkSuite[];
  candidates: CandidateInvocation[];
  selectedSkillId?: string;
  autoEvaluating: boolean;
  onSelectSkill: (skillId: string) => void;
  onAutoEvaluate: (skillId: string) => void;
  onOpenRunDrawer: (runId: string) => void;
  onNavigateTab: (tab: SkillIntelSubTab, itemId?: string) => void;
}

export const SkillsCatalogTab: React.FC<SkillsCatalogTabProps> = ({
  skills,
  runs,
  suites,
  candidates,
  selectedSkillId,
  autoEvaluating,
  onSelectSkill,
  onAutoEvaluate,
  onOpenRunDrawer,
  onNavigateTab,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passing' | 'attention' | 'untested'>('all');
  const [sortBy, setSortBy] = useState<'score' | 'runs' | 'name'>('score');
  const [detailTab, setDetailTab] = useState<SkillDetailTab>('overview');
  const [detail, setDetail] = useState<SkillDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [inspectedVersionId, setInspectedVersionId] = useState<string | null>(null);

  const aggregated = useMemo(() => aggregateSkillsWithRuns(skills, runs), [skills, runs]);

  const filteredSkills = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = aggregated.filter((item) => {
      if (q) {
        const desc = sanitizeSkillDescription(item.skill.description);
        if (!`${item.skill.skill_name} ${desc} ${item.skill.scope || ''}`.toLowerCase().includes(q)) {
          return false;
        }
      }
      if (statusFilter === 'passing') return item.averageScore !== null && item.averageScore >= 70;
      if (statusFilter === 'attention') return item.averageScore !== null && item.averageScore < 70;
      if (statusFilter === 'untested') return item.evaluatedCount === 0;
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'score') {
        const sa = a.averageScore ?? -1;
        const sb = b.averageScore ?? -1;
        if (sb !== sa) return sb - sa;
      } else if (sortBy === 'runs') {
        if (b.runCount !== a.runCount) return b.runCount - a.runCount;
      }
      return a.skill.skill_name.localeCompare(b.skill.skill_name);
    });
  }, [aggregated, search, statusFilter, sortBy]);

  const effectiveSkillId =
    (selectedSkillId && skills.some((s) => s.id === selectedSkillId) ? selectedSkillId : '') ||
    filteredSkills[0]?.skill.id ||
    skills[0]?.id ||
    '';

  useEffect(() => {
    if (!effectiveSkillId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setInspectedVersionId(null);
    fetchSkillDetail(effectiveSkillId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveSkillId, runs.length]);

  const matchingSuites = useMemo(() => {
    if (!detail) return [];
    const targetId = detail.skill.id.toLowerCase();
    const targetName = detail.skill.skill_name.toLowerCase();
    return suites.filter(
      (s) =>
        (s.target_skill || '').toLowerCase() === targetId ||
        (s.target_skill || '').toLowerCase() === targetName
    );
  }, [detail, suites]);

  const skillFeedback = useMemo(() => {
    if (!detail) return [];
    return (detail.benchmark_runs || []).flatMap((r) =>
      (r.feedback || []).map((fb) => ({ ...fb, run: r }))
    );
  }, [detail]);

  const trendPoints: TrendPoint[] = useMemo(() => {
    if (!detail) return [];
    return (detail.score_trend || []).map((pt, idx) => ({
      id: pt.run_id,
      label: pt.scenario_name || `Run #${idx + 1}`,
      score: pt.score,
      status: pt.status,
      sublabel: formatRelativeTime(pt.timestamp),
    }));
  }, [detail]);

  const { strengths, weaknesses } = useMemo(
    () => (detail ? deriveSkillStrengthsAndWeaknesses(detail) : { strengths: [], weaknesses: [] }),
    [detail]
  );

  const selectedAgg = aggregated.find((a) => a.skill.id === effectiveSkillId);

  if (skills.length === 0) {
    return (
      <EmptyState
        icon={<BookOpen size={28} />}
        title="No skills discovered yet"
        description="Add a SKILL.md file to your workspace or agent directories and click Rescan Skills to catalog and evaluate them."
      />
    );
  }

  return (
    <div className="si-section-stack">
      {/* Search & Filter Toolbar */}
      <div className="si-filter-bar">
        <div className="si-filter-group">
          <div className="si-search-wrap">
            <Search size={14} className="si-search-icon" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search skills by name or purpose…"
              className="si-search-input"
              aria-label="Search skills"
            />
          </div>
          <select
            aria-label="Filter skills by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'passing' | 'attention' | 'untested')}
            className="si-select"
          >
            <option value="all">All Statuses ({aggregated.length})</option>
            <option value="passing">Passing (&ge; 70)</option>
            <option value="attention">Needs Attention (&lt; 70)</option>
            <option value="untested">Not Yet Evaluated</option>
          </select>
          <select
            aria-label="Sort skills"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'score' | 'runs' | 'name')}
            className="si-select"
          >
            <option value="score">Sort: Highest Score</option>
            <option value="runs">Sort: Most Evaluated</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
        </div>
        <span className="si-muted">
          Showing {filteredSkills.length} of {skills.length} skills
        </span>
      </div>

      {/* Master-Detail Workspace */}
      <div className="si-split-layout">
        {/* Left Directory */}
        <div className="si-side-list">
          <div className="si-side-header">
            <span>Skills Directory</span>
            <span>{filteredSkills.length}</span>
          </div>
          <div className="si-side-scroll">
            {filteredSkills.length === 0 ? (
              <div style={{ padding: 20 }} className="si-muted">
                No skills match your filter.
              </div>
            ) : (
              filteredSkills.map((item) => {
                const isSelected = item.skill.id === effectiveSkillId;
                const candCount = candidates.filter(
                  (c) => c.skill_name.toLowerCase() === item.skill.skill_name.toLowerCase()
                ).length;
                return (
                  <button
                    key={item.skill.id}
                    type="button"
                    className={`si-side-item ${isSelected ? 'active' : ''}`}
                    onClick={() => onSelectSkill(item.skill.id)}
                  >
                    <div className="si-side-item-top">
                      <strong style={{ fontSize: 13.5 }}>{item.skill.skill_name}</strong>
                      <ScoreBadge score={item.averageScore} />
                    </div>
                    <div className="si-muted-xs">
                      {item.runCount > 0
                        ? `${item.runCount} run${item.runCount === 1 ? '' : 's'} · ${item.passRate.toFixed(0)}% pass`
                        : candCount > 0
                        ? `${candCount} observed session${candCount === 1 ? '' : 's'} ready`
                        : `${item.skill.scope || 'workspace'} · ${item.skill.version_count || 1} rev`}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Skill Detail */}
        <div className="si-main-detail">
          {detailLoading && !detail ? (
            <SectionCard>
              <SkeletonTable rows={5} cols={4} />
            </SectionCard>
          ) : !detail ? (
            <EmptyState
              icon={<BookOpen size={26} />}
              title="Select a skill to inspect"
              description="Choose any skill from the directory to view its performance, evaluation history, versions, and feedback."
            />
          ) : (
            <>
              {/* Skill Summary Header Card */}
              <SectionCard>
                <div className="si-surface-header" style={{ marginBottom: 14 }}>
                  <div className="si-surface-heading">
                    <div className="si-title-row">
                      <h2 style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', margin: 0 }}>
                        {detail.skill.skill_name}
                      </h2>
                      <StatusBadge
                        status={detail.skill.trust_status}
                        label={detail.skill.trust_status === 'verified' ? 'Verified' : detail.skill.trust_status}
                      />
                      {detail.latest_version && (
                        <span className="si-badge si-badge-neutral">
                          Rev {detail.latest_version.revision_number}
                        </span>
                      )}
                    </div>
                    <p className="si-surface-desc" style={{ marginTop: 6, maxWidth: 720 }}>
                      {sanitizeSkillDescription(detail.skill.description, detail.latest_version?.instructions)}
                    </p>
                  </div>

                  <div className="si-actions-row">
                    {detail.detected_invocations.length > 0 && (
                      <button
                        type="button"
                        className="si-btn-primary"
                        disabled={autoEvaluating}
                        onClick={() => onAutoEvaluate(detail.skill.id)}
                      >
                        <Play size={13} />
                        {autoEvaluating
                          ? 'Evaluating…'
                          : `Evaluate Observed (${detail.detected_invocations.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => onNavigateTab('benchmarks')}
                    >
                      <Layers size={13} /> Benchmark
                    </button>
                  </div>
                </div>

                {/* Compact Performance Strip */}
                <div className="si-kpi-row" style={{ marginBottom: 16 }}>
                  <div className="si-kpi" style={{ padding: '12px 14px' }}>
                    <span className="si-kpi-label">Avg Performance</span>
                    <div className="si-kpi-value-row">
                      <span className="si-kpi-value" style={{ fontSize: 22 }}>
                        {detail.average_score !== null ? `${detail.average_score.toFixed(1)}` : '—'}
                      </span>
                      {selectedAgg?.trendDelta !== null && selectedAgg?.trendDelta !== undefined && (
                        <span
                          className={`si-delta ${
                            selectedAgg.trendDelta > 0 ? 'up' : selectedAgg.trendDelta < 0 ? 'down' : 'flat'
                          }`}
                        >
                          {selectedAgg.trendDelta > 0
                            ? `+${selectedAgg.trendDelta.toFixed(1)}`
                            : selectedAgg.trendDelta.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="si-kpi" style={{ padding: '12px 14px' }}>
                    <span className="si-kpi-label">Pass Rate</span>
                    <span className="si-kpi-value" style={{ fontSize: 22 }}>
                      {detail.benchmark_runs.length > 0 ? `${detail.pass_rate.toFixed(0)}%` : '—'}
                    </span>
                  </div>
                  <div className="si-kpi" style={{ padding: '12px 14px' }}>
                    <span className="si-kpi-label">Evaluations</span>
                    <span className="si-kpi-value" style={{ fontSize: 22 }}>
                      {detail.benchmark_runs.length}
                    </span>
                  </div>
                  <div className="si-kpi" style={{ padding: '12px 14px' }}>
                    <span className="si-kpi-label">Revisions</span>
                    <span className="si-kpi-value" style={{ fontSize: 22 }}>
                      {detail.versions.length}
                    </span>
                  </div>
                </div>

                {/* 5 Skill Detail Tabs */}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <SubTabBar<SkillDetailTab>
                    ariaLabel="Skill detail sections"
                    activeTab={detailTab}
                    onChange={setDetailTab}
                    tabs={[
                      { id: 'overview', label: 'Overview', icon: <BookOpen size={14} /> },
                      {
                        id: 'evaluations',
                        label: 'Evaluations',
                        count: detail.benchmark_runs.length,
                        icon: <History size={14} />,
                      },
                      {
                        id: 'benchmarks',
                        label: 'Benchmarks',
                        count: matchingSuites.length,
                        icon: <Layers size={14} />,
                      },
                      {
                        id: 'versions',
                        label: 'Versions',
                        count: detail.versions.length,
                        icon: <GitBranch size={14} />,
                      },
                      {
                        id: 'feedback',
                        label: 'Feedback',
                        count: skillFeedback.length,
                        icon: <MessageSquare size={14} />,
                      },
                    ]}
                  />
                </div>
              </SectionCard>

              {/* TAB 1: OVERVIEW */}
              {detailTab === 'overview' && (
                <div className="si-section-stack">
                  <SectionCard
                    title="Performance Over Time"
                    description="Score trajectory across evaluation runs for this skill."
                  >
                    <ScoreTrendChart
                      points={trendPoints}
                      threshold={70}
                      height={155}
                      onSelectPoint={(runId) => onOpenRunDrawer(runId)}
                    />
                  </SectionCard>

                  {/* Strengths & Struggles */}
                  <div className="si-compare-behavior">
                    <div className="si-behavior-box is-strength">
                      <div className="si-title-row">
                        <CheckCircle2 size={15} className="text-success" />
                        <strong style={{ fontSize: 13.5 }}>What It Does Well</strong>
                      </div>
                      {strengths.length > 0 ? (
                        <ul className="si-behavior-list">
                          {strengths.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="si-muted-xs" style={{ marginTop: 8 }}>
                          Not enough passing evaluation data yet to highlight consistent strengths.
                        </p>
                      )}
                    </div>

                    <div className="si-behavior-box is-weakness">
                      <div className="si-title-row">
                        <AlertTriangle size={15} className="text-danger" />
                        <strong style={{ fontSize: 13.5 }}>Where It Struggles</strong>
                      </div>
                      {weaknesses.length > 0 ? (
                        <ul className="si-behavior-list">
                          {weaknesses.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="si-muted-xs" style={{ marginTop: 8 }}>
                          No recurring failure patterns detected for this skill.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Agents & Models */}
                  <SectionCard
                    title={
                      <>
                        <Cpu size={15} /> Agents &amp; Models Using This Skill
                      </>
                    }
                  >
                    <div className="si-grid-2">
                      <div>
                        <div className="si-label">Observed Agents</div>
                        <div className="si-chip-wrap">
                          {detail.agents_used.length > 0 ? (
                            detail.agents_used.map((ag) => (
                              <span key={ag} className="si-badge si-badge-neutral">
                                {ag}
                              </span>
                            ))
                          ) : (
                            <span className="si-muted-xs">No agent invocations captured yet</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="si-label">Models</div>
                        <div className="si-chip-wrap">
                          {detail.models_used.length > 0 ? (
                            detail.models_used.map((m) => (
                              <span key={m} className="si-badge si-badge-accent">
                                {m}
                              </span>
                            ))
                          ) : (
                            <span className="si-muted-xs">No models recorded yet</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </SectionCard>

                  {/* Progressive Disclosure: Instructions & Technical Metadata */}
                  {detail.latest_version?.instructions && (
                    <DisclosureSection
                      title="Skill Instructions (SKILL.md)"
                      subtitle={`${detail.latest_version.line_count} lines · Revision ${detail.latest_version.revision_number}`}
                    >
                      <pre className="si-code-block">{detail.latest_version.instructions}</pre>
                    </DisclosureSection>
                  )}

                  <DisclosureSection title="Technical Metadata" subtitle="Manifest path, ID, and content fingerprint">
                    <div className="si-meta-kv">
                      <div className="si-meta-kv-item">
                        <span>Skill ID</span>
                        <code>{detail.skill.id}</code>
                      </div>
                      <div className="si-meta-kv-item">
                        <span>Scope</span>
                        <code>{detail.skill.scope || 'workspace'}</code>
                      </div>
                      <div className="si-meta-kv-item">
                        <span>Fingerprint</span>
                        <code>{detail.latest_version?.content_fingerprint || detail.skill.sha256_hash || '—'}</code>
                      </div>
                      <div className="si-meta-kv-item" style={{ gridColumn: '1 / -1' }}>
                        <span>Manifest Path</span>
                        <code>{detail.skill.manifest_path}</code>
                      </div>
                    </div>
                  </DisclosureSection>
                </div>
              )}

              {/* TAB 2: EVALUATIONS */}
              {detailTab === 'evaluations' && (
                <SectionCard
                  title={`Evaluation History (${detail.benchmark_runs.length})`}
                  description="Click any run to inspect expected vs. actual behavior, rule scores, and evidence."
                  noPadding
                >
                  {detail.benchmark_runs.length === 0 ? (
                    <div style={{ padding: 20 }}>
                      <EmptyState
                        compact
                        title="No evaluations for this skill yet"
                        description="Evaluate an observed session or run a benchmark suite to generate evaluation history."
                        action={
                          detail.detected_invocations.length > 0 ? (
                            <button
                              type="button"
                              className="si-btn-primary"
                              disabled={autoEvaluating}
                              onClick={() => onAutoEvaluate(detail.skill.id)}
                            >
                              <Play size={13} /> Evaluate Observed ({detail.detected_invocations.length})
                            </button>
                          ) : undefined
                        }
                      />
                    </div>
                  ) : (
                    <div className="si-table-wrap">
                      <table className="si-table">
                        <thead>
                          <tr>
                            <th>Scenario / Run</th>
                            <th>Agent &amp; Model</th>
                            <th>Score</th>
                            <th>Status</th>
                            <th>Security</th>
                            <th>Duration</th>
                            <th className="si-align-right">When</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.benchmark_runs.map((r) => (
                            <tr
                              key={r.id}
                              className="si-table-row-clickable"
                              onClick={() => onOpenRunDrawer(r.id)}
                            >
                              <td>
                                <div className="si-cell-title">{r.scenario_name || 'Observed Session Run'}</div>
                                <div className="si-cell-sub">{r.tool_call_count} actions</div>
                              </td>
                              <td>
                                <div className="si-cell-title" style={{ fontWeight: 500 }}>{r.agent}</div>
                                <div className="si-cell-sub">{r.model}</div>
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
                  )}
                </SectionCard>
              )}

              {/* TAB 3: BENCHMARKS */}
              {detailTab === 'benchmarks' && (
                <SectionCard
                  title={`Benchmark Suites (${matchingSuites.length})`}
                  description="Repeatable test suites configured to evaluate this skill."
                  actions={
                    <button
                      type="button"
                      className="si-btn-primary si-btn-sm"
                      onClick={() => onNavigateTab('benchmarks')}
                    >
                      <Plus size={13} /> Manage Benchmarks
                    </button>
                  }
                >
                  {matchingSuites.length === 0 ? (
                    <EmptyState
                      compact
                      title="No benchmark suite targets this skill yet"
                      description="Create a benchmark suite in the Benchmarks section to test this skill with consistent scenarios and criteria."
                      action={
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => onNavigateTab('benchmarks')}
                        >
                          Open Benchmarks
                        </button>
                      }
                    />
                  ) : (
                    <div className="si-scenario-list" style={{ marginTop: 0 }}>
                      {matchingSuites.map((st) => (
                        <div key={st.id} className="si-scenario-card">
                          <div className="si-scenario-top">
                            <div>
                              <strong style={{ fontSize: 14 }}>{st.name}</strong>
                              <p className="si-muted-xs" style={{ marginTop: 3 }}>
                                {st.description || 'Repeatable benchmark suite'} · {st.scenarios?.length || st.scenario_count} scenario(s)
                              </p>
                            </div>
                            <button
                              type="button"
                              className="btn-secondary si-btn-sm"
                              onClick={() => onNavigateTab('benchmarks')}
                            >
                              Open Suite
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              )}

              {/* TAB 4: VERSIONS */}
              {detailTab === 'versions' && (
                <div className="si-section-stack">
                  <SectionCard
                    title={`Version History (${detail.versions.length})`}
                    description="Each time SKILL.md or companion files change, Chakshu records a content-addressed revision. Click a row to inspect."
                    noPadding
                  >
                    <div className="si-table-wrap">
                      <table className="si-table">
                        <thead>
                          <tr>
                            <th>Revision</th>
                            <th>Change Summary</th>
                            <th>Companion Files</th>
                            <th>Lines</th>
                            <th className="si-align-right">Discovered</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.versions.map((v) => {
                            const isSelected = (inspectedVersionId || detail.latest_version?.id) === v.id;
                            return (
                              <tr
                                key={v.id}
                                className="si-table-row-clickable"
                                style={{ background: isSelected ? 'var(--accent-subtle)' : undefined }}
                                onClick={() => setInspectedVersionId(v.id)}
                              >
                                <td>
                                  <div className="si-cell-title">{v.version_label}</div>
                                  <div className="si-cell-sub si-mono">
                                    {v.content_fingerprint.slice(0, 12)}
                                  </div>
                                </td>
                                <td>{v.change_summary || 'Initial discovered revision'}</td>
                                <td className="si-muted">{(v.companion_files || []).length} file(s)</td>
                                <td className="si-tabular si-muted">{v.line_count}</td>
                                <td className="si-align-right si-muted">{formatDateTime(v.discovered_at)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </SectionCard>

                  {(() => {
                    const shown =
                      detail.versions.find((v) => v.id === inspectedVersionId) || detail.latest_version;
                    if (!shown?.instructions) return null;
                    return (
                      <SectionCard
                        title={`Instructions Snapshot — ${shown.version_label}`}
                        description={`${shown.line_count} lines · Fingerprint ${shown.content_fingerprint.slice(0, 14)}`}
                      >
                        <pre className="si-code-block">{shown.instructions}</pre>
                      </SectionCard>
                    );
                  })()}
                </div>
              )}

              {/* TAB 5: FEEDBACK */}
              {detailTab === 'feedback' && (
                <SectionCard
                  title={`Human Feedback (${skillFeedback.length})`}
                  description="Reviewer verdicts, score adjustments, and notes recorded for this skill."
                  actions={
                    detail.benchmark_runs[0] && (
                      <button
                        type="button"
                        className="btn-secondary si-btn-sm"
                        onClick={() => onOpenRunDrawer(detail.benchmark_runs[0].id)}
                      >
                        Add Review on Latest Run
                      </button>
                    )
                  }
                >
                  {skillFeedback.length === 0 ? (
                    <EmptyState
                      compact
                      title="No human feedback yet"
                      description="Open any evaluation run to record a human review, adjust points, or leave qualitative notes."
                      action={
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => onNavigateTab('feedback')}
                        >
                          Open Feedback Queue
                        </button>
                      }
                    />
                  ) : (
                    <div className="si-scenario-list" style={{ marginTop: 0 }}>
                      {skillFeedback.map((fb) => (
                        <div key={fb.id} className="si-insight-card">
                          <div className="si-scenario-top">
                            <div className="si-title-row">
                              <StatusBadge status={fb.verdict} />
                              <strong style={{ fontSize: 13 }}>{fb.reviewer || 'Reviewer'}</strong>
                              <span className="si-muted-xs">
                                {fb.reward_points > 0 ? `+${fb.reward_points} pts` : ''}
                                {fb.penalty_points > 0 ? ` -${fb.penalty_points} pts` : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="si-btn-ghost si-btn-sm"
                              onClick={() => onOpenRunDrawer(fb.run.id)}
                            >
                              View Run · {formatRelativeTime(fb.created_at)}
                            </button>
                          </div>
                          <p style={{ marginTop: 8, fontSize: 13.5, lineHeight: 1.5 }}>{fb.comment}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
