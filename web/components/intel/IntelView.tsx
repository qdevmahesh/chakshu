'use client';

import React, { useState } from 'react';
import {
  Activity,
  BookOpen,
  Code2,
  Crosshair,
  History,
  Network,
  RefreshCw,
} from 'lucide-react';
import { IntelSubTab } from '../../lib/router';
import { triggerIntelIndex } from '../../lib/api';
import { NeuronsGraph } from './NeuronsGraph';
import { KnowledgePanel } from './KnowledgePanel';
import { AgentActivityPanel } from './AgentActivityPanel';
import { ImpactAnalysisPanel } from './ImpactAnalysisPanel';

interface IntelViewProps {
  subTab: IntelSubTab;
  onSubTabChange: (tab: IntelSubTab) => void;
  refreshTick?: number;
}

const TABS: { id: IntelSubTab; label: string; icon: React.ReactNode }[] = [
  { id: 'neurons', label: 'Neurons', icon: <Network size={14} /> },
  { id: 'code', label: 'Code Graph', icon: <Code2 size={14} /> },
  { id: 'knowledge', label: 'Knowledge', icon: <BookOpen size={14} /> },
  { id: 'activity', label: 'Agent Activity', icon: <Activity size={14} /> },
  { id: 'impact', label: 'Impact Analysis', icon: <Crosshair size={14} /> },
  { id: 'history', label: 'History', icon: <History size={14} /> },
];

export const IntelView: React.FC<IntelViewProps> = ({
  subTab,
  onSubTabChange,
  refreshTick = 0,
}) => {
  const [indexing, setIndexing] = useState(false);
  const [localTick, setLocalTick] = useState(0);
  const [impactTarget, setImpactTarget] = useState('');

  const handleReindex = async () => {
    setIndexing(true);
    try {
      await triggerIntelIndex();
      setLocalTick((t) => t + 1);
    } finally {
      setIndexing(false);
    }
  };

  const combinedTick = refreshTick + localTick;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '16px 20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div role="tablist" aria-label="Intelligence views" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {TABS.map((t) => (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === t.id}
              key={t.id}
              onClick={() => onSubTabChange(t.id)}
              className={`nav-tab-btn ${subTab === t.id ? 'active' : ''}`}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', fontSize: 13 }}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <button
          onClick={handleReindex}
          disabled={indexing}
          className="btn-secondary"
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', fontSize: 12 }}
        >
          <RefreshCw size={13} className={indexing ? 'spin' : ''} />
          {indexing ? 'Indexing Workspace...' : 'Re-index Workspace'}
        </button>
      </div>

      {(subTab === 'neurons' || subTab === 'code') && (
        <NeuronsGraph
          mode={subTab}
          refreshTick={combinedTick}
          onInspectImpact={(target) => {
            setImpactTarget(target);
            onSubTabChange('impact');
          }}
        />
      )}
      {subTab === 'knowledge' && <KnowledgePanel refreshTick={combinedTick} />}
      {subTab === 'activity' && <AgentActivityPanel mode="live" refreshTick={combinedTick} />}
      {subTab === 'history' && <AgentActivityPanel mode="history" refreshTick={combinedTick} />}
      {subTab === 'impact' && <ImpactAnalysisPanel initialTarget={impactTarget} />}
    </div>
  );
};
