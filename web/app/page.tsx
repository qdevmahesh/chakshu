'use client';

import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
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
  normalizePrimaryView,
  MainView,
  SessionSubTab,
  SecuritySubTab,
  SourcesSubTab,
  SkillIntelSubTab,
  IntelSubTab,
} from '../lib/router';
import { Sidebar } from '../components/Sidebar';
import { TopBar } from '../components/TopBar';
import { OverviewDashboard } from '../components/OverviewDashboard';
import { SessionsExplorer } from '../components/SessionsExplorer';
import { SessionDetail } from '../components/SessionDetail';
import { CallsTable } from '../components/CallsTable';
import { SessionImportsView } from '../components/SessionImportsView';
import { AgentSourcesView } from '../components/AgentSourcesView';
import { SettingsView } from '../components/SettingsView';
import { SecurityApprovalsView } from '../components/SecurityApprovalsView';
import { KeyboardShortcutsModal } from '../components/KeyboardShortcutsModal';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { ToastProvider } from '../components/ui/Toast';
import { Terminal, Brain, Network, Award, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';

const ViewLoadingFallback = () => (
  <div style={{ padding: '8px 0' }}>
    <SkeletonCardGrid count={4} />
    <SkeletonTable rows={6} cols={5} />
  </div>
);

const GlobalMemoryView = dynamic(
  () => import('../components/GlobalMemoryView').then((m) => m.GlobalMemoryView),
  { ssr: false, loading: ViewLoadingFallback }
);
const IntelView = dynamic(
  () => import('../components/intel/IntelView').then((m) => m.IntelView),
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
  const [currentView, setCurrentView] = useState<MainView>('overview');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionSubTab, setSessionSubTab] = useState<SessionSubTab>('trace');
  const [securityTab, setSecurityTab] = useState<SecuritySubTab>('overview');
  const [sourcesTab, setSourcesTab] = useState<SourcesSubTab>('harnesses');
  const [skillTab, setSkillTab] = useState<SkillIntelSubTab>('overview');
  const [skillItemId, setSkillItemId] = useState<string | undefined>(undefined);
  const [intelTab, setIntelTab] = useState<IntelSubTab>('neurons');

  // Shell State
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);

  // Core Data State
  const [initialLoading, setInitialLoading] = useState<boolean>(true);
  const [guardrailsExpanded, setGuardrailsExpanded] = useState<boolean>(false);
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

  // Sessions Explorer quick-filter handoff from Overview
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
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [importOpen, setImportOpen] = useState<boolean>(false);

  // Refs to avoid stale closures
  const selectedSessionIdRef = useRef<string | null>(null);
  selectedSessionIdRef.current = selectedSessionId;
  const currentViewRef = useRef<MainView>(currentView);
  currentViewRef.current = currentView;
  const pendingGKeyRef = useRef<number>(0);

  // Hydrate theme & sidebar state
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedTheme = localStorage.getItem('chakshu-theme') as 'dark' | 'light' | null;
      if (savedTheme === 'dark' || savedTheme === 'light') {
        setTheme(savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
      } else {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const initial = prefersDark ? 'dark' : 'light';
        setTheme(initial);
        document.documentElement.setAttribute('data-theme', initial);
      }
      const savedCollapsed = localStorage.getItem('chakshu-sidebar-collapsed');
      if (savedCollapsed === 'true') setSidebarCollapsed(true);
    } catch {
      // ignore storage errors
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

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('chakshu-sidebar-collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Synchronize route from hash
  const syncFromHash = useCallback(() => {
    if (typeof window === 'undefined') return;
    const route = parseHash(window.location.hash);
    const norm = normalizePrimaryView(route.view);
    setCurrentView(norm);
    if (norm === 'sessions') {
      setSelectedSessionId(route.sessionId || null);
      if (route.subtab) setSessionSubTab(route.subtab);
    }
    if (norm === 'security' && route.securityTab) {
      setSecurityTab(route.securityTab);
    }
    if (norm === 'sources' && route.sourcesTab) {
      setSourcesTab(route.sourcesTab);
    }
    if (norm === 'skills') {
      setSkillTab(route.skillTab || 'overview');
      setSkillItemId(route.skillItemId);
    }
    if (norm === 'intel') {
      setIntelTab(route.intelTab || 'neurons');
    }
  }, []);

  useEffect(() => {
    syncFromHash();
    const handleHashChange = () => syncFromHash();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [syncFromHash]);

  // Navigation handlers
  const handleNavigateView = useCallback((view: MainView) => {
    const norm = normalizePrimaryView(view);
    setCurrentView(norm);
    if (norm === 'sessions') {
      setSelectedSessionId(null);
      navigateTo({ view: 'sessions' });
    } else if (norm === 'security') {
      const tab = view === 'approvals' ? 'approvals' : view === 'audit' ? 'threats' : securityTab;
      setSecurityTab(tab);
      navigateTo({ view: 'security', securityTab: tab });
    } else if (norm === 'sources') {
      const tab = view === 'plugins' ? 'plugins' : sourcesTab;
      setSourcesTab(tab);
      navigateTo({ view: 'sources', sourcesTab: tab });
    } else {
      navigateTo({ view: norm });
    }
  }, [securityTab, sourcesTab]);

  const handleSelectSession = useCallback((id: string) => {
    setSelectedSessionId(id);
    setCurrentView('sessions');
    setSessionSubTab('trace');
    navigateTo({ view: 'sessions', sessionId: id, subtab: 'trace' });
  }, []);

  const handleClearSession = useCallback(() => {
    setSelectedSessionId(null);
    setSessionDetail(null);
    setCurrentView('sessions');
    navigateTo({ view: 'sessions' });
  }, []);

  const handleSubTabChange = (subtab: SessionSubTab) => {
    setSessionSubTab(subtab);
    if (selectedSessionId) {
      navigateTo({ view: 'sessions', sessionId: selectedSessionId, subtab });
    }
  };

  // Global keyboard shortcuts (Cmd+K, ?, [, G-chords)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (e.target as HTMLElement | null)?.isContentEditable;
      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (e.key === '[') {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      const now = Date.now();
      const lower = e.key.toLowerCase();
      if (lower === 'g') {
        pendingGKeyRef.current = now;
        return;
      }
      if (now - pendingGKeyRef.current < 900) {
        pendingGKeyRef.current = 0;
        const map: Record<string, MainView> = {
          o: 'overview',
          s: 'sessions',
          t: 'calls',
          a: 'security',
          m: 'memory',
          e: 'skills',
          i: 'imports',
          c: 'sources',
          n: 'intel',
          ',': 'settings',
        };
        if (map[lower]) {
          e.preventDefault();
          handleNavigateView(map[lower]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNavigateView]);

  // Data fetching functions
  const loadGlobalOverview = async () => {
    try {
      const [fetchedMeta, fetchedStats, fetchedSessions, fetchedAudit] = await Promise.all([
        fetchMeta().catch(() => null),
        fetchStats().catch(() => null),
        fetchSessions().catch(() => []),
        fetchAudit().catch(() => []),
      ]);

      if (fetchedMeta) setMeta(fetchedMeta);
      if (fetchedStats) setGlobalStats(fetchedStats);
      if (fetchedSessions) setSessions(fetchedSessions);
      if (fetchedAudit) setAuditCalls(fetchedAudit);

      setConnectionError(false);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Failed to load global overview:', err);
      setConnectionError(true);
    } finally {
      setInitialLoading(false);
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

  const refreshAll = useCallback(() => {
    loadGlobalOverview();
    if (selectedSessionIdRef.current) {
      loadSessionDetail(selectedSessionIdRef.current);
    }
    if (currentViewRef.current === 'calls') {
      loadCallsList();
    } else if (currentViewRef.current === 'security') {
      setRefreshTick((t) => t + 1);
    }
  }, [loadCallsList]);

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setJustRefreshed(false);
    const startTime = Date.now();
    try {
      await triggerRefresh();
      const promises: Promise<unknown>[] = [loadGlobalOverview()];
      if (selectedSessionIdRef.current) {
        promises.push(loadSessionDetail(selectedSessionIdRef.current));
      }
      if (currentViewRef.current === 'calls') {
        promises.push(loadCallsList());
      }
      await Promise.all(promises);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      console.error('Manual refresh error:', err);
    } finally {
      const elapsed = Date.now() - startTime;
      if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
      setIsRefreshing(false);
      setJustRefreshed(true);
      setTimeout(() => setJustRefreshed(false), 1200);
    }
  };

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (selectedSessionId) {
      loadSessionDetail(selectedSessionId);
    }
  }, [selectedSessionId]);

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
    loadCallsList,
  ]);

  // SSE live stream + fallback polling
  useEffect(() => {
    if (!isLive) return;
    let timer: NodeJS.Timeout | null = null;
    let es: EventSource | null = null;

    const tick = () => {
      if (document.visibilityState === 'visible') refreshAll();
    };

    if (typeof EventSource !== 'undefined') {
      es = new EventSource('/api/stream');
      es.addEventListener('update', () => {
        if (document.visibilityState === 'visible') refreshAll();
      });
    }

    timer = setInterval(tick, 5000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshAll();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (es) es.close();
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isLive, refreshAll]);

  const activeSessionCount = useMemo(
    () => sessions.filter((s) => s.is_active || s.status === 'active' || s.pending_calls > 0).length,
    [sessions]
  );
  const securityAlertCount = (meta?.guardrail_alerts?.length || 0) + (globalStats?.CriticalRisks || 0);
  const selectedSessionSummary = sessions.find((s) => s.session_id === selectedSessionId) || sessionDetail?.summary || null;

  return (
    <ToastProvider>
      <div className="app-shell">
        <Sidebar
          currentView={currentView}
          onNavigate={handleNavigateView}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          meta={meta}
          connectionError={connectionError}
          isLive={isLive}
          securityAlertCount={securityAlertCount}
          pendingApprovalCount={0}
          activeSessionCount={activeSessionCount}
        />

        <div className="app-content-col">
          <TopBar
            currentView={currentView}
            selectedSessionId={selectedSessionId}
            selectedSessionShortId={selectedSessionSummary?.short_session_id}
            onNavigate={handleNavigateView}
            onClearSession={handleClearSession}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenImport={() => setImportOpen(true)}
            isLive={isLive}
            onToggleLive={() => setIsLive((prev) => !prev)}
            onRefresh={handleManualRefresh}
            isRefreshing={isRefreshing}
            justRefreshed={justRefreshed}
            theme={theme}
            onToggleTheme={toggleTheme}
            connectionError={connectionError}
            lastUpdated={lastUpdated}
          />

          {/* Runaway Loop & Token Burn Guardrail Banner (Compact & Collapsible) */}
          {meta?.guardrail_alerts && meta.guardrail_alerts.length > 0 && (
            <div className="guardrail-banner" role="alert">
              <div className="guardrail-summary-bar">
                <div className="guardrail-summary-left">
                  <AlertTriangle size={15} className="text-danger shrink-0" aria-hidden="true" />
                  <span>
                    <strong>
                      {meta.guardrail_alerts.length} Guardrail{' '}
                      {meta.guardrail_alerts.length === 1 ? 'Alert' : 'Alerts'}
                    </strong>
                    {' — '}
                    {meta.guardrail_alerts[0].summary}
                    {meta.guardrail_alerts.length > 1 && (
                      <span className="text-muted"> (+{meta.guardrail_alerts.length - 1} more)</span>
                    )}
                  </span>
                </div>
                <div className="guardrail-summary-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '3px 8px', fontSize: 12 }}
                    onClick={() => setGuardrailsExpanded((v) => !v)}
                    aria-expanded={guardrailsExpanded}
                  >
                    {guardrailsExpanded ? (
                      <>
                        <ChevronUp size={13} aria-hidden="true" /> Hide
                      </>
                    ) : (
                      <>
                        <ChevronDown size={13} aria-hidden="true" /> Details ({meta.guardrail_alerts.length})
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '3px 8px', fontSize: 12 }}
                    onClick={() => {
                      setSecurityTab('overview');
                      setCurrentView('security');
                      navigateTo({ view: 'security', securityTab: 'overview' });
                    }}
                  >
                    Review in Security
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '3px 8px', fontSize: 12 }}
                    onClick={async () => {
                      await Promise.all(
                        (meta.guardrail_alerts || []).map((a) =>
                          resolveIncident(a.id, 'dismissed by user').catch(() => {})
                        )
                      );
                      setGuardrailsExpanded(false);
                      setRefreshTick((t) => t + 1);
                      loadGlobalOverview();
                    }}
                  >
                    Dismiss All
                  </button>
                </div>
              </div>

              {guardrailsExpanded && (
                <div className="guardrail-list">
                  {meta.guardrail_alerts.map((alert) => (
                    <div key={alert.id} className="guardrail-banner-row">
                      <div>
                        <strong>[{alert.severity}]</strong> {alert.summary}{' '}
                        <span className="text-muted">({alert.agent || 'agent'} · {alert.session_id.slice(0, 8)})</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {alert.session_id && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '3px 8px', fontSize: 12 }}
                            onClick={() => handleSelectSession(alert.session_id)}
                          >
                            Inspect Session
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '3px 8px', fontSize: 12 }}
                          onClick={() => {
                            setSecurityTab('threats');
                            setCurrentView('security');
                            navigateTo({ view: 'security', securityTab: 'threats' });
                          }}
                        >
                          Processes / Kill
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '3px 8px', fontSize: 12 }}
                          onClick={async () => {
                            await resolveIncident(alert.id, 'dismissed by user');
                            setRefreshTick((t) => t + 1);
                            loadGlobalOverview();
                          }}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <main id="main-content" tabIndex={-1} className="app-workspace-main">
            {currentView === 'overview' && (
              <OverviewDashboard
                stats={globalStats}
                sessions={sessions}
                auditCalls={auditCalls}
                loading={initialLoading}
                refreshTick={refreshTick}
                onSelectSession={handleSelectSession}
                onNavigate={handleNavigateView}
                onNavigateSessionsWithFilter={(status) => {
                  setSessionStatusFilter(status);
                  setSelectedSessionId(null);
                  setCurrentView('sessions');
                  navigateTo({ view: 'sessions' });
                }}
                onNavigateSecurityTab={(tab) => {
                  setSecurityTab(tab);
                  setCurrentView('security');
                  navigateTo({ view: 'security', securityTab: tab });
                }}
              />
            )}

            {currentView === 'sessions' && !selectedSessionId && (
              <SessionsExplorer
                sessions={sessions}
                loading={initialLoading}
                initialStatusFilter={sessionStatusFilter}
                onSelectSession={handleSelectSession}
                onNavigateImport={() => handleNavigateView('imports')}
              />
            )}

            {currentView === 'sessions' && selectedSessionId && (
              <SessionDetail
                detail={sessionDetail}
                currentSubTab={sessionSubTab}
                onSubTabChange={handleSubTabChange}
                refreshTick={refreshTick}
                onNavigateToSession={handleSelectSession}
                onBackToSessions={handleClearSession}
              />
            )}

            {currentView === 'calls' && (
              <>
                <PageHeader
                  section="Workspace"
                  title="Traces & Tool Calls"
                  description="Search, filter, and inspect every tool invocation, payload, error, and assistant message across all sessions."
                  icon={<Terminal size={16} />}
                  onNavigateHome={() => handleNavigateView('overview')}
                />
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
                  onNavigateToSession={handleSelectSession}
                  stats={globalStats}
                />
              </>
            )}

            {currentView === 'security' && (
              <SecurityApprovalsView
                subTab={securityTab}
                onSubTabChange={(tab) => {
                  setSecurityTab(tab);
                  navigateTo({ view: 'security', securityTab: tab });
                }}
                auditCalls={auditCalls}
                stats={globalStats}
                sessions={sessions}
                refreshTick={refreshTick}
                onSelectCall={setSelectedCall}
                onNavigateToSession={handleSelectSession}
                onRefresh={() => {
                  loadGlobalOverview();
                  setRefreshTick((t) => t + 1);
                }}
              />
            )}

            {currentView === 'memory' && (
              <>
                <PageHeader
                  section="Workspace"
                  title="Memory Analytics"
                  description="Explore persistent memory banks, context saturation, decision & constraint ledger, and memory relationships."
                  icon={<Brain size={16} />}
                  onNavigateHome={() => handleNavigateView('overview')}
                />
                <GlobalMemoryView refreshTick={refreshTick} />
              </>
            )}

            {currentView === 'skills' && (
              <>
                <PageHeader
                  section="Workspace"
                  title="Skill Intelligence"
                  description="Monitor agent skill performance, inspect explainable evaluations, run repeatable benchmarks, and refine skill instructions."
                  icon={<Award size={16} />}
                  onNavigateHome={() => handleNavigateView('overview')}
                />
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
              </>
            )}

            {currentView === 'imports' && (
              <SessionImportsView
                existingSessions={sessions}
                onImported={() => {
                  loadGlobalOverview();
                  setRefreshTick((t) => t + 1);
                }}
                onOpenSession={handleSelectSession}
              />
            )}

            {currentView === 'sources' && (
              <AgentSourcesView
                subTab={sourcesTab}
                onSubTabChange={(tab) => {
                  setSourcesTab(tab);
                  navigateTo({ view: 'sources', sourcesTab: tab });
                }}
                stats={globalStats}
                sessions={sessions}
                refreshTick={refreshTick}
                onNavigateSessions={() => handleNavigateView('sessions')}
                onNavigateImport={() => handleNavigateView('imports')}
                onNavigateAudit={() => {
                  setSecurityTab('threats');
                  setCurrentView('security');
                  navigateTo({ view: 'security', securityTab: 'threats' });
                }}
                onNavigateIntel={() => handleNavigateView('intel')}
              />
            )}

            {currentView === 'intel' && (
              <>
                <PageHeader
                  section="Configuration"
                  title="Context & Code Graph"
                  description="Explore unified code dependencies, workspace knowledge gaps, agent activity, and file impact analysis."
                  icon={<Network size={16} />}
                  onNavigateHome={() => handleNavigateView('overview')}
                />
                <IntelView
                  subTab={intelTab}
                  refreshTick={refreshTick}
                  onSubTabChange={(tab) => {
                    setIntelTab(tab);
                    navigateTo({ view: 'intel', intelTab: tab });
                  }}
                />
              </>
            )}

            {currentView === 'settings' && (
              <SettingsView
                theme={theme}
                onToggleTheme={toggleTheme}
                isLive={isLive}
                onToggleLive={() => setIsLive((prev) => !prev)}
                onRefresh={handleManualRefresh}
                isRefreshing={isRefreshing}
                meta={meta}
                connectionError={connectionError}
                onOpenShortcuts={() => setShortcutsOpen(true)}
              />
            )}
          </main>
        </div>
      </div>

      {/* Global Modals */}
      <CallModal
        call={selectedCall}
        onClose={() => setSelectedCall(null)}
        onNavigateToSession={handleSelectSession}
      />

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectCall={setSelectedCall}
        onNavigateToSession={handleSelectSession}
        onNavigate={handleNavigateView}
        onToggleLive={() => setIsLive((prev) => !prev)}
        onToggleTheme={toggleTheme}
        onRefresh={handleManualRefresh}
        isLive={isLive}
        theme={theme}
      />

      <ImportTranscriptModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(res) => {
          setImportOpen(false);
          loadGlobalOverview();
          setRefreshTick((t) => t + 1);
          const targetSession = res.session_ids?.[0];
          if (targetSession) {
            handleSelectSession(targetSession);
          }
        }}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </ToastProvider>
  );
}
