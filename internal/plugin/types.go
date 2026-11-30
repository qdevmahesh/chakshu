package plugin

import (
	"encoding/json"
	"fmt"
)

// Manifest models standard plugin.json / gemini-extension.json files.
type Manifest struct {
	Name        string `json:"name"`
	DisplayName string `json:"display_name,omitempty"`
	Version     string `json:"version,omitempty"`
	Description string `json:"description,omitempty"`
	Author      any    `json:"author,omitempty"` // string or object {"name": "...", "url": "..."}
	Homepage    string `json:"homepage,omitempty"`
	Repository  any    `json:"repository,omitempty"` // string or object {"type": "git", "url": "..."}
	License     string `json:"license,omitempty"`
	Disabled    bool   `json:"disabled,omitempty"`
}

// AuthorString parses and formats the author field into a clean string.
func (m Manifest) AuthorString() string {
	if m.Author == nil {
		return ""
	}
	switch v := m.Author.(type) {
	case string:
		return v
	case map[string]any:
		if name, ok := v["name"].(string); ok {
			return name
		}
	}
	return fmt.Sprint(m.Author)
}

// RepositoryString parses and formats the repository field into a clean URL.
func (m Manifest) RepositoryString() string {
	if m.Repository == nil {
		return ""
	}
	switch v := m.Repository.(type) {
	case string:
		return v
	case map[string]any:
		if urlStr, ok := v["url"].(string); ok {
			return urlStr
		}
	}
	return fmt.Sprint(m.Repository)
}

// BundleCapabilities catalogs components bundled inside the plugin.
type BundleCapabilities struct {
	Skills     []string `json:"skills"`      // Names of bundled skills
	Rules      []string `json:"rules"`       // List of rule filenames (e.g. AGENTS.md)
	MCPServers []string `json:"mcp_servers"` // Names of exposed MCP servers
	Hooks      []string `json:"hooks"`       // Event types hooked (e.g. pre-tool, post-tool)
}

// ToJSON serializes BundleCapabilities to a compact JSON string.
func (c BundleCapabilities) ToJSON() string {
	b, err := json.Marshal(c)
	if err != nil {
		return "{}"
	}
	return string(b)
}

// ParseCapabilities deserializes BundleCapabilities from a JSON string.
func ParseCapabilities(raw string) BundleCapabilities {
	var c BundleCapabilities
	if raw == "" || raw == "null" {
		return BundleCapabilities{Skills: []string{}, Rules: []string{}, MCPServers: []string{}, Hooks: []string{}}
	}
	_ = json.Unmarshal([]byte(raw), &c)
	if c.Skills == nil {
		c.Skills = []string{}
	}
	if c.Rules == nil {
		c.Rules = []string{}
	}
	if c.MCPServers == nil {
		c.MCPServers = []string{}
	}
	if c.Hooks == nil {
		c.Hooks = []string{}
	}
	return c
}

// AuditReport models findings from static security analysis of a plugin bundle.
type AuditReport struct {
	TrustStatus   string   `json:"trust_status"` // "verified", "flagged", "untrusted"
	Findings      []string `json:"findings"`
	FindingsCount int      `json:"findings_count"`
	SHA256Hash    string   `json:"sha256_hash"`
}
