package store

// Database schema and index DDL definitions.
const (
	ddlSchema = `
CREATE TABLE IF NOT EXISTS tool_calls (
  id TEXT PRIMARY KEY,
  agent TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  session_id TEXT NOT NULL DEFAULT '',
  tool TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  input TEXT NOT NULL DEFAULT '',
  cwd TEXT NOT NULL DEFAULT '',
  ts TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  exit_code INTEGER,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  output TEXT NOT NULL DEFAULT '',
  underlying_tool TEXT NOT NULL DEFAULT '',
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS offsets (
  path TEXT PRIMARY KEY,
  off INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS security_events (
  event_id TEXT PRIMARY KEY,
  session_id TEXT,
  trace_id TEXT,
  parent_event_id TEXT,
  timestamp TEXT,
  agent_id TEXT,
  model_name TEXT,
  tool TEXT,
  kind TEXT,
  action_type TEXT,
  risk_score INTEGER,
  severity TEXT,
  decision TEXT,
  raw_json TEXT,
  prev_hash TEXT,
  event_hash TEXT
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  title TEXT,
  severity TEXT,
  status TEXT,
  threat_category TEXT,
  summary TEXT,
  target_resource TEXT,
  agent TEXT,
  model TEXT,
  tool TEXT,
  cwd TEXT,
  lineage TEXT,
  payload_preview TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS mcp_inventory (
  id TEXT PRIMARY KEY,
  server_name TEXT,
  command TEXT,
  config_path TEXT,
  trust_status TEXT,
  env_secrets_count INTEGER,
  flags TEXT,
  env_vars TEXT,
  args TEXT,
  recommendations TEXT,
  discovered_at TEXT,
  last_seen_at TEXT,
  schema_hash TEXT NOT NULL DEFAULT '',
  schema_drift INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS session_memories (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  source_call_id TEXT NOT NULL DEFAULT '',
  agent TEXT NOT NULL DEFAULT '',
  memory_type TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  file_path TEXT NOT NULL DEFAULT '',
  source_step INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  user_state TEXT NOT NULL DEFAULT 'unreviewed',
  confidence REAL NOT NULL DEFAULT 0.8,
  triggered_by TEXT NOT NULL DEFAULT 'session',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memory_edges (
  id TEXT PRIMARY KEY,
  from_memory_id TEXT NOT NULL,
  relation TEXT NOT NULL,
  to_target TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS file_snapshots (
  id TEXT PRIMARY KEY,
  call_id TEXT NOT NULL,
  session_id TEXT NOT NULL DEFAULT '',
  file_path TEXT NOT NULL,
  sha256_before TEXT NOT NULL DEFAULT '',
  snapshot_path TEXT NOT NULL DEFAULT '',
  existed INTEGER NOT NULL DEFAULT 1,
  rolled_back INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS skill_inventory (
  id TEXT PRIMARY KEY,
  skill_name TEXT,
  manifest_path TEXT,
  sha256_hash TEXT,
  trust_status TEXT,
  findings_count INTEGER,
  findings TEXT,
  discovered_at TEXT,
  last_seen_at TEXT,
  description TEXT NOT NULL DEFAULT '',
  declared_version TEXT NOT NULL DEFAULT '',
  content_fingerprint TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT '',
  agent_hint TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  companion_files TEXT NOT NULL DEFAULT '[]',
  latest_version_id TEXT NOT NULL DEFAULT '',
  version_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS plugin_inventory (
  id TEXT PRIMARY KEY,
  plugin_name TEXT,
  display_name TEXT,
  version TEXT,
  author TEXT,
  description TEXT,
  agent TEXT,
  manifest_path TEXT,
  install_path TEXT,
  enabled INTEGER DEFAULT 1,
  trust_status TEXT,
  skills_count INTEGER DEFAULT 0,
  mcp_servers_count INTEGER DEFAULT 0,
  rules_count INTEGER DEFAULT 0,
  hooks_count INTEGER DEFAULT 0,
  capabilities TEXT,
  findings_count INTEGER DEFAULT 0,
  findings TEXT,
  sha256_hash TEXT,
  discovered_at TEXT,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS approval_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL DEFAULT '',
  agent_name TEXT NOT NULL DEFAULT '',
  model_name TEXT NOT NULL DEFAULT '',
  approval_type TEXT NOT NULL DEFAULT 'UNKNOWN',
  action_category TEXT NOT NULL DEFAULT 'UNKNOWN',
  tool_name TEXT NOT NULL DEFAULT '',
  requested_action TEXT NOT NULL DEFAULT '',
  redacted_arguments TEXT NOT NULL DEFAULT '',
  target_resource TEXT NOT NULL DEFAULT '',
  permission_mode TEXT NOT NULL DEFAULT '',
  risk_level TEXT NOT NULL DEFAULT 'INFO',
  risk_reasons TEXT NOT NULL DEFAULT '[]',
  approval_reason TEXT NOT NULL DEFAULT '',
  policy_reference TEXT NOT NULL DEFAULT '',
  lifecycle_status TEXT NOT NULL DEFAULT 'REQUESTED',
  decision TEXT NOT NULL DEFAULT 'PENDING',
  decision_source TEXT NOT NULL DEFAULT 'UNAVAILABLE',
  requested_at TEXT NOT NULL DEFAULT '',
  decided_at TEXT NOT NULL DEFAULT '',
  executed_at TEXT NOT NULL DEFAULT '',
  latency_ms INTEGER NOT NULL DEFAULT 0,
  execution_status TEXT NOT NULL DEFAULT 'PENDING',
  related_event_id TEXT NOT NULL DEFAULT '',
  related_tool_call_id TEXT NOT NULL DEFAULT '',
  request_id TEXT NOT NULL DEFAULT '',
  evidence_source TEXT NOT NULL DEFAULT '',
  evidence_type TEXT NOT NULL DEFAULT 'CONFIRMED',
  raw_evidence TEXT NOT NULL DEFAULT '',
  cwd TEXT NOT NULL DEFAULT '',
  source_path TEXT NOT NULL DEFAULT '',
  transitions TEXT NOT NULL DEFAULT '[]',
  metadata TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT ''
);`

	ddlIndices = `
CREATE INDEX IF NOT EXISTS idx_calls_session ON tool_calls(session_id);
CREATE INDEX IF NOT EXISTS idx_calls_agent ON tool_calls(agent);
CREATE INDEX IF NOT EXISTS idx_calls_model ON tool_calls(model);
CREATE INDEX IF NOT EXISTS idx_calls_ts ON tool_calls(ts);
CREATE INDEX IF NOT EXISTS idx_sec_events_session ON security_events(session_id);
CREATE INDEX IF NOT EXISTS idx_sec_events_severity ON security_events(severity);
CREATE INDEX IF NOT EXISTS idx_sec_events_ts ON security_events(timestamp);
CREATE INDEX IF NOT EXISTS idx_incidents_session ON incidents(session_id);
CREATE INDEX IF NOT EXISTS idx_incidents_severity ON incidents(severity);
CREATE INDEX IF NOT EXISTS idx_plugins_agent ON plugin_inventory(agent);
CREATE INDEX IF NOT EXISTS idx_plugins_trust ON plugin_inventory(trust_status);
CREATE INDEX IF NOT EXISTS idx_approvals_session ON approval_events(session_id);
CREATE INDEX IF NOT EXISTS idx_approvals_agent ON approval_events(agent_name);
CREATE INDEX IF NOT EXISTS idx_approvals_category ON approval_events(action_category);
CREATE INDEX IF NOT EXISTS idx_approvals_risk ON approval_events(risk_level);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON approval_events(lifecycle_status);
CREATE INDEX IF NOT EXISTS idx_approvals_decision ON approval_events(decision);
CREATE INDEX IF NOT EXISTS idx_approvals_tool ON approval_events(tool_name);
CREATE INDEX IF NOT EXISTS idx_approvals_requested_at ON approval_events(requested_at);
CREATE INDEX IF NOT EXISTS idx_approvals_call_id ON approval_events(related_tool_call_id);
CREATE INDEX IF NOT EXISTS idx_approvals_request_id ON approval_events(request_id);
CREATE INDEX IF NOT EXISTS idx_session_memories_session ON session_memories(session_id);
CREATE INDEX IF NOT EXISTS idx_session_memories_type ON session_memories(memory_type);
CREATE INDEX IF NOT EXISTS idx_session_memories_state ON session_memories(user_state);
CREATE INDEX IF NOT EXISTS idx_memory_edges_from ON memory_edges(from_memory_id);
CREATE INDEX IF NOT EXISTS idx_file_snapshots_call ON file_snapshots(call_id);
CREATE INDEX IF NOT EXISTS idx_file_snapshots_session ON file_snapshots(session_id);`

	// ddlFTSSchema defines the external-content FTS5 virtual table and sync triggers for tool_calls.
	ddlFTSSchema = `
CREATE VIRTUAL TABLE IF NOT EXISTS tool_calls_fts USING fts5(
  agent,
  session_id,
  tool,
  kind,
  input,
  output,
  cwd,
  content='tool_calls',
  content_rowid='rowid',
  tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS tool_calls_ai AFTER INSERT ON tool_calls BEGIN
  INSERT INTO tool_calls_fts(rowid, agent, session_id, tool, kind, input, output, cwd)
  VALUES (new.rowid, new.agent, new.session_id, new.tool, new.kind, new.input, new.output, new.cwd);
END;

CREATE TRIGGER IF NOT EXISTS tool_calls_ad AFTER DELETE ON tool_calls BEGIN
  INSERT INTO tool_calls_fts(tool_calls_fts, rowid, agent, session_id, tool, kind, input, output, cwd)
  VALUES ('delete', old.rowid, old.agent, old.session_id, old.tool, old.kind, old.input, old.output, old.cwd);
END;

CREATE TRIGGER IF NOT EXISTS tool_calls_au AFTER UPDATE ON tool_calls BEGIN
  INSERT INTO tool_calls_fts(tool_calls_fts, rowid, agent, session_id, tool, kind, input, output, cwd)
  VALUES ('delete', old.rowid, old.agent, old.session_id, old.tool, old.kind, old.input, old.output, old.cwd);
  INSERT INTO tool_calls_fts(rowid, agent, session_id, tool, kind, input, output, cwd)
  VALUES (new.rowid, new.agent, new.session_id, new.tool, new.kind, new.input, new.output, new.cwd);
END;`
)

// Standard SQL queries for tool calls.
const (
	queryCallColumns = `id,agent,COALESCE(model,''),COALESCE(session_id,''),tool,kind,COALESCE(input,''),COALESCE(cwd,''),COALESCE(ts,''),COALESCE(status,''),exit_code,COALESCE(duration_ms,0),COALESCE(output,''),COALESCE(underlying_tool,''),COALESCE(input_tokens,0),COALESCE(output_tokens,0),COALESCE(source,'')`

	// queryUpsertToolCall inserts a new call or updates existing fields atomically without intermediate roundtrips.
	queryUpsertToolCall = `
INSERT INTO tool_calls(
	id, agent, model, session_id, tool, kind, input, cwd, ts, source,
	underlying_tool, status, exit_code, duration_ms, output, input_tokens, output_tokens
) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	agent = CASE WHEN excluded.agent != '' THEN excluded.agent ELSE tool_calls.agent END,
	model = CASE WHEN excluded.model != '' THEN excluded.model ELSE tool_calls.model END,
	status = CASE WHEN excluded.status != '' AND excluded.status != 'pending' THEN excluded.status ELSE tool_calls.status END,
	exit_code = COALESCE(excluded.exit_code, tool_calls.exit_code),
	duration_ms = CASE WHEN excluded.duration_ms > 0 THEN excluded.duration_ms ELSE tool_calls.duration_ms END,
	output = CASE WHEN excluded.output != '' THEN excluded.output ELSE tool_calls.output END,
	input_tokens = CASE WHEN excluded.input_tokens > 0 THEN excluded.input_tokens ELSE tool_calls.input_tokens END,
	output_tokens = CASE WHEN excluded.output_tokens > 0 THEN excluded.output_tokens ELSE tool_calls.output_tokens END;`

	// queryUpdateToolCallOutcome directly updates completed tool call attributes and calculates duration atomically in SQLite.
	queryUpdateToolCallOutcome = `
UPDATE tool_calls
SET status = ?,
    exit_code = ?,
    duration_ms = CASE
        WHEN ? > 0 THEN ?
        WHEN ts != '' AND ? != '' AND julianday(?) > julianday(ts) THEN CAST(ROUND((julianday(?) - julianday(ts)) * 86400000) AS INTEGER)
        ELSE duration_ms
    END,
    output = ?,
    model = CASE WHEN ? != '' THEN ? ELSE model END
WHERE id = ?;`

	// queryUpdateToolCallSiblingOutcome attaches outcome to the first pending sibling for parallel calls.
	queryUpdateToolCallSiblingOutcome = `
UPDATE tool_calls
SET status = ?,
    exit_code = ?,
    duration_ms = CASE
        WHEN ? > 0 THEN ?
        WHEN ts != '' AND ? != '' AND julianday(?) > julianday(ts) THEN CAST(ROUND((julianday(?) - julianday(ts)) * 86400000) AS INTEGER)
        ELSE duration_ms
    END,
    output = ?,
    model = CASE WHEN ? != '' THEN ? ELSE model END
WHERE id = (
    SELECT id FROM tool_calls
    WHERE id LIKE ? AND COALESCE(status, '') IN ('', 'pending')
    ORDER BY id LIMIT 1
);`

	// queryUpdateLatestPendingGeminiSibling attaches a subsequent parallel GENERIC step result
	// (whose step_index advances past S+1) to the earliest still-pending parallel sibling in the same session.
	queryUpdateLatestPendingGeminiSibling = `
UPDATE tool_calls
SET status = ?,
    exit_code = ?,
    duration_ms = CASE
        WHEN ? > 0 THEN ?
        WHEN ts != '' AND ? != '' AND julianday(?) > julianday(ts) THEN CAST(ROUND((julianday(?) - julianday(ts)) * 86400000) AS INTEGER)
        ELSE duration_ms
    END,
    output = ?,
    model = CASE WHEN ? != '' THEN ? ELSE model END
WHERE id = (
    SELECT id FROM tool_calls
    WHERE id LIKE ? AND COALESCE(status, '') IN ('', 'pending') AND (ts = '' OR ts <= ?)
    ORDER BY ts ASC, id ASC LIMIT 1
);`

	queryPropagateSessionModel = `
UPDATE tool_calls
SET model = ?
WHERE session_id = ? AND (model IS NULL OR model = '');`

	queryRecentCalls = `SELECT ` + queryCallColumns + ` FROM tool_calls ORDER BY ts DESC LIMIT ?`

	queryRecentCallsPage = `SELECT ` + queryCallColumns + ` FROM tool_calls ORDER BY ts DESC LIMIT ? OFFSET ?`

	queryCallsBySession = `SELECT ` + queryCallColumns + ` FROM tool_calls WHERE session_id = ? OR session_id LIKE ? ORDER BY ts ASC`

	queryCallsSince = `SELECT ` + queryCallColumns + ` FROM tool_calls WHERE ts > ? ORDER BY ts ASC LIMIT ?`

	queryTotalCalls = `SELECT COUNT(*) FROM tool_calls`

	queryDeleteAllCalls = `DELETE FROM tool_calls WHERE 1=1`
)

// Standard SQL queries for offsets.
const (
	queryGetOffset = `SELECT off FROM offsets WHERE path = ?`

	queryUpsertOffset = `
INSERT INTO offsets(path, off) VALUES(?, ?)
ON CONFLICT(path) DO UPDATE SET off = excluded.off;`

	queryDeleteAllOffsets = `DELETE FROM offsets WHERE 1=1`
)

// Standard SQL queries for security events.
const (
	queryUpsertSecurityEvent = `
INSERT INTO security_events (
	event_id, session_id, trace_id, parent_event_id, timestamp,
	agent_id, model_name, tool, kind, action_type,
	risk_score, severity, decision, raw_json, prev_hash, event_hash
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(event_id) DO UPDATE SET
	risk_score = excluded.risk_score,
	severity = excluded.severity,
	decision = excluded.decision,
	raw_json = excluded.raw_json,
	event_hash = excluded.event_hash;`

	queryLatestEventHash = `SELECT event_hash FROM security_events ORDER BY timestamp DESC, rowid DESC LIMIT 1`

	querySecurityEventsBySession = `SELECT raw_json FROM security_events WHERE session_id = ? OR session_id LIKE ? ORDER BY timestamp ASC LIMIT ?`

	querySecurityEventsAll = `SELECT raw_json FROM security_events ORDER BY timestamp DESC LIMIT ?`
)

// Standard SQL queries for incidents.
const (
	queryUpsertIncident = `
INSERT INTO incidents (
	id, session_id, title, severity, status, threat_category, summary,
	target_resource, agent, model, tool, cwd, lineage, payload_preview,
	created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	status = excluded.status,
	severity = excluded.severity,
	summary = excluded.summary,
	target_resource = excluded.target_resource,
	agent = excluded.agent,
	model = excluded.model,
	tool = excluded.tool,
	cwd = excluded.cwd,
	lineage = excluded.lineage,
	payload_preview = excluded.payload_preview,
	updated_at = excluded.updated_at;`

	queryListIncidents = `
SELECT id, session_id, title, severity, status, threat_category, summary,
	COALESCE(target_resource,''), COALESCE(agent,''), COALESCE(model,''), COALESCE(tool,''), COALESCE(cwd,''), COALESCE(lineage,''), COALESCE(payload_preview,''),
	created_at, updated_at
FROM incidents ORDER BY updated_at DESC LIMIT ?;`
)

// Standard SQL queries for MCP servers and agent skills.
const (
	queryUpsertMCPServer = `
INSERT INTO mcp_inventory (
	id, server_name, command, config_path, trust_status, env_secrets_count,
	flags, env_vars, args, recommendations, discovered_at, last_seen_at, schema_hash, schema_drift
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	command = excluded.command,
	config_path = excluded.config_path,
	trust_status = excluded.trust_status,
	env_secrets_count = excluded.env_secrets_count,
	flags = excluded.flags,
	env_vars = excluded.env_vars,
	args = excluded.args,
	recommendations = excluded.recommendations,
	last_seen_at = excluded.last_seen_at,
	schema_hash = excluded.schema_hash,
	schema_drift = excluded.schema_drift;`

	queryListMCPServers = `
SELECT id, server_name, command, config_path, trust_status, env_secrets_count,
	COALESCE(flags, ''), COALESCE(env_vars, ''), COALESCE(args, ''), COALESCE(recommendations, ''),
	discovered_at, last_seen_at, COALESCE(schema_hash, ''), COALESCE(schema_drift, 0)
FROM mcp_inventory ORDER BY server_name ASC;`

	queryUpsertSkill = `
INSERT INTO skill_inventory (
	id, skill_name, manifest_path, sha256_hash, trust_status, findings_count, findings, discovered_at, last_seen_at,
	description, declared_version, content_fingerprint, scope, agent_hint, tags, companion_files, latest_version_id, version_count
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	manifest_path = excluded.manifest_path,
	sha256_hash = excluded.sha256_hash,
	trust_status = excluded.trust_status,
	findings_count = excluded.findings_count,
	findings = excluded.findings,
	last_seen_at = excluded.last_seen_at,
	description = CASE WHEN excluded.description != '' THEN excluded.description ELSE skill_inventory.description END,
	declared_version = CASE WHEN excluded.declared_version != '' THEN excluded.declared_version ELSE skill_inventory.declared_version END,
	content_fingerprint = CASE WHEN excluded.content_fingerprint != '' THEN excluded.content_fingerprint ELSE skill_inventory.content_fingerprint END,
	scope = CASE WHEN excluded.scope != '' THEN excluded.scope ELSE skill_inventory.scope END,
	agent_hint = CASE WHEN excluded.agent_hint != '' THEN excluded.agent_hint ELSE skill_inventory.agent_hint END,
	tags = CASE WHEN excluded.tags != '[]' AND excluded.tags != '' THEN excluded.tags ELSE skill_inventory.tags END,
	companion_files = CASE WHEN excluded.companion_files != '[]' AND excluded.companion_files != '' THEN excluded.companion_files ELSE skill_inventory.companion_files END,
	latest_version_id = CASE WHEN excluded.latest_version_id != '' THEN excluded.latest_version_id ELSE skill_inventory.latest_version_id END,
	version_count = CASE WHEN excluded.version_count > 0 THEN excluded.version_count ELSE skill_inventory.version_count END;`

	querySkillColumns = `id, skill_name, manifest_path, sha256_hash, trust_status, findings_count, COALESCE(findings, ''), discovered_at, last_seen_at, COALESCE(description, ''), COALESCE(declared_version, ''), COALESCE(content_fingerprint, ''), COALESCE(scope, ''), COALESCE(agent_hint, ''), COALESCE(tags, '[]'), COALESCE(companion_files, '[]'), COALESCE(latest_version_id, ''), COALESCE(version_count, 0)`

	queryListSkills = `SELECT ` + querySkillColumns + ` FROM skill_inventory ORDER BY skill_name ASC, id ASC;`

	queryUpsertPlugin = `
INSERT INTO plugin_inventory (
	id, plugin_name, display_name, version, author, description, agent,
	manifest_path, install_path, enabled, trust_status, skills_count,
	mcp_servers_count, rules_count, hooks_count, capabilities, findings_count,
	findings, sha256_hash, discovered_at, last_seen_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	plugin_name = excluded.plugin_name,
	display_name = excluded.display_name,
	version = excluded.version,
	author = excluded.author,
	description = excluded.description,
	agent = excluded.agent,
	manifest_path = excluded.manifest_path,
	install_path = excluded.install_path,
	enabled = excluded.enabled,
	trust_status = excluded.trust_status,
	skills_count = excluded.skills_count,
	mcp_servers_count = excluded.mcp_servers_count,
	rules_count = excluded.rules_count,
	hooks_count = excluded.hooks_count,
	capabilities = excluded.capabilities,
	findings_count = excluded.findings_count,
	findings = excluded.findings,
	sha256_hash = excluded.sha256_hash,
	last_seen_at = excluded.last_seen_at;`

	queryListPlugins = `
SELECT id, plugin_name, display_name, version, author, description, agent,
	manifest_path, install_path, enabled, trust_status, skills_count,
	mcp_servers_count, rules_count, hooks_count, COALESCE(capabilities, ''),
	findings_count, COALESCE(findings, ''), sha256_hash, discovered_at, last_seen_at
FROM plugin_inventory ORDER BY display_name ASC;`

	queryGetPluginByID = `
SELECT id, plugin_name, display_name, version, author, description, agent,
	manifest_path, install_path, enabled, trust_status, skills_count,
	mcp_servers_count, rules_count, hooks_count, COALESCE(capabilities, ''),
	findings_count, COALESCE(findings, ''), sha256_hash, discovered_at, last_seen_at
FROM plugin_inventory WHERE id = ?;`
)

// Standard SQL queries for human approval events.
const (
	queryApprovalColumns = `id, session_id, agent_name, model_name, approval_type, action_category, tool_name, requested_action, redacted_arguments, target_resource, permission_mode, risk_level, risk_reasons, approval_reason, policy_reference, lifecycle_status, decision, decision_source, requested_at, decided_at, executed_at, latency_ms, execution_status, related_event_id, related_tool_call_id, request_id, evidence_source, evidence_type, raw_evidence, cwd, source_path, transitions, metadata`

	queryUpsertApprovalEvent = `
INSERT INTO approval_events (
	id, session_id, agent_name, model_name, approval_type, action_category,
	tool_name, requested_action, redacted_arguments, target_resource, permission_mode,
	risk_level, risk_reasons, approval_reason, policy_reference, lifecycle_status,
	decision, decision_source, requested_at, decided_at, executed_at, latency_ms,
	execution_status, related_event_id, related_tool_call_id, request_id,
	evidence_source, evidence_type, raw_evidence, cwd, source_path,
	transitions, metadata, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	session_id = CASE WHEN excluded.session_id != '' THEN excluded.session_id ELSE approval_events.session_id END,
	agent_name = CASE WHEN excluded.agent_name != '' THEN excluded.agent_name ELSE approval_events.agent_name END,
	model_name = CASE WHEN excluded.model_name != '' THEN excluded.model_name ELSE approval_events.model_name END,
	approval_type = CASE WHEN excluded.approval_type != '' AND excluded.approval_type != 'UNKNOWN' THEN excluded.approval_type ELSE approval_events.approval_type END,
	action_category = CASE WHEN excluded.action_category != '' AND excluded.action_category != 'UNKNOWN' THEN excluded.action_category ELSE approval_events.action_category END,
	tool_name = CASE WHEN excluded.tool_name != '' THEN excluded.tool_name ELSE approval_events.tool_name END,
	requested_action = CASE WHEN excluded.requested_action != '' THEN excluded.requested_action ELSE approval_events.requested_action END,
	redacted_arguments = CASE WHEN excluded.redacted_arguments != '' THEN excluded.redacted_arguments ELSE approval_events.redacted_arguments END,
	target_resource = CASE WHEN excluded.target_resource != '' THEN excluded.target_resource ELSE approval_events.target_resource END,
	permission_mode = CASE WHEN excluded.permission_mode != '' THEN excluded.permission_mode ELSE approval_events.permission_mode END,
	risk_level = CASE WHEN excluded.risk_level != '' THEN excluded.risk_level ELSE approval_events.risk_level END,
	risk_reasons = CASE WHEN excluded.risk_reasons != '[]' AND excluded.risk_reasons != '' THEN excluded.risk_reasons ELSE approval_events.risk_reasons END,
	approval_reason = CASE WHEN excluded.approval_reason != '' THEN excluded.approval_reason ELSE approval_events.approval_reason END,
	policy_reference = CASE WHEN excluded.policy_reference != '' THEN excluded.policy_reference ELSE approval_events.policy_reference END,
	lifecycle_status = CASE WHEN excluded.lifecycle_status != '' AND excluded.lifecycle_status != 'REQUESTED' THEN excluded.lifecycle_status ELSE approval_events.lifecycle_status END,
	decision = CASE WHEN excluded.decision != '' AND excluded.decision != 'PENDING' AND excluded.decision != 'UNKNOWN' THEN excluded.decision ELSE approval_events.decision END,
	decision_source = CASE WHEN excluded.decision_source != '' AND excluded.decision_source != 'UNAVAILABLE' THEN excluded.decision_source ELSE approval_events.decision_source END,
	requested_at = CASE WHEN approval_events.requested_at = '' AND excluded.requested_at != '' THEN excluded.requested_at ELSE approval_events.requested_at END,
	decided_at = CASE WHEN excluded.decided_at != '' THEN excluded.decided_at ELSE approval_events.decided_at END,
	executed_at = CASE WHEN excluded.executed_at != '' THEN excluded.executed_at ELSE approval_events.executed_at END,
	latency_ms = CASE WHEN excluded.latency_ms > 0 THEN excluded.latency_ms ELSE approval_events.latency_ms END,
	execution_status = CASE WHEN excluded.execution_status != '' AND excluded.execution_status != 'PENDING' AND excluded.execution_status != 'UNKNOWN' THEN excluded.execution_status ELSE approval_events.execution_status END,
	related_event_id = CASE WHEN excluded.related_event_id != '' THEN excluded.related_event_id ELSE approval_events.related_event_id END,
	related_tool_call_id = CASE WHEN excluded.related_tool_call_id != '' THEN excluded.related_tool_call_id ELSE approval_events.related_tool_call_id END,
	request_id = CASE WHEN excluded.request_id != '' THEN excluded.request_id ELSE approval_events.request_id END,
	evidence_source = CASE WHEN excluded.evidence_source != '' THEN excluded.evidence_source ELSE approval_events.evidence_source END,
	evidence_type = CASE WHEN excluded.evidence_type = 'CONFIRMED' THEN 'CONFIRMED' ELSE approval_events.evidence_type END,
	raw_evidence = CASE WHEN excluded.raw_evidence != '' THEN excluded.raw_evidence ELSE approval_events.raw_evidence END,
	cwd = CASE WHEN excluded.cwd != '' THEN excluded.cwd ELSE approval_events.cwd END,
	source_path = CASE WHEN excluded.source_path != '' THEN excluded.source_path ELSE approval_events.source_path END,
	transitions = CASE WHEN excluded.transitions != '[]' AND excluded.transitions != '' THEN excluded.transitions ELSE approval_events.transitions END,
	metadata = CASE WHEN excluded.metadata != '{}' AND excluded.metadata != '' THEN excluded.metadata ELSE approval_events.metadata END,
	updated_at = excluded.updated_at;`

	queryGetApprovalByID = `SELECT ` + queryApprovalColumns + ` FROM approval_events WHERE id = ?`

	queryApprovalsBySession = `SELECT ` + queryApprovalColumns + ` FROM approval_events WHERE session_id = ? OR session_id LIKE ? ORDER BY requested_at ASC, rowid ASC`

	queryDeleteAllApprovals = `DELETE FROM approval_events WHERE 1=1`
)
