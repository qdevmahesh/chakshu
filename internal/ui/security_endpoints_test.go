package ui

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/store"
)

func TestSecurityAPIs(t *testing.T) {
	tmpDir := t.TempDir()
	st, err := store.Open(filepath.Join(tmpDir, "test.db"))
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}

	handler := Handler(st)

	// 1. Test /api/mcp
	mcpRec := store.MCPServerRecord{
		ID:              "srv_git",
		ServerName:      "github",
		Command:         "npx -y @mcp/server-github",
		ConfigPath:      "/tmp/mcp.json",
		TrustStatus:     "flagged",
		EnvSecretsCount: 1,
		Flags:           []string{"Unpinned package execution", "Exposed secret: GITHUB_TOKEN"},
		EnvVars:         map[string]string{"GITHUB_TOKEN": "ghp_••••••••cdef"},
		Args:            []string{"-y", "@mcp/server-github"},
		Recommendations: []string{"Pin package to fixed version"},
	}
	_ = st.UpsertMCPServer(mcpRec)

	req := httptest.NewRequest("GET", "/api/mcp", nil)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}
	var servers []store.MCPServerRecord
	if err := json.Unmarshal(w.Body.Bytes(), &servers); err != nil {
		t.Fatalf("unmarshal /api/mcp response failed: %v", err)
	}
	if len(servers) != 1 || servers[0].ID != "srv_git" {
		t.Fatalf("expected srv_git, got %+v", servers)
	}
	if len(servers[0].Flags) != 2 || len(servers[0].Recommendations) != 1 || servers[0].EnvVars["GITHUB_TOKEN"] == "" {
		t.Fatalf("expected populated flags and env vars in /api/mcp, got %+v", servers[0])
	}

	// 2. Test /api/skills
	skillRec := store.SkillRecord{
		ID:            "test_skill",
		SkillName:     "test_skill",
		ManifestPath:  "/tmp/SKILL.md",
		SHA256Hash:    "abc123",
		TrustStatus:   "verified",
		FindingsCount: 1,
		Findings:      []string{"Detected directive"},
	}
	_ = st.UpsertSkill(skillRec)

	req = httptest.NewRequest("GET", "/api/skills", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}
	var skills []store.SkillRecord
	if err := json.Unmarshal(w.Body.Bytes(), &skills); err != nil {
		t.Fatalf("unmarshal /api/skills response failed: %v", err)
	}
	if len(skills) != 1 || skills[0].ID != "test_skill" {
		t.Fatalf("expected test_skill, got %+v", skills)
	}
	if len(skills[0].Findings) != 1 || skills[0].Findings[0] != "Detected directive" {
		t.Fatalf("expected findings in /api/skills, got %+v", skills[0].Findings)
	}

	// 3. Test /api/incidents
	inc := store.Incident{
		ID:        "inc_test",
		SessionID: "sess_101",
		Title:     "Destructive Command",
		Severity:  "CRITICAL",
		Status:    "OPEN",
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	_ = st.SaveIncident(inc)

	req = httptest.NewRequest("GET", "/api/incidents", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}
	var incidents []store.Incident
	if err := json.Unmarshal(w.Body.Bytes(), &incidents); err != nil {
		t.Fatalf("unmarshal /api/incidents response failed: %v", err)
	}
	if len(incidents) != 1 || incidents[0].ID != "inc_test" {
		t.Fatalf("expected inc_test, got %+v", incidents)
	}

	// 4. Test /api/security/events
	secEvt := event.SecurityEvent{
		EventID:   "evt_sec_1",
		Timestamp: time.Now(),
		Correlation: event.Correlation{
			SessionID: "sess_101",
		},
		Actor: event.Actor{
			AgentID: "codex",
		},
		Action: event.ActionRecord{
			Tool: "run_command",
		},
		Security: event.SecurityContext{
			Severity: event.SeverityInfo,
		},
		Integrity: event.IntegrityBlock{
			PreviousEventHash: "0000000000000000000000000000000000000000000000000000000000000000",
			EventHash:         "abcdef",
		},
	}
	_ = st.SaveSecurityEvent(secEvt)

	req = httptest.NewRequest("GET", "/api/security/events?session=sess_101", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}

	// 5. Test /api/plugins and /api/plugins/detail
	plugRec := store.PluginRecord{
		ID:              "antigravity:dev-kit",
		PluginName:      "dev-kit",
		DisplayName:     "Developer Kit",
		Version:         "2.0.0",
		Author:          "Chakshu Team",
		Description:     "All-in-one developer kit",
		Agent:           "antigravity",
		ManifestPath:    "/tmp/plugin.json",
		InstallPath:     "/tmp/dev-kit",
		Enabled:         true,
		TrustStatus:     "verified",
		SkillsCount:     3,
		MCPServersCount: 1,
		RulesCount:      1,
		HooksCount:      2,
		Capabilities:    `{"skills":["s1","s2","s3"],"rules":["AGENTS.md"],"mcp_servers":["db"],"hooks":["pre-tool","post-tool"]}`,
		FindingsCount:   0,
		Findings:        []string{},
		SHA256Hash:      "hash123456",
		DiscoveredAt:    time.Now(),
		LastSeenAt:      time.Now(),
	}
	_ = st.UpsertPlugin(plugRec)

	req = httptest.NewRequest("GET", "/api/plugins", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200 from /api/plugins, got %d", w.Code)
	}
	var plugins []store.PluginRecord
	if err := json.Unmarshal(w.Body.Bytes(), &plugins); err != nil {
		t.Fatalf("unmarshal /api/plugins response failed: %v", err)
	}
	if len(plugins) != 1 || plugins[0].ID != "antigravity:dev-kit" {
		t.Fatalf("expected dev-kit in /api/plugins, got %+v", plugins)
	}
	if plugins[0].SkillsCount != 3 || plugins[0].DisplayName != "Developer Kit" {
		t.Fatalf("expected accurate plugin fields, got %+v", plugins[0])
	}

	// Test /api/plugins?agent=antigravity filter
	req = httptest.NewRequest("GET", "/api/plugins?agent=antigravity", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}
	var filtered []store.PluginRecord
	_ = json.Unmarshal(w.Body.Bytes(), &filtered)
	if len(filtered) != 1 {
		t.Fatalf("expected 1 match for agent filter, got %d", len(filtered))
	}

	// Test /api/plugins/detail?id=antigravity:dev-kit
	req = httptest.NewRequest("GET", "/api/plugins/detail?id=antigravity:dev-kit", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200 from /api/plugins/detail, got %d", w.Code)
	}
	var detail store.PluginRecord
	if err := json.Unmarshal(w.Body.Bytes(), &detail); err != nil {
		t.Fatalf("unmarshal /api/plugins/detail failed: %v", err)
	}
	if detail.ID != "antigravity:dev-kit" {
		t.Fatalf("expected ID antigravity:dev-kit, got %s", detail.ID)
	}
}
