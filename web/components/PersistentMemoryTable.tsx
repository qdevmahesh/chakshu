'use client';

import React, { useState } from 'react';
import { MemoryBankItem } from '../lib/types';
import { formatTokens, formatCost, collapseHome } from '../lib/format';
import { FileCode, ShieldCheck, ShieldAlert, ChevronDown, ChevronRight } from 'lucide-react';

interface PersistentMemoryTableProps {
  items: MemoryBankItem[];
  showSessionMatch?: boolean;
  emptyMessage?: string;
}

const tierLabels: Record<string, { label: string; color: string }> = {
  user_preference: { label: 'User Preference', color: 'var(--purple)' },
  short_term: { label: 'Short-Term / Auto', color: 'var(--accent)' },
  workspace_rule: { label: 'Workspace Rule', color: 'var(--success)' },
};

const activationLabels: Record<string, string> = {
  always_on: 'Always-On',
  conditional: 'Conditional',
  manual: 'Manual',
};

export const PersistentMemoryTable: React.FC<PersistentMemoryTableProps> = ({
  items,
  showSessionMatch = false,
  emptyMessage = 'No persistent memory or rule files found.',
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (items.length === 0) {
    return (
      <div style={{ padding: '20px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)' }}>
            <th style={{ padding: '8px 12px' }}>Memory File &amp; Sections</th>
            <th style={{ padding: '8px 12px' }}>Tier &amp; Target</th>
            <th style={{ padding: '8px 12px' }}>Activation</th>
            <th style={{ padding: '8px 12px' }}>Token Weight</th>
            <th style={{ padding: '8px 12px' }}>Tax / 100 Turns</th>
            <th style={{ padding: '8px 12px' }}>Audit</th>
          </tr>
        </thead>
        <tbody>
          {items.map((rule) => {
            const isFlagged = rule.audit_status === 'flagged';
            const isExpanded = expandedId === rule.id;
            const tierMeta = tierLabels[rule.memory_tier || 'workspace_rule'] || tierLabels.workspace_rule;
            const actLabel = activationLabels[rule.activation_mode || 'always_on'] || 'Always-On';

            return (
              <React.Fragment key={rule.id}>
                <tr
                  onClick={() => setExpandedId(isExpanded ? null : rule.id)}
                  style={{
                    borderBottom: isExpanded ? 'none' : '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                    opacity: showSessionMatch && rule.applies_to_session === false ? 0.55 : 1,
                  }}
                >
                  <td style={{ padding: '10px 12px', fontWeight: 600 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <FileCode size={14} className="text-accent" />
                      <span>{rule.name}</span>
                      {showSessionMatch && rule.applies_to_session && (
                        <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'var(--success-subtle)', color: 'var(--success)' }}>
                          Active
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2, paddingLeft: 20 }}>
                      {collapseHome(rule.source_path)}
                    </div>
                    {rule.sections && rule.sections.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6, paddingLeft: 20 }}>
                        {rule.sections.slice(0, 5).map((sec, i) => (
                          <span key={i} style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}>
                            § {sec}
                          </span>
                        ))}
                        {rule.sections.length > 5 && (
                          <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>+{rule.sections.length - 5} more</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: tierMeta.color }}>{tierMeta.label}</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <span className="badge-subtle" style={{ textTransform: 'capitalize' }}>{rule.scope}</span>
                        <span className="badge-subtle" style={{ textTransform: 'capitalize' }}>{rule.agent_target}</span>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <span className="badge-subtle">{actLabel}</span>
                    {rule.globs && rule.globs.length > 0 && (
                      <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 3 }}>
                        {rule.globs.join(', ')}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px', fontWeight: 700 }}>
                    {formatTokens(rule.token_count)}
                    <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-dim)' }}>{rule.line_count} lines</div>
                  </td>
                  <td style={{ padding: '10px 12px', color: 'var(--warn)', fontWeight: 600 }}>
                    {formatCost(rule.token_tax_per_100_turns)}
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    {isFlagged ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--danger)', fontSize: 12, fontWeight: 600 }}>
                        <ShieldAlert size={14} /> Flagged
                      </span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--success)', fontSize: 12, fontWeight: 600 }}>
                        <ShieldCheck size={14} /> Clean
                      </span>
                    )}
                    {rule.audit_findings && rule.audit_findings.length > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--danger)', marginTop: 4 }}>
                        {rule.audit_findings[0]}
                      </div>
                    )}
                  </td>
                </tr>
                {isExpanded && (
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)' }}>
                    <td colSpan={6} style={{ padding: '12px 16px' }}>
                      {rule.description && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
                          <b>Description:</b> {rule.description}
                        </div>
                      )}
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase' }}>
                        Stored Memory Preview (Secret-Redacted)
                      </div>
                      <pre
                        style={{
                          margin: 0,
                          padding: '10px 12px',
                          background: 'var(--card-bg)',
                          border: '1px solid var(--border)',
                          borderRadius: 8,
                          fontSize: 12,
                          lineHeight: 1.45,
                          maxHeight: 260,
                          overflowY: 'auto',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {rule.content_preview || '(empty file)'}
                      </pre>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
