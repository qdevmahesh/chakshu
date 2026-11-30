export interface UICall {
  id: string;
  agent: string;
  model?: string;
  session_id: string;
  short_session_id: string;
  tool: string;
  kind: string;
  underlying_tool?: string;
  status: string;
  exit_code?: number;
  duration_ms: number;
  timestamp: string;
  cwd: string;
  input: string;
  unwrapped_payload: string;
  output?: string;
  risks?: string[];
  risk_level?: string;
  credential_accesses?: CredentialAccess[];
  tokens?: number;
  input_tokens?: number;
  output_tokens?: number;
}

export interface AgentStats {
  Name: string;
  TotalCalls: number;
  SuccessCalls: number;
  FailedCalls: number;
  TotalDuration: number;
}

export interface ModelStat {
  model: string;
  agent: string;
  total_calls: number;
  call_percentage: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  duration_ms: number;
  estimated_cost: number;
}

export interface Summary {
  TotalCalls: number;
  CompletedCalls: number;
  PendingCalls: number;
  StaleCalls: number;
  SuccessCalls: number;
  FailedCalls: number;
  FailureRate: number;
  TotalDuration: number; // nanoseconds in Go
  AvgDuration: number;   // nanoseconds in Go
  Agents: Record<string, AgentStats>;
  Models?: Record<string, ModelStat>;
  KindCounts: Record<string, number>;
  ToolCounts: Record<string, number>;
  RisksDetected: number;
  CriticalRisks: number;
  HighRisks: number;
  MediumRisks: number;
  LowRisks: number;
  FirstCall: string;
  LastCall: string;
}

export interface SessionSummary {
  session_id: string;
  short_session_id: string;
  agent: string;
  primary_model?: string;
  models?: string[];
  title?: string;
  start_time: string;
  end_time: string;
  wall_duration_ms: number;
  active_duration_ms: number;
  total_calls: number;
  message_count?: number;
  completed_calls: number;
  failed_calls: number;
  pending_calls: number;
  success_rate: number;
  risks_count: number;
  cwd: string;
  last_tool: string;
  status: 'active' | 'completed' | 'failed' | 'risk' | string;
  is_active?: boolean;
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
  tokens_estimated?: boolean;
  estimated_cost?: number;
}

export interface ToolStat {
  tool: string;
  count: number;
  failures: number;
  duration_ms: number;
  avg_ms: number;
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
}

export interface SessionDetail {
  summary: SessionSummary;
  models?: ModelStat[];
  tools: ToolStat[];
  calls: UICall[];
  files: string[];
  risks: string[];
  credential_accesses?: CredentialAccess[];
}

export interface CredentialAccess {
  variable: string;
  tool: string;
  kind: string;
  call_id?: string;
  timestamp: string;
  status: string;
  access_type: string;
  redacted_value: string;
  snippet: string;
  type?: string;
}

export interface UIMeta {
  total_events: number;
  server_time: string;
  active_window_sec: number;
  daemon_running: boolean;
}

export interface CallsFilterParams {
  limit?: number;
  offset?: number;
  session?: string;
  agent?: string;
  model?: string;
  status?: string;
  kind?: string;
  messages?: boolean;
  q?: string;
  order?: 'asc' | 'desc';
}

export interface CallsResult {
  calls: UICall[];
  total: number;
  hasMore: boolean;
}

export interface MCPServerRecord {
  id: string;
  server_name: string;
  command: string;
  config_path: string;
  trust_status: 'verified' | 'flagged' | 'untrusted';
  env_secrets_count: number;
  flags?: string[];
  env_vars?: Record<string, string>;
  args?: string[];
  recommendations?: string[];
  discovered_at: string;
  last_seen_at: string;
}

export interface SkillRecord {
  id: string;
  skill_name: string;
  manifest_path: string;
  sha256_hash: string;
  trust_status: 'verified' | 'flagged' | 'untrusted';
  findings_count: number;
  findings?: string[];
  discovered_at: string;
  last_seen_at: string;
}

export interface Incident {
  id: string;
  session_id: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'OPEN' | 'INVESTIGATING' | 'MITIGATED' | 'RESOLVED';
  threat_category: string;
  summary: string;
  target_resource?: string;
  agent?: string;
  model?: string;
  tool?: string;
  cwd?: string;
  lineage?: string[];
  payload_preview?: string;
  created_at: string;
  updated_at: string;
}

export interface AgentProcess {
  pid: number;
  agent: string;
  name: string;
  command: string;
}

export interface PluginCapabilities {
  skills: string[];
  rules: string[];
  mcp_servers: string[];
  hooks: string[];
}

export interface PluginRecord {
  id: string;
  plugin_name: string;
  display_name: string;
  version: string;
  author: string;
  description: string;
  agent: string;
  manifest_path: string;
  install_path: string;
  enabled: boolean;
  trust_status: 'verified' | 'flagged' | 'untrusted';
  skills_count: number;
  mcp_servers_count: number;
  rules_count: number;
  hooks_count: number;
  capabilities: string; // JSON string of PluginCapabilities
  findings_count: number;
  findings?: string[];
  sha256_hash: string;
  discovered_at: string;
  last_seen_at: string;
}
