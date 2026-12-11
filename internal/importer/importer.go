package importer

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"chakshu/internal/adapter"
	"chakshu/internal/approval"
	"chakshu/internal/event"
	"chakshu/internal/memory"
	"chakshu/internal/policy"
	"chakshu/internal/store"
)

// ImportStats tracks files, calls, sessions, and agents ingested during an import run.
type ImportStats struct {
	FilesProcessed int      `json:"files_processed"`
	CallsImported  int      `json:"calls_imported"`
	FilesSkipped   int      `json:"files_skipped"`
	SessionIDs     []string `json:"session_ids"`
	DetectedAgents []string `json:"detected_agents"`
}

// ImportPath scans a file or directory and ingests matching agent transcripts into the store.
// When targetAgent is empty, it auto-detects the harness format from path and file content,
// falling back to the Generic adapter for any valid JSON/JSONL transcript.
func ImportPath(st *store.Store, root string, targetAgent string) (ImportStats, error) {
	var stats ImportStats

	root = expandHome(root)
	info, err := os.Stat(root)
	if err != nil {
		return stats, err
	}

	seenSessions := map[string]bool{}
	seenAgents := map[string]bool{}

	importFile := func(path string) error {
		var fileStats ImportStats
		var err error
		if handled, containerStats, cerr := tryImportContainer(st, path, targetAgent); handled {
			fileStats, err = containerStats, cerr
		} else {
			var data []byte
			data, err = os.ReadFile(path)
			if err != nil {
				return err
			}
			fileStats, err = importRecords(st, path, data, targetAgent)
		}
		if err != nil {
			return err
		}
		stats.FilesProcessed += fileStats.FilesProcessed
		stats.CallsImported += fileStats.CallsImported
		stats.FilesSkipped += fileStats.FilesSkipped
		for _, sid := range fileStats.SessionIDs {
			if sid != "" && !seenSessions[sid] {
				seenSessions[sid] = true
				stats.SessionIDs = append(stats.SessionIDs, sid)
			}
		}
		for _, ag := range fileStats.DetectedAgents {
			if ag != "" && !seenAgents[ag] {
				seenAgents[ag] = true
				stats.DetectedAgents = append(stats.DetectedAgents, ag)
			}
		}
		return nil
	}

	if !info.IsDir() {
		return stats, importFile(root)
	}

	err = filepath.Walk(root, func(path string, fi os.FileInfo, err error) error {
		if err != nil {
			return nil
		}
		if fi.IsDir() {
			return nil
		}
		return importFile(path)
	})

	return stats, err
}

// ImportBytes ingests an in-memory transcript file (e.g., from a Web UI upload).
func ImportBytes(st *store.Store, filename string, data []byte, targetAgent string) (ImportStats, error) {
	if filename == "" {
		filename = "uploaded-transcript.jsonl"
	}
	return importRecords(st, filename, data, targetAgent)
}

func tryImportContainer(st *store.Store, path string, targetAgent string) (bool, ImportStats, error) {
	var stats ImportStats
	for _, ad := range adapter.All() {
		if targetAgent != "" && !strings.EqualFold(ad.Name(), targetAgent) {
			continue
		}
		reader, ok := ad.(adapter.FileTranscriptReader)
		if !ok || !reader.HandlesFile(path) {
			continue
		}
		if targetAgent == "" && !ad.Match(path) {
			continue
		}
		lines, sessionID, version, err := reader.ExtractTranscriptLines(path)
		if err != nil {
			stats.FilesSkipped++
			return true, stats, err
		}
		if len(lines) == 0 {
			stats.FilesSkipped++
			return true, stats, nil
		}
		res, err := importAdapterLines(st, ad, path, sessionID, lines, version)
		return true, res, err
	}
	return false, stats, nil
}

func importRecords(st *store.Store, sourcePath string, data []byte, targetAgent string) (ImportStats, error) {
	var stats ImportStats

	lines, isJSONDoc := extractTranscriptLines(data)
	if len(lines) == 0 {
		stats.FilesSkipped++
		return stats, nil
	}

	matchedAdapter := resolveAdapter(sourcePath, lines, isJSONDoc, targetAgent)
	if matchedAdapter == nil {
		stats.FilesSkipped++
		return stats, nil
	}

	sessionID := ""
	if s, ok := matchedAdapter.(interface{ SessionID(string) string }); ok {
		sessionID = s.SessionID(sourcePath)
	}
	if sessionID == "" {
		sessionID = extractSessionIDFromLines(matchedAdapter, lines)
	}
	if sessionID == "" {
		sessionID = fallbackSessionID(sourcePath, lines[0])
	}

	return importAdapterLines(st, matchedAdapter, sourcePath, sessionID, lines, int64(len(data)))
}

func importAdapterLines(st *store.Store, matchedAdapter adapter.Adapter, sourcePath, sessionID string, lines [][]byte, offset int64) (ImportStats, error) {
	var stats ImportStats

	var existingApprovals []event.ApprovalEvent
	var existingCalls []event.ToolCall
	if sessionID != "" {
		existingApprovals, _ = st.ApprovalsBySession(sessionID)
		existingCalls, _ = st.BySession(sessionID)
	}
	correlator := approval.NewCorrelator(existingApprovals, nil)
	correlator.SeedToolCalls(existingCalls)
	extractCtx := approval.ExtractContext{
		SessionID:  sessionID,
		SourcePath: sourcePath,
	}

	var calls []event.ToolCall
	for _, trimmed := range lines {
		parsed := matchedAdapter.Parse(trimmed)
		if len(parsed) > 0 {
			for i := range parsed {
				parsed[i].Source = sourcePath
				if parsed[i].SessionID == "" || strings.Contains(filepath.ToSlash(sourcePath), "/subagents/") {
					if sessionID != "" {
						parsed[i].SessionID = sessionID
					}
				}
				if matchedAdapter.Name() == "gemini" && parsed[i].SessionID != "" && !strings.Contains(parsed[i].ID, parsed[i].SessionID) {
					parsed[i].ID = parsed[i].SessionID + "-" + parsed[i].ID
				}
			}
			calls = append(calls, parsed...)
		}
		for _, sig := range approval.ExtractLine(matchedAdapter.Name(), trimmed, extractCtx) {
			correlator.Process(sig)
		}
	}

	approvals := correlator.Finalize()
	if len(calls) == 0 && len(approvals) == 0 {
		stats.FilesSkipped++
		return stats, nil
	}

	if err := st.CommitWithApprovals(sourcePath, calls, approvals, offset); err != nil {
		return stats, err
	}
	policy.ProcessCalls(st, nil, calls)
	if len(calls) > 0 {
		allSessionCalls := append(append([]event.ToolCall(nil), existingCalls...), calls...)
		if mems, edges := memory.ExtractSessionMemories(allSessionCalls); len(mems) > 0 {
			_ = st.UpsertSessionMemories(mems, edges)
		}
	}

	stats.FilesProcessed = 1
	stats.CallsImported = len(calls)

	seenSess := map[string]bool{}
	seenAgents := map[string]bool{}
	for _, c := range calls {
		if c.SessionID != "" && !seenSess[c.SessionID] {
			seenSess[c.SessionID] = true
			stats.SessionIDs = append(stats.SessionIDs, c.SessionID)
		}
		if c.Agent != "" && !seenAgents[c.Agent] {
			seenAgents[c.Agent] = true
			stats.DetectedAgents = append(stats.DetectedAgents, c.Agent)
		}
	}
	if len(stats.SessionIDs) == 0 && sessionID != "" {
		stats.SessionIDs = []string{sessionID}
	}
	if len(stats.DetectedAgents) == 0 {
		stats.DetectedAgents = []string{matchedAdapter.Name()}
	}

	return stats, nil
}

// extractTranscriptLines splits JSONL data into non-empty lines, or unpacks a single
// JSON array / wrapper object (messages, events, calls, turns) into individual JSON lines.
func extractTranscriptLines(data []byte) ([][]byte, bool) {
	trimmedAll := bytes.TrimSpace(data)
	if len(trimmedAll) == 0 {
		return nil, false
	}

	// Check if the entire file is a single JSON array or object (not JSONL).
	if trimmedAll[0] == '[' {
		var items []json.RawMessage
		if json.Unmarshal(trimmedAll, &items) == nil && len(items) > 0 {
			out := make([][]byte, 0, len(items))
			for _, it := range items {
				if t := bytes.TrimSpace(it); len(t) > 0 {
					out = append(out, t)
				}
			}
			return out, true
		}
	}

	if trimmedAll[0] == '{' {
		var wrapper struct {
			Messages []json.RawMessage `json:"messages"`
			Events   []json.RawMessage `json:"events"`
			Calls    []json.RawMessage `json:"calls"`
			Turns    []json.RawMessage `json:"turns"`
		}
		if json.Unmarshal(trimmedAll, &wrapper) == nil {
			var items []json.RawMessage
			switch {
			case len(wrapper.Messages) > 0:
				items = wrapper.Messages
			case len(wrapper.Events) > 0:
				items = wrapper.Events
			case len(wrapper.Calls) > 0:
				items = wrapper.Calls
			case len(wrapper.Turns) > 0:
				items = wrapper.Turns
			}
			if len(items) > 0 {
				out := make([][]byte, 0, len(items))
				for _, it := range items {
					if t := bytes.TrimSpace(it); len(t) > 0 {
						out = append(out, t)
					}
				}
				return out, true
			}
		}
	}

	var lines [][]byte
	reader := bufio.NewReader(bytes.NewReader(data))
	for {
		line, err := reader.ReadBytes('\n')
		if trimmed := bytes.TrimSpace(line); len(trimmed) > 0 {
			lines = append(lines, trimmed)
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			break
		}
	}
	return lines, false
}

func resolveAdapter(path string, lines [][]byte, isJSONDoc bool, targetAgent string) adapter.Adapter {
	if targetAgent != "" {
		if strings.EqualFold(targetAgent, "generic") {
			return adapter.Generic{}
		}
		for _, ad := range adapter.All() {
			if strings.EqualFold(ad.Name(), targetAgent) {
				return ad
			}
		}
		return nil
	}

	// Specific path-based matches (Codex, Gemini, Cursor) take priority when their directory/filename matches.
	for _, ad := range adapter.All() {
		if ad.Name() == "claude-code" {
			continue
		}
		if ad.Match(path) {
			return ad
		}
	}

	// Content-based sniffing across the first 30 lines to accurately identify any harness
	// regardless of where the file was saved or what it was named.
	sampleLimit := 30
	if len(lines) < sampleLimit {
		sampleLimit = len(lines)
	}
	sample := lines[:sampleLimit]

	type candidate struct {
		ad    adapter.Adapter
		score int
	}
	candidates := []candidate{
		{ad: adapter.Codex{}, score: scoreCodex(sample)},
		{ad: adapter.Gemini{}, score: scoreGemini(sample)},
		{ad: adapter.ClaudeCode{}, score: scoreClaudeCode(sample)},
		{ad: adapter.Cursor{}, score: scoreCursor(sample)},
	}

	var best adapter.Adapter
	bestScore := 0
	for _, c := range candidates {
		if c.score > bestScore {
			bestScore = c.score
			best = c.ad
		}
	}
	if best != nil && bestScore > 0 {
		return best
	}

	// Fallback: if Generic parses at least one record from the sample, use Generic.
	gen := adapter.Generic{}
	for _, l := range sample {
		if len(gen.Parse(l)) > 0 {
			return gen
		}
	}

	if !isJSONDoc && (adapter.ClaudeCode{}).Match(path) {
		return adapter.ClaudeCode{}
	}
	return nil
}

func scoreCodex(lines [][]byte) int {
	score := 0
	ad := adapter.Codex{}
	for _, l := range lines {
		var obj map[string]any
		if json.Unmarshal(l, &obj) != nil {
			continue
		}
		t, _ := obj["type"].(string)
		if t == "response_item" || t == "event_msg" || t == "session_meta" {
			if _, hasPayload := obj["payload"]; hasPayload {
				score += 3
			}
		}
		if len(ad.Parse(l)) > 0 {
			score += 2
		}
	}
	return score
}

func scoreGemini(lines [][]byte) int {
	score := 0
	ad := adapter.Gemini{}
	for _, l := range lines {
		var obj map[string]any
		if json.Unmarshal(l, &obj) != nil {
			continue
		}
		t, _ := obj["type"].(string)
		if t == "PLANNER_RESPONSE" || t == "GENERIC" || t == "USER_INPUT" {
			if _, hasStep := obj["step_index"]; hasStep {
				score += 3
			}
		}
		if len(ad.Parse(l)) > 0 {
			score += 2
		}
	}
	return score
}

func scoreClaudeCode(lines [][]byte) int {
	score := 0
	ad := adapter.ClaudeCode{}
	for _, l := range lines {
		var obj map[string]any
		if json.Unmarshal(l, &obj) != nil {
			continue
		}
		if _, hasParent := obj["parentUuid"]; hasParent {
			score += 2
		}
		t, _ := obj["type"].(string)
		if t == "assistant" || t == "user" {
			if _, hasMsg := obj["message"]; hasMsg {
				score += 2
			}
		}
		if len(ad.Parse(l)) > 0 {
			score += 2
		}
	}
	return score
}

func scoreCursor(lines [][]byte) int {
	score := 0
	ad := adapter.Cursor{}
	for _, l := range lines {
		var obj map[string]any
		if json.Unmarshal(l, &obj) != nil {
			continue
		}
		if _, hasCamel := obj["sessionId"]; hasCamel {
			score += 2
		}
		if _, hasTool := obj["tool"]; hasTool {
			if _, hasExit := obj["exit_code"]; hasExit {
				score += 2
			}
		}
		if len(ad.Parse(l)) > 0 {
			score += 1
		}
	}
	return score
}

func extractSessionIDFromLines(ad adapter.Adapter, lines [][]byte) string {
	limit := 50
	if len(lines) < limit {
		limit = len(lines)
	}
	for _, l := range lines[:limit] {
		for _, c := range ad.Parse(l) {
			if c.SessionID != "" {
				return c.SessionID
			}
		}
		var obj struct {
			SessionID      string `json:"session_id"`
			SessionIDCamel string `json:"sessionId"`
			ThreadID       string `json:"thread_id"`
			ConversationID string `json:"conversation_id"`
		}
		if json.Unmarshal(l, &obj) == nil {
			for _, candidate := range []string{obj.SessionID, obj.SessionIDCamel, obj.ThreadID, obj.ConversationID} {
				if candidate != "" {
					return candidate
				}
			}
		}
	}
	return ""
}

func fallbackSessionID(sourcePath string, firstLine []byte) string {
	sum := sha256.Sum256(append([]byte(filepath.Base(sourcePath)+":"), firstLine...))
	return fmt.Sprintf("import-%s", hex.EncodeToString(sum[:6]))
}

func expandHome(path string) string {
	if path == "~" || strings.HasPrefix(path, "~/") || strings.HasPrefix(path, "~\\") {
		if home, err := os.UserHomeDir(); err == nil && home != "" {
			if path == "~" {
				return home
			}
			return filepath.Join(home, path[2:])
		}
	}
	return path
}
