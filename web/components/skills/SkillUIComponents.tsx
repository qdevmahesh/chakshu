'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import { ScoreTone, formatStatusLabel, getScoreTone, getStatusTone } from './skillUtils';

export const ScoreBadge: React.FC<{
  score: number | null | undefined;
  threshold?: number;
  showDenominator?: boolean;
}> = ({ score, threshold = 70, showDenominator = false }) => {
  if (score === null || score === undefined) {
    return <span className="si-badge si-badge-neutral">Not run</span>;
  }
  const tone = getScoreTone(score, threshold);
  return (
    <span className={`si-badge si-badge-${tone} si-tabular`}>
      {score.toFixed(0)}
      {showDenominator ? '/100' : ''}
    </span>
  );
};

export const StatusBadge: React.FC<{
  status?: string | null;
  label?: string;
}> = ({ status, label }) => {
  const tone = getStatusTone(status);
  return <span className={`si-badge si-badge-${tone}`}>{label || formatStatusLabel(status)}</span>;
};

export const SecurityBadge: React.FC<{ verdict?: string | null }> = ({ verdict }) => {
  const v = (verdict || 'CLEAN').toUpperCase();
  const tone: ScoreTone = v === 'CLEAN' ? 'success' : v === 'WARNING' ? 'warn' : 'danger';
  return (
    <span className={`si-badge si-badge-${tone}`}>
      {v === 'CLEAN' ? <ShieldCheck size={12} aria-hidden="true" /> : <ShieldAlert size={12} aria-hidden="true" />}
      {v === 'CLEAN' ? 'Security Clean' : v === 'WARNING' ? 'Security Warning' : 'Security Violation'}
    </span>
  );
};

export const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: ScoreTone;
  delta?: number | null;
  onClick?: () => void;
}> = ({ label, value, sublabel, icon, tone = 'neutral', delta, onClick }) => {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`si-kpi ${onClick ? 'si-kpi-clickable' : ''} si-kpi-tone-${tone}`}
    >
      <div className="si-kpi-top">
        <span className="si-kpi-label">{label}</span>
        {icon && <span className="si-kpi-icon" aria-hidden="true">{icon}</span>}
      </div>
      <div className="si-kpi-value-row">
        <span className="si-kpi-value si-tabular">{value}</span>
        {delta !== undefined && delta !== null && (
          <span className={`si-delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}`}>
            {delta > 0 ? <TrendingUp size={12} /> : delta < 0 ? <TrendingDown size={12} /> : <Minus size={12} />}
            {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
          </span>
        )}
      </div>
      {sublabel && <div className="si-kpi-sub">{sublabel}</div>}
    </Wrapper>
  );
};

export const SectionCard: React.FC<{
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}> = ({ title, description, actions, children, className = '', noPadding = false }) => (
  <section className={`si-surface ${noPadding ? 'si-surface-flush' : ''} ${className}`}>
    {(title || actions) && (
      <header className="si-surface-header">
        <div className="si-surface-heading">
          {title && <h3 className="si-surface-title">{title}</h3>}
          {description && <p className="si-surface-desc">{description}</p>}
        </div>
        {actions && <div className="si-actions-row">{actions}</div>}
      </header>
    )}
    {children}
  </section>
);

export const ProgressBar: React.FC<{
  value: number | null;
  threshold?: number;
}> = ({ value, threshold = 70 }) => {
  const safeVal = value === null ? 0 : Math.max(0, Math.min(100, value));
  const tone = getScoreTone(value, threshold);
  return (
    <div className="si-bar-track" role="progressbar" aria-valuenow={Math.round(safeVal)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`si-bar-fill si-bar-${tone}`} style={{ width: `${safeVal}%` }} />
    </div>
  );
};

export const DisclosureSection: React.FC<{
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, badge, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="si-disclosure">
      <button
        type="button"
        className="si-disclosure-trigger"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="si-disclosure-left">
          {open ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
          <span className="si-disclosure-title">{title}</span>
          {subtitle && <span className="si-disclosure-sub">{subtitle}</span>}
        </span>
        {badge && <span className="si-disclosure-badge">{badge}</span>}
      </button>
      {open && <div className="si-disclosure-body">{children}</div>}
    </div>
  );
};

export interface TabOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

export function SubTabBar<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel = 'Section tabs',
}: {
  tabs: TabOption<T>[];
  activeTab: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="si-tablist" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`si-tab ${active ? 'is-active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            {tab.icon && <span className="si-tab-icon" aria-hidden="true">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="si-tab-count">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface TrendPoint {
  id: string;
  label: string;
  score: number;
  status?: string;
  sublabel?: string;
}

/**
 * Clean SVG performance trend chart with 70% pass-threshold reference line
 * and interactive hover tooltip. Zero external chart dependencies.
 */
export const ScoreTrendChart: React.FC<{
  points: TrendPoint[];
  threshold?: number;
  height?: number;
  onSelectPoint?: (id: string) => void;
}> = ({ points, threshold = 70, height = 160, onSelectPoint }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="si-chart-empty">
        No scored evaluation runs yet to plot a performance trend.
      </div>
    );
  }

  const width = 640;
  const padL = 34;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xFor = (i: number) =>
    points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const yFor = (score: number) => padT + plotH - (Math.max(0, Math.min(100, score)) / 100) * plotH;

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.score).toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${xFor(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const thresholdY = yFor(threshold);

  return (
    <div className="si-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="si-chart-svg"
        role="img"
        aria-label={`Skill performance trend across ${points.length} evaluation runs`}
      >
        {/* Horizontal grid lines */}
        {[0, 50, 100].map((val) => {
          const y = yFor(val);
          return (
            <g key={val}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} className="si-chart-grid" />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="si-chart-axis">
                {val}
              </text>
            </g>
          );
        })}

        {/* Pass threshold dashed reference line */}
        <line
          x1={padL}
          y1={thresholdY}
          x2={width - padR}
          y2={thresholdY}
          className="si-chart-threshold"
        />
        <text x={width - padR} y={thresholdY - 4} textAnchor="end" className="si-chart-threshold-label">
          Target {threshold}
        </text>

        {/* Area fill */}
        {areaPath && <path d={areaPath} className="si-chart-area" />}

        {/* Trend line */}
        {points.length > 1 && <path d={linePath} className="si-chart-line" />}

        {/* Data points */}
        {points.map((pt, i) => {
          const cx = xFor(i);
          const cy = yFor(pt.score);
          const tone = getScoreTone(pt.score, threshold);
          const isHov = hoveredIdx === i;
          return (
            <g
              key={`${pt.id}-${i}`}
              className={onSelectPoint ? 'si-chart-point-clickable' : undefined}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => onSelectPoint?.(pt.id)}
            >
              <circle cx={cx} cy={cy} r={12} fill="transparent" />
              <circle
                cx={cx}
                cy={cy}
                r={isHov ? 5.5 : 4}
                className={`si-chart-dot si-chart-dot-${tone}`}
              />
            </g>
          );
        })}

        {/* X-axis start / end labels */}
        <text x={padL} y={height - 6} textAnchor="start" className="si-chart-axis">
          {points[0].label}
        </text>
        {points.length > 1 && (
          <text x={width - padR} y={height - 6} textAnchor="end" className="si-chart-axis">
            {points[points.length - 1].label}
          </text>
        )}
      </svg>

      {hovered && (
        <div className="si-chart-tooltip">
          <strong>{hovered.label}</strong>
          <span>Score: {hovered.score.toFixed(1)}/100</span>
          {hovered.sublabel && <span className="si-muted">{hovered.sublabel}</span>}
        </div>
      )}
    </div>
  );
};
