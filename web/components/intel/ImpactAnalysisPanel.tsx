'use client';

import React, { useEffect, useState } from 'react';
import { Crosshair, FlaskConical, GitCommit, Search, ShieldAlert } from 'lucide-react';
import { fetchIntelImpact } from '../../lib/api';
import { IntelImpactReport } from '../../lib/types';

interface ImpactAnalysisPanelProps {
  initialTarget?: string;
}

export const ImpactAnalysisPanel: React.FC<ImpactAnalysisPanelProps> = ({ initialTarget = '' }) => {
  const [target, setTarget] = useState(initialTarget);
  const [report, setReport] = useState<IntelImpactReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialTarget) {
      setTarget(initialTarget);
      runAnalysis(initialTarget);
    }
  }, [initialTarget]);

  const runAnalysis = async (t: string) => {
    const clean = t.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchIntelImpact(clean, 3);
      setReport(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impact analysis failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAnalysis(target);
        }}
        style={{ display: 'flex', gap: 8, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 6, padding: '6px 10px' }}>
          <Search size={14} style={{ color: 'var(--text-muted)' }} />
          <input
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Enter file path or symbol (e.g. internal/store/store.go)"
            style={{ background: 'transparent', border: 'none', outline: 'none', color: 'var(--text)', width: '100%', fontSize: 13 }}
          />
        </div>
        <button type="submit" className="btn-primary" disabled={loading || !target.trim()} style={{ padding: '6px 14px', fontSize: 13 }}>
          {loading ? 'Analyzing...' : 'Analyze Impact'}
        </button>
      </form>

      {error && <div style={{ color: '#f87171', fontSize: 13 }}>{error}</div>}

      {report && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Crosshair size={14} color="#38bdf8" /> Direct Dependents ({(report.direct_dependents || []).length})
            </h4>
            {(report.direct_dependents || []).length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>None detected.</div>
            ) : (
              (report.direct_dependents || []).map((d) => (
                <div key={d.target_id} style={{ fontSize: 12, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, marginBottom: 6 }}>
                  <div style={{ fontWeight: 600 }}>{d.label}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{d.reason}</div>
                </div>
              ))
            )}
          </div>

          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <FlaskConical size={14} color="#34d399" /> Related Tests ({(report.related_tests || []).length})
            </h4>
            {(report.related_tests || []).length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No related tests found.</div>
            ) : (
              (report.related_tests || []).map((t) => (
                <div key={t.id} style={{ fontSize: 12, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, marginBottom: 6 }}>
                  <div style={{ fontWeight: 600 }}>{t.label}</div>
                  {t.file_path && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.file_path}</div>}
                </div>
              ))
            )}
          </div>

          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldAlert size={14} color="#a78bfa" /> Related Decisions & Constraints ({(report.related_decisions || []).length + (report.related_constraints || []).length})
            </h4>
            {[...(report.related_decisions || []), ...(report.related_constraints || [])].length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No linked decisions or constraints.</div>
            ) : (
              [...(report.related_decisions || []), ...(report.related_constraints || [])].map((d) => (
                <div key={d.id} style={{ fontSize: 12, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, marginBottom: 6 }}>
                  <div style={{ fontWeight: 600 }}>{d.label}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{d.kind}</div>
                </div>
              ))
            )}
          </div>

          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <GitCommit size={14} color="#f472b6" /> Modifying Sessions ({(report.modifying_sessions || []).length})
            </h4>
            {(report.modifying_sessions || []).length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No agent modifications recorded.</div>
            ) : (
              (report.modifying_sessions || []).map((s) => (
                <div key={s.id} style={{ fontSize: 12, padding: '6px 8px', background: 'var(--bg)', borderRadius: 6, marginBottom: 6 }}>
                  <div style={{ fontWeight: 600 }}>{s.label}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.agent}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
