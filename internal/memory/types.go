package memory

import "time"

// ModelContextLimits maps known model names or prefix patterns to maximum context window tokens.
var ModelContextLimits = map[string]int{
	// Anthropic
	"claude-3-5-sonnet": 200000,
	"claude-3-7-sonnet": 200000,
	"claude-3-opus":     200000,
	"claude-3-haiku":    200000,
	"claude-3-5-haiku":  200000,
	"claude":            200000,

	// Google Gemini
	"gemini-1.5-pro":   2000000,
	"gemini-2.0-pro":   2000000,
	"gemini-2.5-pro":   1048576,
	"gemini-1.5-flash": 1000000,
	"gemini-2.0-flash": 1048576,
	"gemini-3.8-flash": 1048576,
	"gemini":           1048576,

	// OpenAI
	"gpt-4o":      128000,
	"gpt-4o-mini": 128000,
	"o1":          200000,
	"o1-mini":     128000,
	"o3-mini":     200000,
	"codex":       128000,

	// Multi-harness defaults
	"cursor":     200000,
	"windsurf":   200000,
	"aider":      128000,
	"copilot":    128000,
	"kiro":       200000,
	"vibe":       128000,
	"auggie":     200000,
	"gitlab-duo": 200000,
	"warp":       200000,
	"opencode":   200000,
	"goose":      200000,
	"cline":      200000,
	"kilocode":   200000,
	"openhands":  128000,
	"pi":         200000,
	"crush":      200000,
	"continue":   200000,

	// Default fallback
	"default": 128000,
}

// ContextSaturationReport holds the analytical context window utilization metrics for a session.
type ContextSaturationReport struct {
	Model                 string  `json:"model"`
	ContextCapacityTokens int     `json:"context_capacity_tokens"`
	CurrentContextTokens  int     `json:"current_context_tokens"`
	PeakContextTokens     int     `json:"peak_context_tokens"`
	UtilizationPercent    float64 `json:"utilization_percent"`
	Status                string  `json:"status"` // "optimal", "elevated", "critical"
	TurnsToExhaustion     int     `json:"turns_to_exhaustion"`
	CompactionEventsCount int     `json:"compaction_events_count"`
	EstimatedTokens       bool    `json:"estimated_tokens"`
}

// MemoryTrajectoryPoint represents one step in the context growth timeline.
type MemoryTrajectoryPoint struct {
	StepIndex        int       `json:"step_index"`
	CallID           string    `json:"call_id"`
	Timestamp        time.Time `json:"timestamp"`
	Tool             string    `json:"tool"`
	Target           string    `json:"target,omitempty"`
	TurnTokens       int       `json:"turn_tokens"`
	CumulativeTokens int       `json:"cumulative_tokens"`
	IsSpike          bool      `json:"is_spike"`
	SpikeReason      string    `json:"spike_reason,omitempty"`
}

// ContextFileEntry summarizes a file read into the session's working context.
type ContextFileEntry struct {
	Path            string `json:"path"`
	Tokens          int    `json:"tokens"`
	ReadCount       int    `json:"read_count"`
	RedundantTokens int    `json:"redundant_tokens"`
	FirstTurn       int    `json:"first_turn"`
	LastTurn        int    `json:"last_turn"`
}

// MemoryMutation records an in-session write/edit/delete to a memory or rule file.
type MemoryMutation struct {
	StepIndex  int       `json:"step_index"`
	CallID     string    `json:"call_id"`
	Timestamp  time.Time `json:"timestamp"`
	Tool       string    `json:"tool"`
	TargetPath string    `json:"target_path"`
	Action     string    `json:"action"` // "created" | "updated" | "deleted"
}

// CompactionEvent records a detected context window compaction / truncation.
type CompactionEvent struct {
	StepIndex     int       `json:"step_index"`
	Timestamp     time.Time `json:"timestamp"`
	BeforeTokens  int       `json:"before_tokens"`
	AfterTokens   int       `json:"after_tokens"`
	DroppedTokens int       `json:"dropped_tokens"`
}

// MemoryComposition breaks down what types of content occupy context memory.
type MemoryComposition struct {
	ToolOutputTokens     int     `json:"tool_output_tokens"`
	ToolOutputPercent    float64 `json:"tool_output_percent"`
	RulesAndSystemTokens int     `json:"rules_system_tokens"`
	RulesSystemPercent   float64 `json:"rules_system_percent"`
	UserPromptTokens     int     `json:"user_prompt_tokens"`
	UserPromptPercent    float64 `json:"user_prompt_percent"`
	AgentOutputTokens    int     `json:"agent_output_tokens"`
	AgentOutputPercent   float64 `json:"agent_output_percent"`
	TotalTokens          int     `json:"total_tokens"`
}

// MemoryBankItem represents a persistent long-term memory or rules artifact.
type MemoryBankItem struct {
	ID                  string    `json:"id"`
	Name                string    `json:"name"`
	SourcePath          string    `json:"source_path"`
	Scope               string    `json:"scope"`           // "workspace" | "global"
	MemoryTier          string    `json:"memory_tier"`     // "user_preference" | "short_term" | "workspace_rule"
	AgentTarget         string    `json:"agent_target"`    // "universal", "claude", "gemini", "cursor", "codex"
	ActivationMode      string    `json:"activation_mode"` // "always_on" | "conditional" | "manual"
	Globs               []string  `json:"globs,omitempty"`
	Description         string    `json:"description,omitempty"`
	Sections            []string  `json:"sections,omitempty"`
	ContentPreview      string    `json:"content_preview,omitempty"`
	AppliesToSession    bool      `json:"applies_to_session,omitempty"`
	TokenCount          int       `json:"token_count"`
	LineCount           int       `json:"line_count"`
	TokenTaxPer100Turns float64   `json:"token_tax_per_100_turns"`
	LastModified        time.Time `json:"last_modified"`
	RuleCategories      []string  `json:"rule_categories"`
	AuditStatus         string    `json:"audit_status"` // "verified", "flagged"
	AuditFindings       []string  `json:"audit_findings"`
}

// SessionMemoryDetail combines context, composition, hotspots, and persistent memory for a session.
type SessionMemoryDetail struct {
	SessionID           string                  `json:"session_id"`
	ContextReport       ContextSaturationReport `json:"context_report"`
	Trajectory          []MemoryTrajectoryPoint `json:"trajectory"`
	Composition         MemoryComposition       `json:"composition"`
	BloatHotspots       []MemoryTrajectoryPoint `json:"bloat_hotspots"`
	FilesInContext      []ContextFileEntry      `json:"files_in_context,omitempty"`
	RedundantReadTokens int                     `json:"redundant_read_tokens"`
	MemoryMutations     []MemoryMutation        `json:"memory_mutations,omitempty"`
	CompactionEvents    []CompactionEvent       `json:"compaction_events,omitempty"`
	PersistentRules     []MemoryBankItem        `json:"persistent_rules"`
	TotalRuleTokens     int                     `json:"total_rule_tokens"`
	TotalRuleTaxUSD     float64                 `json:"total_rule_tax_usd"`
	Conflicts           []string                `json:"conflicts,omitempty"`
	Recommendations     []string                `json:"recommendations,omitempty"`
}

// GlobalMemoryOverview combines memory analytics across the entire environment.
type GlobalMemoryOverview struct {
	PersistentMemoryBank []MemoryBankItem `json:"persistent_memory_bank"`
	TotalMemoryFiles     int              `json:"total_memory_files"`
	TotalMemoryTokens    int              `json:"total_memory_tokens"`
	TotalMemoryTaxUSD    float64          `json:"total_memory_tax_usd"`
	FlaggedMemoryFiles   int              `json:"flagged_memory_files"`
	ActiveProcessesCount int              `json:"active_processes_count"`
	TotalProcessRSSMB    float64          `json:"total_process_rss_mb"`
	Conflicts            []string         `json:"conflicts,omitempty"`
	TierCounts           map[string]int   `json:"tier_counts,omitempty"`
	TierTokens           map[string]int   `json:"tier_tokens,omitempty"`
}
