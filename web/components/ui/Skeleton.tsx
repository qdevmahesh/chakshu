'use client';

import React from 'react';

interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  radius?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  width = '100%',
  height = 14,
  radius,
  className = '',
  style,
}) => (
  <span
    aria-hidden="true"
    className={`ui-skeleton ${className}`}
    style={{
      width,
      height,
      borderRadius: radius,
      ...style,
    }}
  />
);

export const SkeletonCardGrid: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="ui-skeleton-grid" aria-busy="true" aria-label="Loading metrics">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="ui-skeleton-card">
        <Skeleton width="45%" height={11} />
        <Skeleton width="60%" height={24} />
        <Skeleton width="100%" height={4} radius="9999px" />
        <Skeleton width="75%" height={11} />
      </div>
    ))}
  </div>
);

export const SkeletonTable: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 6,
  cols = 5,
}) => (
  <div className="ui-skeleton-table" aria-busy="true" aria-label="Loading table data">
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} className="ui-skeleton-row">
        {Array.from({ length: cols }).map((__, c) => (
          <Skeleton
            key={c}
            width={c === 0 ? '18%' : c === cols - 1 ? '14%' : '22%'}
            height={14}
          />
        ))}
      </div>
    ))}
  </div>
);
