package incident

import (
	"bytes"
	"math"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
)

// AgentProcess represents a verified running AI coding agent process.
type AgentProcess struct {
	PID           int     `json:"pid"`
	Agent         string  `json:"agent"` // "claude", "codex", "gemini", "antigravity"
	Name          string  `json:"name"`
	Command       string  `json:"command"`
	RSSMB         float64 `json:"rss_mb"`
	VSZMB         float64 `json:"vsz_mb"`
	MemoryPercent float64 `json:"memory_percent"`
	MemoryStatus  string  `json:"memory_status"` // "normal", "elevated", "leak_warning"
}

type agentSignature struct {
	agent string
	name  string
	regex *regexp.Regexp
}

var agentSignatures = []agentSignature{
	{agent: "claude", name: "Claude Code", regex: regexp.MustCompile(`(?i)(?:^|/|\s)claude(?:$|\s)`)},
	{agent: "codex", name: "OpenAI Codex", regex: regexp.MustCompile(`(?i)(?:^|/|\s)codex(?:-code-mode-host|app-server)?(?:$|\s)`)},
	{agent: "gemini", name: "Gemini CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)gemini(?:$|\s)`)},
	{agent: "antigravity", name: "Antigravity CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)antigravity(?:$|\s)`)},
	{agent: "cursor", name: "Cursor Agent", regex: regexp.MustCompile(`(?i)(?:^|/)(?:Cursor\.app|\.cursor/|cursor-agent)(?:$|/)`)},
	{agent: "windsurf", name: "Windsurf Agent", regex: regexp.MustCompile(`(?i)(?:^|/)(?:Windsurf\.app|\.windsurf)(?:$|/)`)},
	{agent: "aider", name: "Aider", regex: regexp.MustCompile(`(?i)(?:^|/|\s)aider(?:$|\s)`)},
	{agent: "copilot", name: "GitHub Copilot CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)(?:copilot|gh\s+copilot)(?:$|\s)`)},
	{agent: "kiro", name: "AWS Kiro CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)kiro(?:-cli)?(?:$|\s)`)},
	{agent: "vibe", name: "Mistral Vibe CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)(?:vibe|mistral-vibe)(?:$|\s)`)},
	{agent: "auggie", name: "Augment Auggie CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)auggie(?:$|\s)`)},
	{agent: "gitlab-duo", name: "GitLab Duo CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)glab\s+duo(?:$|\s)`)},
	{agent: "warp", name: "Warp Agent", regex: regexp.MustCompile(`(?i)(?:^|/)(?:Warp\.app|warp-terminal)(?:$|/)`)},
	{agent: "opencode", name: "OpenCode CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)opencode(?:$|\s)`)},
	{agent: "goose", name: "Goose CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)goose(?:$|\s)`)},
	{agent: "cline", name: "Cline CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)cline(?:$|\s)`)},
	{agent: "kilocode", name: "Kilo Code CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)kilo(?:code)?(?:$|\s)`)},
	{agent: "openhands", name: "OpenHands", regex: regexp.MustCompile(`(?i)(?:^|/|\s)openhands(?:$|\s)`)},
	{agent: "pi", name: "Pi Coding Agent", regex: regexp.MustCompile(`(?i)(?:^|/|\s)pi(?:$|\s)`)},
	{agent: "crush", name: "Crush CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)crush(?:$|\s)`)},
	{agent: "continue", name: "Continue CLI", regex: regexp.MustCompile(`(?i)(?:^|/|\s)cn(?:$|\s)`)},
	{agent: "herdr", name: "Herdr Multiplexer", regex: regexp.MustCompile(`(?i)(?:^|/|\s)herdr(?:-server)?(?:$|\s)`)},
}

// DiscoverAgentProcesses scans OS process tables to find currently running AI agent processes,
// extracting PID, Command, and memory usage metrics (RSS, VSZ, %MEM).
func DiscoverAgentProcesses() ([]AgentProcess, error) {
	// Try enhanced ps command with memory metrics first
	cmd := exec.Command("ps", "-eo", "pid,rss,vsz,%mem,command")
	var out bytes.Buffer
	cmd.Stdout = &out
	err := cmd.Run()

	if err != nil {
		// Fallback to basic ps command if enhanced ps fails
		cmd = exec.Command("ps", "-eo", "pid,command")
		out.Reset()
		cmd.Stdout = &out
		if err := cmd.Run(); err != nil {
			return nil, err
		}
	}

	return ParseProcessOutput(out.String(), os.Getpid())
}

// ParseProcessOutput parses the raw output of ps into verified agent process records.
func ParseProcessOutput(output string, myPID int) ([]AgentProcess, error) {
	lines := strings.Split(output, "\n")
	var processes []AgentProcess
	seen := make(map[int]bool)

	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(strings.ToUpper(line), "PID") {
			continue
		}

		parts := strings.Fields(line)
		if len(parts) < 2 {
			continue
		}

		pid, err := strconv.Atoi(parts[0])
		if err != nil || pid == myPID || seen[pid] {
			continue
		}

		rssMB, vszMB, memPct, fullCmd := parseProcessFields(parts[1:])

		// Exclude grep, system frameworks, and chakshu itself
		if strings.Contains(fullCmd, "grep") || strings.Contains(fullCmd, "chakshu") || strings.Contains(fullCmd, "/System/Library/") {
			continue
		}

		for _, sig := range agentSignatures {
			if sig.regex.MatchString(fullCmd) {
				seen[pid] = true

				memStatus := "normal"
				if rssMB > 1024 {
					memStatus = "leak_warning"
				} else if rssMB > 400 {
					memStatus = "elevated"
				}

				processes = append(processes, AgentProcess{
					PID:           pid,
					Agent:         sig.agent,
					Name:          sig.name,
					Command:       fullCmd,
					RSSMB:         rssMB,
					VSZMB:         vszMB,
					MemoryPercent: memPct,
					MemoryStatus:  memStatus,
				})
				break
			}
		}
	}

	return processes, nil
}

// parseProcessFields extracts optional RSS/VSZ/%MEM columns and the command string
// from the whitespace-tokenized fields that follow the PID column.
func parseProcessFields(fields []string) (rssMB, vszMB, memPct float64, fullCmd string) {
	if len(fields) >= 4 {
		// Check if fields[0], fields[1], and fields[2] are numeric (RSS, VSZ, %MEM)
		rssKB, errRss := strconv.ParseFloat(fields[0], 64)
		vszKB, errVsz := strconv.ParseFloat(fields[1], 64)
		pct, errPct := strconv.ParseFloat(fields[2], 64)

		if errRss == nil && errVsz == nil && errPct == nil {
			rssMB = math.Round((rssKB/1024.0)*10) / 10
			vszMB = math.Round((vszKB/1024.0)*10) / 10
			memPct = math.Round(pct*10) / 10
			return rssMB, vszMB, memPct, strings.Join(fields[3:], " ")
		}
	}
	return 0, 0, 0, strings.Join(fields, " ")
}

// MatchAgentCommand checks whether a command string matches a known AI coding agent signature.
func MatchAgentCommand(fullCmd string) (agent, name string, ok bool) {
	if strings.Contains(fullCmd, "grep") || strings.Contains(fullCmd, "chakshu") || strings.Contains(fullCmd, "/System/Library/") {
		return "", "", false
	}
	for _, sig := range agentSignatures {
		if sig.regex.MatchString(fullCmd) {
			return sig.agent, sig.name, true
		}
	}
	return "", "", false
}

// ValidateAgentPID checks whether a given PID corresponds to a verified running agent.
func ValidateAgentPID(pid int) (*AgentProcess, error) {
	procs, err := DiscoverAgentProcesses()
	if err != nil {
		return nil, err
	}
	for _, p := range procs {
		if p.PID == pid {
			return &p, nil
		}
	}
	return nil, nil
}
