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
  reliability_score?: number;
  reliability_label?: 'clean' | 'moderate' | 'fragile' | string;
  parent_session_id?: string;
  subagent_count?: number;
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
  memory?: SessionMemoryDetail;
  approvals_summary?: ApprovalSummary;
  approvals_count?: number;
  approvals?: ApprovalEvent[];
  source_files?: string[];
}

export interface ImportResult {
  files_processed: number;
  calls_imported: number;
  files_skipped: number;
  session_ids?: string[];
  detected_agents?: string[];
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
  last_event?: string;
  server_time: string;
  active_window_seconds: number;
  daemon_running: boolean;
  guardrail_alerts?: Incident[];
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
  schema_hash?: string;
  schema_drift?: boolean;
}

export interface SecurityEventsIntegrity {
  chain_valid: boolean;
  failing_index: number;
  error?: string;
}

export interface SecurityEventsResponse {
  events: unknown[];
  integrity: SecurityEventsIntegrity;
}

export interface SessionMemoryRecord {
  id: string;
  session_id: string;
  source_call_id: string;
  source_step?: number;
  agent: string;
  memory_type: 'constraint' | 'decision' | 'prompt_task' | 'workaround' | 'dead_end' | string;
  title: string;
  summary?: string;
  content: string;
  file_path: string;
  status: string;
  user_state: 'unreviewed' | 'pinned' | 'verified' | 'dismissed' | string;
  confidence: number;
  triggered_by: string;
  created_at: string;
  updated_at: string;
}

export interface MemoryGraphNode {
  id: string;
  kind: 'session' | 'constraint' | 'decision' | 'prompt_task' | 'workaround' | 'dead_end' | 'file' | string;
  label: string;
  summary?: string;
  content?: string;
  status?: string;
  user_state?: string;
  agent?: string;
  session_id?: string;
  file_path?: string;
  source_call_id?: string;
  source_step?: number;
  confidence?: number;
  created_at?: string;
}

export interface MemoryGraphEdge {
  id: string;
  source: string;
  target: string;
  relation:
    | 'originated_in'
    | 'touches'
    | 'touches_file'
    | 'supersedes'
    | 'contradicts'
    | 'resolves'
    | 'led_to'
    | 'blocked_by'
    | 'replaced_by'
    | string;
}

export interface MemoryGraphResponse {
  nodes: MemoryGraphNode[];
  edges: MemoryGraphEdge[];
}

export interface FileSnapshotRecord {
  id: string;
  call_id: string;
  session_id: string;
  file_path: string;
  sha256_before: string;
  snapshot_path: string;
  existed: boolean;
  rolled_back: boolean;
  created_at: string;
}

export interface SnapshotDiff {
  id: string;
  call_id: string;
  file_path: string;
  existed: boolean;
  rolled_back: boolean;
  before: string;
  after: string;
  truncated?: boolean;
}

export interface SkillRecord {
  id: string;
  skill_name: string;
  manifest_path: string;
  sha256_hash: string;
  content_fingerprint?: string;
  description?: string;
  declared_version?: string;
  scope?: string;
  agent_hint?: string;
  tags?: string[];
  companion_files?: string[];
  latest_version_id?: string;
  version_count?: number;
  trust_status: 'verified' | 'flagged' | 'untrusted' | string;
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
  rss_mb?: number;
  vsz_mb?: number;
  memory_percent?: number;
  memory_status?: 'normal' | 'elevated' | 'leak_warning' | string;
}

export interface ContextSaturationReport {
  model: string;
  context_capacity_tokens: number;
  current_context_tokens: number;
  peak_context_tokens: number;
  utilization_percent: number;
  status: 'optimal' | 'elevated' | 'critical' | string;
  turns_to_exhaustion: number;
  compaction_events_count: number;
  estimated_tokens: boolean;
}

export interface MemoryTrajectoryPoint {
  step_index: number;
  call_id: string;
  timestamp: string;
  tool: string;
  target?: string;
  turn_tokens: number;
  cumulative_tokens: number;
  is_spike: boolean;
  spike_reason?: string;
}

export interface ContextFileEntry {
  path: string;
  tokens: number;
  read_count: number;
  redundant_tokens: number;
  first_turn: number;
  last_turn: number;
}

export interface MemoryMutation {
  step_index: number;
  call_id: string;
  timestamp: string;
  tool: string;
  target_path: string;
  action: 'created' | 'updated' | 'deleted' | string;
}

export interface CompactionEvent {
  step_index: number;
  timestamp: string;
  before_tokens: number;
  after_tokens: number;
  dropped_tokens: number;
}

export interface MemoryComposition {
  tool_output_tokens: number;
  tool_output_percent: number;
  rules_system_tokens: number;
  rules_system_percent: number;
  user_prompt_tokens: number;
  user_prompt_percent: number;
  agent_output_tokens: number;
  agent_output_percent: number;
  total_tokens: number;
}

export interface MemoryBankItem {
  id: string;
  name: string;
  source_path: string;
  scope: 'workspace' | 'global' | string;
  memory_tier?: 'user_preference' | 'short_term' | 'workspace_rule' | string;
  agent_target: string;
  activation_mode?: 'always_on' | 'conditional' | 'manual' | string;
  globs?: string[];
  description?: string;
  sections?: string[];
  content_preview?: string;
  applies_to_session?: boolean;
  token_count: number;
  line_count: number;
  token_tax_per_100_turns: number;
  last_modified: string;
  rule_categories?: string[];
  audit_status: 'verified' | 'flagged' | string;
  audit_findings?: string[];
}

export interface SessionMemoryDetail {
  session_id: string;
  context_report: ContextSaturationReport;
  trajectory?: MemoryTrajectoryPoint[];
  composition?: MemoryComposition;
  bloat_hotspots?: MemoryTrajectoryPoint[];
  files_in_context?: ContextFileEntry[];
  redundant_read_tokens?: number;
  memory_mutations?: MemoryMutation[];
  compaction_events?: CompactionEvent[];
  persistent_rules?: MemoryBankItem[];
  total_rule_tokens: number;
  total_rule_tax_usd: number;
  conflicts?: string[];
  recommendations?: string[];
}

export interface GlobalMemoryOverview {
  persistent_memory_bank: MemoryBankItem[];
  total_memory_files: number;
  total_memory_tokens: number;
  total_memory_tax_usd: number;
  flagged_memory_files: number;
  active_processes_count: number;
  total_process_rss_mb: number;
  conflicts?: string[];
  tier_counts?: Record<string, number>;
  tier_tokens?: Record<string, number>;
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

export type ApprovalRiskLevel = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | string;
export type ApprovalLifecycleStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'TIMED_OUT'
  | 'EXPIRED'
  | 'UNKNOWN'
  | string;
export type HumanDecision =
  | 'APPROVED'
  | 'APPROVED_ALWAYS'
  | 'REJECTED'
  | 'CANCELLED'
  | 'TIMED_OUT'
  | 'EXPIRED'
  | 'PENDING'
  | 'UNKNOWN'
  | string;

export interface LifecycleTransition {
  from_status?: string;
  to_status: string;
  timestamp: string;
  source?: string;
  note?: string;
}

export interface ApprovalEvent {
  id: string;
  session_id: string;
  agent_name: string;
  model_name?: string;
  approval_type: string;
  action_category: string;
  tool_name: string;
  requested_action: string;
  redacted_arguments?: string;
  target_resource?: string;
  permission_mode?: string;
  risk_level: ApprovalRiskLevel;
  risk_reasons?: string[];
  approval_reason?: string;
  policy_reference?: string;
  lifecycle_status: ApprovalLifecycleStatus;
  decision: HumanDecision;
  decision_source: string;
  requested_at: string;
  decided_at?: string;
  executed_at?: string;
  latency_ms?: number;
  execution_status: string;
  related_event_id?: string;
  related_tool_call_id?: string;
  request_id?: string;
  evidence_source: string;
  evidence_type: 'CONFIRMED' | 'INFERRED' | string;
  raw_evidence?: string;
  cwd?: string;
  source_path?: string;
  transitions?: LifecycleTransition[];
  metadata?: Record<string, any>;
}

export interface ApprovalSummary {
  total_requests: number;
  approved: number;
  approved_always: number;
  rejected: number;
  pending: number;
  cancelled: number;
  timed_out: number;
  expired: number;
  unknown: number;
  confirmed_count: number;
  inferred_count: number;
  approval_rate: number;
  rejection_rate: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  high_risk_approved: number;
  high_risk_rejected: number;
  escalation_count: number;
}

export interface ApprovalListResponse {
  items: ApprovalEvent[];
  total: number;
  has_more: boolean;
  summary: ApprovalSummary;
}

export interface SessionApprovalsResponse {
  session_id: string;
  summary: ApprovalSummary;
  approvals: ApprovalEvent[];
}

export interface RiskReport {
  level: string;
  category: string;
  description: string;
}

export interface ApprovalDetailResponse {
  approval: ApprovalEvent;
  short_session_id: string;
  related_tool_call?: UICall;
  related_security_findings: RiskReport[];
  related_credentials: CredentialAccess[];
}

export interface ActionCount {
  action: string;
  tool_name?: string;
  category?: string;
  risk_level?: string;
  count: number;
}

export interface AgentApprovalIntel {
  agent_name: string;
  total_requests: number;
  approved: number;
  rejected: number;
  pending: number;
  other: number;
  approval_rate: number;
  rejection_rate: number;
  avg_latency_ms: number;
  high_risk_approved: number;
  top_approved: ActionCount[];
  top_rejected: ActionCount[];
}

export interface ToolApprovalStat {
  tool_name: string;
  category: string;
  is_mcp: boolean;
  total_requests: number;
  approved: number;
  rejected: number;
  pending: number;
  approval_rate: number;
  avg_latency_ms: number;
}

export interface RepeatedRequestStat {
  tool_name: string;
  action: string;
  category: string;
  count: number;
  approved_count: number;
  rejected_count: number;
  sessions_count: number;
}

export interface ToolIntelligence {
  top_tools: ToolApprovalStat[];
  mcp_tools: ToolApprovalStat[];
  top_shell_commands: ActionCount[];
  repeated_requests: RepeatedRequestStat[];
}

export interface UnusualApprovalPattern {
  type: string;
  severity: string;
  title: string;
  description: string;
  count: number;
  session_id?: string;
}

export interface SecurityApprovalIntel {
  high_risk_approved: number;
  critical_risk_approved: number;
  high_risk_rejected: number;
  critical_risk_rejected: number;
  permission_escalation_count: number;
  escalation_rate: number;
  by_risk_level: Record<string, number>;
  by_category: Record<string, number>;
  unusual_patterns: UnusualApprovalPattern[];
}

export interface GlobalApprovalAnalytics {
  summary: ApprovalSummary;
  agents: AgentApprovalIntel[];
  tools: ToolIntelligence;
  security: SecurityApprovalIntel;
  projects: string[];
}

export interface ApprovalFilterParams {
  session?: string;
  agent?: string;
  category?: string;
  decision?: string;
  status?: string;
  risk?: string;
  tool?: string;
  project?: string;
  from?: string;
  to?: string;
  q?: string;
  sort?: string;
  order?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

// --- Skill Intelligence & Benchmarking Types ---

export type EvalStatus = 'PASS' | 'FAIL' | 'PARTIAL' | 'NOT_APPLICABLE' | 'UNOBSERVABLE' | 'UNEVALUATED';
export type SecurityVerdict = 'CLEAN' | 'WARNING' | 'VIOLATION';
export type ExecutionType = 'skill' | 'baseline';

export interface SkillVersion {
  id: string;
  skill_id: string;
  skill_name: string;
  revision_number: number;
  version_label: string;
  declared_version?: string;
  manifest_path: string;
  manifest_hash: string;
  content_fingerprint: string;
  description?: string;
  author?: string;
  scope?: string;
  agent_hint?: string;
  tags?: string[];
  companion_files?: string[];
  instructions?: string;
  line_count: number;
  parent_version_id?: string;
  change_summary?: string;
  trust_status: string;
  findings?: string[];
  discovered_at: string;
  last_seen_at: string;
}

export interface ActionExpectation {
  tool: string;
  arg_contains?: string;
  arg_regex?: string;
  output_contains?: string;
  min_calls?: number;
  reason?: string;
}

export interface OutcomeExpectation {
  description: string;
  output_contains?: string;
  output_regex?: string;
  require_zero_failures?: boolean;
  max_tool_calls?: number;
  max_duration_ms?: number;
}

export interface BaselineConfig {
  allow_no_skill_comparison: boolean;
  baseline_notes?: string;
  fixture_tag?: string;
}

export interface RuleCondition {
  type: string;
  tool_names?: string[];
  arg_key?: string;
  arg_contains?: string;
  arg_regex?: string;
  forbidden_arg?: string;
  output_contains?: string;
  output_regex?: string;
  expected_status?: string;
  require_exit_zero?: boolean;
  min_count?: number;
  max_count?: number;
  max_retries?: number;
  max_duration_ms?: number;
}

export interface RuleApplicability {
  execution_types?: ExecutionType[];
  agents?: string[];
  scenario_ids?: string[];
  tags_any?: string[];
  require_skill?: string;
}

export interface EvaluationRule {
  id: string;
  profile_id: string;
  version: number;
  name: string;
  description?: string;
  dimension: string;
  method: 'deterministic' | 'human' | 'llm_judge' | string;
  scope: 'action' | 'execution' | string;
  condition: RuleCondition;
  reward_points: number;
  penalty_points: number;
  severity: 'low' | 'medium' | 'high' | 'critical' | string;
  applicability?: RuleApplicability;
  required: boolean;
  evidence_requirements?: string;
  enabled: boolean;
}

export interface EvaluationDimension {
  id: string;
  profile_id: string;
  key: string;
  name: string;
  description?: string;
  weight: number;
  is_security: boolean;
  display_order: number;
}

export interface EvaluationProfile {
  id: string;
  name: string;
  description?: string;
  version: number;
  pass_threshold: number;
  is_builtin: boolean;
  dimensions: EvaluationDimension[];
  rules?: EvaluationRule[];
}

export interface BenchmarkScenario {
  id: string;
  suite_id: string;
  name: string;
  description?: string;
  category?: string;
  tags?: string[];
  input_prompt: string;
  target_skill?: string;
  target_skill_version?: string;
  expected_outcomes?: OutcomeExpectation[];
  required_actions?: ActionExpectation[];
  forbidden_actions?: ActionExpectation[];
  profile_id?: string;
  custom_rules?: EvaluationRule[];
  baseline?: BaselineConfig;
}

export interface BenchmarkSuite {
  id: string;
  name: string;
  description?: string;
  category?: string;
  tags?: string[];
  target_skill?: string;
  profile_id?: string;
  template_id?: string;
  version: number;
  schema_version: string;
  scenarios?: BenchmarkScenario[];
  scenario_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface AttributedCallSummary {
  call_id: string;
  step_index: number;
  tool: string;
  kind: string;
  underlying_tool?: string;
  status: string;
  exit_code?: number;
  duration_ms: number;
  input_tokens: number;
  output_tokens: number;
  tokens_estimated: boolean;
  input_preview?: string;
  output_preview?: string;
  attribution_role: string;
  attribution_confidence: number;
  security_risks?: string[];
  timestamp: string;
}

export interface CandidateInvocation {
  session_id: string;
  short_session_id: string;
  skill_name: string;
  agent: string;
  model: string;
  trigger_call_id: string;
  prompt_text?: string;
  attribution_method: string;
  attribution_confidence: number;
  attributed_call_ids: string[];
  total_session_calls: number;
  window_action_count: number;
  timestamp: string;
}

export interface ExecutionAssociation {
  id: string;
  session_id: string;
  short_session_id: string;
  suite_id?: string;
  scenario_id?: string;
  skill_id?: string;
  skill_name?: string;
  skill_version_id?: string;
  skill_fingerprint?: string;
  version_match_method?: string;
  execution_type: ExecutionType;
  agent: string;
  model: string;
  cwd?: string;
  fixture_tag?: string;
  prompt_text?: string;
  trigger_call_id?: string;
  attributed_call_ids: string[];
  attribution_method: string;
  attribution_confidence: number;
  total_calls: number;
  failed_calls: number;
  duration_ms: number;
  input_tokens: number;
  output_tokens: number;
  tokens_available: boolean;
  security_findings_count: number;
  label?: string;
  notes?: string;
  calls?: AttributedCallSummary[];
  created_at: string;
}

export interface DimensionScore {
  dimension: string;
  name: string;
  weight: number;
  is_security: boolean;
  status: EvalStatus;
  score: number | null;
  earned_rewards: number;
  applied_penalties: number;
  applicable_max_rewards: number;
  passed_count: number;
  failed_count: number;
  unobservable_count: number;
  not_applicable_count: number;
}

export interface ScoreBreakdown {
  scoring_version: string;
  status: EvalStatus;
  final_score: number | null;
  raw_normalized_score: number | null;
  weighted_dimension_score: number | null;
  deterministic_score: number | null;
  earned_rewards: number;
  applied_penalties: number;
  human_reward_delta: number;
  human_penalty_delta: number;
  applicable_max_rewards: number;
  pass_threshold: number;
  required_gate_failed: boolean;
  failed_required_rules?: string[];
  human_override_verdict?: EvalStatus;
  applicable_rules_count: number;
  excluded_rules_count: number;
  unobservable_rules_count: number;
  deduplicated_matches: number;
  missing_telemetry_notes?: string[];
  dimensions: DimensionScore[];
  security_verdict: SecurityVerdict;
  security_findings_count: number;
  security_findings?: string[];
}

export interface ActionJudgment {
  id: string;
  run_id: string;
  rule_id: string;
  rule_name: string;
  dimension: string;
  method: string;
  scope: string;
  severity: string;
  required: boolean;
  target_call_id?: string;
  status: EvalStatus;
  earned_reward: number;
  applied_penalty: number;
  max_reward: number;
  explanation: string;
  evidence_ids?: string[];
}

export interface EvaluationEvidence {
  id: string;
  run_id: string;
  rule_id?: string;
  call_id?: string;
  evidence_type: string;
  evidence_fingerprint: string;
  summary: string;
  redacted_snippet?: string;
}

export interface HumanFeedback {
  id: string;
  run_id: string;
  target_call_id?: string;
  dimension?: string;
  verdict: EvalStatus;
  reward_points: number;
  penalty_points: number;
  comment: string;
  evidence_refs?: string[];
  reviewer?: string;
  created_at: string;
}

export interface ImprovementInsight {
  id: string;
  skill_id?: string;
  skill_name?: string;
  skill_version_id?: string;
  category: string;
  severity: string;
  title: string;
  description: string;
  recommended_change: string;
  target_section_hint?: string;
  evidence_run_ids?: string[];
  evidence_call_ids?: string[];
  evidence_scenario_id?: string;
}

export interface EvaluationRun {
  id: string;
  execution_id: string;
  session_id: string;
  suite_id?: string;
  scenario_id?: string;
  scenario_name?: string;
  profile_id: string;
  profile_version: number;
  skill_id?: string;
  skill_name?: string;
  skill_version_id?: string;
  skill_fingerprint?: string;
  execution_type: ExecutionType;
  agent: string;
  model: string;
  scoring_version: string;
  status: EvalStatus;
  score: number | null;
  security_verdict: SecurityVerdict;
  breakdown: ScoreBreakdown;
  duration_ms: number;
  total_tokens: number;
  tokens_available: boolean;
  tool_call_count: number;
  estimated_cost_usd: number;
  judgments?: ActionJudgment[];
  evidence?: EvaluationEvidence[];
  feedback?: HumanFeedback[];
  recommendations?: ImprovementInsight[];
  calls_snapshot?: AttributedCallSummary[];
  created_at: string;
  updated_at: string;
}

export interface RegressionFinding {
  scenario_id?: string;
  scenario_name?: string;
  dimension?: string;
  severity: string;
  summary: string;
  score_before?: number | null;
  score_after?: number | null;
  delta?: number | null;
  run_id_before?: string;
  run_id_after?: string;
}

export interface SkillHealthItem {
  skill_id: string;
  skill_name: string;
  latest_version_label?: string;
  content_fingerprint?: string;
  version_count: number;
  run_count: number;
  average_score: number | null;
  pass_rate: number;
  status: string;
  reason: string;
}

export interface SkillIntelOverview {
  total_skills: number;
  total_skill_versions: number;
  total_suites: number;
  total_executions: number;
  total_evaluation_runs: number;
  evaluated_runs_count: number;
  average_score: number | null;
  pass_rate: number;
  regression_alerts: RegressionFinding[];
  skills_needing_improvement: SkillHealthItem[];
  recent_runs: EvaluationRun[];
  insights: ImprovementInsight[];
}

export interface ScoreTrendPoint {
  run_id: string;
  skill_version_id?: string;
  scenario_name?: string;
  score: number;
  status: string;
  timestamp: string;
}

export interface SkillDetailResponse {
  skill: SkillRecord;
  latest_version?: SkillVersion;
  versions: SkillVersion[];
  agents_used: string[];
  models_used: string[];
  attached_executions: ExecutionAssociation[];
  detected_invocations: CandidateInvocation[];
  benchmark_runs: EvaluationRun[];
  score_trend: ScoreTrendPoint[];
  average_score: number | null;
  pass_rate: number;
  insights: ImprovementInsight[];
}

export interface SideAggregate {
  label: string;
  sample_size: number;
  evaluated_count: number;
  unevaluated_count: number;
  pass_count: number;
  fail_count: number;
  success_rate: number;
  mean_score: number | null;
  dimension_scores: Record<string, number>;
  mean_duration_ms: number;
  mean_tokens: number | null;
  tokens_available_runs: number;
  tokens_missing_runs: number;
  mean_tool_calls: number;
  mean_cost_usd: number;
  security_violations: number;
  security_warnings: number;
  security_findings_total: number;
  agents: string[];
  models: string[];
  skill_fingerprints?: string[];
}

export interface PairedScenarioDelta {
  scenario_id: string;
  scenario_name: string;
  trials_a: number;
  trials_b: number;
  success_rate_a: number;
  success_rate_b: number;
  score_a: number | null;
  score_b: number | null;
  score_delta: number | null;
  duration_delta_ms: number;
  tool_calls_delta: number;
  security_verdict_a: string;
  security_verdict_b: string;
  outcome: string;
  regression_reason?: string;
}

export interface ComparisonReport {
  mode: string;
  compatibility: 'COMPATIBLE' | 'PARTIAL_CAVEATS' | 'INCOMPATIBLE' | string;
  compatibility_warnings: string[];
  statistical_confidence: string;
  statistical_note: string;
  overall_outcome: string;
  score_delta: number | null;
  success_rate_delta: number;
  duration_delta_ms: number;
  tool_calls_delta: number;
  dimension_deltas: Record<string, number>;
  side_a: SideAggregate;
  side_b: SideAggregate;
  paired_scenarios: PairedScenarioDelta[];
  paired_count: number;
  missing_in_a: string[];
  missing_in_b: string[];
  regressions: RegressionFinding[];
}

export interface LocalAgentOption {
  id: string;
  name: string;
  binary: string;
  available: boolean;
  path?: string;
}

export interface JudgeConfig {
  id: string;
  enabled: boolean;
  consent_granted: boolean;
  provider: 'local_agent' | 'openai_compatible' | 'anthropic' | 'gemini' | string;
  agent_cli: string;
  endpoint_url: string;
  model: string;
  api_key_env: string;
  has_api_key: boolean;
  updated_at?: string;
}

export interface LocalEnvKeyOption {
  env_var: string;
  provider_hint: string;
  available: boolean;
}

export interface JudgeConfigResponse {
  config: JudgeConfig;
  available_local_agents: LocalAgentOption[];
  available_env_keys?: LocalEnvKeyOption[];
}

export interface EvaluationSuiteRun {
  id: string;
  suite_id: string;
  suite_name: string;
  profile_id: string;
  skill_id?: string;
  skill_version_id?: string;
  skill_fingerprint?: string;
  execution_type: string;
  agent?: string;
  model?: string;
  run_ids: string[];
  total_scenarios: number;
  evaluated_count: number;
  passed_count: number;
  failed_count: number;
  average_score: number | null;
  security_verdict: string;
  created_at: string;
}

export interface SearchResult {
  call: UICall;
  snippet: string;
  rank: number;
}

export interface SearchResponse {
  query: string;
  total: number;
  results: SearchResult[];
}

export interface NetworkConnectionRecord {
  id: number;
  pid: number;
  agent: string;
  process_name: string;
  protocol: string;
  remote_addr: string;
  remote_port: number;
  resolved_host: string;
  provider: string;
  state: string;
  bytes_sent: number;
  bytes_recv: number;
  delta_sent: number;
  delta_recv: number;
  is_spike: boolean;
  observed_at: string;
}

export interface NetworkAgentStat {
  agent: string;
  connections: number;
  bytes_sent: number;
  bytes_recv: number;
  spike_count: number;
}

export interface NetworkProviderStat {
  provider: string;
  connections: number;
  bytes_sent: number;
  bytes_recv: number;
}

export interface NetworkSummary {
  total_connections: number;
  total_delta_sent: number;
  total_delta_recv: number;
  unclassified_count: number;
  spike_count: number;
  by_agent: NetworkAgentStat[];
  by_provider: NetworkProviderStat[];
}

export interface NetworkResponse {
  live: NetworkConnectionRecord[];
  history: NetworkConnectionRecord[];
  summary: NetworkSummary;
}

// ============================================================================
// Context Graph & Agent Intelligence Types
// ============================================================================

export interface IntelGraphNode {
  id: string;
  kind: string;
  category?: string;
  name: string;
  label: string;
  workspace?: string;
  file_path?: string;
  start_line?: number;
  end_line?: number;
  agent?: string;
  session_id?: string;
  status?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface IntelGraphEdge {
  id: string;
  source_id: string;
  target_id: string;
  relation: string;
  deterministic: boolean;
  confidence: number;
  source?: string;
  evidence?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface IntelSubGraph {
  root_id?: string;
  nodes: IntelGraphNode[];
  edges: IntelGraphEdge[];
  truncated?: boolean;
}

export interface IntelGraphStats {
  total_nodes: number;
  total_edges: number;
  indexed_files: number;
  nodes_by_kind: Record<string, number>;
  edges_by_relation: Record<string, number>;
  deterministic_edges: number;
  inferred_edges: number;
  last_indexed_at?: string;
}

export interface IntelGraphResponse {
  graph: IntelSubGraph;
  stats: IntelGraphStats;
}

export interface IntelImpactPath {
  target_id: string;
  target_kind: string;
  label: string;
  file_path?: string;
  distance: number;
  path: string[];
  reason: string;
}

export interface IntelImpactReport {
  target: IntelGraphNode;
  direct_dependents: IntelImpactPath[];
  transitive_dependents: IntelImpactPath[];
  related_tests: IntelGraphNode[];
  related_decisions: IntelGraphNode[];
  related_constraints: IntelGraphNode[];
  modifying_sessions: IntelGraphNode[];
  circular_dependencies?: string[][];
}

export interface IntelKnowledgeGap {
  target_id: string;
  file_path: string;
  activity_count: number;
  error_count: number;
  session_count: number;
  evidence: string[];
  reason: string;
}

export interface IntelDecisionConflict {
  kind: string;
  target: string;
  decisions: IntelGraphNode[];
  explanation: string;
}

export interface IntelKnowledgeOverview {
  instructions: IntelGraphNode[];
  decisions: IntelGraphNode[];
  constraints: IntelGraphNode[];
  memories: IntelGraphNode[];
  skills: IntelGraphNode[];
  total_files: number;
  documented_files: number;
  coverage_percent: number;
  knowledge_gaps: IntelKnowledgeGap[];
  conflicts: IntelDecisionConflict[];
}

export interface IntelActiveSession {
  session_node_id: string;
  session_id: string;
  agent: string;
  label: string;
  active: boolean;
  last_seen: string;
  read_files: string[];
  modified_files: string[];
  tool_count: number;
}

export interface IntelAgentConflict {
  kind: string;
  severity: string;
  target: string;
  sessions: string[];
  agents: string[];
  explanation: string;
}

export interface IntelActivityReport {
  window_minutes: number;
  active_count: number;
  sessions: IntelActiveSession[];
  conflicts: IntelAgentConflict[];
  handoffs: IntelGraphEdge[];
}
