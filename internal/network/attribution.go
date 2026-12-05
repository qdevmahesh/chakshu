package network

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"chakshu/internal/incident"
)

// ProcessNode represents a single OS process entry from `ps`.
type ProcessNode struct {
	PID         int
	PPID        int
	ProcessName string
	Command     string
}

// AttributedProcess represents a PID that belongs to an AI agent, one of its
// descendant child processes, an MCP server, or a local model runtime.
type AttributedProcess struct {
	PID         int
	PPID        int
	Agent       string
	AgentName   string
	ProcessName string
	Command     string
	IsChild     bool
	Source      string // "agent", "child", "mcp", "local_model"
}

var localModelRegex = regexp.MustCompile(`(?i)(?:^|/|\s)(?:ollama|lmstudio|llama-server|vllm)(?:$|\s)`)
var mcpProcessRegex = regexp.MustCompile(`(?i)(?:mcp[-_]server|@modelcontextprotocol/|chakshu\s+mcp-memory)`)

// DiscoverAttributedProcesses scans the OS process table and returns only PIDs
// belonging to verified AI agents, their descendant child processes, MCP servers,
// or local model runtimes.
func DiscoverAttributedProcesses() (map[int]AttributedProcess, error) {
	cmd := exec.Command("ps", "-eo", "pid,ppid,command")
	var out bytes.Buffer
	cmd.Stdout = &out
	if err := cmd.Run(); err != nil {
		return nil, err
	}
	nodes := ParseProcessTree(out.String(), os.Getpid())
	return AttributeAgentProcesses(nodes), nil
}

// ParseProcessTree parses `ps -eo pid,ppid,command` output into a PID-indexed map.
func ParseProcessTree(output string, excludePID int) map[int]ProcessNode {
	nodes := make(map[int]ProcessNode)
	for _, raw := range strings.Split(output, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(strings.ToUpper(line), "PID") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 3 {
			continue
		}
		pid, err1 := strconv.Atoi(fields[0])
		ppid, err2 := strconv.Atoi(fields[1])
		if err1 != nil || err2 != nil || pid <= 0 || pid == excludePID {
			continue
		}
		fullCmd := strings.Join(fields[2:], " ")
		procName := filepath.Base(fields[2])
		nodes[pid] = ProcessNode{
			PID:         pid,
			PPID:        ppid,
			ProcessName: procName,
			Command:     fullCmd,
		}
	}
	return nodes
}

// AttributeAgentProcesses builds the attributed PID set:
// 1. Direct agent matches via incident.MatchAgentCommand
// 2. Standalone local model runtimes (ollama, lmstudio) & MCP server processes
// 3. All descendant child PIDs of verified agent PIDs via PPID tree walking
func AttributeAgentProcesses(nodes map[int]ProcessNode) map[int]AttributedProcess {
	attributed := make(map[int]AttributedProcess)
	children := make(map[int][]int)

	for pid, node := range nodes {
		children[node.PPID] = append(children[node.PPID], pid)

		if agent, name, ok := incident.MatchAgentCommand(node.Command); ok {
			attributed[pid] = AttributedProcess{
				PID:         pid,
				PPID:        node.PPID,
				Agent:       agent,
				AgentName:   name,
				ProcessName: node.ProcessName,
				Command:     node.Command,
				IsChild:     false,
				Source:      "agent",
			}
			continue
		}

		if localModelRegex.MatchString(node.Command) {
			name := "Local Model"
			agent := "ollama"
			if strings.Contains(strings.ToLower(node.Command), "lmstudio") {
				agent = "lmstudio"
			}
			attributed[pid] = AttributedProcess{
				PID:         pid,
				PPID:        node.PPID,
				Agent:       agent,
				AgentName:   name,
				ProcessName: node.ProcessName,
				Command:     node.Command,
				IsChild:     false,
				Source:      "local_model",
			}
			continue
		}

		if mcpProcessRegex.MatchString(node.Command) {
			attributed[pid] = AttributedProcess{
				PID:         pid,
				PPID:        node.PPID,
				Agent:       "mcp",
				AgentName:   "MCP Server",
				ProcessName: node.ProcessName,
				Command:     node.Command,
				IsChild:     false,
				Source:      "mcp",
			}
		}
	}

	// BFS downward from every root agent PID to attribute all descendant child processes
	// (e.g., curl, git, npx, uvx, stdio MCP servers spawned by an agent).
	var queue []AttributedProcess
	for _, ap := range attributed {
		queue = append(queue, ap)
	}
	for len(queue) > 0 {
		curr := queue[0]
		queue = queue[1:]
		for _, childPID := range children[curr.PID] {
			if _, exists := attributed[childPID]; exists {
				continue
			}
			cNode, ok := nodes[childPID]
			if !ok {
				continue
			}
			childAttr := AttributedProcess{
				PID:         cNode.PID,
				PPID:        cNode.PPID,
				Agent:       curr.Agent,
				AgentName:   curr.AgentName,
				ProcessName: cNode.ProcessName,
				Command:     cNode.Command,
				IsChild:     true,
				Source:      "child",
			}
			attributed[childPID] = childAttr
			queue = append(queue, childAttr)
		}
	}

	return attributed
}
