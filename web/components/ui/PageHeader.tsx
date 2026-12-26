'use client';

import React from 'react';

interface PageHeaderProps {
  section?: string;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  onNavigateHome?: () => void;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  icon,
  actions,
}) => {
  return (
    <div className="ov-header">
      <div>
        <div className="ui-page-title-row">
          {icon && <span className="ui-page-icon" aria-hidden="true">{icon}</span>}
          <h1 className="ov-title">{title}</h1>
        </div>
        {description && <p className="ov-subtitle">{description}</p>}
      </div>
      {actions && <div className="ov-controls">{actions}</div>}
    </div>
  );
};
