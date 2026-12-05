package memory

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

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

	seenFileType := make(map[string]string)
	posSubjects := make(map[string][]string)
	negSubjects := make(map[string][]string)
	var newEdges []store.MemoryEdgeRecord

	for _, idx := range idxOrder {
		m := &items[idx]
		if strings.EqualFold(m.UserState, "dismissed") {
			continue
		}
		for _, match := range positiveDirectiveRe.FindAllStringSubmatch(m.Content, -1) {
			subj := strings.ToLower(match[2])
			posSubjects[subj] = append(posSubjects[subj], m.ID)
		}
		for _, match := range negativeDirectiveRe.FindAllStringSubmatch(m.Content, -1) {
			subj := strings.ToLower(match[2])
			negSubjects[subj] = append(negSubjects[subj], m.ID)
		}
	}

	firstOtherID := func(ids []string, selfID string) string {
		for _, id := range ids {
			if id != "" && id != selfID {
				return id
			}
		}
		return ""
	}

	for _, idx := range idxOrder {
		m := &items[idx]
		if strings.EqualFold(m.UserState, "dismissed") {
			continue
		}
		newStatus := "active"

		// 1. Contradiction check: subject has both positive and negative directives across active memories.
		var contradictedBy string
		for _, match := range positiveDirectiveRe.FindAllStringSubmatch(m.Content, -1) {
			if otherID := firstOtherID(negSubjects[strings.ToLower(match[2])], m.ID); otherID != "" {
				contradictedBy = otherID
				break
			}
		}
		if contradictedBy == "" {
			for _, match := range negativeDirectiveRe.FindAllStringSubmatch(m.Content, -1) {
				if otherID := firstOtherID(posSubjects[strings.ToLower(match[2])], m.ID); otherID != "" {
					contradictedBy = otherID
					break
				}
			}
		}
		if contradictedBy != "" {
			newStatus = "contradicted"
			newEdges = append(newEdges, store.MemoryEdgeRecord{
				ID:           edgeID(m.ID, "contradicts", contradictedBy),
				FromMemoryID: m.ID,
				Relation:     "contradicts",
				ToTarget:     contradictedBy,
				CreatedAt:    time.Now().UTC(),
			})
		}

		// 2. Supersession check: same non-empty file_path + memory_type seen in a newer record.
		if newStatus == "active" && m.FilePath != "" && (m.MemoryType == "decision" || m.MemoryType == "constraint") {
			key := strings.ToLower(m.MemoryType + "|" + m.FilePath)
			if newerID := seenFileType[key]; newerID != "" && newerID != m.ID {
				newStatus = "superseded"
				newEdges = append(newEdges, store.MemoryEdgeRecord{
					ID:           edgeID(newerID, "supersedes", m.ID),
					FromMemoryID: newerID,
					Relation:     "supersedes",
					ToTarget:     m.ID,
					CreatedAt:    time.Now().UTC(),
				})
			} else if seenFileType[key] == "" {
				seenFileType[key] = m.ID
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

	if st != nil && len(newEdges) > 0 {
		_ = st.UpsertMemoryEdges(newEdges)
	}

	return items
}
