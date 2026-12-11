// Package watcher tails agent transcripts and feeds new tool calls to the store.
package watcher

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"chakshu/internal/adapter"
	"chakshu/internal/approval"
	"chakshu/internal/event"
	"chakshu/internal/memory"
	"chakshu/internal/policy"
	"chakshu/internal/store"
)

// Run polls the adapter's roots until ctx is cancelled. Polling is deliberately
// simple for the MVP; swap in fsnotify later if latency matters.
func Run(ctx context.Context, st *store.Store, ad adapter.Adapter, every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		scan(st, ad)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// ScanAll runs a single scan across all adapter roots.
func ScanAll(st *store.Store) {
	for _, ad := range adapter.All() {
		scan(st, ad)
	}
}

// BackfillTrackedApprovals scans already-tracked transcript files (from the
// offsets table) from byte 0 in read-only mode to extract and upsert approval
// events without altering tool_calls or file offsets. This ensures upgraded
// installations populate approval history immediately.
func BackfillTrackedApprovals(st *store.Store) int {
	paths, err := st.TrackedOffsetPaths()
	if err != nil || len(paths) == 0 {
		return 0
	}
	adapters := adapter.All()
	total := 0
	for _, path := range paths {
		var matched adapter.Adapter
		for _, ad := range adapters {
			if ad.Match(path) {
				matched = ad
				break
			}
		}
		if matched == nil {
			continue
		}
		n, err := backfillApprovalsFile(st, matched, path)
		if err != nil {
			continue
		}
		total += n
	}
	return total
}

func backfillApprovalsFile(st *store.Store, ad adapter.Adapter, path string) (int, error) {
	var fallbackSessionID string
	if idSource, ok := ad.(interface{ SessionID(string) string }); ok {
		fallbackSessionID = idSource.SessionID(path)
	}

	var lines [][]byte
	if reader, ok := ad.(adapter.FileTranscriptReader); ok && reader.HandlesFile(path) {
		extracted, sid, _, err := reader.ExtractTranscriptLines(path)
		if err != nil {
			return 0, err
		}
		if sid != "" {
			fallbackSessionID = sid
		}
		lines = extracted
	} else {
		f, err := os.Open(path)
		if err != nil {
			return 0, err
		}
		defer f.Close()

		r := bufio.NewReader(f)
		for {
			line, err := r.ReadBytes('\n')
			if len(line) > 0 {
				lines = append(lines, bytes.TrimSpace(line))
			}
			if err != nil {
				break
			}
		}
	}

	var existingApprovals []event.ApprovalEvent
	var existingCalls []event.ToolCall
	if fallbackSessionID != "" {
		existingApprovals, _ = st.ApprovalsBySession(fallbackSessionID)
		existingCalls, _ = st.BySession(fallbackSessionID)
	}
	correlator := approval.NewCorrelator(existingApprovals, nil)
	correlator.SeedToolCalls(existingCalls)
	extractCtx := approval.ExtractContext{
		SessionID:  fallbackSessionID,
		SourcePath: path,
	}

	for _, trimmed := range lines {
		if len(trimmed) == 0 {
			continue
		}
		for _, sig := range approval.ExtractLine(ad.Name(), trimmed, extractCtx) {
			correlator.Process(sig)
		}
	}
	approvals := correlator.Finalize()
	if len(approvals) == 0 {
		return 0, nil
	}
	if err := st.UpsertApprovalEvents(approvals); err != nil {
		return 0, err
	}
	return len(approvals), nil
}

func scan(st *store.Store, ad adapter.Adapter) {
	for _, root := range ad.Roots() {
		_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() || !ad.Match(path) {
				return nil
			}
			if err := ingest(st, ad, path); err != nil {
				log.Printf("chakshu: %s: %v", path, err)
			}
			return nil
		})
	}
}

func ingest(st *store.Store, ad adapter.Adapter, path string) error {
	off, err := st.Offset(path)
	if err != nil {
		return err
	}

	var fallbackSessionID string
	if idSource, ok := ad.(interface{ SessionID(string) string }); ok {
		fallbackSessionID = idSource.SessionID(path)
	}

	if reader, ok := ad.(adapter.FileTranscriptReader); ok && reader.HandlesFile(path) {
		ver, err := reader.TranscriptVersion(path)
		if err != nil {
			return err
		}
		if ver != 0 && ver == off {
			return nil
		}
		lines, sid, newVer, err := reader.ExtractTranscriptLines(path)
		if err != nil {
			return err
		}
		if sid != "" {
			fallbackSessionID = sid
		}
		return ingestLines(st, ad, path, fallbackSessionID, lines, newVer)
	}

	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()

	fi, err := f.Stat()
	if err != nil {
		return err
	}
	if fi.Size() < off { // file was truncated or replaced
		off = 0
	}
	if fi.Size() == off {
		return nil
	}
	if _, err := f.Seek(off, io.SeekStart); err != nil {
		return err
	}

	var lines [][]byte
	r := bufio.NewReader(f)
	for {
		line, err := r.ReadBytes('\n')
		if err != nil {
			break // EOF: a trailing partial line is left for the next pass
		}
		off += int64(len(line))
		lines = append(lines, bytes.TrimSpace(line))
	}
	return ingestLines(st, ad, path, fallbackSessionID, lines, off)
}

func ingestLines(st *store.Store, ad adapter.Adapter, path, fallbackSessionID string, lines [][]byte, newOff int64) error {
	var existingApprovals []event.ApprovalEvent
	var existingCalls []event.ToolCall
	if fallbackSessionID != "" {
		existingApprovals, _ = st.ApprovalsBySession(fallbackSessionID)
		existingCalls, _ = st.BySession(fallbackSessionID)
	}
	correlator := approval.NewCorrelator(existingApprovals, nil)
	correlator.SeedToolCalls(existingCalls)
	extractCtx := approval.ExtractContext{
		SessionID:  fallbackSessionID,
		SourcePath: path,
	}

	var calls []event.ToolCall
	for _, trimmed := range lines {
		if len(trimmed) == 0 {
			continue
		}
		for _, c := range ad.Parse(trimmed) {
			c.Source = path
			if c.SessionID == "" || strings.Contains(filepath.ToSlash(path), "/subagents/") {
				if fallbackSessionID != "" {
					c.SessionID = fallbackSessionID
				}
			}
			if ad.Name() == "gemini" && c.SessionID != "" && !strings.Contains(c.ID, c.SessionID) {
				c.ID = c.SessionID + "-" + c.ID
			}
			calls = append(calls, c)
		}
		for _, sig := range approval.ExtractLine(ad.Name(), trimmed, extractCtx) {
			correlator.Process(sig)
		}
	}
	approvals := correlator.Finalize()
	if err := st.CommitWithApprovals(path, calls, approvals, newOff); err != nil {
		return err
	}
	if len(calls) > 0 {
		policy.ProcessCalls(st, nil, calls)
		bySession := make(map[string][]event.ToolCall)
		for _, c := range existingCalls {
			if c.SessionID != "" {
				bySession[c.SessionID] = append(bySession[c.SessionID], c)
			}
		}
		for _, c := range calls {
			if c.SessionID != "" {
				bySession[c.SessionID] = append(bySession[c.SessionID], c)
			}
		}
		now := time.Now()
		for _, sc := range bySession {
			if alerts := DetectRunawayGuardrails(sc, now); len(alerts) > 0 {
				PersistLoopAlerts(st, alerts)
			}
			if mems, edges := memory.ExtractSessionMemories(sc); len(mems) > 0 {
				_ = st.UpsertSessionMemories(mems, edges)
			}
		}
	}
	return nil
}
