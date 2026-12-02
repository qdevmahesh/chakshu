package memory

import (
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/stats"
)

// Known memory file patterns and their default agent targets.
var targetAgentMap = map[string]string{
	"claude.md":               "claude",
	"claude.local.md":         "claude",
	"agents.md":               "universal",
	"agents.override.md":      "universal",
	"gemini.md":               "gemini",
	".cursorrules":            "cursor",
	"copilot-instructions.md": "codex",
	"memories.md":             "universal",
	"memory.md":               "universal",
}

// DiscoverMemoryBank discovers all persistent memory and rules files in the given workspace
// and optional user home directory.
func DiscoverMemoryBank(workspaceDir, homeDir string) ([]MemoryBankItem, error) {
	items := []MemoryBankItem{}
	seenPaths := make(map[string]bool)

	addFile := func(fpath, scope string) {
		if seenPaths[fpath] {
			return
		}
		if isMemoryFile(fpath) {
			seenPaths[fpath] = true
			if item, err := parseMemoryFile(fpath, scope); err == nil {
				items = append(items, item)
			}
		}
	}

	// 1. Scan workspace if provided
	if workspaceDir != "" {
		_ = filepath.WalkDir(workspaceDir, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			name := d.Name()
			if d.IsDir() {
				if name == ".git" || name == "node_modules" || name == "vendor" || name == ".next" || name == "dist" {
					return filepath.SkipDir
				}
				return nil
			}
			addFile(path, "workspace")
			return nil
		})
	}

	// 2. Scan global home directory paths
	if homeDir != "" {
		globalCandidateDirs := []string{
			filepath.Join(homeDir, ".claude"),
			filepath.Join(homeDir, ".claude", "memories"),
			filepath.Join(homeDir, ".claude", "rules"),
			filepath.Join(homeDir, ".gemini"),
			filepath.Join(homeDir, ".gemini", "rules"),
			filepath.Join(homeDir, ".cursor", "rules"),
			filepath.Join(homeDir, ".codex"),
		}

		for _, gdir := range globalCandidateDirs {
			entries, err := os.ReadDir(gdir)
			if err != nil {
				continue
			}
			for _, entry := range entries {
				if entry.IsDir() {
					continue
				}
				addFile(filepath.Join(gdir, entry.Name()), "global")
			}
		}

		// Scan Claude Code auto-memory: ~/.claude/projects/*/memory/*.md
		projectsDir := filepath.Join(homeDir, ".claude", "projects")
		if projEntries, err := os.ReadDir(projectsDir); err == nil {
			for _, pe := range projEntries {
				if !pe.IsDir() {
					continue
				}
				memDir := filepath.Join(projectsDir, pe.Name(), "memory")
				if memEntries, err := os.ReadDir(memDir); err == nil {
					for _, me := range memEntries {
						if me.IsDir() {
							continue
						}
						addFile(filepath.Join(memDir, me.Name()), "global")
					}
				}
			}
		}
	}

	return items, nil
}

func isMemoryFile(path string) bool {
	base := strings.ToLower(filepath.Base(path))
	ext := strings.ToLower(filepath.Ext(path))

	if base == "agents.md" || base == "agents.override.md" ||
		base == "claude.md" || base == "claude.local.md" ||
		base == "gemini.md" || base == ".cursorrules" ||
		base == "copilot-instructions.md" || base == "memories.md" || base == "memory.md" {
		return true
	}

	clean := filepath.ToSlash(path)
	if strings.Contains(clean, "/.cursor/rules/") && (ext == ".mdc" || ext == ".md") {
		return true
	}
	if strings.Contains(clean, "/.gemini/rules/") && (ext == ".md" || ext == ".txt") {
		return true
	}
	if (strings.Contains(clean, "/.agents/rules/") || strings.Contains(clean, "/.agent/rules/")) && (ext == ".md" || ext == ".txt") {
		return true
	}
	if (strings.Contains(clean, "/.claude/memories/") || strings.Contains(clean, "/.claude/rules/")) && (ext == ".md" || ext == ".txt") {
		return true
	}
	if strings.Contains(clean, "/.claude/projects/") && strings.Contains(clean, "/memory/") && (ext == ".md" || ext == ".txt") {
		return true
	}

	return false
}

func parseMemoryFile(path, scope string) (MemoryBankItem, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return MemoryBankItem{}, err
	}

	info, err := os.Stat(path)
	modTime := time.Now()
	if err == nil {
		modTime = info.ModTime()
	}

	content := string(data)
	lines := strings.Split(content, "\n")
	lineCount := len(lines)
	tokenCount := stats.EstimateTokens(content)

	base := strings.ToLower(filepath.Base(path))
	agentTarget, ok := targetAgentMap[base]
	if !ok {
		clean := filepath.ToSlash(path)
		if strings.Contains(clean, "claude") {
			agentTarget = "claude"
		} else if strings.Contains(clean, "gemini") {
			agentTarget = "gemini"
		} else if strings.Contains(clean, "cursor") {
			agentTarget = "cursor"
		} else if strings.Contains(clean, "copilot") || strings.Contains(clean, "codex") {
			agentTarget = "codex"
		} else {
			agentTarget = "universal"
		}
	}

	// Categorize rules
	categories := extractCategories(content)

	// Parse frontmatter (activation mode, globs, description) & markdown sections
	activationMode, globs, description := parseFrontmatter(content)
	sections := extractSections(content)
	memoryTier := classifyMemoryTier(path, scope)
	preview := RedactMemoryPreview(content, 4096)

	// Security audit
	auditStatus, findings := AuditMemoryContent(content, base)

	// Calculate cost per 100 turns (assuming standard blended prompt pricing ~$3.00/MTok)
	// (tokens * $3.00 / 1e6) * 100
	taxPer100Turns := (float64(tokenCount) * 3.0 / 1e6) * 100.0

	// Generate deterministic ID
	hasher := sha256.New()
	hasher.Write([]byte(path))
	id := hex.EncodeToString(hasher.Sum(nil))[:12]

	if categories == nil {
		categories = []string{}
	}
	if findings == nil {
		findings = []string{}
	}

	return MemoryBankItem{
		ID:                  id,
		Name:                filepath.Base(path),
		SourcePath:          path,
		Scope:               scope,
		MemoryTier:          memoryTier,
		AgentTarget:         agentTarget,
		ActivationMode:      activationMode,
		Globs:               globs,
		Description:         description,
		Sections:            sections,
		ContentPreview:      preview,
		TokenCount:          tokenCount,
		LineCount:           lineCount,
		TokenTaxPer100Turns: taxPer100Turns,
		LastModified:        modTime,
		RuleCategories:      categories,
		AuditStatus:         auditStatus,
		AuditFindings:       findings,
	}, nil
}

func classifyMemoryTier(path, scope string) string {
	clean := strings.ToLower(filepath.ToSlash(path))
	base := strings.ToLower(filepath.Base(path))

	if base == "memory.md" || base == "memories.md" || base == "claude.local.md" ||
		strings.Contains(clean, "/.claude/memories/") ||
		(strings.Contains(clean, "/.claude/projects/") && strings.Contains(clean, "/memory/")) {
		return "short_term"
	}
	if scope == "global" {
		return "user_preference"
	}
	return "workspace_rule"
}

func parseFrontmatter(content string) (activationMode string, globs []string, description string) {
	activationMode = "always_on"
	trimmed := strings.TrimSpace(content)
	if !strings.HasPrefix(trimmed, "---") {
		return activationMode, nil, ""
	}
	rest := trimmed[3:]
	endIdx := strings.Index(rest, "\n---")
	if endIdx < 0 {
		return activationMode, nil, ""
	}
	fm := rest[:endIdx]
	hasGlobs := false
	explicitAlways := false
	hasAlwaysField := false

	for _, line := range strings.Split(fm, "\n") {
		line = strings.TrimSpace(line)
		lower := strings.ToLower(line)
		if strings.HasPrefix(lower, "description:") {
			description = strings.Trim(strings.TrimSpace(line[len("description:"):]), `"'`)
		} else if strings.HasPrefix(lower, "alwaysapply:") {
			hasAlwaysField = true
			val := strings.ToLower(strings.TrimSpace(line[len("alwaysapply:"):]))
			if val == "true" {
				explicitAlways = true
			}
		} else if strings.HasPrefix(lower, "globs:") {
			raw := strings.TrimSpace(line[len("globs:"):])
			raw = strings.Trim(raw, `[]"' `)
			if raw != "" {
				hasGlobs = true
				for _, g := range strings.Split(raw, ",") {
					g = strings.Trim(strings.TrimSpace(g), `"'`)
					if g != "" {
						globs = append(globs, g)
					}
				}
			}
		}
	}

	if hasAlwaysField && !explicitAlways {
		if hasGlobs {
			activationMode = "conditional"
		} else {
			activationMode = "manual"
		}
	} else if !hasAlwaysField && hasGlobs {
		activationMode = "conditional"
	}
	return activationMode, globs, description
}

func extractSections(content string) []string {
	var sections []string
	seen := make(map[string]bool)
	inCode := false
	for _, line := range strings.Split(content, "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "```") {
			inCode = !inCode
			continue
		}
		if inCode || !strings.HasPrefix(trimmed, "#") {
			continue
		}
		title := strings.TrimSpace(strings.TrimLeft(trimmed, "#"))
		if title == "" || seen[title] {
			continue
		}
		seen[title] = true
		sections = append(sections, title)
		if len(sections) >= 10 {
			break
		}
	}
	return sections
}

// FilterApplicableRules marks each MemoryBankItem with AppliesToSession for the given agent
// and returns the subset of items + total token count that apply to the session.
func FilterApplicableRules(items []MemoryBankItem, agent string) ([]MemoryBankItem, int) {
	normAgent := strings.ToLower(strings.TrimSpace(agent))
	applicableTokens := 0
	out := make([]MemoryBankItem, len(items))
	for i, it := range items {
		applies := it.AgentTarget == "universal" || normAgent == "" ||
			strings.Contains(normAgent, it.AgentTarget) || strings.Contains(it.AgentTarget, normAgent)
		it.AppliesToSession = applies
		out[i] = it
		if applies && it.ActivationMode != "manual" {
			applicableTokens += it.TokenCount
		}
	}
	return out, applicableTokens
}

// ComputeTierSummary returns item counts and token totals grouped by MemoryTier.
func ComputeTierSummary(items []MemoryBankItem) (map[string]int, map[string]int) {
	counts := map[string]int{"user_preference": 0, "short_term": 0, "workspace_rule": 0}
	tokens := map[string]int{"user_preference": 0, "short_term": 0, "workspace_rule": 0}
	for _, it := range items {
		tier := it.MemoryTier
		if tier == "" {
			tier = "workspace_rule"
		}
		counts[tier]++
		tokens[tier] += it.TokenCount
	}
	return counts, tokens
}

func extractCategories(content string) []string {
	lower := strings.ToLower(content)
	catSet := make(map[string]bool)

	if strings.Contains(lower, "security") || strings.Contains(lower, "guardrail") ||
		strings.Contains(lower, "secret") || strings.Contains(lower, "boundary") {
		catSet["Security & Guardrails"] = true
	}
	if strings.Contains(lower, "test") || strings.Contains(lower, "build") ||
		strings.Contains(lower, "quality") || strings.Contains(lower, "vet") {
		catSet["Build & Test"] = true
	}
	if strings.Contains(lower, "format") || strings.Contains(lower, "style") ||
		strings.Contains(lower, "lint") || strings.Contains(lower, "convention") {
		catSet["Code Style & Conventions"] = true
	}
	if strings.Contains(lower, "architecture") || strings.Contains(lower, "directory") ||
		strings.Contains(lower, "subsystem") || strings.Contains(lower, "structure") {
		catSet["Architecture & Layout"] = true
	}
	if strings.Contains(lower, "subagent") || strings.Contains(lower, "swarm") ||
		strings.Contains(lower, "persona") || strings.Contains(lower, "workflow") {
		catSet["Multi-Agent & Personas"] = true
	}

	if len(catSet) == 0 {
		catSet["General Instructions"] = true
	}

	res := []string{}
	for c := range catSet {
		res = append(res, c)
	}
	return res
}
