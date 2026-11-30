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
  last_seen_at TEXT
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
  last_seen_at TEXT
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
CREATE INDEX IF NOT EXISTS idx_plugins_trust ON plugin_inventory(trust_status);`
)

// Standard SQL queries for tool calls.
const (
	queryCallColumns = `id,agent,COALESCE(model,''),COALESCE(session_id,''),tool,kind,COALESCE(input,''),COALESCE(cwd,''),COALESCE(ts,''),COALESCE(status,''),exit_code,COALESCE(duration_ms,0),COALESCE(output,''),COALESCE(underlying_tool,''),COALESCE(input_tokens,0),COALESCE(output_tokens,0)`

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
	flags, env_vars, args, recommendations, discovered_at, last_seen_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	command = excluded.command,
	config_path = excluded.config_path,
	trust_status = excluded.trust_status,
	env_secrets_count = excluded.env_secrets_count,
	flags = excluded.flags,
	env_vars = excluded.env_vars,
	args = excluded.args,
	recommendations = excluded.recommendations,
	last_seen_at = excluded.last_seen_at;`

	queryListMCPServers = `
SELECT id, server_name, command, config_path, trust_status, env_secrets_count,
	COALESCE(flags, ''), COALESCE(env_vars, ''), COALESCE(args, ''), COALESCE(recommendations, ''),
	discovered_at, last_seen_at
FROM mcp_inventory ORDER BY server_name ASC;`

	queryUpsertSkill = `
INSERT INTO skill_inventory (
	id, skill_name, manifest_path, sha256_hash, trust_status, findings_count, findings, discovered_at, last_seen_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	manifest_path = excluded.manifest_path,
	sha256_hash = excluded.sha256_hash,
	trust_status = excluded.trust_status,
	findings_count = excluded.findings_count,
	findings = excluded.findings,
	last_seen_at = excluded.last_seen_at;`

	queryListSkills = `
SELECT id, skill_name, manifest_path, sha256_hash, trust_status, findings_count, COALESCE(findings, ''), discovered_at, last_seen_at
FROM skill_inventory ORDER BY skill_name ASC;`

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
