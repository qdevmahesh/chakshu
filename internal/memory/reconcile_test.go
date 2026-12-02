package memory

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"chakshu/internal/store"
)

func TestReconcileSessionMemoriesStaleSupersededContradicted(t *testing.T) {
	ws := t.TempDir()
	existingFile := filepath.Join(ws, "keep.go")
	if err := os.WriteFile(existingFile, []byte("package main\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC()
	items := []store.SessionMemoryRecord{
		{
			ID:         "m-stale",
			SessionID:  "s1",
			MemoryType: "decision",
			Title:      "Old deleted file decision",
			Content:    "Keep handler in deleted.go",
			FilePath:   "deleted.go",
			Status:     "active",
			UserState:  "unreviewed",
			UpdatedAt:  now.Add(-1 * time.Hour),
		},
		{
			ID:         "m-old",
			SessionID:  "s1",
			MemoryType: "decision",
			Title:      "Older keep.go decision",
			Content:    "Pool size 8",
			FilePath:   "keep.go",
			Status:     "active",
			UserState:  "unreviewed",
			UpdatedAt:  now.Add(-30 * time.Minute),
		},
		{
			ID:         "m-new",
			SessionID:  "s2",
			MemoryType: "decision",
			Title:      "Newer keep.go decision",
			Content:    "Pool size 16",
			FilePath:   "keep.go",
			Status:     "active",
			UserState:  "unreviewed",
			UpdatedAt:  now,
		},
		{
			ID:         "m-pos",
			SessionID:  "s1",
			MemoryType: "constraint",
			Title:      "Use redis",
			Content:    "Always use redis for session cache.",
			Status:     "active",
			UserState:  "unreviewed",
			UpdatedAt:  now.Add(-10 * time.Minute),
		},
		{
			ID:         "m-neg",
			SessionID:  "s2",
			MemoryType: "constraint",
			Title:      "Ban redis",
			Content:    "Never use redis in local-first mode.",
			Status:     "active",
			UserState:  "unreviewed",
			UpdatedAt:  now.Add(-5 * time.Minute),
		},
	}

	out := ReconcileSessionMemories(nil, items, ws)
	byID := make(map[string]string)
	for _, it := range out {
		byID[it.ID] = it.Status
	}

	if byID["m-stale"] != "stale" {
		t.Fatalf("expected m-stale=stale, got %q", byID["m-stale"])
	}
	if byID["m-old"] != "superseded" {
		t.Fatalf("expected m-old=superseded, got %q", byID["m-old"])
	}
	if byID["m-new"] != "active" {
		t.Fatalf("expected m-new=active, got %q", byID["m-new"])
	}
	if byID["m-pos"] != "contradicted" || byID["m-neg"] != "contradicted" {
		t.Fatalf("expected m-pos and m-neg contradicted, got pos=%q neg=%q", byID["m-pos"], byID["m-neg"])
	}
}
