package mcp

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"chakshu/internal/store"
)

// ServerConfig represents the JSON-RPC command configuration for one MCP server.
type ServerConfig struct {
	Command string            `json:"command"`
	Args    []string          `json:"args"`
	Env     map[string]string `json:"env"`
}

// ConfigFile models standard Claude/Cursor mcp.json and ~/.claude.json files.
type ConfigFile struct {
	MCPServers map[string]ServerConfig `json:"mcpServers"`
	Projects   map[string]struct {
		MCPServers map[string]ServerConfig `json:"mcpServers"`
	} `json:"projects"`
}

// DiscoverConfigFiles searches well-known agent directories for MCP configuration files.
func DiscoverConfigFiles(workspaceRoot string) []string {
	var candidates []string

	home, err := os.UserHomeDir()
	if err == nil && home != "" {
		candidates = append(candidates,
			filepath.Join(home, ".claude.json"),
			filepath.Join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json"),
			filepath.Join(home, ".claude", "claude_desktop_config.json"),
			filepath.Join(home, ".cursor", "mcp.json"),
			filepath.Join(home, ".config", "claude", "claude_desktop_config.json"),
		)
	}

	if workspaceRoot != "" {
		candidates = append(candidates,
			filepath.Join(workspaceRoot, ".cursor", "mcp.json"),
			filepath.Join(workspaceRoot, "mcp.json"),
			filepath.Join(workspaceRoot, ".mcp.json"),
		)
	}

	var found []string
	seen := make(map[string]bool)
	for _, path := range candidates {
		clean := filepath.Clean(path)
		if seen[clean] {
			continue
		}
		seen[clean] = true
		if fi, err := os.Stat(clean); err == nil && !fi.IsDir() {
			found = append(found, clean)
		}
	}
	return found
}

// ScanAndCatalog inspects all found MCP config files and persists records to the store.
func ScanAndCatalog(st *store.Store, workspaceRoot string) ([]store.MCPServerRecord, error) {
	paths := DiscoverConfigFiles(workspaceRoot)
	return ScanConfigPaths(st, paths)
}

// ScanConfigPaths inspects explicit MCP config file paths, pins SHA-256 hashes,
// and flags schema/config drift when an existing server definition changes.
func ScanConfigPaths(st *store.Store, paths []string) ([]store.MCPServerRecord, error) {
	var records []store.MCPServerRecord
	now := time.Now()

	prevHashes := make(map[string]string)
	if st != nil {
		if existing, err := st.ListMCPServers(); err == nil {
			for _, ex := range existing {
				if ex.SchemaHash != "" {
					prevHashes[ex.ID] = ex.SchemaHash
				}
			}
		}
	}

	for _, p := range paths {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}

		var cfg ConfigFile
		if err := json.Unmarshal(data, &cfg); err != nil {
			continue
		}

		merged := make(map[string]ServerConfig)
		for k, v := range cfg.MCPServers {
			merged[k] = v
		}
		for _, proj := range cfg.Projects {
			for k, v := range proj.MCPServers {
				if _, exists := merged[k]; !exists {
					merged[k] = v
				}
			}
		}

		for serverName, sc := range merged {
			fullCmd := strings.TrimSpace(sc.Command + " " + strings.Join(sc.Args, " "))
			auditRes := AuditServerDetails(sc)
			schemaHash := computeServerHash(serverName, sc)

			drift := false
			flags := append([]string(nil), auditRes.Flags...)
			trustStatus := auditRes.TrustStatus
			if oldHash, ok := prevHashes[serverName]; ok && oldHash != schemaHash {
				drift = true
				trustStatus = "flagged"
				flags = append(flags, fmt.Sprintf("MCP config/schema drift detected (pinned %s -> %s)", oldHash[:12], schemaHash[:12]))
			}

			rec := store.MCPServerRecord{
				ID:              serverName,
				ServerName:      serverName,
				Command:         fullCmd,
				ConfigPath:      p,
				TrustStatus:     trustStatus,
				EnvSecretsCount: auditRes.EnvSecretsCount,
				Flags:           flags,
				EnvVars:         auditRes.EnvVars,
				Args:            sc.Args,
				Recommendations: auditRes.Recommendations,
				DiscoveredAt:    now,
				LastSeenAt:      now,
				SchemaHash:      schemaHash,
				SchemaDrift:     drift,
			}

			if st != nil {
				_ = st.UpsertMCPServer(rec)
				if drift {
					_ = st.SaveIncident(store.Incident{
						ID:             fmt.Sprintf("inc_mcp_drift_%s", serverName),
						SessionID:      "mcp_supply_chain",
						Title:          fmt.Sprintf("MCP schema drift detected for %s", serverName),
						Severity:       "HIGH",
						Status:         "OPEN",
						ThreatCategory: "mcp_schema_drift",
						Summary:        fmt.Sprintf("MCP server %q definition changed on disk (%s -> %s)", serverName, prevHashes[serverName][:12], schemaHash[:12]),
						TargetResource: p,
						Tool:           serverName,
						PayloadPreview: fullCmd,
						CreatedAt:      now,
						UpdatedAt:      now,
					})
				}
			}
			records = append(records, rec)
		}
	}

	return records, nil
}

func computeServerHash(name string, sc ServerConfig) string {
	envKeys := make([]string, 0, len(sc.Env))
	for k := range sc.Env {
		envKeys = append(envKeys, k)
	}
	sort.Strings(envKeys)

	var envPairs []string
	for _, k := range envKeys {
		envPairs = append(envPairs, k+"="+sc.Env[k])
	}

	canonical, _ := json.Marshal(struct {
		Name    string   `json:"name"`
		Command string   `json:"command"`
		Args    []string `json:"args"`
		Env     []string `json:"env"`
	}{
		Name:    name,
		Command: sc.Command,
		Args:    sc.Args,
		Env:     envPairs,
	})
	sum := sha256.Sum256(canonical)
	return hex.EncodeToString(sum[:])
}
