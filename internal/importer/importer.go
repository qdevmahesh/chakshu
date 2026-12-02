package importer

import (
	"bufio"
	"bytes"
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

// ImportStats tracks files and calls ingested during an import run.
type ImportStats struct {
	FilesProcessed int
	CallsImported  int
	FilesSkipped   int
}

// ImportPath scans a file or directory and ingests matching agent transcripts into the store.
func ImportPath(st *store.Store, root string, targetAgent string) (ImportStats, error) {
	var stats ImportStats

	adapters := adapter.All()
	if targetAgent != "" {
		var filtered []adapter.Adapter
		for _, ad := range adapters {
			if strings.EqualFold(ad.Name(), targetAgent) {
				filtered = append(filtered, ad)
			}
		}
		adapters = filtered
	}

	info, err := os.Stat(root)
	if err != nil {
		return stats, err
	}

	importFile := func(path string) error {
		var matchedAdapter adapter.Adapter
		for _, ad := range adapters {
			if ad.Match(path) {
				matchedAdapter = ad
				break
			}
		}
		if matchedAdapter == nil {
			stats.FilesSkipped++
			return nil
		}

		f, err := os.Open(path)
		if err != nil {
			return err
		}
		defer f.Close()

		sessionID := ""
		if s, ok := matchedAdapter.(interface{ SessionID(string) string }); ok {
			sessionID = s.SessionID(path)
		}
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
			SourcePath: path,
		}

		reader := bufio.NewReader(f)
		var calls []event.ToolCall
		var offset int64

		for {
			line, err := reader.ReadBytes('\n')
			offset += int64(len(line))
			if len(line) > 0 {
				trimmed := bytes.TrimSpace(line)
				parsed := matchedAdapter.Parse(trimmed)
				if len(parsed) > 0 {
					for i := range parsed {
						parsed[i].Source = path
						if parsed[i].SessionID == "" || strings.Contains(filepath.ToSlash(path), "/subagents/") {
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
			if err == io.EOF {
				break
			}
			if err != nil {
				return err
			}
		}

		approvals := correlator.Finalize()
		if len(calls) > 0 || len(approvals) > 0 {
			if err := st.CommitWithApprovals(path, calls, approvals, offset); err != nil {
				return err
			}
			policy.ProcessCalls(st, nil, calls)
			if len(calls) > 0 {
				allSessionCalls := append(append([]event.ToolCall(nil), existingCalls...), calls...)
				if mems, edges := memory.ExtractSessionMemories(allSessionCalls); len(mems) > 0 {
					_ = st.UpsertSessionMemories(mems, edges)
				}
			}
			stats.CallsImported += len(calls)
		}
		stats.FilesProcessed++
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
