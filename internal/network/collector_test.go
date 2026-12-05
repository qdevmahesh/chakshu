package network

import (
	"path/filepath"
	"testing"

	"chakshu/internal/store"
)

func TestAgentOnlyAttributionTree(t *testing.T) {
	psOut := `  PID  PPID COMMAND
  100     1 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
  200     1 /usr/local/bin/claude --dangerously-skip-permissions
  201   200 /bin/zsh -c curl https://api.github.com/zen
  202   201 curl https://api.github.com/zen
  300     1 /usr/local/bin/node unrelated-server.js
  400     1 /usr/local/bin/ollama serve
  500     1 npx -y @modelcontextprotocol/server-filesystem /tmp
`
	nodes := ParseProcessTree(psOut, 9999)
	attr := AttributeAgentProcesses(nodes)

	if _, ok := attr[100]; ok {
		t.Fatalf("expected Chrome (PID 100) to be excluded")
	}
	if _, ok := attr[300]; ok {
		t.Fatalf("expected unrelated node (PID 300) to be excluded")
	}

	if ap, ok := attr[200]; !ok || ap.Agent != "claude" || ap.IsChild {
		t.Fatalf("expected PID 200 attributed to claude root, got %+v", ap)
	}
	if ap, ok := attr[201]; !ok || ap.Agent != "claude" || !ap.IsChild {
		t.Fatalf("expected PID 201 attributed as child of claude, got %+v", ap)
	}
	if ap, ok := attr[202]; !ok || ap.Agent != "claude" || !ap.IsChild {
		t.Fatalf("expected grandchild curl (PID 202) attributed to claude, got %+v", ap)
	}
	if ap, ok := attr[400]; !ok || ap.Agent != "ollama" || ap.Source != "local_model" {
		t.Fatalf("expected ollama (PID 400) attributed as local_model, got %+v", ap)
	}
	if ap, ok := attr[500]; !ok || ap.Agent != "mcp" || ap.Source != "mcp" {
		t.Fatalf("expected MCP server (PID 500) attributed as mcp, got %+v", ap)
	}
}

func TestParseLsofAndNettop(t *testing.T) {
	lsofOut := `p200
cclaude
f12
PTCP
n192.168.1.5:54321->160.79.104.10:443
TST=ESTABLISHED
f13
PTCP
n*:8080
TST=LISTEN
`
	sockets := ParseLsofOutput(lsofOut)
	if len(sockets) != 1 {
		t.Fatalf("expected 1 established socket (LISTEN skipped), got %d: %+v", len(sockets), sockets)
	}
	if sockets[0].PID != 200 || sockets[0].RemoteAddr != "160.79.104.10" || sockets[0].RemotePort != 443 {
		t.Fatalf("unexpected socket: %+v", sockets[0])
	}

	nettopOut := `time,bytes_in,bytes_out
claude.200,40960,10240
curl.202,1024,524288
`
	traffic := ParseNettopOutput(nettopOut)
	if traffic[200].BytesIn != 40960 || traffic[200].BytesOut != 10240 {
		t.Fatalf("unexpected nettop for 200: %+v", traffic[200])
	}
	if traffic[202].BytesOut != 524288 {
		t.Fatalf("unexpected nettop for 202: %+v", traffic[202])
	}
}

func TestParseSSOutput(t *testing.T) {
	ssOut := `Netid State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process
tcp   ESTAB  0      0      10.0.0.5:41234    160.79.104.10:443  users:(("claude",pid=200,fd=14))
`
	sockets := ParseSSOutput(ssOut)
	if len(sockets) != 1 || sockets[0].PID != 200 || sockets[0].RemotePort != 443 {
		t.Fatalf("unexpected ss output: %+v", sockets)
	}
}

func TestClassifyEndpoint(t *testing.T) {
	cases := []struct {
		addr string
		port int
		host string
		want string
	}{
		{"160.79.104.10", 443, "api.anthropic.com", "anthropic"},
		{"104.18.7.192", 443, "api.openai.com", "openai"},
		{"127.0.0.1", 11434, "localhost", "ollama"},
		{"127.0.0.1", 1234, "localhost", "lmstudio"},
		{"203.0.113.99", 443, "evil.example.org", "unclassified"},
	}
	for _, tc := range cases {
		if got := ClassifyEndpoint(tc.addr, tc.port, tc.host); got != tc.want {
			t.Errorf("ClassifyEndpoint(%q, %d, %q) = %q, want %q", tc.addr, tc.port, tc.host, got, tc.want)
		}
	}
}

func TestEvaluateAndRecordSpikeDetection(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "chakshu.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	// Seed 3 baseline samples averaging 10,000 bytes
	for i := 0; i < 3; i++ {
		if err := st.UpdateNetworkBaseline("claude", "anthropic", 10000); err != nil {
			t.Fatalf("UpdateNetworkBaseline: %v", err)
		}
	}

	recs := []store.NetworkConnectionRecord{
		{
			PID:         200,
			Agent:       "claude",
			ProcessName: "claude",
			Protocol:    "TCP",
			RemoteAddr:  "160.79.104.10",
			RemotePort:  443,
			Provider:    "anthropic",
			DeltaSent:   8 * 1024 * 1024, // 8 MB > 5 MB floor and > 3x 10KB
		},
	}

	out, err := EvaluateAndRecord(st, recs)
	if err != nil {
		t.Fatalf("EvaluateAndRecord: %v", err)
	}
	if !out[0].IsSpike {
		t.Fatalf("expected IsSpike=true for 8MB upload against 10KB baseline")
	}

	incidents, err := st.ListIncidents(10)
	if err != nil {
		t.Fatalf("ListIncidents: %v", err)
	}
	if len(incidents) == 0 {
		t.Fatalf("expected an incident to be created for the upload spike")
	}
}
