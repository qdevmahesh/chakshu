'use client';

import React, { useMemo, useState } from 'react';
import { EvaluationRun } from '../../lib/types';
import { submitHumanFeedback } from '../../lib/api';
import { formatRelativeTime, formatDateTime } from '../../lib/format';
import { EmptyState } from '../ui/EmptyState';
import {
  KpiCard,
  SectionCard,
  ScoreBadge,
  StatusBadge,
  SubTabBar,
} from './SkillUIComponents';
import { formatDisplaySkillName } from './skillUtils';
import {
  MessageSquare,
  MessageSquarePlus,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ExternalLink,
} from 'lucide-react';

interface FeedbackTabProps {
  runs: EvaluationRun[];
  onChanged: () => void;
  onOpenRunDrawer: (runId: string) => void;
}

export const FeedbackTab: React.FC<FeedbackTabProps> = ({
  runs,
  onChanged,
  onOpenRunDrawer,
}) => {
  const [subTab, setSubTab] = useState<'queue' | 'submitted'>('queue');
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [verdict, setVerdict] = useState<'PASS' | 'PARTIAL' | 'FAIL'>('PASS');
  const [reward, setReward] = useState(5);
  const [penalty, setPenalty] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const submittedFeedback = useMemo(
    () =>
      runs
        .flatMap((r) => (r.feedback || []).map((fb) => ({ ...fb, run: r })))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    [runs]
  );

  const reviewQueue = useMemo(
    () =>
      runs
        .filter((r) => (r.feedback || []).length === 0)
        .sort((a, b) => {
          // Prioritize failing/partial runs first
          const rank = (s: string) => (s === 'FAIL' ? 0 : s === 'PARTIAL' ? 1 : 2);
          const diff = rank(a.status) - rank(b.status);
          if (diff !== 0) return diff;
          return Date.parse(b.created_at) - Date.parse(a.created_at);
        }),
    [runs]
  );

  const activeRun =
    reviewQueue.find((r) => r.id === selectedRunId) || reviewQueue[0] || runs[0] || null;

  const reviewedRunCount = runs.filter((r) => (r.feedback || []).length > 0).length;
  const failingUnreviewed = reviewQueue.filter((r) => r.status === 'FAIL' || r.status === 'PARTIAL').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRun || !comment.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      await submitHumanFeedback(activeRun.id, {
        verdict,
        reward_points: Number(reward) || 0,
        penalty_points: Number(penalty) || 0,
        comment: comment.trim(),
      });
      setComment('');
      setBanner({ tone: 'ok', text: `Saved human review for ${formatDisplaySkillName(activeRun.skill_name)}.` });
      onChanged();
      setTimeout(() => setBanner(null), 4000);
    } catch (err: any) {
      setBanner({ tone: 'err', text: err?.message || 'Failed to save feedback.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="si-section-stack">
      {/* KPI Summary */}
      <div className="si-kpi-row">
        <KpiCard
          label="Pending Review"
          value={failingUnreviewed}
          sublabel="Failing or partial runs without human feedback"
          tone={failingUnreviewed > 0 ? 'warn' : 'success'}
          icon={<Clock size={16} />}
        />
        <KpiCard
          label="Total Reviews"
          value={submittedFeedback.length}
          sublabel={`Across ${reviewedRunCount} evaluated run${reviewedRunCount === 1 ? '' : 's'}`}
          icon={<MessageSquare size={16} />}
        />
        <KpiCard
          label="Unreviewed Runs"
          value={reviewQueue.length}
          sublabel="Available for qualitative grading"
          icon={<MessageSquarePlus size={16} />}
        />
        <KpiCard
          label="Review Coverage"
          value={runs.length > 0 ? `${Math.round((reviewedRunCount / runs.length) * 100)}%` : '0%'}
          sublabel={`${reviewedRunCount} of ${runs.length} runs reviewed`}
          icon={<CheckCircle2 size={16} />}
        />
      </div>

      {banner && (
        <div className={`si-banner ${banner.tone === 'err' ? 'si-banner-danger' : 'si-banner-success'}`}>
          {banner.tone === 'err' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          <span>{banner.text}</span>
        </div>
      )}

      <SubTabBar<'queue' | 'submitted'>
        ariaLabel="Feedback views"
        activeTab={subTab}
        onChange={setSubTab}
        tabs={[
          { id: 'queue', label: 'Needs Review', count: reviewQueue.length, icon: <Clock size={14} /> },
          {
            id: 'submitted',
            label: 'Submitted Feedback',
            count: submittedFeedback.length,
            icon: <MessageSquare size={14} />,
          },
        ]}
      />

      {subTab === 'queue' ? (
        reviewQueue.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={28} />}
            title="All evaluation runs have been reviewed"
            description="New evaluations will appear here whenever they are ready for human verification."
          />
        ) : (
          <div className="si-split-layout">
            <div className="si-side-list">
              <div className="si-side-header">
                <span>Review Queue</span>
                <span>{reviewQueue.length}</span>
              </div>
              <div className="si-side-scroll">
                {reviewQueue.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`si-side-item ${activeRun?.id === r.id ? 'active' : ''}`}
                    onClick={() => setSelectedRunId(r.id)}
                  >
                    <div className="si-side-item-top">
                      <strong style={{ fontSize: 13.5 }}>{formatDisplaySkillName(r.skill_name)}</strong>
                      <ScoreBadge score={r.score} />
                    </div>
                    <div className="si-side-item-top" style={{ marginTop: 2 }}>
                      <span className="si-muted-xs">
                        {r.agent} · {formatRelativeTime(r.created_at)}
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {activeRun && (
              <div className="si-main-detail">
                <SectionCard
                  title={`Review: ${formatDisplaySkillName(activeRun.skill_name)}`}
                  description={`${activeRun.scenario_name || 'Observed session'} · ${activeRun.agent} (${activeRun.model || 'default'}) · ${formatDateTime(activeRun.created_at)}`}
                  actions={
                    <button
                      type="button"
                      className="btn-secondary si-btn-sm"
                      onClick={() => onOpenRunDrawer(activeRun.id)}
                    >
                      <ExternalLink size={13} /> Inspect Full Evaluation
                    </button>
                  }
                >
                  <div className="si-title-row" style={{ marginBottom: 14 }}>
                    <ScoreBadge score={activeRun.score} showDenominator />
                    <StatusBadge status={activeRun.status} />
                    <span className="si-muted">
                      {activeRun.tool_call_count} tool calls · Deterministic score preserved alongside human feedback
                    </span>
                  </div>

                  <form onSubmit={handleSubmit}>
                    <div className="si-form-grid">
                      <div>
                        <label className="si-label">Human Verdict</label>
                        <select
                          value={verdict}
                          onChange={(e) => setVerdict(e.target.value as 'PASS' | 'PARTIAL' | 'FAIL')}
                          className="si-input"
                        >
                          <option value="PASS">Pass — Behavior met expectations</option>
                          <option value="PARTIAL">Partial — Acceptable with caveats</option>
                          <option value="FAIL">Fail — Skill needs improvement</option>
                        </select>
                      </div>
                      <div>
                        <label className="si-label">Bonus Reward (+pts)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={reward}
                          onChange={(e) => setReward(Number(e.target.value))}
                          className="si-input"
                        />
                      </div>
                      <div>
                        <label className="si-label">Penalty (-pts)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={penalty}
                          onChange={(e) => setPenalty(Number(e.target.value))}
                          className="si-input"
                        />
                      </div>
                    </div>
                    <div style={{ marginTop: 12 }}>
                      <label className="si-label">Review Notes *</label>
                      <textarea
                        required
                        rows={3}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Describe what worked, what failed, or how the skill instructions should be refined…"
                        className="si-textarea"
                      />
                    </div>
                    <div className="si-actions-row" style={{ marginTop: 12 }}>
                      <button type="submit" className="si-btn-primary" disabled={busy || !comment.trim()}>
                        <MessageSquarePlus size={13} /> {busy ? 'Saving…' : 'Submit Review'}
                      </button>
                    </div>
                  </form>
                </SectionCard>
              </div>
            )}
          </div>
        )
      ) : submittedFeedback.length === 0 ? (
        <EmptyState
          icon={<MessageSquare size={28} />}
          title="No human feedback submitted yet"
          description="Use the Needs Review queue to record verdicts and qualitative notes on evaluation runs."
          action={
            <button type="button" className="btn-secondary" onClick={() => setSubTab('queue')}>
              Go to Review Queue
            </button>
          }
        />
      ) : (
        <SectionCard
          title={`Submitted Reviews (${submittedFeedback.length})`}
          description="Chronological log of all human reviewer judgments across skills."
          noPadding
        >
          <div className="si-table-wrap">
            <table className="si-table">
              <thead>
                <tr>
                  <th>Skill</th>
                  <th>Verdict</th>
                  <th>Adjustment</th>
                  <th>Reviewer &amp; Note</th>
                  <th className="si-align-right">When</th>
                </tr>
              </thead>
              <tbody>
                {submittedFeedback.map((fb) => (
                  <tr
                    key={fb.id}
                    className="si-table-row-clickable"
                    onClick={() => onOpenRunDrawer(fb.run.id)}
                  >
                    <td className="si-cell-title">{formatDisplaySkillName(fb.run.skill_name)}</td>
                    <td>
                      <StatusBadge status={fb.verdict} />
                    </td>
                    <td className="si-tabular">
                      {fb.reward_points > 0 && <span className="text-success">+{fb.reward_points} </span>}
                      {fb.penalty_points > 0 && <span className="text-danger">-{fb.penalty_points}</span>}
                      {fb.reward_points === 0 && fb.penalty_points === 0 && <span className="si-muted">0</span>}
                    </td>
                    <td>
                      <div className="si-cell-title" style={{ fontWeight: 500 }}>
                        {fb.reviewer || 'Reviewer'}
                      </div>
                      <div className="si-cell-sub">{fb.comment}</div>
                    </td>
                    <td className="si-align-right si-muted">{formatRelativeTime(fb.created_at)}</td>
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
