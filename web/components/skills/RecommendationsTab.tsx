'use client';

import React, { useMemo, useState } from 'react';
import {
  SkillIntelOverview,
  EvaluationRun,
  ImprovementInsight,
} from '../../lib/types';
import { SkillIntelSubTab } from '../../lib/router';
import { EmptyState } from '../ui/EmptyState';
import {
  KpiCard,
  SectionCard,
  ScoreBadge,
  StatusBadge,
} from './SkillUIComponents';
import { formatDisplaySkillName } from './skillUtils';
import {
  Lightbulb,
  AlertTriangle,
  Search,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';

interface RecommendationsTabProps {
  overview: SkillIntelOverview;
  runs: EvaluationRun[];
  onNavigateTab: (tab: SkillIntelSubTab, itemId?: string) => void;
  onOpenRunDrawer: (runId: string) => void;
}

export const RecommendationsTab: React.FC<RecommendationsTabProps> = ({
  overview,
  runs,
  onNavigateTab,
  onOpenRunDrawer,
}) => {
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);

  // Combine overview insights and unique run-level recommendations
  const allInsights = useMemo(() => {
    const map = new Map<string, ImprovementInsight>();
    for (const ins of overview.insights || []) {
      map.set(ins.id, ins);
    }
    for (const r of runs) {
      for (const rec of r.recommendations || []) {
        if (!map.has(rec.id)) {
          map.set(rec.id, {
            ...rec,
            skill_id: rec.skill_id || r.skill_id,
            skill_name: rec.skill_name || r.skill_name,
            evidence_run_ids: rec.evidence_run_ids?.length ? rec.evidence_run_ids : [r.id],
          });
        }
      }
    }
    const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    return Array.from(map.values()).sort(
      (a, b) => (order[a.severity.toLowerCase()] ?? 9) - (order[b.severity.toLowerCase()] ?? 9)
    );
  }, [overview.insights, runs]);

  const filteredInsights = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allInsights.filter((ins) => {
      if (severityFilter !== 'all' && ins.severity.toLowerCase() !== severityFilter) return false;
      if (q) {
        const hay = `${ins.title} ${ins.description} ${ins.recommended_change} ${ins.skill_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allInsights, severityFilter, search]);

  const needingWork = useMemo(
    () => (overview.skills_needing_improvement || []).filter((s) => s.status !== 'untested'),
    [overview.skills_needing_improvement]
  );

  const highCount = allInsights.filter(
    (i) => i.severity.toLowerCase() === 'high' || i.severity.toLowerCase() === 'critical'
  ).length;

  return (
    <div className="si-section-stack">
      <div className="si-kpi-row">
        <KpiCard
          label="Actionable Insights"
          value={allInsights.length}
          sublabel="Generated from failed or penalized checks"
          icon={<Lightbulb size={16} />}
        />
        <KpiCard
          label="High Priority"
          value={highCount}
          sublabel="Critical or high severity findings"
          tone={highCount > 0 ? 'danger' : 'success'}
          icon={<AlertTriangle size={16} />}
        />
        <KpiCard
          label="Below Target Skills"
          value={needingWork.length}
          sublabel="Evaluated skills scoring under 70"
          tone={needingWork.length > 0 ? 'warn' : 'success'}
          icon={<AlertTriangle size={16} />}
        />
        <KpiCard
          label="Regression Alerts"
          value={overview.regression_alerts.length}
          sublabel="Performance drops across revisions"
          tone={overview.regression_alerts.length > 0 ? 'danger' : 'success'}
          icon={<CheckCircle2 size={16} />}
        />
      </div>

      {/* Filter Bar */}
      <div className="si-filter-bar">
        <div className="si-filter-group">
          <div className="si-search-wrap">
            <Search size={14} className="si-search-icon" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search recommendations…"
              className="si-search-input"
              aria-label="Search recommendations"
            />
          </div>
          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="si-select"
          >
            <option value="all">All Severities ({allInsights.length})</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {/* Recommendations List */}
      <SectionCard
        title={`Prioritized Recommendations (${filteredInsights.length})`}
        description="Targeted improvements to SKILL.md instructions, tool usage discipline, and verification steps."
      >
        {filteredInsights.length === 0 ? (
          <EmptyState
            compact
            icon={<CheckCircle2 size={24} />}
            title={allInsights.length === 0 ? 'No improvement recommendations yet' : 'No matching recommendations'}
            description={
              allInsights.length === 0
                ? 'Run evaluations on your skills to surface actionable recommendations.'
                : 'Try adjusting your severity filter or search query.'
            }
          />
        ) : (
          <div className="si-scenario-list" style={{ marginTop: 0 }}>
            {(showAll ? filteredInsights : filteredInsights.slice(0, 10)).map((ins) => {
              const sev = ins.severity.toLowerCase();
              const badgeCls =
                sev === 'critical' || sev === 'high'
                  ? 'si-badge-danger'
                  : sev === 'medium'
                  ? 'si-badge-warn'
                  : 'si-badge-neutral';
              return (
                <div key={ins.id} className="si-insight-card">
                  <div className="si-scenario-top">
                    <div className="si-title-row">
                      <span className={`si-badge ${badgeCls}`}>{ins.severity.toUpperCase()}</span>
                      <strong style={{ fontSize: 14.5 }}>{ins.title}</strong>
                      {ins.skill_name && (
                        <span className="si-badge si-badge-accent">
                          {formatDisplaySkillName(ins.skill_name)}
                        </span>
                      )}
                      {ins.target_section_hint && (
                        <span className="si-badge si-badge-neutral">{ins.target_section_hint}</span>
                      )}
                    </div>
                    <div className="si-actions-row">
                      {ins.evidence_run_ids?.[0] && (
                        <button
                          type="button"
                          className="si-btn-ghost si-btn-sm"
                          onClick={() => onOpenRunDrawer(ins.evidence_run_ids![0])}
                        >
                          <ExternalLink size={13} /> Evidence
                        </button>
                      )}
                      {ins.skill_id && (
                        <button
                          type="button"
                          className="btn-secondary si-btn-sm"
                          onClick={() => onNavigateTab('skills', ins.skill_id)}
                        >
                          Inspect Skill <ArrowRight size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="si-muted" style={{ marginTop: 8 }}>{ins.description}</p>
                  <p style={{ marginTop: 6, fontSize: 13.5 }}>
                    <strong>Suggested change:</strong> {ins.recommended_change}
                  </p>
                </div>
              );
            })}
            {filteredInsights.length > 10 && (
              <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 6 }}>
                <button
                  type="button"
                  className="btn-secondary si-btn-sm"
                  onClick={() => setShowAll((v) => !v)}
                >
                  {showAll
                    ? 'Show fewer recommendations'
                    : `Show all ${filteredInsights.length} recommendations`}
                </button>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* Skills Below Target */}
      {needingWork.length > 0 && (
        <SectionCard
          title={`Skills Below Quality Target (${needingWork.length})`}
          description="Evaluated skills whose average score or pass rate is currently below threshold."
          noPadding
        >
          <div className="si-table-wrap">
            <table className="si-table">
              <thead>
                <tr>
                  <th>Skill</th>
                  <th>Reason</th>
                  <th>Runs</th>
                  <th>Avg Score</th>
                  <th className="si-align-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {needingWork.map((item) => (
                  <tr
                    key={item.skill_id}
                    className="si-table-row-clickable"
                    onClick={() => onNavigateTab('skills', item.skill_id)}
                  >
                    <td>
                      <div className="si-cell-title">{item.skill_name}</div>
                      {item.latest_version_label && (
                        <div className="si-cell-sub">{item.latest_version_label}</div>
                      )}
                    </td>
                    <td className="si-muted">{item.reason}</td>
                    <td className="si-tabular si-muted">{item.run_count}</td>
                    <td>
                      <ScoreBadge score={item.average_score} showDenominator />
                    </td>
                    <td className="si-align-right">
                      <StatusBadge status={item.status} label={item.status.replace(/_/g, ' ')} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
};
