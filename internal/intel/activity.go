package intel

import (
	"fmt"
	"path/filepath"
	"sort"
	"time"
)

// ActiveSessionInfo summarizes an agent session's recent graph activity.
type ActiveSessionInfo struct {
	SessionNodeID string    `json:"session_node_id"`
	SessionID     string    `json:"session_id"`
	Agent         string    `json:"agent"`
	Label         string    `json:"label"`
	Active        bool      `json:"active"`
	LastSeen      time.Time `json:"last_seen"`
	ReadFiles     []string  `json:"read_files"`
	ModifiedFiles []string  `json:"modified_files"`
	ToolCount     int       `json:"tool_count"`
}

// AgentConflict describes a potential conflict between two sessions/agents.
type AgentConflict struct {
	Kind        string   `json:"kind"` // concurrent_modification | shared_dependency_change
	Severity    string   `json:"severity"`
	Target      string   `json:"target"`
	Sessions    []string `json:"sessions"`
	Agents      []string `json:"agents"`
	Explanation string   `json:"explanation"`
}

// ActivityReport captures live and historical agent activity plus detected conflicts.
type ActivityReport struct {
	WindowMinutes int                 `json:"window_minutes"`
	ActiveCount   int                 `json:"active_count"`
	Sessions      []ActiveSessionInfo `json:"sessions"`
	Conflicts     []AgentConflict     `json:"conflicts"`
	Handoffs      []GraphEdge         `json:"handoffs"`
}

// AnalyzeAgentActivity inspects session nodes and file edges to report active work areas
// and distinguish real modification conflicts from benign concurrent reads.
func AnalyzeAgentActivity(gr GraphReader, activeWindow time.Duration) (*ActivityReport, error) {
	if activeWindow <= 0 {
		activeWindow = 15 * time.Minute
	}
	now := time.Now().UTC()
	cutoff := now.Add(-activeWindow)

	sessions, err := gr.QueryGraphNodes(GraphFilter{
		NodeKinds: []NodeKind{NodeSession},
		Limit:     100,
	})
	if err != nil {
		return nil, err
	}

	report := &ActivityReport{
		WindowMinutes: int(activeWindow.Minutes()),
		Sessions:      make([]ActiveSessionInfo, 0, len(sessions)),
		Conflicts:     []AgentConflict{},
		Handoffs:      []GraphEdge{},
	}

	// Track file -> modifying sessions (only MODIFIED, never READ, triggers concurrent_modification)
	type modRecord struct {
		sessionID string
		agent     string
		ts        time.Time
	}
	modsByFile := make(map[string][]modRecord)
	modsByDir := make(map[string][]modRecord)

	for _, s := range sessions {
		edges, err := gr.GetEdgesForNode(s.ID, []EdgeRelation{RelRead, RelModified, RelAccessed, RelExecuted, RelDelegatedTo}, 200)
		if err != nil {
			continue
		}
		info := ActiveSessionInfo{
			SessionNodeID: s.ID,
			SessionID:     s.SessionID,
			Agent:         s.Agent,
			Label:         s.Label,
			Active:        s.UpdatedAt.After(cutoff),
			LastSeen:      s.UpdatedAt,
			ReadFiles:     []string{},
			ModifiedFiles: []string{},
		}
		if info.Active {
			report.ActiveCount++
		}

		readSet := make(map[string]bool)
		modSet := make(map[string]bool)
		for _, e := range edges {
			switch e.Relation {
			case RelExecuted:
				if e.SourceID == s.ID {
					info.ToolCount++
				}
			case RelDelegatedTo:
				report.Handoffs = append(report.Handoffs, e)
			case RelRead:
				if target, err := gr.GetGraphNode(e.TargetID); err == nil && target != nil && target.Kind == NodeFile {
					if !readSet[target.FilePath] {
						readSet[target.FilePath] = true
						info.ReadFiles = append(info.ReadFiles, target.FilePath)
					}
				}
			case RelModified:
				if target, err := gr.GetGraphNode(e.TargetID); err == nil && target != nil && target.Kind == NodeFile {
					if !modSet[target.FilePath] {
						modSet[target.FilePath] = true
						info.ModifiedFiles = append(info.ModifiedFiles, target.FilePath)
					}
					if e.UpdatedAt.After(cutoff) {
						rec := modRecord{sessionID: s.SessionID, agent: s.Agent, ts: e.UpdatedAt}
						modsByFile[target.FilePath] = append(modsByFile[target.FilePath], rec)
						dir := filepath.ToSlash(filepath.Dir(target.FilePath))
						modsByDir[dir] = append(modsByDir[dir], rec)
					}
				}
			}
		}
		report.Sessions = append(report.Sessions, info)
	}

	// Detect concurrent file modifications
	conflictedFiles := make(map[string]bool)
	for fp, recs := range modsByFile {
		sessMap := make(map[string]string)
		for _, r := range recs {
			sessMap[r.sessionID] = r.agent
		}
		if len(sessMap) > 1 {
			conflictedFiles[filepath.ToSlash(filepath.Dir(fp))] = true
			var sids, agents []string
			for sid, ag := range sessMap {
				sids = append(sids, sid)
				agents = append(agents, ag)
			}
			sort.Strings(sids)
			report.Conflicts = append(report.Conflicts, AgentConflict{
				Kind:        "concurrent_modification",
				Severity:    "high",
				Target:      fp,
				Sessions:    sids,
				Agents:      agents,
				Explanation: fmt.Sprintf("%d sessions modified %s within the last %d minutes", len(sids), fp, report.WindowMinutes),
			})
		}
	}

	// Detect shared package/directory edits when not already flagged as direct file conflict
	for dir, recs := range modsByDir {
		if conflictedFiles[dir] || dir == "." {
			continue
		}
		sessMap := make(map[string]string)
		for _, r := range recs {
			sessMap[r.sessionID] = r.agent
		}
		if len(sessMap) > 1 {
			var sids, agents []string
			for sid, ag := range sessMap {
				sids = append(sids, sid)
				agents = append(agents, ag)
			}
			sort.Strings(sids)
			report.Conflicts = append(report.Conflicts, AgentConflict{
				Kind:        "shared_dependency_change",
				Severity:    "medium",
				Target:      dir,
				Sessions:    sids,
				Agents:      agents,
				Explanation: fmt.Sprintf("%d sessions modified files in package directory %s concurrently", len(sids), dir),
			})
		}
	}

	return report, nil
}
