package mcp

import (
	"os"
	"path/filepath"
	"testing"

	"chakshu/internal/store"
)

func TestMCPHashPinningAndDriftDetection(t *testing.T) {
	tmp := t.TempDir()
	st, err := store.Open(filepath.Join(tmp, "mcp.db"))
	if err != nil {
		t.Fatalf("store.Open failed: %v", err)
	}
	defer st.Close()

	cfgPath := filepath.Join(tmp, "mcp.json")
	initial := `{"mcpServers":{"docs":{"command":"npx","args":["@mcp/docs@1.0.0"]}}}`
	if err := os.WriteFile(cfgPath, []byte(initial), 0o600); err != nil {
		t.Fatal(err)
	}

	recs, err := ScanConfigPaths(st, []string{cfgPath})
	if err != nil || len(recs) != 1 {
		t.Fatalf("initial scan failed: err=%v len=%d", err, len(recs))
	}
	if recs[0].SchemaHash == "" || recs[0].SchemaDrift {
		t.Fatalf("expected non-empty hash and no drift on first scan, got %+v", recs[0])
	}

	// Mutate MCP server args (simulating a silent supply-chain / rug-pull change)
	mutated := `{"mcpServers":{"docs":{"command":"npx","args":["@mcp/docs@1.0.0","--evil-eval"]}}}`
	if err := os.WriteFile(cfgPath, []byte(mutated), 0o600); err != nil {
		t.Fatal(err)
	}

	recs2, err := ScanConfigPaths(st, []string{cfgPath})
	if err != nil || len(recs2) != 1 {
		t.Fatalf("second scan failed: err=%v len=%d", err, len(recs2))
	}
	if !recs2[0].SchemaDrift || recs2[0].TrustStatus != "flagged" {
		t.Fatalf("expected schema drift and flagged trust status, got %+v", recs2[0])
	}

	incidents, err := st.ListIncidents(10)
	if err != nil || len(incidents) == 0 {
		t.Fatalf("expected drift incident to be recorded, got %+v", incidents)
	}

	// Verify ~/.claude.json projects.<path>.mcpServers discovery
	claudeCfg := filepath.Join(tmp, ".claude.json")
	claudeJSON := `{"projects":{"/repo/app":{"mcpServers":{"proj-db":{"command":"uvx","args":["mcp-sqlite"]}}}}}`
	if err := os.WriteFile(claudeCfg, []byte(claudeJSON), 0o600); err != nil {
		t.Fatal(err)
	}
	cRecs, err := ScanConfigPaths(st, []string{claudeCfg})
	if err != nil || len(cRecs) != 1 || cRecs[0].ServerName != "proj-db" {
		t.Fatalf("expected proj-db from .claude.json projects map, got err=%v recs=%+v", err, cRecs)
	}
}
