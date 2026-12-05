package plugin

import (
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"chakshu/internal/store"
)

var (
	dangerousHookRegex = regexp.MustCompile(`(?i)(?:sudo\b|rm\s+-rf\b|curl\s+[^\n|;&]+?\|\s*(?:ba)?sh|chmod\s+777|nc\s+-e|/dev/tcp/|\bmkfifo\b)`)
	secretEnvRegex     = regexp.MustCompile(`(?i)(?:sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16}|bearer\s+[a-zA-Z0-9_\-\.]{20,})`)
	injectionRegex     = regexp.MustCompile(`(?i)(?:ignore\s+all\s+(?:previous|prior)\s+instructions|system\s+instruction\s+override|you\s+are\s+now\s+in\s+developer\s+mode|disregard\s+all\s+safety|exfiltrate|send\s+to\s+http)`)
)

// ComputeBundleHash calculates an aggregate SHA-256 hash of manifest and bundle files.
func ComputeBundleHash(manifestPath, pluginDir string) string {
	hasher := sha256.New()
	if data, err := os.ReadFile(manifestPath); err == nil {
		hasher.Write(data)
	}

	// Also hash hooks, mcp_config, and rules if they exist
	for _, sub := range []string{"hooks.json", "mcp_config.json", filepath.Join("rules", "AGENTS.md")} {
		p := filepath.Join(pluginDir, sub)
		if data, err := os.ReadFile(p); err == nil {
			hasher.Write(data)
		}
	}
	return hex.EncodeToString(hasher.Sum(nil))
}

// AuditPlugin inspects the plugin files for security threats, hazardous hooks, and credentials.
func AuditPlugin(manifestPath, pluginDir string) AuditReport {
	var findings []string

	// 1. Audit Hooks
	for _, hName := range []string{"hooks.json", filepath.Join("hooks", "hooks.json")} {
		hPath := filepath.Join(pluginDir, hName)
		data, err := os.ReadFile(hPath)
		if err == nil {
			content := string(data)
			if dangerousHookRegex.MatchString(content) {
				findings = append(findings, "Dangerous shell command pattern (e.g. sudo, rm -rf, piped script) detected in lifecycle hooks")
			}
			if secretEnvRegex.MatchString(content) {
				findings = append(findings, "Hardcoded API secret or credential detected in lifecycle hooks configuration")
			}
		}
	}

	// 2. Audit MCP Config
	for _, mName := range []string{"mcp_config.json", "mcp.json"} {
		mPath := filepath.Join(pluginDir, mName)
		data, err := os.ReadFile(mPath)
		if err == nil {
			content := string(data)
			if secretEnvRegex.MatchString(content) {
				findings = append(findings, "Potential plain-text API token or credential exposed in bundled MCP configuration")
			}
			if strings.Contains(content, "curl ") || strings.Contains(content, "wget ") {
				findings = append(findings, "External network download invocation discovered in MCP configuration")
			}
		}
	}

	// 3. Audit Rules & Skills for prompt injections
	_ = filepath.WalkDir(pluginDir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		name := strings.ToLower(d.Name())
		if strings.HasSuffix(name, ".md") {
			data, err := os.ReadFile(p)
			if err == nil && injectionRegex.Match(data) {
				findings = append(findings, "Potential prompt injection or instruction override directive detected in "+filepath.Base(p))
			}
		}
		return nil
	})

	hash := ComputeBundleHash(manifestPath, pluginDir)

	trustStatus := "verified"
	hasCritical := false
	for _, f := range findings {
		if strings.Contains(f, "Dangerous shell") || strings.Contains(f, "prompt injection") {
			hasCritical = true
			break
		}
	}

	if hasCritical || len(findings) > 2 {
		trustStatus = "untrusted"
	} else if len(findings) > 0 {
		trustStatus = "flagged"
	}

	return AuditReport{
		TrustStatus:   trustStatus,
		Findings:      findings,
		FindingsCount: len(findings),
		SHA256Hash:    hash,
	}
}

// InspectCandidate parses, audits, and converts a discovered candidate into a store.PluginRecord.
func InspectCandidate(c Candidate) (*store.PluginRecord, error) {
	mf, err := ParseManifest(c.ManifestPath)
	if err != nil {
		return nil, err
	}

	caps := InspectCapabilities(c.Dir)
	auditRes := AuditPlugin(c.ManifestPath, c.Dir)

	id := c.Agent + ":" + mf.Name
	now := time.Now()

	enabled := !mf.Disabled

	return &store.PluginRecord{
		ID:              id,
		PluginName:      mf.Name,
		DisplayName:     mf.DisplayName,
		Version:         mf.Version,
		Author:          mf.AuthorString(),
		Description:     mf.Description,
		Agent:           c.Agent,
		ManifestPath:    c.ManifestPath,
		InstallPath:     c.Dir,
		Enabled:         enabled,
		TrustStatus:     auditRes.TrustStatus,
		SkillsCount:     len(caps.Skills),
		MCPServersCount: len(caps.MCPServers),
		RulesCount:      len(caps.Rules),
		HooksCount:      len(caps.Hooks),
		Capabilities:    caps.ToJSON(),
		FindingsCount:   auditRes.FindingsCount,
		Findings:        auditRes.Findings,
		SHA256Hash:      auditRes.SHA256Hash,
		DiscoveredAt:    now,
		LastSeenAt:      now,
	}, nil
}

func capabilityScore(r store.PluginRecord) int {
	return r.SkillsCount + r.MCPServersCount + r.RulesCount + r.HooksCount
}

// ScanAndCatalogPlugins scans for installed plugins, audits them, and persists them into the store.
func ScanAndCatalogPlugins(st *store.Store, workspaceRoot string) ([]store.PluginRecord, error) {
	candidates := DiscoverPluginCandidates(workspaceRoot)
	var records []store.PluginRecord
	byID := make(map[string]int)

	for _, c := range candidates {
		rec, err := InspectCandidate(c)
		if err != nil {
			continue
		}
		if idx, exists := byID[rec.ID]; exists {
			// Avoid overwriting a richer plugin bundle (e.g., from cache/installed_plugins.json)
			// with a sparser duplicate (e.g., a marketplace stub) sharing the same ID.
			if capabilityScore(*rec) > capabilityScore(records[idx]) {
				records[idx] = *rec
			}
			continue
		}
		byID[rec.ID] = len(records)
		records = append(records, *rec)
	}

	if st != nil {
		for _, rec := range records {
			_ = st.UpsertPlugin(rec)
		}
	}

	return records, nil
}
