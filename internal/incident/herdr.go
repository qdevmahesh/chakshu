package incident

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
)

// HerdrAgentState represents an agent pane tracked in Herdr's local session.json.
type HerdrAgentState struct {
	Workspace string `json:"workspace"`
	PaneID    string `json:"pane_id"`
	Agent     string `json:"agent"`
	Status    string `json:"status"` // idle, working, blocked, done, unknown
	CWD       string `json:"cwd"`
}

// DiscoverHerdrAgents reads Herdr's local session.json (if present) to surface
// managed workspaces, panes, and semantic agent states without opening network/socket connections.
func DiscoverHerdrAgents() []HerdrAgentState {
	cfgDir := strings.TrimSpace(os.Getenv("XDG_CONFIG_HOME"))
	if cfgDir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return nil
		}
		cfgDir = filepath.Join(home, ".config")
	}
	return parseHerdrSessionFile(filepath.Join(cfgDir, "herdr", "session.json"))
}

func parseHerdrSessionFile(path string) []HerdrAgentState {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var raw struct {
		Workspaces []struct {
			Label string `json:"label"`
			Name  string `json:"name"`
			CWD   string `json:"cwd"`
			Tabs  []struct {
				Panes []struct {
					ID     string `json:"id"`
					PaneID string `json:"pane_id"`
					CWD    string `json:"cwd"`
					Agent  struct {
						Name   string `json:"name"`
						Kind   string `json:"kind"`
						Status string `json:"status"`
					} `json:"agent"`
				} `json:"panes"`
			} `json:"tabs"`
		} `json:"workspaces"`
	}
	if json.Unmarshal(data, &raw) != nil {
		return nil
	}

	var out []HerdrAgentState
	for _, ws := range raw.Workspaces {
		wsLabel := ws.Label
		if wsLabel == "" {
			wsLabel = ws.Name
		}
		for _, tab := range ws.Tabs {
			for _, p := range tab.Panes {
				ag := p.Agent.Kind
				if ag == "" {
					ag = p.Agent.Name
				}
				if ag == "" && p.Agent.Status == "" {
					continue
				}
				pid := p.PaneID
				if pid == "" {
					pid = p.ID
				}
				cwd := p.CWD
				if cwd == "" {
					cwd = ws.CWD
				}
				status := p.Agent.Status
				if status == "" {
					status = "unknown"
				}
				out = append(out, HerdrAgentState{
					Workspace: wsLabel,
					PaneID:    pid,
					Agent:     ag,
					Status:    status,
					CWD:       cwd,
				})
			}
		}
	}
	return out
}
