import {
  Summary,
  UICall,
  SessionSummary,
  SessionDetail,
  UIMeta,
  CallsFilterParams,
  CallsResult,
  MCPServerRecord,
  SkillRecord,
  Incident,
  AgentProcess,
  PluginRecord,
} from './types';

export async function fetchCalls(params?: CallsFilterParams): Promise<CallsResult> {
  const query = new URLSearchParams();
  if (params?.limit !== undefined) query.set('limit', String(params.limit));
  if (params?.offset !== undefined) query.set('offset', String(params.offset));
  if (params?.session) query.set('session', params.session);
  if (params?.agent) query.set('agent', params.agent);
  if (params?.model) query.set('model', params.model);
  if (params?.status) query.set('status', params.status);
  if (params?.kind) query.set('kind', params.kind);
  if (params?.messages !== undefined) query.set('messages', params.messages ? '1' : '0');
  if (params?.q) query.set('q', params.q);
  if (params?.order) query.set('order', params.order);

  const res = await fetch(`/api/calls?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch calls: ${res.statusText}`);
  }
  const calls: UICall[] = await res.json();
  const total = parseInt(res.headers.get('X-Total-Count') || String(calls.length), 10);
  const hasMore = res.headers.get('X-Has-More') === 'true';

  return { calls, total, hasMore };
}

export async function fetchStats(params?: { session?: string; agent?: string }): Promise<Summary> {
  const query = new URLSearchParams();
  if (params?.session) query.set('session', params.session);
  if (params?.agent) query.set('agent', params.agent);
  const qs = query.toString();
  const res = await fetch(`/api/stats${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch stats: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchAudit(): Promise<UICall[]> {
  const res = await fetch('/api/audit');
  if (!res.ok) {
    throw new Error(`Failed to fetch audit: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSessions(): Promise<SessionSummary[]> {
  const res = await fetch('/api/sessions');
  if (!res.ok) {
    throw new Error(`Failed to fetch sessions: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSessionDetail(id: string): Promise<SessionDetail> {
  const res = await fetch(`/api/session?id=${encodeURIComponent(id)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch session detail: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchMeta(): Promise<UIMeta> {
  const res = await fetch('/api/meta');
  if (!res.ok) {
    throw new Error(`Failed to fetch meta: ${res.statusText}`);
  }
  return res.json();
}

export async function triggerRefresh(): Promise<void> {
  try {
    await fetch('/api/refresh', { method: 'POST' });
  } catch {
    // Non-blocking fallback
  }
}

export async function fetchMCPServers(scan?: boolean): Promise<MCPServerRecord[]> {
  const res = await fetch(`/api/mcp${scan ? '?scan=true' : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch MCP servers: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSkills(scan?: boolean): Promise<SkillRecord[]> {
  const res = await fetch(`/api/skills${scan ? '?scan=true' : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch skills: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchIncidents(): Promise<Incident[]> {
  const res = await fetch('/api/incidents');
  if (!res.ok) {
    throw new Error(`Failed to fetch incidents: ${res.statusText}`);
  }
  return res.json();
}

export async function resolveIncident(incidentId: string, resolution: string): Promise<void> {
  const res = await fetch('/api/incidents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ incident_id: incidentId, resolution }),
  });
  if (!res.ok) {
    throw new Error(`Failed to resolve incident: ${res.statusText}`);
  }
}

export async function enforceKillSwitch(pid: number, action: string = 'TERMINATE'): Promise<{ success: boolean; message: string }> {
  const res = await fetch('/api/kill', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pid, action }),
  });
  if (!res.ok) {
    throw new Error(`Failed to execute kill switch: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchAgentProcesses(): Promise<AgentProcess[]> {
  const res = await fetch('/api/processes');
  if (!res.ok) {
    throw new Error(`Failed to fetch processes: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchPlugins(params?: { scan?: boolean; agent?: string; status?: string }): Promise<PluginRecord[]> {
  const query = new URLSearchParams();
  if (params?.scan) query.set('scan', 'true');
  if (params?.agent) query.set('agent', params.agent);
  if (params?.status) query.set('status', params.status);
  const qs = query.toString();
  const res = await fetch(`/api/plugins${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch plugins: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchPluginDetail(id: string): Promise<PluginRecord | null> {
  const res = await fetch(`/api/plugins/detail?id=${encodeURIComponent(id)}`);
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`Failed to fetch plugin detail: ${res.statusText}`);
  }
  return res.json();
}
