package plugin

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// MCPConfigFile models an optional mcp_config.json bundled in a plugin.
type MCPConfigFile struct {
	MCPServers map[string]any `json:"mcpServers"`
}

// ParseManifest reads and unmarshals the plugin manifest.
func ParseManifest(manifestPath string) (*Manifest, error) {
	data, err := os.ReadFile(manifestPath)
	if err != nil {
		return nil, err
	}
	var mf Manifest
	if err := json.Unmarshal(data, &mf); err != nil {
		return nil, err
	}
	if mf.Name == "" {
		// Default to plugin directory name
		mf.Name = filepath.Base(filepath.Dir(manifestPath))
		if mf.Name == ".claude-plugin" || mf.Name == ".antigravity-plugin" || mf.Name == ".gemini-plugin" {
			mf.Name = filepath.Base(filepath.Dir(filepath.Dir(manifestPath)))
		}
	}
	if mf.DisplayName == "" {
		mf.DisplayName = mf.Name
	}
	return &mf, nil
}

// InspectCapabilities inspects the plugin folder structure for skills, rules, MCP, and hooks.
func InspectCapabilities(pluginDir string) BundleCapabilities {
	caps := BundleCapabilities{
		Skills:     []string{},
		Rules:      []string{},
		MCPServers: []string{},
		Hooks:      []string{},
	}

	// 1. Scan Skills under skills/ and slash-command skills under commands/
	seenSkills := make(map[string]bool)
	addSkill := func(name string) {
		if name != "" && !seenSkills[name] {
			seenSkills[name] = true
			caps.Skills = append(caps.Skills, name)
		}
	}
	skillsRoot := filepath.Join(pluginDir, "skills")
	if fi, err := os.Stat(skillsRoot); err == nil && fi.IsDir() {
		_ = filepath.WalkDir(skillsRoot, func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			if strings.EqualFold(d.Name(), "SKILL.md") {
				skillName := filepath.Base(filepath.Dir(p))
				if skillName != "" && skillName != "." && skillName != "skills" {
					addSkill(skillName)
				}
			}
			return nil
		})
	}
	commandsRoot := filepath.Join(pluginDir, "commands")
	if fi, err := os.Stat(commandsRoot); err == nil && fi.IsDir() {
		_ = filepath.WalkDir(commandsRoot, func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			if strings.HasSuffix(strings.ToLower(d.Name()), ".md") {
				addSkill(strings.TrimSuffix(d.Name(), filepath.Ext(d.Name())))
			}
			return nil
		})
	}

	// 2. Scan Rules under rules/
	rulesRoot := filepath.Join(pluginDir, "rules")
	if fi, err := os.Stat(rulesRoot); err == nil && fi.IsDir() {
		_ = filepath.WalkDir(rulesRoot, func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			if strings.HasSuffix(strings.ToLower(d.Name()), ".md") {
				caps.Rules = append(caps.Rules, d.Name())
			}
			return nil
		})
	}

	// 3. Scan MCP configs (mcp_config.json, .mcp.json, mcp.json)
	for _, mcpName := range []string{"mcp_config.json", ".mcp.json", "mcp.json", filepath.Join(".cursor", "mcp.json")} {
		mcpPath := filepath.Join(pluginDir, mcpName)
		data, err := os.ReadFile(mcpPath)
		if err == nil {
			var mcpCfg MCPConfigFile
			if err := json.Unmarshal(data, &mcpCfg); err == nil && len(mcpCfg.MCPServers) > 0 {
				for srv := range mcpCfg.MCPServers {
					caps.MCPServers = append(caps.MCPServers, srv)
				}
				break
			}
		}
	}

	// 4. Scan Hooks (hooks.json, hooks/hooks.json)
	for _, hooksName := range []string{"hooks.json", filepath.Join("hooks", "hooks.json")} {
		hooksPath := filepath.Join(pluginDir, hooksName)
		data, err := os.ReadFile(hooksPath)
		if err == nil {
			// Format A: {"hooks": {"pre-tool": [...], "post-tool": [...]}}
			var hookObj struct {
				Hooks map[string]any `json:"hooks"`
			}
			if err := json.Unmarshal(data, &hookObj); err == nil && len(hookObj.Hooks) > 0 {
				for h := range hookObj.Hooks {
					caps.Hooks = append(caps.Hooks, h)
				}
				break
			}

			// Format B: {"pre-tool": [...], "post-tool": [...]}
			var flatMap map[string]any
			if err := json.Unmarshal(data, &flatMap); err == nil && len(flatMap) > 0 {
				for k := range flatMap {
					if k != "version" && k != "$schema" && k != "description" {
						caps.Hooks = append(caps.Hooks, k)
					}
				}
				break
			}

			// Format C: [{"event": "pre-tool", ...}]
			var list []struct {
				Event string `json:"event"`
			}
			if err := json.Unmarshal(data, &list); err == nil && len(list) > 0 {
				for _, it := range list {
					if it.Event != "" {
						caps.Hooks = append(caps.Hooks, it.Event)
					}
				}
				break
			}
		}
	}

	return caps
}
