package store

import (
	"database/sql"
	"encoding/json"
	"time"

	"chakshu/internal/event"
)

// RowScanner abstracts *sql.Row and *sql.Rows for reusable scanning.
type RowScanner interface {
	Scan(dest ...any) error
}

// ToolCallRecord models a single row in the tool_calls database table.
type ToolCallRecord struct {
	ID             string        `json:"id" db:"id"`
	Agent          string        `json:"agent" db:"agent"`
	Model          string        `json:"model" db:"model"`
	SessionID      string        `json:"session_id" db:"session_id"`
	Tool           string        `json:"tool" db:"tool"`
	Kind           string        `json:"kind" db:"kind"`
	Input          string        `json:"input" db:"input"`
	CWD            string        `json:"cwd" db:"cwd"`
	Timestamp      string        `json:"ts" db:"ts"`
	Source         string        `json:"source" db:"source"`
	Status         string        `json:"status" db:"status"`
	ExitCode       sql.NullInt64 `json:"exit_code" db:"exit_code"`
	DurationMS     int64         `json:"duration_ms" db:"duration_ms"`
	Output         string        `json:"output" db:"output"`
	UnderlyingTool string        `json:"underlying_tool" db:"underlying_tool"`
	InputTokens    int           `json:"input_tokens" db:"input_tokens"`
	OutputTokens   int           `json:"output_tokens" db:"output_tokens"`
}

// Scan scans a row from the database into the ToolCallRecord.
func (r *ToolCallRecord) Scan(scanner RowScanner) error {
	return scanner.Scan(
		&r.ID,
		&r.Agent,
		&r.Model,
		&r.SessionID,
		&r.Tool,
		&r.Kind,
		&r.Input,
		&r.CWD,
		&r.Timestamp,
		&r.Status,
		&r.ExitCode,
		&r.DurationMS,
		&r.Output,
		&r.UnderlyingTool,
		&r.InputTokens,
		&r.OutputTokens,
		&r.Source,
	)
}

// ToEvent converts a database ToolCallRecord into an event.ToolCall.
func (r *ToolCallRecord) ToEvent() event.ToolCall {
	c := event.ToolCall{
		ID:             r.ID,
		Agent:          r.Agent,
		Model:          r.Model,
		SessionID:      r.SessionID,
		Tool:           r.Tool,
		Kind:           r.Kind,
		Input:          r.Input,
		CWD:            r.CWD,
		Source:         r.Source,
		Status:         r.Status,
		Duration:       time.Duration(r.DurationMS) * time.Millisecond,
		Output:         r.Output,
		UnderlyingTool: r.UnderlyingTool,
		InputTokens:    r.InputTokens,
		OutputTokens:   r.OutputTokens,
	}
	if r.Timestamp != "" {
		c.Timestamp, _ = time.Parse(time.RFC3339Nano, r.Timestamp)
	}
	if r.ExitCode.Valid {
		val := int(r.ExitCode.Int64)
		c.ExitCode = &val
	}
	return c
}

// FromEvent populates a ToolCallRecord from an event.ToolCall.
func (r *ToolCallRecord) FromEvent(c event.ToolCall) {
	r.ID = c.ID
	r.Agent = c.Agent
	r.Model = c.Model
	r.SessionID = c.SessionID
	r.Tool = c.Tool
	r.Kind = c.Kind
	r.Input = c.Input
	r.CWD = c.CWD
	r.Source = c.Source
	r.Status = c.Status
	if r.Status == "" {
		r.Status = "pending"
	}
	r.DurationMS = c.Duration.Milliseconds()
	r.Output = c.Output
	r.UnderlyingTool = c.UnderlyingTool
	r.InputTokens = c.InputTokens
	r.OutputTokens = c.OutputTokens
	if !c.Timestamp.IsZero() {
		r.Timestamp = c.Timestamp.UTC().Format(time.RFC3339Nano)
	}
	if c.ExitCode != nil {
		r.ExitCode = sql.NullInt64{Int64: int64(*c.ExitCode), Valid: true}
	} else {
		r.ExitCode = sql.NullInt64{Valid: false}
	}
}

// OffsetRecord models an entry in the offsets table tracking byte read positions.
type OffsetRecord struct {
	Path   string `json:"path" db:"path"`
	Offset int64  `json:"offset" db:"off"`
}

// SecurityEventRecord models an entry in the security_events table.
type SecurityEventRecord struct {
	EventID       string `json:"event_id" db:"event_id"`
	SessionID     string `json:"session_id" db:"session_id"`
	TraceID       string `json:"trace_id" db:"trace_id"`
	ParentEventID string `json:"parent_event_id" db:"parent_event_id"`
	Timestamp     string `json:"timestamp" db:"timestamp"`
	AgentID       string `json:"agent_id" db:"agent_id"`
	ModelName     string `json:"model_name" db:"model_name"`
	Tool          string `json:"tool" db:"tool"`
	Kind          string `json:"kind" db:"kind"`
	ActionType    string `json:"action_type" db:"action_type"`
	RiskScore     int    `json:"risk_score" db:"risk_score"`
	Severity      string `json:"severity" db:"severity"`
	Decision      string `json:"decision" db:"decision"`
	RawJSON       string `json:"raw_json" db:"raw_json"`
	PrevHash      string `json:"prev_hash" db:"prev_hash"`
	EventHash     string `json:"event_hash" db:"event_hash"`
}

// ToEvent unmarshals the underlying event.SecurityEvent from the record.
func (r *SecurityEventRecord) ToEvent() (event.SecurityEvent, error) {
	var evt event.SecurityEvent
	err := json.Unmarshal([]byte(r.RawJSON), &evt)
	return evt, err
}

// IncidentRecord represents a tracked security incident aggregating policy violations.
type IncidentRecord struct {
	ID             string    `json:"id" db:"id"`
	SessionID      string    `json:"session_id" db:"session_id"`
	Title          string    `json:"title" db:"title"`
	Severity       string    `json:"severity" db:"severity"` // CRITICAL, HIGH, MEDIUM, LOW
	Status         string    `json:"status" db:"status"`     // OPEN, INVESTIGATING, MITIGATED, RESOLVED
	ThreatCategory string    `json:"threat_category" db:"threat_category"`
	Summary        string    `json:"summary" db:"summary"`
	TargetResource string    `json:"target_resource,omitempty" db:"target_resource"`
	Agent          string    `json:"agent,omitempty" db:"agent"`
	Model          string    `json:"model,omitempty" db:"model"`
	Tool           string    `json:"tool,omitempty" db:"tool"`
	CWD            string    `json:"cwd,omitempty" db:"cwd"`
	Lineage        []string  `json:"lineage,omitempty" db:"lineage"`
	PayloadPreview string    `json:"payload_preview,omitempty" db:"payload_preview"`
	CreatedAt      time.Time `json:"created_at" db:"created_at"`
	UpdatedAt      time.Time `json:"updated_at" db:"updated_at"`
}

// Scan scans a row into the IncidentRecord.
func (r *IncidentRecord) Scan(scanner RowScanner) error {
	var createdStr, updatedStr, lineageStr string
	if err := scanner.Scan(
		&r.ID, &r.SessionID, &r.Title, &r.Severity, &r.Status, &r.ThreatCategory, &r.Summary,
		&r.TargetResource, &r.Agent, &r.Model, &r.Tool, &r.CWD, &lineageStr, &r.PayloadPreview,
		&createdStr, &updatedStr,
	); err != nil {
		return err
	}
	r.CreatedAt, _ = time.Parse(time.RFC3339Nano, createdStr)
	r.UpdatedAt, _ = time.Parse(time.RFC3339Nano, updatedStr)
	if lineageStr != "" && lineageStr != "null" {
		_ = json.Unmarshal([]byte(lineageStr), &r.Lineage)
	}
	if r.Lineage == nil {
		r.Lineage = []string{}
	}
	return nil
}

// Incident is an alias for IncidentRecord for backward compatibility.
type Incident = IncidentRecord

// MCPServerRecord models an entry in the MCP inventory catalog.
type MCPServerRecord struct {
	ID              string            `json:"id" db:"id"`
	ServerName      string            `json:"server_name" db:"server_name"`
	Command         string            `json:"command" db:"command"`
	ConfigPath      string            `json:"config_path" db:"config_path"`
	TrustStatus     string            `json:"trust_status" db:"trust_status"`
	EnvSecretsCount int               `json:"env_secrets_count" db:"env_secrets_count"`
	Flags           []string          `json:"flags" db:"flags"`
	EnvVars         map[string]string `json:"env_vars" db:"env_vars"`
	Args            []string          `json:"args" db:"args"`
	Recommendations []string          `json:"recommendations" db:"recommendations"`
	DiscoveredAt    time.Time         `json:"discovered_at" db:"discovered_at"`
	LastSeenAt      time.Time         `json:"last_seen_at" db:"last_seen_at"`
	SchemaHash      string            `json:"schema_hash" db:"schema_hash"`
	SchemaDrift     bool              `json:"schema_drift" db:"schema_drift"`
}

// Scan scans a row into the MCPServerRecord.
func (r *MCPServerRecord) Scan(scanner RowScanner) error {
	var discStr, lastStr, flagsStr, envStr, argsStr, recStr string
	var driftInt int
	if err := scanner.Scan(
		&r.ID, &r.ServerName, &r.Command, &r.ConfigPath, &r.TrustStatus, &r.EnvSecretsCount,
		&flagsStr, &envStr, &argsStr, &recStr, &discStr, &lastStr, &r.SchemaHash, &driftInt,
	); err != nil {
		return err
	}
	r.SchemaDrift = driftInt != 0
	r.DiscoveredAt, _ = time.Parse(time.RFC3339Nano, discStr)
	r.LastSeenAt, _ = time.Parse(time.RFC3339Nano, lastStr)
	if flagsStr != "" && flagsStr != "null" {
		_ = json.Unmarshal([]byte(flagsStr), &r.Flags)
	}
	if envStr != "" && envStr != "null" {
		_ = json.Unmarshal([]byte(envStr), &r.EnvVars)
	}
	if argsStr != "" && argsStr != "null" {
		_ = json.Unmarshal([]byte(argsStr), &r.Args)
	}
	if recStr != "" && recStr != "null" {
		_ = json.Unmarshal([]byte(recStr), &r.Recommendations)
	}
	if r.Flags == nil {
		r.Flags = []string{}
	}
	if r.Args == nil {
		r.Args = []string{}
	}
	if r.Recommendations == nil {
		r.Recommendations = []string{}
	}
	return nil
}

// SkillRecord models an entry in the skill inventory catalog.
type SkillRecord struct {
	ID                 string    `json:"id" db:"id"`
	SkillName          string    `json:"skill_name" db:"skill_name"`
	ManifestPath       string    `json:"manifest_path" db:"manifest_path"`
	SHA256Hash         string    `json:"sha256_hash" db:"sha256_hash"`
	ContentFingerprint string    `json:"content_fingerprint,omitempty" db:"content_fingerprint"`
	Description        string    `json:"description,omitempty" db:"description"`
	DeclaredVersion    string    `json:"declared_version,omitempty" db:"declared_version"`
	Scope              string    `json:"scope,omitempty" db:"scope"`
	AgentHint          string    `json:"agent_hint,omitempty" db:"agent_hint"`
	Tags               []string  `json:"tags,omitempty" db:"tags"`
	CompanionFiles     []string  `json:"companion_files,omitempty" db:"companion_files"`
	LatestVersionID    string    `json:"latest_version_id,omitempty" db:"latest_version_id"`
	VersionCount       int       `json:"version_count" db:"version_count"`
	TrustStatus        string    `json:"trust_status" db:"trust_status"`
	FindingsCount      int       `json:"findings_count" db:"findings_count"`
	Findings           []string  `json:"findings" db:"findings"`
	DiscoveredAt       time.Time `json:"discovered_at" db:"discovered_at"`
	LastSeenAt         time.Time `json:"last_seen_at" db:"last_seen_at"`
}

// Scan scans a row into the SkillRecord.
func (r *SkillRecord) Scan(scanner RowScanner) error {
	var discStr, lastStr, findingsStr, tagsStr, compStr string
	if err := scanner.Scan(
		&r.ID, &r.SkillName, &r.ManifestPath, &r.SHA256Hash, &r.TrustStatus, &r.FindingsCount,
		&findingsStr, &discStr, &lastStr,
		&r.Description, &r.DeclaredVersion, &r.ContentFingerprint, &r.Scope, &r.AgentHint,
		&tagsStr, &compStr, &r.LatestVersionID, &r.VersionCount,
	); err != nil {
		return err
	}
	r.DiscoveredAt, _ = time.Parse(time.RFC3339Nano, discStr)
	r.LastSeenAt, _ = time.Parse(time.RFC3339Nano, lastStr)
	if findingsStr != "" && findingsStr != "null" {
		_ = json.Unmarshal([]byte(findingsStr), &r.Findings)
	}
	if r.Findings == nil {
		r.Findings = []string{}
	}
	if tagsStr != "" && tagsStr != "null" {
		_ = json.Unmarshal([]byte(tagsStr), &r.Tags)
	}
	if compStr != "" && compStr != "null" {
		_ = json.Unmarshal([]byte(compStr), &r.CompanionFiles)
	}
	return nil
}

// SkillVersionRecord models an immutable content-addressed revision of a discovered skill.
type SkillVersionRecord struct {
	ID                 string            `json:"id" db:"id"`
	SkillID            string            `json:"skill_id" db:"skill_id"`
	SkillName          string            `json:"skill_name" db:"skill_name"`
	RevisionNumber     int               `json:"revision_number" db:"revision_number"`
	VersionLabel       string            `json:"version_label" db:"version_label"`
	DeclaredVersion    string            `json:"declared_version,omitempty" db:"declared_version"`
	ManifestPath       string            `json:"manifest_path" db:"manifest_path"`
	ManifestHash       string            `json:"manifest_hash" db:"manifest_hash"`
	ContentFingerprint string            `json:"content_fingerprint" db:"content_fingerprint"`
	Description        string            `json:"description,omitempty" db:"description"`
	Author             string            `json:"author,omitempty" db:"author"`
	Scope              string            `json:"scope,omitempty" db:"scope"`
	AgentHint          string            `json:"agent_hint,omitempty" db:"agent_hint"`
	Tags               []string          `json:"tags,omitempty" db:"tags"`
	CompanionFiles     []string          `json:"companion_files,omitempty" db:"companion_files"`
	Instructions       string            `json:"instructions,omitempty" db:"instructions"`
	LineCount          int               `json:"line_count" db:"line_count"`
	ParentVersionID    string            `json:"parent_version_id,omitempty" db:"parent_version_id"`
	ChangeSummary      string            `json:"change_summary,omitempty" db:"change_summary"`
	TrustStatus        string            `json:"trust_status" db:"trust_status"`
	Findings           []string          `json:"findings,omitempty" db:"findings"`
	Metadata           map[string]string `json:"metadata,omitempty" db:"metadata"`
	DiscoveredAt       time.Time         `json:"discovered_at" db:"discovered_at"`
	LastSeenAt         time.Time         `json:"last_seen_at" db:"last_seen_at"`
}

// PluginRecord models an entry in the installed plugin store inventory.
type PluginRecord struct {
	ID              string    `json:"id" db:"id"`
	PluginName      string    `json:"plugin_name" db:"plugin_name"`
	DisplayName     string    `json:"display_name" db:"display_name"`
	Version         string    `json:"version" db:"version"`
	Author          string    `json:"author" db:"author"`
	Description     string    `json:"description" db:"description"`
	Agent           string    `json:"agent" db:"agent"`
	ManifestPath    string    `json:"manifest_path" db:"manifest_path"`
	InstallPath     string    `json:"install_path" db:"install_path"`
	Enabled         bool      `json:"enabled" db:"enabled"`
	TrustStatus     string    `json:"trust_status" db:"trust_status"`
	SkillsCount     int       `json:"skills_count" db:"skills_count"`
	MCPServersCount int       `json:"mcp_servers_count" db:"mcp_servers_count"`
	RulesCount      int       `json:"rules_count" db:"rules_count"`
	HooksCount      int       `json:"hooks_count" db:"hooks_count"`
	Capabilities    string    `json:"capabilities" db:"capabilities"`
	FindingsCount   int       `json:"findings_count" db:"findings_count"`
	Findings        []string  `json:"findings" db:"findings"`
	SHA256Hash      string    `json:"sha256_hash" db:"sha256_hash"`
	DiscoveredAt    time.Time `json:"discovered_at" db:"discovered_at"`
	LastSeenAt      time.Time `json:"last_seen_at" db:"last_seen_at"`
}

// Scan scans a row into the PluginRecord.
func (r *PluginRecord) Scan(scanner RowScanner) error {
	var enabledInt int
	var discStr, lastStr, findingsStr string
	if err := scanner.Scan(
		&r.ID, &r.PluginName, &r.DisplayName, &r.Version, &r.Author, &r.Description,
		&r.Agent, &r.ManifestPath, &r.InstallPath, &enabledInt, &r.TrustStatus,
		&r.SkillsCount, &r.MCPServersCount, &r.RulesCount, &r.HooksCount,
		&r.Capabilities, &r.FindingsCount, &findingsStr, &r.SHA256Hash,
		&discStr, &lastStr,
	); err != nil {
		return err
	}
	r.Enabled = (enabledInt != 0)
	r.DiscoveredAt, _ = time.Parse(time.RFC3339Nano, discStr)
	r.LastSeenAt, _ = time.Parse(time.RFC3339Nano, lastStr)
	if findingsStr != "" && findingsStr != "null" {
		_ = json.Unmarshal([]byte(findingsStr), &r.Findings)
	}
	if r.Findings == nil {
		r.Findings = []string{}
	}
	return nil
}

// Row represents grouped count results (e.g., CountBy agent, tool, model).
type Row struct {
	Key string `json:"key" db:"key"`
	N   int    `json:"count" db:"count"`
}

// GroupCount is an alias for Row for modern naming standards.
type GroupCount = Row
