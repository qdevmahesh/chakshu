package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/exporter"
	"chakshu/internal/formatter"
	"chakshu/internal/plugin"
	"chakshu/internal/stats"
	"chakshu/internal/store"
)

func TestLogsFilteringAndCLI(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	now := time.Date(2026, 11, 29, 10, 0, 0, 0, time.UTC)
	exit0 := 0
	exit1 := 1

	calls := []event.ToolCall{
		{
			ID:        "call-1",
			Agent:     "codex",
			SessionID: "01936b8e-0000-0000-0000-0000ab12cd34",
			Tool:      "skill-creator",
			Kind:      "skill",
			Input:     `await tools.exec_command({cmd:"sed -n '1,10p' /Users/test/SKILL.md"})`,
			Timestamp: now,
		},
		{
			ID:        "call-2",
			Agent:     "claude-code",
			SessionID: "01936b8e-0000-0000-0000-000012345678",
			Tool:      "bash",
			Kind:      "tool",
			Input:     `{"command":"git status"}`,
			Timestamp: now.Add(time.Second),
		},
	}

	if err := st.Commit("trans1", calls, 100); err != nil {
		t.Fatal(err)
	}

	// Complete call-2
	if err := st.Commit("trans1", []event.ToolCall{
		{
			ID:        "call-2",
			Completed: true,
			Status:    "success",
			ExitCode:  &exit0,
			Timestamp: now.Add(2 * time.Second),
		},
	}, 200); err != nil {
		t.Fatal(err)
	}

	recent, err := st.Recent(10)
	if err != nil {
		t.Fatal(err)
	}
	if len(recent) != 2 {
		t.Fatalf("Recent returned %d, want 2", len(recent))
	}

	// Test filtering by agent
	var codexCalls []event.ToolCall
	for _, c := range recent {
		if strings.EqualFold(c.Agent, "codex") {
			codexCalls = append(codexCalls, c)
		}
	}
	if len(codexCalls) != 1 || codexCalls[0].ID != "call-1" {
		t.Errorf("agent filter failed: %+v", codexCalls)
	}

	// Test filtering by session short ID #ab12cd34
	var sessionCalls []event.ToolCall
	for _, c := range recent {
		if formatter.MatchSessionID("#ab12cd34", c.SessionID) {
			sessionCalls = append(sessionCalls, c)
		}
	}
	if len(sessionCalls) != 1 || sessionCalls[0].ID != "call-1" {
		t.Errorf("session filter failed: %+v", sessionCalls)
	}

	// Test filtering by status ok
	var okCalls []event.ToolCall
	for _, c := range recent {
		status, _ := formatter.ResolveCallStatus(c, now.Add(3*time.Second), 5*time.Minute)
		if status == formatter.StatusOk {
			okCalls = append(okCalls, c)
		}
	}
	if len(okCalls) != 1 || okCalls[0].ID != "call-2" {
		t.Errorf("status filter failed: %+v", okCalls)
	}

	// Test formatting
	opts := formatter.FormatOptions{
		TermWidth: 160,
		FullWidth: true,
		NoEmoji:   true,
		Now:       now.Add(3 * time.Second),
		HomeDir:   "/Users/test",
	}
	lines := formatter.FormatTable(recent, opts)
	if len(lines) != 2 {
		t.Fatalf("FormatTable returned %d lines, want 2", len(lines))
	}

	var buf bytes.Buffer
	for _, line := range lines {
		buf.WriteString(line)
		buf.WriteString("\n")
	}
	out := buf.String()
	if !strings.Contains(out, "codex") || !strings.Contains(out, "claude-code") {
		t.Errorf("expected both agents in output, got:\n%s", out)
	}
	if !strings.Contains(out, "~/") {
		t.Errorf("expected home dir to be collapsed to ~, got:\n%s", out)
	}
	_ = exit1
}

func TestStatsAndAuditIntegration(t *testing.T) {
	exit0 := 0
	calls := []event.ToolCall{
		{
			ID:        "c-safe",
			Agent:     "gemini",
			Tool:      "run_command",
			Kind:      "tool",
			Input:     `{"CommandLine":"go test ./..."}`,
			Status:    "success",
			ExitCode:  &exit0,
			Duration:  500 * time.Millisecond,
			Timestamp: time.Now(),
		},
		{
			ID:        "c-risk",
			Agent:     "codex",
			Tool:      "exec_command",
			Kind:      "tool",
			Input:     `rm -rf /workspace/.env`,
			Status:    "failed",
			Timestamp: time.Now(),
		},
	}

	// Test stats summary computation
	summary := stats.ComputeSummary(calls, time.Now())
	if summary.TotalCalls != 2 {
		t.Errorf("TotalCalls = %d, want 2", summary.TotalCalls)
	}
	if summary.RisksDetected != 1 {
		t.Errorf("RisksDetected = %d, want 1", summary.RisksDetected)
	}
	if summary.CriticalRisks+summary.HighRisks == 0 {
		t.Errorf("expected high or critical risk for rm -rf / .env")
	}

	// Test export JSON
	var jsonBuf bytes.Buffer
	if err := exporter.ExportJSON(&jsonBuf, calls, true); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(jsonBuf.String(), `"agent": "gemini"`) || !strings.Contains(jsonBuf.String(), `"agent": "codex"`) {
		t.Errorf("ExportJSON output unexpected:\n%s", jsonBuf.String())
	}
}

func TestPluginsCLIIntegration(t *testing.T) {
	tmpDir := t.TempDir()
	dbPath := filepath.Join(tmpDir, "test_plugins.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	// Create mock plugin
	pDir := filepath.Join(tmpDir, ".agents", "plugins", "cli-test-plugin")
	_ = os.MkdirAll(pDir, 0755)
	mfContent := `{
		"name": "cli-test-plugin",
		"display_name": "CLI Test Plugin",
		"version": "1.0.0",
		"description": "Plugin for testing CLI discovery"
	}`
	_ = os.WriteFile(filepath.Join(pDir, "plugin.json"), []byte(mfContent), 0644)

	plugins, err := plugin.ScanAndCatalogPlugins(st, tmpDir)
	if err != nil {
		t.Fatalf("ScanAndCatalogPlugins failed: %v", err)
	}
	if len(plugins) != 1 {
		t.Fatalf("expected 1 plugin, got %d", len(plugins))
	}
	if plugins[0].DisplayName != "CLI Test Plugin" {
		t.Errorf("expected DisplayName 'CLI Test Plugin', got %q", plugins[0].DisplayName)
	}

	fromDB, err := st.ListPlugins()
	if err != nil {
		t.Fatalf("ListPlugins failed: %v", err)
	}
	if len(fromDB) != 1 {
		t.Fatalf("expected 1 plugin in DB, got %d", len(fromDB))
	}
}

func TestStartCommandUsage(t *testing.T) {
	var buf bytes.Buffer
	printUsage(&buf)
	out := buf.String()
	if !strings.Contains(out, "start [--host 127.0.0.1] [--port 7777] [--no-network]") {
		t.Fatalf("printUsage output missing start command: %s", out)
	}
}
