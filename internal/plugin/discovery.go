package plugin

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
)

// Candidate represents an identified plugin folder and its source agent ecosystem.
type Candidate struct {
	Dir          string
	ManifestPath string
	Agent        string
}

// manifestFiles lists the manifest filenames recognized in plugin roots.
var manifestFiles = []string{
	"plugin.json",
	"gemini-extension.json",
	filepath.Join(".claude-plugin", "plugin.json"),
	filepath.Join(".antigravity-plugin", "plugin.json"),
	filepath.Join(".gemini-plugin", "plugin.json"),
}

// DiscoverPluginCandidates scans well-known workspace and global user directories for installed plugins.
func DiscoverPluginCandidates(workspaceRoot string) []Candidate {
	var candidates []Candidate
	seen := make(map[string]bool)

	addCandidate := func(dir, manifestPath, agent string) {
		cleanDir := filepath.Clean(dir)
		if seen[cleanDir] {
			return
		}
		seen[cleanDir] = true
		candidates = append(candidates, Candidate{
			Dir:          cleanDir,
			ManifestPath: filepath.Clean(manifestPath),
			Agent:        agent,
		})
	}

	checkDirForPlugin := func(dir, defaultAgent string) {
		for _, mf := range manifestFiles {
			p := filepath.Join(dir, mf)
			if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
				agent := defaultAgent
				if strings.Contains(p, ".claude-plugin") || strings.Contains(dir, ".claude") {
					agent = "claude-code"
				} else if strings.Contains(p, "gemini-extension.json") || strings.Contains(p, ".gemini-plugin") || strings.Contains(dir, ".gemini") {
					agent = "gemini"
				} else if strings.Contains(p, ".antigravity-plugin") || strings.Contains(dir, ".agents") {
					agent = "antigravity"
				} else if strings.Contains(dir, ".cursor") {
					agent = "cursor"
				}
				addCandidate(dir, p, agent)
				return
			}
		}
	}

	scanPluginContainers := func(containerDir, defaultAgent string) {
		entries, err := os.ReadDir(containerDir)
		if err != nil {
			return
		}
		for _, e := range entries {
			if e.IsDir() {
				subDir := filepath.Join(containerDir, e.Name())
				checkDirForPlugin(subDir, defaultAgent)
			}
		}
	}

	// 1. Workspace discovery
	if workspaceRoot != "" {
		scanPluginContainers(filepath.Join(workspaceRoot, ".agents", "plugins"), "antigravity")
		scanPluginContainers(filepath.Join(workspaceRoot, ".agent", "plugins"), "antigravity")
		scanPluginContainers(filepath.Join(workspaceRoot, "plugins"), "workspace")
		scanPluginContainers(filepath.Join(workspaceRoot, ".claude", "plugins"), "claude-code")
		scanPluginContainers(filepath.Join(workspaceRoot, ".cursor", "extensions"), "cursor")

		// Also check root if workspace itself is a plugin
		checkDirForPlugin(workspaceRoot, "workspace")

		// Check declared plugins.json in workspace
		readDeclaredPlugins(filepath.Join(workspaceRoot, ".agents", "plugins.json"), workspaceRoot, "antigravity", addCandidate)
		readDeclaredPlugins(filepath.Join(workspaceRoot, "plugins.json"), workspaceRoot, "workspace", addCandidate)
	}

	// 2. Global user home discovery
	home, err := os.UserHomeDir()
	if err == nil && home != "" {
		scanPluginContainers(filepath.Join(home, ".gemini", "plugins"), "gemini")
		scanPluginContainers(filepath.Join(home, ".gemini", "antigravity-cli", "plugins"), "antigravity")
		scanPluginContainers(filepath.Join(home, ".claude", "plugins"), "claude-code")
		scanPluginContainers(filepath.Join(home, ".config", "claude", "plugins"), "claude-code")
		scanPluginContainers(filepath.Join(home, ".cursor", "extensions"), "cursor")
		scanPluginContainers(filepath.Join(home, ".cursor", "plugins"), "cursor")

		readInstalledPluginsJSON(filepath.Join(home, ".claude", "plugins", "installed_plugins.json"), "claude-code", checkDirForPlugin)
		scanNestedPlugins(filepath.Join(home, ".claude", "plugins", "cache"), "claude-code", checkDirForPlugin)
		scanNestedPlugins(filepath.Join(home, ".claude", "plugins", "marketplaces"), "claude-code", checkDirForPlugin)
		readDeclaredPlugins(filepath.Join(home, ".gemini", "config", "plugins.json"), home, "gemini", addCandidate)
	}

	return candidates
}

// readInstalledPluginsJSON parses Claude Code's ~/.claude/plugins/installed_plugins.json
// (mapping "name@marketplace" -> [{"installPath": "..."}] or {"installPath": "..."}).
func readInstalledPluginsJSON(configPath, defaultAgent string, checkFn func(dir, defaultAgent string)) {
	data, err := os.ReadFile(configPath)
	if err != nil {
		return
	}
	var root struct {
		Plugins map[string]json.RawMessage `json:"plugins"`
	}
	if err := json.Unmarshal(data, &root); err != nil {
		return
	}
	for _, raw := range root.Plugins {
		var list []struct {
			InstallPath string `json:"installPath"`
		}
		if json.Unmarshal(raw, &list) == nil && len(list) > 0 {
			for _, item := range list {
				if item.InstallPath != "" {
					checkFn(item.InstallPath, defaultAgent)
				}
			}
			continue
		}
		var single struct {
			InstallPath string `json:"installPath"`
		}
		if json.Unmarshal(raw, &single) == nil && single.InstallPath != "" {
			checkFn(single.InstallPath, defaultAgent)
		}
	}
}

// scanNestedPlugins walks marketplace/cache directories (e.g. ~/.claude/plugins/cache/<mkt>/<plugin>/<ver>)
// to discover nested plugin manifests.
func scanNestedPlugins(rootDir, defaultAgent string, checkFn func(dir, defaultAgent string)) {
	if _, err := os.Stat(rootDir); err != nil {
		return
	}
	_ = filepath.WalkDir(rootDir, func(p string, d os.DirEntry, err error) error {
		if err != nil || !d.IsDir() {
			return nil
		}
		base := d.Name()
		if base == "node_modules" || base == ".git" {
			return filepath.SkipDir
		}
		checkFn(p, defaultAgent)
		return nil
	})
}

// readDeclaredPlugins reads a plugins.json configuration referencing plugins by path or object.
func readDeclaredPlugins(configPath, baseDir, defaultAgent string, addFn func(dir, manifestPath, agent string)) {
	data, err := os.ReadFile(configPath)
	if err != nil {
		return
	}

	// Format A: {"plugins": {"plugin-name": {"path": "...", "enabled": true}}}
	// Format B: {"plugins": ["/path/to/plugin"]}
	var mapFormat struct {
		Plugins map[string]struct {
			Path    string `json:"path"`
			Enabled *bool  `json:"enabled"`
		} `json:"plugins"`
	}
	if err := json.Unmarshal(data, &mapFormat); err == nil && len(mapFormat.Plugins) > 0 {
		for name, item := range mapFormat.Plugins {
			targetDir := item.Path
			if targetDir == "" {
				targetDir = filepath.Join(filepath.Dir(configPath), name)
			} else if !filepath.IsAbs(targetDir) {
				targetDir = filepath.Join(baseDir, targetDir)
			}
			for _, mf := range manifestFiles {
				p := filepath.Join(targetDir, mf)
				if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
					addFn(targetDir, p, defaultAgent)
					break
				}
			}
		}
		return
	}

	var listFormat struct {
		Plugins []string `json:"plugins"`
	}
	if err := json.Unmarshal(data, &listFormat); err == nil && len(listFormat.Plugins) > 0 {
		for _, pStr := range listFormat.Plugins {
			targetDir := pStr
			if !filepath.IsAbs(targetDir) {
				targetDir = filepath.Join(baseDir, targetDir)
			}
			for _, mf := range manifestFiles {
				p := filepath.Join(targetDir, mf)
				if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
					addFn(targetDir, p, defaultAgent)
					break
				}
			}
		}
	}
}
