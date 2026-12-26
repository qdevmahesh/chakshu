'use client';

export type MainView =
  | 'overview'
  | 'sessions'
  | 'calls'
  | 'security'
  | 'memory'
  | 'intel'
  | 'skills'
  | 'imports'
  | 'sources'
  | 'settings'
  // Legacy aliases kept for deep-link compatibility
  | 'approvals'
  | 'audit'
  | 'plugins';

export type SecuritySubTab =
  | 'overview'
  | 'approvals'
  | 'threats'
  | 'secrets'
  | 'incidents'
  | 'mcp'
  | 'skills'
  | 'processes'
  | 'network';

export type SourcesSubTab = 'harnesses' | 'plugins' | 'intel';
export type IntelSubTab = 'neurons' | 'code' | 'knowledge' | 'activity' | 'impact' | 'history';
export type SessionSubTab = 'trace' | 'timeline' | 'metrics' | 'files' | 'security' | 'memory' | 'approvals' | 'graph';
export type SkillIntelSubTab =
  | 'overview'
  | 'skills'
  | 'evaluations'
  | 'benchmarks'
  | 'feedback'
  | 'recommendations'
  | 'settings'
  // Legacy aliases kept for backward-compatible deep links
  | 'catalog'
  | 'studio'
  | 'executions'
  | 'comparisons'
  | 'profiles'
  | 'reports';

export interface RouteState {
  view: MainView;
  sessionId?: string;
  subtab?: SessionSubTab;
  securityTab?: SecuritySubTab;
  sourcesTab?: SourcesSubTab;
  skillTab?: SkillIntelSubTab;
  skillItemId?: string;
  intelTab?: IntelSubTab;
}

const validIntelTabs: IntelSubTab[] = ['neurons', 'code', 'knowledge', 'activity', 'impact', 'history'];

const validSecurityTabs: SecuritySubTab[] = [
  'overview',
  'approvals',
  'threats',
  'secrets',
  'incidents',
  'mcp',
  'skills',
  'processes',
  'network',
];

const validSourcesTabs: SourcesSubTab[] = ['harnesses', 'plugins', 'intel'];

const validSkillTabs: SkillIntelSubTab[] = [
  'overview',
  'skills',
  'evaluations',
  'benchmarks',
  'feedback',
  'recommendations',
  'settings',
  'catalog',
  'studio',
  'executions',
  'comparisons',
  'profiles',
  'reports',
];

export function normalizeSkillTab(tab?: SkillIntelSubTab): 'overview' | 'skills' | 'evaluations' | 'benchmarks' | 'feedback' | 'recommendations' | 'settings' {
  switch (tab) {
    case 'catalog':
    case 'skills':
      return 'skills';
    case 'executions':
    case 'reports':
    case 'evaluations':
      return 'evaluations';
    case 'studio':
    case 'comparisons':
    case 'benchmarks':
      return 'benchmarks';
    case 'feedback':
      return 'feedback';
    case 'recommendations':
      return 'recommendations';
    case 'profiles':
    case 'settings':
      return 'settings';
    case 'overview':
    default:
      return 'overview';
  }
}

const validSessionSubtabs: SessionSubTab[] = [
  'trace',
  'timeline',
  'metrics',
  'files',
  'security',
  'memory',
  'approvals',
  'graph',
];

export function normalizePrimaryView(view: MainView): MainView {
  if (view === 'approvals' || view === 'audit') return 'security';
  if (view === 'plugins') return 'sources';
  return view;
}

export function parseHash(hashStr: string): RouteState {
  const clean = hashStr.replace(/^#\/?/, '');
  const parts = clean.split('/').filter(Boolean);

  if (parts.length === 0 || parts[0] === 'overview') {
    return { view: 'overview' };
  }

  const primary = parts[0];
  if (primary === 'calls') {
    return { view: 'calls' };
  }
  if (primary === 'memory') {
    return { view: 'memory' };
  }
  if (primary === 'intel') {
    const rawTab = (parts[1] || 'neurons') as IntelSubTab;
    const intelTab = validIntelTabs.includes(rawTab) ? rawTab : 'neurons';
    return { view: 'intel', intelTab };
  }
  if (primary === 'skills') {
    const rawTab = (parts[1] || 'overview') as SkillIntelSubTab;
    const skillTab = validSkillTabs.includes(rawTab) ? rawTab : 'overview';
    const skillItemId = parts[2] ? decodeURIComponent(parts[2]) : undefined;
    return { view: 'skills', skillTab, skillItemId };
  }
  if (primary === 'security') {
    const rawTab = (parts[1] || 'overview') as SecuritySubTab;
    const securityTab = validSecurityTabs.includes(rawTab) ? rawTab : 'overview';
    return { view: 'security', securityTab };
  }
  if (primary === 'approvals') {
    return { view: 'security', securityTab: 'approvals' };
  }
  if (primary === 'audit') {
    return { view: 'security', securityTab: 'threats' };
  }
  if (primary === 'imports') {
    return { view: 'imports' };
  }
  if (primary === 'sources') {
    const rawTab = (parts[1] || 'harnesses') as SourcesSubTab;
    const sourcesTab = validSourcesTabs.includes(rawTab) ? rawTab : 'harnesses';
    return { view: 'sources', sourcesTab };
  }
  if (primary === 'plugins') {
    return { view: 'sources', sourcesTab: 'plugins' };
  }
  if (primary === 'settings') {
    return { view: 'settings' };
  }
  if (primary === 'sessions') {
    const sessionId = parts[1] ? decodeURIComponent(parts[1]) : undefined;
    const subtabRaw = parts[2] as SessionSubTab | undefined;
    const subtab: SessionSubTab =
      subtabRaw && validSessionSubtabs.includes(subtabRaw) ? subtabRaw : 'trace';
    return { view: 'sessions', sessionId, subtab };
  }

  return { view: 'overview' };
}

export function formatHash(state: RouteState): string {
  const view = normalizePrimaryView(state.view);
  if (view === 'overview') return '#/overview';
  if (view === 'calls') return '#/calls';
  if (view === 'memory') return '#/memory';
  if (view === 'imports') return '#/imports';
  if (view === 'settings') return '#/settings';
  if (view === 'intel') {
    return `#/intel/${state.intelTab || 'neurons'}`;
  }
  if (view === 'security') {
    const tab = state.securityTab || (state.view === 'approvals' ? 'approvals' : state.view === 'audit' ? 'threats' : 'overview');
    return `#/security/${tab}`;
  }
  if (view === 'sources') {
    const tab = state.sourcesTab || (state.view === 'plugins' ? 'plugins' : 'harnesses');
    return `#/sources/${tab}`;
  }
  if (view === 'skills') {
    const tab = state.skillTab || 'overview';
    if (state.skillItemId) {
      return `#/skills/${tab}/${encodeURIComponent(state.skillItemId)}`;
    }
    return `#/skills/${tab}`;
  }
  if (view === 'sessions') {
    if (state.sessionId) {
      const sub = state.subtab || 'trace';
      return `#/sessions/${encodeURIComponent(state.sessionId)}/${sub}`;
    }
    return '#/sessions';
  }
  return '#/overview';
}

export function navigateTo(state: RouteState, replace = false): void {
  if (typeof window === 'undefined') return;
  const hash = formatHash(state);
  if (replace) {
    const url = new URL(window.location.href);
    url.hash = hash;
    window.history.replaceState(null, '', url.toString());
  } else {
    window.location.hash = hash;
  }
}
