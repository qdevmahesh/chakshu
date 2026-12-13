'use client';

export type MainView = 'sessions' | 'calls' | 'memory' | 'intel' | 'skills' | 'approvals' | 'audit' | 'plugins';
export type IntelSubTab = 'neurons' | 'code' | 'knowledge' | 'activity' | 'impact' | 'history';
export type SessionSubTab = 'timeline' | 'trace' | 'metrics' | 'files' | 'security' | 'memory' | 'approvals' | 'graph';
export type SkillIntelSubTab =
  | 'overview'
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
  skillTab?: SkillIntelSubTab;
  skillItemId?: string;
  intelTab?: IntelSubTab;
}

const validIntelTabs: IntelSubTab[] = ['neurons', 'code', 'knowledge', 'activity', 'impact', 'history'];

const validSkillTabs: SkillIntelSubTab[] = [
  'overview',
  'catalog',
  'studio',
  'executions',
  'comparisons',
  'profiles',
  'reports',
];

export function parseHash(hashStr: string): RouteState {
  const clean = hashStr.replace(/^#\/?/, '');
  const parts = clean.split('/').filter(Boolean);

  if (parts.length === 0) {
    return { view: 'sessions', subtab: 'trace' };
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
  if (primary === 'approvals') {
    return { view: 'approvals' };
  }
  if (primary === 'audit') {
    return { view: 'audit' };
  }
  if (primary === 'plugins') {
    return { view: 'plugins' };
  }
  if (primary === 'sessions') {
    const sessionId = parts[1];
    const subtabRaw = parts[2];
    let subtab: SessionSubTab = 'trace';
    if (
      subtabRaw === 'timeline' ||
      subtabRaw === 'metrics' ||
      subtabRaw === 'files' ||
      subtabRaw === 'security' ||
      subtabRaw === 'trace' ||
      subtabRaw === 'memory' ||
      subtabRaw === 'approvals' ||
      subtabRaw === 'graph'
    ) {
      subtab = subtabRaw;
    }
    return { view: 'sessions', sessionId, subtab };
  }

  return { view: 'sessions', subtab: 'trace' };
}

export function formatHash(state: RouteState): string {
  if (state.view === 'calls') {
    return '#/calls';
  }
  if (state.view === 'memory') {
    return '#/memory';
  }
  if (state.view === 'intel') {
    return `#/intel/${state.intelTab || 'neurons'}`;
  }
  if (state.view === 'skills') {
    const tab = state.skillTab || 'overview';
    if (state.skillItemId) {
      return `#/skills/${tab}/${encodeURIComponent(state.skillItemId)}`;
    }
    return `#/skills/${tab}`;
  }
  if (state.view === 'approvals') {
    return '#/approvals';
  }
  if (state.view === 'audit') {
    return '#/audit';
  }
  if (state.view === 'plugins') {
    return '#/plugins';
  }
  if (state.view === 'sessions') {
    if (state.sessionId) {
      const sub = state.subtab || 'trace';
      return `#/sessions/${encodeURIComponent(state.sessionId)}/${sub}`;
    }
    return '#/sessions';
  }
  return '#/';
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
