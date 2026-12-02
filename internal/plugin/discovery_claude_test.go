package plugin

import (
	"os"
	"path/filepath"
	"testing"
)

func TestClaudeInstalledPluginsAndCapabilities(t *testing.T) {
	tmp := t.TempDir()
	pluginDir := filepath.Join(tmp, "cache", "mattpocock", "skills", "1.0.0")
	if err := os.MkdirAll(filepath.Join(pluginDir, ".claude-plugin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(pluginDir, "skills", "code-review"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(pluginDir, "commands"), 0o755); err != nil {
		t.Fatal(err)
	}

	_ = os.WriteFile(filepath.Join(pluginDir, ".claude-plugin", "plugin.json"), []byte(`{"name":"skills","version":"1.0.0","author":"Matt Pocock"}`), 0o600)
	_ = os.WriteFile(filepath.Join(pluginDir, "skills", "code-review", "SKILL.md"), []byte("# Code Review\n"), 0o600)
	_ = os.WriteFile(filepath.Join(pluginDir, "commands", "write-tests.md"), []byte("# Write Tests\n"), 0o600)
	_ = os.WriteFile(filepath.Join(pluginDir, ".mcp.json"), []byte(`{"mcpServers":{"context7":{"command":"npx","args":["@upstash/context7-mcp"]}}}`), 0o600)

	installedJSON := filepath.Join(tmp, "installed_plugins.json")
	_ = os.WriteFile(installedJSON, []byte(`{"version":2,"plugins":{"skills@mattpocock":[{"installPath":"`+pluginDir+`"}]}}`), 0o600)

	var found []string
	readInstalledPluginsJSON(installedJSON, "claude-code", func(dir, agent string) {
		found = append(found, dir)
	})
	if len(found) != 1 || found[0] != pluginDir {
		t.Fatalf("expected %s from installed_plugins.json, got %+v", pluginDir, found)
	}

	caps := InspectCapabilities(pluginDir)
	if len(caps.Skills) != 2 {
		t.Fatalf("expected 2 skills (SKILL.md + commands/*.md), got %+v", caps.Skills)
	}
	if len(caps.MCPServers) != 1 || caps.MCPServers[0] != "context7" {
		t.Fatalf("expected context7 from .mcp.json, got %+v", caps.MCPServers)
	}
}
