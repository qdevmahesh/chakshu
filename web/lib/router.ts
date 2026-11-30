'use client';

export type MainView = 'sessions' | 'calls' | 'audit' | 'plugins';
export type SessionSubTab = 'trace' | 'metrics' | 'files' | 'security';

export interface RouteState {
  view: MainView;
  sessionId?: string;
  subtab?: SessionSubTab;
}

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
    if (subtabRaw === 'metrics' || subtabRaw === 'files' || subtabRaw === 'security' || subtabRaw === 'trace') {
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
