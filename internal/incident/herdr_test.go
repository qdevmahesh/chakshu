package incident

import (
	"os"
	"path/filepath"
	"testing"
)

func TestParseHerdrSessionFileAndProcessSignatures(t *testing.T) {
	tmp := t.TempDir()
	p := filepath.Join(tmp, "session.json")
	payload := `{"workspaces":[{"label":"api","cwd":"/repo/api","tabs":[{"panes":[{"pane_id":"p1","agent":{"kind":"claude-code","status":"working"}}]}]}]}`
	if err := os.WriteFile(p, []byte(payload), 0o644); err != nil {
		t.Fatal(err)
	}
	agents := parseHerdrSessionFile(p)
	if len(agents) != 1 || agents[0].Workspace != "api" || agents[0].Agent != "claude-code" || agents[0].Status != "working" {
		t.Fatalf("unexpected herdr agents: %+v", agents)
	}

	psOut := "101 12000 24000 0.5 copilot --continue\n102 15000 30000 0.6 opencode\n103 18000 32000 0.7 herdr-server\n"
	procs, err := ParseProcessOutput(psOut, 999)
	if err != nil {
		t.Fatal(err)
	}
	if len(procs) != 3 {
		t.Fatalf("expected 3 matched agent processes, got %d: %+v", len(procs), procs)
	}
}
