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
  GlobalMemoryOverview,
  SessionMemoryDetail,
  ApprovalFilterParams,
  ApprovalListResponse,
  SessionApprovalsResponse,
  ApprovalDetailResponse,
  GlobalApprovalAnalytics,
  SkillIntelOverview,
  SkillDetailResponse,
  SkillVersion,
  BenchmarkSuite,
  BenchmarkScenario,
  ExecutionAssociation,
  CandidateInvocation,
  EvaluationProfile,
  EvaluationRule,
  EvaluationRun,
  ComparisonReport,
  JudgeConfigResponse,
  EvaluationSuiteRun,
  SearchResponse,
  SecurityEventsResponse,
  SessionMemoryRecord,
  MemoryGraphResponse,
  FileSnapshotRecord,
  SnapshotDiff,
  ImportResult,
} from './types';

const TOKEN_STORAGE_KEY = 'chakshu_ui_token';
let pendingTokenPrompt: Promise<string | null> | null = null;

function getStoredToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function setStoredToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
}

async function promptForToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (!pendingTokenPrompt) {
    pendingTokenPrompt = Promise.resolve().then(() => {
      const entered = window.prompt(
        'Chakshu API requires a bearer token (check server startup output or CHAKSHU_UI_TOKEN):'
      );
      const trimmed = entered ? entered.trim() : '';
      if (trimmed) {
        setStoredToken(trimmed);
        return trimmed;
      }
      return null;
    }).finally(() => {
      pendingTokenPrompt = null;
    });
  }
  return pendingTokenPrompt;
}

async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const buildHeaders = (token: string): Headers => {
    const headers = new Headers(init?.headers);
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  let res = await fetch(input, { ...init, headers: buildHeaders(getStoredToken()) });
  if (res.status === 401 && typeof window !== 'undefined') {
    setStoredToken('');
    const nextToken = await promptForToken();
    if (nextToken) {
      res = await fetch(input, { ...init, headers: buildHeaders(nextToken) });
    }
  }
  return res;
}

export async function searchCalls(params: {
  q: string;
  agent?: string;
  session?: string;
  kind?: string;
  limit?: number;
  offset?: number;
}): Promise<SearchResponse> {
  const query = new URLSearchParams();
  query.set('q', params.q);
  if (params.agent) query.set('agent', params.agent);
  if (params.session) query.set('session', params.session);
  if (params.kind) query.set('kind', params.kind);
  if (params.limit !== undefined) query.set('limit', String(params.limit));
  if (params.offset !== undefined) query.set('offset', String(params.offset));

  const res = await apiFetch(`/api/search?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`Search failed: ${res.statusText}`);
  }
  return res.json();
}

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

  const res = await apiFetch(`/api/calls?${query.toString()}`);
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
  const res = await apiFetch(`/api/stats${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch stats: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchAudit(): Promise<UICall[]> {
  const res = await apiFetch('/api/audit');
  if (!res.ok) {
    throw new Error(`Failed to fetch audit: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSessions(): Promise<SessionSummary[]> {
  const res = await apiFetch('/api/sessions');
  if (!res.ok) {
    throw new Error(`Failed to fetch sessions: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSessionDetail(id: string): Promise<SessionDetail> {
  const res = await apiFetch(`/api/session?id=${encodeURIComponent(id)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch session detail: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchMeta(): Promise<UIMeta> {
  const res = await apiFetch('/api/meta');
  if (!res.ok) {
    throw new Error(`Failed to fetch meta: ${res.statusText}`);
  }
  return res.json();
}

export async function triggerRefresh(): Promise<void> {
  try {
    await apiFetch('/api/refresh', { method: 'POST' });
  } catch {
    // Non-blocking fallback
  }
}

export async function fetchMCPServers(scan?: boolean): Promise<MCPServerRecord[]> {
  const res = await apiFetch(`/api/mcp${scan ? '?scan=true' : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch MCP servers: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSkills(scan?: boolean): Promise<SkillRecord[]> {
  const res = await apiFetch(`/api/skills${scan ? '?scan=true' : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch skills: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchIncidents(): Promise<Incident[]> {
  const res = await apiFetch('/api/incidents');
  if (!res.ok) {
    throw new Error(`Failed to fetch incidents: ${res.statusText}`);
  }
  return res.json();
}

export async function resolveIncident(incidentId: string, resolution: string): Promise<void> {
  const res = await apiFetch('/api/incidents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ incident_id: incidentId, resolution }),
  });
  if (!res.ok) {
    throw new Error(`Failed to resolve incident: ${res.statusText}`);
  }
}

export async function enforceKillSwitch(pid: number, action: string = 'TERMINATE'): Promise<{ success: boolean; message: string }> {
  const res = await apiFetch('/api/kill', {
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
  const res = await apiFetch('/api/processes');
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
  const res = await apiFetch(`/api/plugins${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch plugins: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchPluginDetail(id: string): Promise<PluginRecord | null> {
  const res = await apiFetch(`/api/plugins/detail?id=${encodeURIComponent(id)}`);
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`Failed to fetch plugin detail: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchMemoryOverview(): Promise<GlobalMemoryOverview> {
  const res = await apiFetch('/api/memory');
  if (!res.ok) {
    throw new Error(`Failed to fetch memory overview: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSessionMemory(sessionId: string): Promise<SessionMemoryDetail> {
  const res = await apiFetch(`/api/memory?session=${encodeURIComponent(sessionId)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch session memory: ${res.statusText}`);
  }
  return res.json();
}

function buildApprovalQuery(params?: ApprovalFilterParams): string {
  const query = new URLSearchParams();
  if (!params) return '';
  if (params.session) query.set('session', params.session);
  if (params.agent) query.set('agent', params.agent);
  if (params.category) query.set('category', params.category);
  if (params.decision) query.set('decision', params.decision);
  if (params.status) query.set('status', params.status);
  if (params.risk) query.set('risk', params.risk);
  if (params.tool) query.set('tool', params.tool);
  if (params.project) query.set('project', params.project);
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  if (params.q) query.set('q', params.q);
  if (params.sort) query.set('sort', params.sort);
  if (params.order) query.set('order', params.order);
  if (params.limit !== undefined) query.set('limit', String(params.limit));
  if (params.offset !== undefined) query.set('offset', String(params.offset));
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchApprovals(params?: ApprovalFilterParams): Promise<ApprovalListResponse> {
  const res = await apiFetch(`/api/approvals${buildApprovalQuery(params)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch approvals: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSessionApprovals(
  sessionId: string,
  params?: ApprovalFilterParams
): Promise<SessionApprovalsResponse> {
  const res = await apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}/approvals${buildApprovalQuery(params)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch session approvals: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchApprovalDetail(approvalId: string): Promise<ApprovalDetailResponse> {
  const res = await apiFetch(`/api/approvals/${encodeURIComponent(approvalId)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch approval detail: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchApprovalAnalytics(params?: ApprovalFilterParams): Promise<GlobalApprovalAnalytics> {
  const res = await apiFetch(`/api/analytics/approvals${buildApprovalQuery(params)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch approval analytics: ${res.statusText}`);
  }
  return res.json();
}

// --- Skill Intelligence & Benchmarking APIs ---

export async function fetchSkillIntelOverview(scan = false): Promise<SkillIntelOverview> {
  const res = await apiFetch(`/api/skill-intel/overview${scan ? '?scan=true' : ''}`);
  if (!res.ok) throw new Error(`Failed to load Skill Intelligence overview: ${res.statusText}`);
  return res.json();
}

export async function fetchSkillDetail(skillId: string): Promise<SkillDetailResponse> {
  const res = await apiFetch(`/api/skills/${encodeURIComponent(skillId)}`);
  if (!res.ok) throw new Error(`Failed to load skill detail: ${res.statusText}`);
  return res.json();
}

export async function fetchSkillVersions(skillId: string): Promise<SkillVersion[]> {
  const res = await apiFetch(`/api/skills/${encodeURIComponent(skillId)}/versions`);
  if (!res.ok) throw new Error(`Failed to load skill versions: ${res.statusText}`);
  return res.json();
}

export async function fetchBenchmarkTemplates(): Promise<BenchmarkSuite[]> {
  const res = await apiFetch('/api/benchmarks/templates');
  if (!res.ok) throw new Error(`Failed to load benchmark templates: ${res.statusText}`);
  return res.json();
}

export async function fetchBenchmarkSuites(): Promise<BenchmarkSuite[]> {
  const res = await apiFetch('/api/benchmarks/suites');
  if (!res.ok) throw new Error(`Failed to load benchmark suites: ${res.statusText}`);
  return res.json();
}

export async function createBenchmarkSuite(payload: Partial<BenchmarkSuite>): Promise<BenchmarkSuite> {
  const res = await apiFetch('/api/benchmarks/suites', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function deleteBenchmarkSuite(suiteId: string): Promise<void> {
  const res = await apiFetch(`/api/benchmarks/suites/${encodeURIComponent(suiteId)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Failed to delete suite: ${res.statusText}`);
}

export async function importBenchmarkSuite(content: string, format: 'json' | 'yaml'): Promise<BenchmarkSuite> {
  const res = await apiFetch('/api/benchmarks/suites/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ format, content }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function exportBenchmarkSuite(suiteId: string, format: 'json' | 'yaml'): Promise<string> {
  const res = await apiFetch(`/api/benchmarks/suites/${encodeURIComponent(suiteId)}/export?format=${format}`);
  if (!res.ok) throw new Error(`Failed to export suite: ${res.statusText}`);
  return res.text();
}

export async function createBenchmarkScenario(suiteId: string, sc: Partial<BenchmarkScenario>): Promise<BenchmarkScenario> {
  const res = await apiFetch(`/api/benchmarks/suites/${encodeURIComponent(suiteId)}/scenarios`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sc),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function updateBenchmarkScenario(scenarioId: string, sc: Partial<BenchmarkScenario>): Promise<BenchmarkScenario> {
  const res = await apiFetch(`/api/benchmarks/scenarios/${encodeURIComponent(scenarioId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sc),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function deleteBenchmarkScenario(scenarioId: string): Promise<void> {
  const res = await apiFetch(`/api/benchmarks/scenarios/${encodeURIComponent(scenarioId)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Failed to delete scenario: ${res.statusText}`);
}

export async function fetchEvaluationExecutions(params?: {
  suite_id?: string;
  scenario_id?: string;
  skill_id?: string;
  include_candidates?: boolean;
}): Promise<{
  items: ExecutionAssociation[];
  total: number;
  candidate_invocations: CandidateInvocation[];
  available_sessions: SessionSummary[];
}> {
  const q = new URLSearchParams();
  if (params?.suite_id) q.set('suite_id', params.suite_id);
  if (params?.scenario_id) q.set('scenario_id', params.scenario_id);
  if (params?.skill_id) q.set('skill_id', params.skill_id);
  q.set('include_candidates', params?.include_candidates === false ? '0' : '1');
  const res = await apiFetch(`/api/evaluation/executions?${q.toString()}`);
  if (!res.ok) throw new Error(`Failed to fetch executions: ${res.statusText}`);
  const data = await res.json();
  if (Array.isArray(data)) {
    return { items: data, total: data.length, candidate_invocations: [], available_sessions: [] };
  }
  return data;
}

export async function fetchExecutionDetail(execId: string): Promise<{
  execution: ExecutionAssociation;
  window_calls: UICall[];
  runs: EvaluationRun[];
}> {
  const res = await apiFetch(`/api/evaluation/executions/${encodeURIComponent(execId)}`);
  if (!res.ok) throw new Error(`Failed to inspect execution: ${res.statusText}`);
  return res.json();
}

export async function attachExecution(payload: {
  session_id: string;
  suite_id?: string;
  scenario_id?: string;
  skill_id?: string;
  skill_name?: string;
  skill_version_id?: string;
  execution_type: 'skill' | 'baseline';
  trigger_call_id?: string;
  fixture_tag?: string;
  label?: string;
  notes?: string;
  evaluate_now?: boolean;
  profile_id?: string;
}): Promise<any> {
  const res = await apiFetch('/api/evaluation/executions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function autoEvaluateSkills(payload?: {
  skill_id?: string;
  limit?: number;
}): Promise<{ evaluated_count: number; runs: EvaluationRun[] }> {
  const res = await apiFetch('/api/evaluation/auto-evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || { limit: 5 }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function detachExecution(execId: string): Promise<void> {
  const res = await apiFetch(`/api/evaluation/executions/${encodeURIComponent(execId)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Failed to detach execution: ${res.statusText}`);
}

export async function fetchEvaluationProfiles(): Promise<EvaluationProfile[]> {
  const res = await apiFetch('/api/evaluation/profiles');
  if (!res.ok) throw new Error(`Failed to load profiles: ${res.statusText}`);
  return res.json();
}

export async function createEvaluationProfile(payload: Partial<EvaluationProfile>): Promise<EvaluationProfile> {
  const res = await apiFetch('/api/evaluation/profiles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function updateEvaluationProfile(profileId: string, payload: Partial<EvaluationProfile>): Promise<EvaluationProfile> {
  const res = await apiFetch(`/api/evaluation/profiles/${encodeURIComponent(profileId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to update profile: ${res.statusText}`);
  return res.json();
}

export async function createEvaluationRule(profileId: string, rule: Partial<EvaluationRule>): Promise<EvaluationRule> {
  const res = await apiFetch(`/api/evaluation/profiles/${encodeURIComponent(profileId)}/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(rule),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function deleteEvaluationRule(ruleId: string): Promise<void> {
  const res = await apiFetch(`/api/evaluation/rules/${encodeURIComponent(ruleId)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Failed to delete rule: ${res.statusText}`);
}

export async function startEvaluationRun(payload: {
  execution_id?: string;
  suite_id?: string;
  profile_id?: string;
  enable_llm_judge?: boolean;
}): Promise<any> {
  const res = await apiFetch('/api/evaluation/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function fetchEvaluationRuns(params?: {
  skill_id?: string;
  suite_id?: string;
  scenario_id?: string;
}): Promise<EvaluationRun[]> {
  const q = new URLSearchParams();
  if (params?.skill_id) q.set('skill_id', params.skill_id);
  if (params?.suite_id) q.set('suite_id', params.suite_id);
  if (params?.scenario_id) q.set('scenario_id', params.scenario_id);
  const qs = q.toString();
  const res = await apiFetch(`/api/evaluation/runs${qs ? `?${qs}` : ''}`);
  if (!res.ok) throw new Error(`Failed to fetch evaluation runs: ${res.statusText}`);
  return res.json();
}

export async function fetchEvaluationRunDetail(runId: string): Promise<EvaluationRun> {
  const res = await apiFetch(`/api/evaluation/runs/${encodeURIComponent(runId)}`);
  if (!res.ok) throw new Error(`Failed to fetch run report: ${res.statusText}`);
  return res.json();
}

export async function submitHumanFeedback(
  runId: string,
  payload: {
    target_call_id?: string;
    dimension?: string;
    verdict: 'PASS' | 'FAIL' | 'PARTIAL';
    reward_points: number;
    penalty_points: number;
    comment: string;
    reviewer?: string;
  }
): Promise<EvaluationRun> {
  const res = await apiFetch(`/api/evaluation/runs/${encodeURIComponent(runId)}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function compareEvaluations(payload: {
  mode: string;
  suite_id?: string;
  skill_id?: string;
  skill_b?: string;
  version_a?: string;
  version_b?: string;
  run_ids_a?: string[];
  run_ids_b?: string[];
  agent_a?: string;
  agent_b?: string;
  model_a?: string;
  model_b?: string;
  label_a?: string;
  label_b?: string;
}): Promise<ComparisonReport> {
  const res = await apiFetch('/api/evaluation/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function exportEvaluationReportJSON(runId: string): Promise<any> {
  const res = await apiFetch(`/api/evaluation/runs/${encodeURIComponent(runId)}/export`);
  if (res.ok) {
    return res.json();
  }
  // Fallback to full EvaluationRun snapshot
  return fetchEvaluationRunDetail(runId);
}

export async function fetchJudgeConfig(): Promise<JudgeConfigResponse> {
  const res = await apiFetch('/api/evaluation/judge/config');
  if (!res.ok) throw new Error(`Failed to fetch judge config: ${res.statusText}`);
  return res.json();
}

export async function saveJudgeConfig(payload: {
  enabled: boolean;
  consent_granted: boolean;
  provider: string;
  agent_cli?: string;
  endpoint_url?: string;
  model?: string;
  api_key_env?: string;
  api_key?: string;
  clear_api_key?: boolean;
}): Promise<JudgeConfigResponse> {
  const res = await apiFetch('/api/evaluation/judge/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function testJudgeConfig(payload: {
  provider: string;
  agent_cli?: string;
  endpoint_url?: string;
  model?: string;
  api_key_env?: string;
  api_key?: string;
}): Promise<{ ok: boolean; message: string }> {
  const res = await apiFetch('/api/evaluation/judge/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Judge test failed: ${res.statusText}`);
  return res.json();
}

export async function fetchSuiteRuns(suiteId: string): Promise<EvaluationSuiteRun[]> {
  const res = await apiFetch(`/api/benchmarks/suites/${encodeURIComponent(suiteId)}/runs`);
  if (!res.ok) throw new Error(`Failed to fetch suite runs: ${res.statusText}`);
  return res.json();
}

export async function fetchSecurityEvents(session?: string, limit = 100): Promise<SecurityEventsResponse> {
  const query = new URLSearchParams();
  if (session) query.set('session', session);
  query.set('limit', String(limit));
  const res = await apiFetch(`/api/security/events?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch security events: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSessionDecisions(params?: {
  session?: string;
  type?: string;
  state?: string;
  limit?: number;
}): Promise<SessionMemoryRecord[]> {
  const query = new URLSearchParams();
  if (params?.session) query.set('session', params.session);
  if (params?.type) query.set('type', params.type);
  if (params?.state) query.set('state', params.state);
  if (params?.limit) query.set('limit', String(params.limit));
  const qs = query.toString();
  const res = await apiFetch(`/api/memory/decisions${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch session decisions: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchMemoryGraph(params?: {
  sessionId?: string;
  limit?: number;
}): Promise<MemoryGraphResponse> {
  const query = new URLSearchParams();
  if (params?.sessionId) query.set('session_id', params.sessionId);
  if (params?.limit) query.set('limit', String(params.limit));
  const qs = query.toString();
  const res = await apiFetch(`/api/memory/graph${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch memory graph: ${res.statusText}`);
  }
  return res.json();
}

export async function updateSessionDecisionState(
  id: string,
  user_state: 'pinned' | 'verified' | 'dismissed' | 'unreviewed'
): Promise<void> {
  const res = await apiFetch('/api/memory/decisions/state', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, user_state }),
  });
  if (!res.ok) {
    throw new Error(`Failed to update decision state: ${res.statusText}`);
  }
}

export async function fetchSnapshots(sessionId?: string): Promise<FileSnapshotRecord[]> {
  const qs = sessionId ? `?session=${encodeURIComponent(sessionId)}` : '';
  const res = await apiFetch(`/api/snapshots${qs}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch snapshots: ${res.statusText}`);
  }
  return res.json();
}

export async function fetchSnapshotDiff(idOrCallId: string): Promise<SnapshotDiff> {
  const res = await apiFetch(`/api/snapshots/diff?id=${encodeURIComponent(idOrCallId)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch snapshot diff: ${res.statusText}`);
  }
  return res.json();
}

import {
  NetworkResponse,
} from './types';


export async function triggerRollback(callId: string): Promise<{ status: string; snapshot: FileSnapshotRecord }> {
  const res = await apiFetch('/api/rollback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ call_id: callId }),
  });
  if (!res.ok) {
    throw new Error(await res.text());
  }
  return res.json();
}

export async function fetchNetworkActivity(params?: {
  agent?: string;
  provider?: string;
  spikes?: boolean;
  limit?: number;
}): Promise<NetworkResponse> {
  const sp = new URLSearchParams();
  if (params?.agent) sp.set('agent', params.agent);
  if (params?.provider) sp.set('provider', params.provider);
  if (params?.spikes) sp.set('spikes', 'true');
  if (params?.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  const res = await apiFetch(`/api/network${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch network activity: ${res.statusText}`);
  }
  return res.json();
}

export async function importTranscriptFile(file: File, agent?: string): Promise<ImportResult> {
  const form = new FormData();
  form.append('file', file);
  if (agent) {
    form.append('agent', agent);
  }
  const res = await apiFetch('/api/import', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new Error(msg || 'Failed to import transcript file');
  }
  return res.json();
}

export async function importTranscriptPath(path: string, agent?: string): Promise<ImportResult> {
  const res = await apiFetch('/api/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, agent: agent || '' }),
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new Error(msg || 'Failed to import transcript path');
  }
  return res.json();
}

export async function fetchIntelGraph(params?: {
  root_id?: string;
  session_id?: string;
  depth?: number;
  limit?: number;
  q?: string;
  kinds?: string[];
  relations?: string[];
  deterministic_only?: boolean;
}): Promise<import('./types').IntelGraphResponse> {
  const qs = new URLSearchParams();
  if (params?.root_id) qs.set('root_id', params.root_id);
  if (params?.session_id) qs.set('session_id', params.session_id);
  if (params?.depth) qs.set('depth', String(params.depth));
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.q) qs.set('q', params.q);
  if (params?.kinds && params.kinds.length > 0) qs.set('kinds', params.kinds.join(','));
  if (params?.relations && params.relations.length > 0) qs.set('relations', params.relations.join(','));
  if (params?.deterministic_only) qs.set('deterministic_only', '1');
  const res = await apiFetch(`/api/intel/graph?${qs.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch context graph');
  return res.json();
}

export async function triggerIntelIndex(): Promise<{ index: Record<string, unknown>; stats: import('./types').IntelGraphStats }> {
  const res = await apiFetch('/api/intel/index', { method: 'POST' });
  if (!res.ok) throw new Error('Failed to index workspace');
  return res.json();
}

export async function fetchIntelNode(id: string): Promise<{
  node: import('./types').IntelGraphNode;
  edges: import('./types').IntelGraphEdge[];
  neighborhood: import('./types').IntelSubGraph;
}> {
  const res = await apiFetch(`/api/intel/node?id=${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error('Failed to fetch graph node');
  return res.json();
}

export async function fetchIntelImpact(target: string, depth = 3): Promise<import('./types').IntelImpactReport> {
  const res = await apiFetch(`/api/intel/impact?target=${encodeURIComponent(target)}&depth=${depth}`);
  if (!res.ok) throw new Error('Failed to analyze impact');
  return res.json();
}

export async function fetchIntelKnowledge(): Promise<import('./types').IntelKnowledgeOverview> {
  const res = await apiFetch('/api/intel/knowledge');
  if (!res.ok) throw new Error('Failed to load knowledge overview');
  return res.json();
}

export async function fetchIntelActivity(windowMinutes = 15): Promise<import('./types').IntelActivityReport> {
  const res = await apiFetch(`/api/intel/activity?window_minutes=${windowMinutes}`);
  if (!res.ok) throw new Error('Failed to load agent activity');
  return res.json();
}
