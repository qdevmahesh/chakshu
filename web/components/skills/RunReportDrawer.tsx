'use client';

import React, { useEffect, useState } from 'react';
import { EvaluationRun } from '../../lib/types';
import { fetchEvaluationRunDetail } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { SkeletonTable } from '../ui/Skeleton';
import { EmptyState } from '../ui/EmptyState';
import { StatusBadge, SecurityBadge } from './SkillUIComponents';
import { EvaluationDetailPanel } from './EvaluationDetailPanel';
import { formatDisplaySkillName } from './skillUtils';
import { X } from 'lucide-react';

interface RunReportDrawerProps {
  runId: string | null;
  onClose: () => void;
  onUpdated: () => void;
}

export const RunReportDrawer: React.FC<RunReportDrawerProps> = ({ runId, onClose, onUpdated }) => {
  const [run, setRun] = useState<EvaluationRun | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!runId) {
      setRun(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchEvaluationRunDetail(runId)
      .then((r) => {
        if (!cancelled) setRun(r);
      })
      .catch(() => {
        if (!cancelled) setRun(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [runId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!runId) return null;

  return (
    <div className="si-drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Evaluation details">
      <div className="si-drawer" onClick={(e) => e.stopPropagation()}>
        <div
          className="si-surface-header"
          style={{ borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 18 }}
        >
          <div className="si-surface-heading">
            <div className="si-title-row">
              <h3 className="si-surface-title" style={{ fontSize: 17 }}>
                {run ? formatDisplaySkillName(run.skill_name) : 'Evaluation Details'}
              </h3>
              {run && (
                <>
                  <StatusBadge status={run.status} />
                  <SecurityBadge verdict={run.security_verdict} />
                </>
              )}
            </div>
            {run && (
              <p className="si-surface-desc">
                {run.scenario_name ? `${run.scenario_name} · ` : 'Observed session · '}
                {run.agent} ({run.model || 'default'}) · {formatDateTime(run.created_at)}
              </p>
            )}
          </div>
          <button type="button" className="btn-secondary si-btn-sm" onClick={onClose} aria-label="Close evaluation details">
            <X size={15} />
          </button>
        </div>

        {loading ? (
          <SkeletonTable rows={6} cols={4} />
        ) : !run ? (
          <EmptyState
            compact
            title="Evaluation report not found"
            description="This evaluation run may have been removed or is no longer available."
          />
        ) : (
          <EvaluationDetailPanel
            run={run}
            compactHeader
            onRunUpdated={(updated) => {
              setRun(updated);
              onUpdated();
            }}
          />
        )}
      </div>
    </div>
  );
};
