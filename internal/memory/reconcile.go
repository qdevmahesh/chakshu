package memory

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"chakshu/internal/store"
)

var (
	positiveDirectiveRe = regexp.MustCompile(`(?i)\b(always|must|use)\s+(?:use\s+)?([a-z0-9_./-]{3,40})`)
	negativeDirectiveRe = regexp.MustCompile(`(?i)\b(never|do not|don't|avoid|ban|must not)\s+(?:use\s+)?([a-z0-9_./-]{3,40})`)
)

// ReconcileSessionMemories evaluates extracted memories for:
// 1. Staleness (linked file no longer exists on disk when checked against workspaceRoot).
// 2. Supersession (older decision/constraint on the same file_path + memory_type).
// 3. Contradiction (opposing positive vs negative directives for the same subject).
// Returns updated records (mutated in-place) and persists status changes if st != nil.
func ReconcileSessionMemories(st *store.Store, items []store.SessionMemoryRecord, workspaceRoot string) []store.SessionMemoryRecord {
	if len(items) == 0 {
		return items
	}

	// Sort newest-first by UpdatedAt so newer decisions supersede older ones cleanly.
	idxOrder := make([]int, len(items))
	for i := range items {
		idxOrder[i] = i
	}
	sort.Slice(idxOrder, func(a, b int) bool {
		return items[idxOrder[a]].UpdatedAt.After(items[idxOrder[b]].UpdatedAt)
	})

	seenFileType := make(map[string]bool)
	posSubjects := make(map[string]bool)
	negSubjects := make(map[string]bool)

	for _, idx := range idxOrder {
		m := &items[idx]
		if strings.EqualFold(m.UserState, "dismissed") {
			continue
		}
		for _, match := range positiveDirectiveRe.FindAllStringSubmatch(m.Content, -1) {
			posSubjects[strings.ToLower(match[2])] = true
		}
		for _, match := range negativeDirectiveRe.FindAllStringSubmatch(m.Content, -1) {
			negSubjects[strings.ToLower(match[2])] = true
		}
	}

	for _, idx := range idxOrder {
		m := &items[idx]
		if strings.EqualFold(m.UserState, "dismissed") {
			continue
		}
		newStatus := "active"

		// 1. Contradiction check: subject has both positive and negative directives across active memories.
		contradicted := false
		for _, match := range positiveDirectiveRe.FindAllStringSubmatch(m.Content, -1) {
			if negSubjects[strings.ToLower(match[2])] {
				contradicted = true
				break
			}
		}
		if !contradicted {
			for _, match := range negativeDirectiveRe.FindAllStringSubmatch(m.Content, -1) {
				if posSubjects[strings.ToLower(match[2])] {
					contradicted = true
					break
				}
			}
		}
		if contradicted {
			newStatus = "contradicted"
		}

		// 2. Supersession check: same non-empty file_path + memory_type seen in a newer record.
		if newStatus == "active" && m.FilePath != "" && (m.MemoryType == "decision" || m.MemoryType == "constraint") {
			key := strings.ToLower(m.MemoryType + "|" + m.FilePath)
			if seenFileType[key] {
				newStatus = "superseded"
			} else {
				seenFileType[key] = true
			}
		}

		// 3. Stale file check: if workspaceRoot is provided and FilePath is a relative path that no longer exists.
		if newStatus == "active" && workspaceRoot != "" && m.FilePath != "" && !strings.HasPrefix(m.FilePath, "~") {
			candidate := m.FilePath
			if !filepath.IsAbs(candidate) {
				candidate = filepath.Join(workspaceRoot, candidate)
			}
			if _, err := os.Stat(candidate); os.IsNotExist(err) {
				newStatus = "stale"
			}
		}

		if m.Status != newStatus {
			m.Status = newStatus
			if st != nil {
				_ = st.UpdateSessionMemoryStatus(m.ID, newStatus)
			}
		}
	}

	return items
}
