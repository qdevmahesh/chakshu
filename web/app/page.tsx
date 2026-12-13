'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  Summary,
  UICall,
  SessionSummary,
  SessionDetail as SessionDetailType,
  UIMeta,
} from '../lib/types';
import {
  fetchCalls,
  fetchStats,
  fetchSessions,
  fetchSessionDetail,
  fetchAudit,
  fetchMeta,
  triggerRefresh,
  resolveIncident,
} from '../lib/api';
import {
  parseHash,
  navigateTo,
  MainView,
  SessionSubTab,
  SkillIntelSubTab,
  IntelSubTab,
} from '../lib/router';
import { Header } from '../components/Header';
import { MetricsBar, MetricKey } from '../components/MetricsBar';
import { SessionList } from '../components/SessionList';
import { SessionDetail } from '../components/SessionDetail';
import { CallsTable } from '../components/CallsTable';

const ViewLoadingFallback = () => (
  <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
    Loading view...
  </div>
);

const MetricsDrilldown = dynamic(
  () => import('../components/MetricsDrilldown').then((m) => m.MetricsDrilldown),
  { ssr: false }
);
const GlobalMemoryView = dynamic(
  () => import('../components/GlobalMemoryView').then((m) => m.GlobalMemoryView),
  { ssr: false, loading: ViewLoadingFallback }
);
const IntelView = dynamic(
  () => import('../components/intel/IntelView').then((m) => m.IntelView),
  { ssr: false, loading: ViewLoadingFallback }
);
const AuditView = dynamic(
  () => import('../components/AuditView').then((m) => m.AuditView),
  { ssr: false, loading: ViewLoadingFallback }
);
const PluginStoreView = dynamic(
  () => import('../components/PluginStoreView').then((m) => m.PluginStoreView),
  { ssr: false, loading: ViewLoadingFallback }
);
const ApprovalsAnalyticsView = dynamic(
  () => import('../components/ApprovalsAnalyticsView').then((m) => m.ApprovalsAnalyticsView),
  { ssr: false, loading: ViewLoadingFallback }
);
const SkillIntelView = dynamic(
  () => import('../components/skills/SkillIntelView').then((m) => m.SkillIntelView),
  { ssr: false, loading: ViewLoadingFallback }
);
const CallModal = dynamic(
  () => import('../components/CallModal').then((m) => m.CallModal),
  { ssr: false }
);
const GlobalSearchModal = dynamic(
  () => import('../components/GlobalSearchModal').then((m) => m.GlobalSearchModal),
  { ssr: false }
);
const ImportTranscriptModal = dynamic(
  () => import('../components/ImportTranscriptModal').then((m) => m.ImportTranscriptModal),
  { ssr: false }
);

export default function DashboardPage() {
  // Routing State
  const [currentView, setCurrentView] = useState<MainView>('sessions');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionSubTab, setSessionSubTab] = useState<SessionSubTab>('trace');
  const [skillTab, setSkillTab] = useState<SkillIntelSubTab>('overview');
  const [skillItemId, setSkillItemId] = useState<string | undefined>(undefined);
  const [intelTab, setIntelTab] = useState<IntelSubTab>('neurons');

  // Core Data State
  const [meta, setMeta] = useState<UIMeta | null>(null);
  const [globalStats, setGlobalStats] = useState<Summary | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [sessionDetail, setSessionDetail] = useState<SessionDetailType | null>(null);
  const [auditCalls, setAuditCalls] = useState<UICall[]>([]);

  // Calls View State
  const [calls, setCalls] = useState<UICall[]>([]);
  const [callsTotal, setCallsTotal] = useState<number>(0);
  const [callsLoading, setCallsLoading] = useState<boolean>(false);
  const [callsSearch, setCallsSearch] = useState<string>('');
  const [callsAgentFilter, setCallsAgentFilter] = useState<string>('');
  const [callsModelFilter, setCallsModelFilter] = useState<string>('');
  const [callsStatusFilter, setCallsStatusFilter] = useState<string>('');
  const [callsKindFilter, setCallsKindFilter] = useState<string>('');
  const [callsIncludeMessages, setCallsIncludeMessages] = useState<boolean>(false);
  const [callsPageSize, setCallsPageSize] = useState<number>(50);
  const [callsPageIndex, setCallsPageIndex] = useState<number>(0);
  const [callsOrder, setCallsOrder] = useState<'asc' | 'desc'>('desc');

  // Sessions View Filter State
  const [sessionSearch, setSessionSearch] = useState<string>('');
  const [sessionStatusFilter, setSessionStatusFilter] = useState<'all' | 'active' | 'failed' | 'risk'>('all');

  // Interactive UI State
  const [selectedCall, setSelectedCall] = useState<UICall | null>(null);
  const [isLive, setIsLive] = useState<boolean>(true);
  const [connectionError, setConnectionError] = useState<boolean>(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [justRefreshed, setJustRefreshed] = useState<boolean>(false);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeMetric, setActiveMetric] = useState<MetricKey | null>(null);
  const [metricsScopeMode, setMetricsScopeMode] = useState<'all' | 'session'>('session');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [importOpen, setImportOpen] = useState<boolean>(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Refs to avoid stale closures in polling intervals
  const selectedSessionIdRef = useRef<string | null>(null);
  selectedSessionIdRef.current = selectedSessionId;
  const currentViewRef = useRef<MainView>(currentView);
  currentViewRef.current = currentView;

  // Initialize theme from localStorage or OS preference
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('chakshu-theme') as 'dark' | 'light' | null;
      if (savedTheme) {
        setTheme(savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
      } else {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const initial = prefersDark ? 'dark' : 'light';
        setTheme(initial);
        document.documentElement.setAttribute('data-theme', initial);
      }
    }
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (typeof window !== 'undefined') {
      localStorage.setItem('chakshu-theme', nextTheme);
      document.documentElement.setAttribute('data-theme', nextTheme);
    }
  };

  // Synchronize route from hash
  const syncFromHash = useCallback(() => {
    if (typeof window === 'undefined') return;
    const route = parseHash(window.location.hash);
    setCurrentView(route.view);
    if (route.sessionId !== undefined) {
      setSelectedSessionId(route.sessionId);
    }
    if (route.subtab) {
      setSessionSubTab(route.subtab);
    }
    if (route.view === 'skills') {
      setSkillTab(route.skillTab || 'overview');
      setSkillItemId(route.skillItemId);
      setIntelTab(route.intelTab || 'neurons');
    }
  }, []);

  useEffect(() => {
    syncFromHash();
    const handleHashChange = () => syncFromHash();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [syncFromHash]);

  // Navigate handler that updates hash
  const handleNavigateView = (view: MainView) => {
    setCurrentView(view);
    if (view === 'sessions') {
      navigateTo({ view: 'sessions', sessionId: selectedSessionId || undefined, subtab: sessionSubTab });
    } else {
      navigateTo({ view });
    }
  };

  const handleSelectSession = (id: string) => {
    setSelectedSessionId(id);
    navigateTo({ view: 'sessions', sessionId: id, subtab: sessionSubTab });
  };

  const handleSubTabChange = (subtab: SessionSubTab) => {
    setSessionSubTab(subtab);
    if (selectedSessionId) {
      navigateTo({ view: 'sessions', sessionId: selectedSessionId, subtab });
    }
  };

  const handleJumpToSession = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setCurrentView('sessions');
    navigateTo({ view: 'sessions', sessionId, subtab: 'trace' });
  };

  // Data fetching functions
  const loadGlobalOverview = async () => {
    try {
      const [fetchedMeta, fetchedStats, fetchedSessions] = await Promise.all([
        fetchMeta().catch(() => null),
        fetchStats().catch(() => null),
        fetchSessions().catch(() => []),
      ]);

      if (fetchedMeta) setMeta(fetchedMeta);
      if (fetchedStats) setGlobalStats(fetchedStats);
      if (fetchedSessions) {
        setSessions(fetchedSessions);

        // If no session is selected yet, default to first available session
        if (!selectedSessionIdRef.current && fetchedSessions.length > 0) {
          const firstId = fetchedSessions[0].session_id;
          setSelectedSessionId(firstId);
          // Update URL without push history
          navigateTo({ view: 'sessions', sessionId: firstId, subtab: 'trace' }, true);
        }
      }

      setConnectionError(false);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Failed to load global overview:', err);
      setConnectionError(true);
    }
  };

  const loadSessionDetail = async (id: string) => {
    try {
      const detail = await fetchSessionDetail(id);
      if (detail && selectedSessionIdRef.current === id) {
        setSessionDetail({
          ...detail,
          files: detail.files || [],
          risks: detail.risks || [],
          tools: detail.tools || [],
          calls: detail.calls || [],
        });
      }
    } catch (err) {
      console.error('Failed to load session detail for', id, err);
    }
  };

  const callsParamsRef = useRef({
    callsPageSize,
    callsPageIndex,
    callsSearch,
    callsAgentFilter,
    callsModelFilter,
    callsStatusFilter,
    callsKindFilter,
    callsIncludeMessages,
    callsOrder,
  });
  callsParamsRef.current = {
    callsPageSize,
    callsPageIndex,
    callsSearch,
    callsAgentFilter,
    callsModelFilter,
    callsStatusFilter,
    callsKindFilter,
    callsIncludeMessages,
    callsOrder,
  };

  const loadCallsList = useCallback(async () => {
    const p = callsParamsRef.current;
    setCallsLoading(true);
    try {
      const res = await fetchCalls({
        limit: p.callsPageSize,
        offset: p.callsPageIndex * p.callsPageSize,
        q: p.callsSearch || undefined,
        agent: p.callsAgentFilter || undefined,
        model: p.callsModelFilter || undefined,
        status: p.callsStatusFilter || undefined,
        kind: p.callsKindFilter || undefined,
        messages: p.callsIncludeMessages,
        order: p.callsOrder,
      });
      setCalls(res.calls || []);
      setCallsTotal(res.total || 0);
      setConnectionError(false);
    } catch (err) {
      console.error('Failed to load calls table:', err);
      setConnectionError(true);
    } finally {
      setCallsLoading(false);
    }
  }, []);

  const loadAuditList = async () => {
    try {
      const audit = await fetchAudit();
      setAuditCalls(audit || []);
    } catch (err) {
      console.error('Failed to load audit:', err);
    }
  };

  // Refresh current view data
  const refreshAll = useCallback(() => {
    loadGlobalOverview();
    if (selectedSessionIdRef.current) {
      loadSessionDetail(selectedSessionIdRef.current);
    }
    if (currentViewRef.current === 'calls') {
      loadCallsList();
    } else if (currentViewRef.current === 'audit') {
      loadAuditList();
    } else if (currentViewRef.current === 'approvals') {
      setRefreshTick((t) => t + 1);
    }
  }, [loadCallsList]);

  // Tactile manual refresh with immediate disk scan & loading feedback
  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setJustRefreshed(false);

    const startTime = Date.now();
    try {
      await triggerRefresh();
      const promises: Promise<any>[] = [loadGlobalOverview()];
      if (selectedSessionIdRef.current) {
        promises.push(loadSessionDetail(selectedSessionIdRef.current));
      }
      if (currentViewRef.current === 'calls') {
        promises.push(loadCallsList());
      } else if (currentViewRef.current === 'audit') {
        promises.push(loadAuditList());
      }
      await Promise.all(promises);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      console.error('Manual refresh error:', err);
    } finally {
      const elapsed = Date.now() - startTime;
      const minSpin = 450;
      if (elapsed < minSpin) {
        await new Promise((r) => setTimeout(r, minSpin - elapsed));
      }
      setIsRefreshing(false);
      setJustRefreshed(true);
      setTimeout(() => setJustRefreshed(false), 1200);
    }
  };

  // Initial load
  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // React to selected session change
  useEffect(() => {
    if (selectedSessionId) {
      loadSessionDetail(selectedSessionId);
    }
  }, [selectedSessionId]);

  // React to calls view filter changes
  useEffect(() => {
    if (currentView === 'calls') {
      loadCallsList();
    }
  }, [
    currentView,
    callsPageIndex,
    callsPageSize,
    callsOrder,
    callsSearch,
    callsAgentFilter,
    callsModelFilter,
    callsStatusFilter,
    callsKindFilter,
    callsIncludeMessages,
  ]);

  // React to audit tab switch
  useEffect(() => {
    if (currentView === 'audit') {
      loadAuditList();
    }
  }, [currentView]);

  // SSE live stream + fallback polling loop with pause-on-blur
  useEffect(() => {
    if (!isLive) return;

    let timer: NodeJS.Timeout | null = null;
    let es: EventSource | null = null;

    const tick = () => {
      if (document.visibilityState === 'visible') {
        refreshAll();
      }
    };

    if (typeof EventSource !== 'undefined') {
      es = new EventSource('/api/stream');
      es.addEventListener('update', () => {
        if (document.visibilityState === 'visible') {
          refreshAll();
        }
      });
    }

    timer = setInterval(tick, 5000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshAll();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (es) es.close();
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isLive, refreshAll]);

  // Find active session object for MetricsBar
  const currentSessionSummary =
    sessions.find((s) => s.session_id === selectedSessionId) ||
    sessionDetail?.summary ||
    null;

  return (
    <main className="app-main-layout">
      {/* 1. Global Header */}
      <Header
        currentView={currentView}
        onNavigate={handleNavigateView}
        isLive={isLive}
        onToggleLive={() => setIsLive((prev) => !prev)}
        onRefresh={handleManualRefresh}
        isRefreshing={isRefreshing}
        justRefreshed={justRefreshed}
        theme={theme}
        onToggleTheme={toggleTheme}
        meta={meta}
        connectionError={connectionError}
        lastUpdated={lastUpdated}
        selectedSessionId={selectedSessionId}
        onClearSessionScope={() => {
          setSelectedSessionId(null);
          setMetricsScopeMode('all');
        }}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenImport={() => setImportOpen(true)}
      />

      {/* Runaway Loop & Token Burn Guardrail Banner */}
      {meta?.guardrail_alerts && meta.guardrail_alerts.length > 0 && (
        <div
          style={{
            margin: '8px 16px 0',
            padding: '10px 14px',
            borderRadius: '8px',
            border: '1px solid rgba(239, 68, 68, 0.5)',
            background: 'rgba(239, 68, 68, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          {meta.guardrail_alerts.map((alert) => (
            <div
              key={alert.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
                fontSize: '13px',
              }}
            >
              <div>
                <strong>[{alert.severity}]</strong> {alert.summary}{' '}
                <span style={{ opacity: 0.75 }}>({alert.agent || 'agent'} · {alert.session_id})</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {alert.session_id && (
                  <button
                    className="btn-secondary"
                    style={{ padding: '3px 8px', fontSize: '12px' }}
                    onClick={() => handleJumpToSession(alert.session_id)}
                  >
                    Inspect Session
                  </button>
                )}
                <button
                  className="btn-secondary"
                  style={{ padding: '3px 8px', fontSize: '12px' }}
                  onClick={() => handleNavigateView('audit')}
                >
                  Processes / Kill
                </button>
                <button
                  className="btn-secondary"
                  style={{ padding: '3px 8px', fontSize: '12px' }}
                  onClick={async () => {
                    await resolveIncident(alert.id, 'dismissed by user');
                    setRefreshTick((t) => t + 1);
                  }}
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 2. Main Dynamic Content View */}
      {currentView === 'sessions' && (
        <div className="session-layout">
          {/* Left Column: Session List */}
          <SessionList
            sessions={sessions}
            selectedSessionId={selectedSessionId}
            onSelectSession={handleSelectSession}
            statusFilter={sessionStatusFilter}
            onStatusFilterChange={setSessionStatusFilter}
            search={sessionSearch}
            onSearchChange={setSessionSearch}
          />

          {/* Right Column: Metrics + Drilldown + Session Detail & Traces */}
          <div className="session-main-pane">
            <MetricsBar
              stats={globalStats}
              activeSession={currentSessionSummary}
              scopeMode={metricsScopeMode}
              onScopeModeChange={setMetricsScopeMode}
              totalSessionsCount={sessions.length}
              onClearSessionScope={() => {
                setSelectedSessionId(null);
                setMetricsScopeMode('all');
              }}
              activeMetric={activeMetric}
              onMetricSelect={(metric) => setActiveMetric((current) => current === metric ? null : metric)}
            />

            {activeMetric && (
              <MetricsDrilldown
                metric={activeMetric}
                stats={globalStats}
                detail={sessionDetail}
                isScoped={metricsScopeMode === 'session' && !!currentSessionSummary}
                activeSession={currentSessionSummary}
                totalSessionsCount={sessions.length}
                onClose={() => setActiveMetric(null)}
              />
            )}

            <SessionDetail
              detail={sessionDetail}
              currentSubTab={sessionSubTab}
              onSubTabChange={handleSubTabChange}
              refreshTick={refreshTick}
              onNavigateToSession={handleJumpToSession}
            />
          </div>
        </div>
      )}

      {/* For Calls view, show full-width MetricsBar at the top */}
      {currentView === 'calls' && (
        <>
          <MetricsBar
            stats={globalStats}
            activeSession={currentSessionSummary}
            scopeMode="all"
            totalSessionsCount={sessions.length}
            activeMetric={activeMetric}
            onMetricSelect={(metric) => setActiveMetric((current) => current === metric ? null : metric)}
          />

          {activeMetric && (
            <MetricsDrilldown
              metric={activeMetric}
              stats={globalStats}
              detail={null}
              isScoped={false}
              activeSession={null}
              totalSessionsCount={sessions.length}
              onClose={() => setActiveMetric(null)}
            />
          )}
        </>
      )}

      {currentView === 'calls' && (
        <CallsTable
          calls={calls}
          total={callsTotal}
          loading={callsLoading}
          order={callsOrder}
          onOrderChange={(newOrder) => {
            setCallsOrder(newOrder);
            setCallsPageIndex(0);
          }}
          search={callsSearch}
          onSearchChange={(q) => {
            setCallsSearch(q);
            setCallsPageIndex(0);
          }}
          agentFilter={callsAgentFilter}
          onAgentFilterChange={(agent) => {
            setCallsAgentFilter(agent);
            setCallsPageIndex(0);
          }}
          modelFilter={callsModelFilter}
          onModelFilterChange={(model) => {
            setCallsModelFilter(model);
            setCallsPageIndex(0);
          }}
          statusFilter={callsStatusFilter}
          onStatusFilterChange={(status) => {
            setCallsStatusFilter(status);
            setCallsPageIndex(0);
          }}
          kindFilter={callsKindFilter}
          onKindFilterChange={(kind) => {
            setCallsKindFilter(kind);
            setCallsPageIndex(0);
          }}
          includeMessages={callsIncludeMessages}
          onToggleIncludeMessages={(inc) => {
            setCallsIncludeMessages(inc);
            setCallsPageIndex(0);
          }}
          pageSize={callsPageSize}
          pageIndex={callsPageIndex}
          onPageChange={setCallsPageIndex}
          onPageSizeChange={(size) => {
            setCallsPageSize(size);
            setCallsPageIndex(0);
          }}
          onSelectCall={setSelectedCall}
          onNavigateToSession={handleJumpToSession}
          stats={globalStats}
        />
      )}

      {currentView === 'approvals' && (
        <ApprovalsAnalyticsView
          sessions={sessions}
          refreshTick={refreshTick}
          onNavigateToSession={(sid) => {
            setSelectedSessionId(sid);
            setCurrentView('sessions');
            setSessionSubTab('approvals');
            navigateTo({ view: 'sessions', sessionId: sid, subtab: 'approvals' });
          }}
        />
      )}

      {currentView === 'memory' && (
        <GlobalMemoryView refreshTick={refreshTick} />
      )}

      {currentView === 'intel' && (
        <IntelView
          subTab={intelTab}
          refreshTick={refreshTick}
          onSubTabChange={(tab) => {
            setIntelTab(tab);
            navigateTo({ view: 'intel', intelTab: tab });
          }}
        />
      )}

      {currentView === 'audit' && (
        <AuditView
          auditCalls={auditCalls}
          stats={globalStats}
          refreshTick={refreshTick}
          onSelectCall={setSelectedCall}
          onNavigateToSession={handleJumpToSession}
        />
      )}

      {currentView === 'skills' && (
        <SkillIntelView
          subTab={skillTab}
          selectedItemId={skillItemId}
          sessions={sessions}
          refreshTick={refreshTick}
          onSubTabChange={(tab, itemId) => {
            setSkillTab(tab);
            setSkillItemId(itemId);
            navigateTo({ view: 'skills', skillTab: tab, skillItemId: itemId });
          }}
        />
      )}

      {currentView === 'plugins' && (
        <PluginStoreView
          refreshTick={refreshTick}
          onNavigateToAudit={() => handleNavigateView('audit')}
        />
      )}

      {/* 4. Inspect Call Detail Modal */}
      <CallModal
        call={selectedCall}
        onClose={() => setSelectedCall(null)}
        onNavigateToSession={handleJumpToSession}
      />

      {/* 5. Global Full-Text Search & Command Palette */}
      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectCall={setSelectedCall}
        onNavigateToSession={handleJumpToSession}
        onNavigate={handleNavigateView}
        onToggleLive={() => setIsLive((prev) => !prev)}
        onToggleTheme={toggleTheme}
        onRefresh={handleManualRefresh}
        isLive={isLive}
        theme={theme}
      />

      {/* 6. Import Harness Transcript Modal */}
      <ImportTranscriptModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(res) => {
          setImportOpen(false);
          loadGlobalOverview();
          setRefreshTick((t) => t + 1);
          const targetSession = res.session_ids?.[0];
          if (targetSession) {
            setSelectedSessionId(targetSession);
            setCurrentView('sessions');
            setSessionSubTab('timeline');
            navigateTo({ view: 'sessions', sessionId: targetSession, subtab: 'timeline' });
          }
        }}
      />
    </main>
  );
}
