package snapshot

import (
	"os"
	"path/filepath"
	"testing"

	"chakshu/internal/store"
)

func TestCaptureAndRollback(t *testing.T) {
	tmp := t.TempDir()
	st, err := store.Open(filepath.Join(tmp, "snap.db"))
	if err != nil {
		t.Fatalf("store.Open failed: %v", err)
	}
	defer st.Close()

	snapDir := filepath.Join(tmp, "snaps")
	target := filepath.Join(tmp, "app.go")
	original := "package main\nfunc main() { println(\"v1\") }\n"
	if err := os.WriteFile(target, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}

	hookJSON := []byte(`{"session_id":"s1","tool_use_id":"call-edit-1","tool_name":"Edit","tool_input":{"file_path":"` + target + `"}}`)
	rec, err := CaptureFromHook(st, snapDir, hookJSON)
	if err != nil || rec == nil {
		t.Fatalf("CaptureFromHook failed: err=%v rec=%v", err, rec)
	}
	if !rec.Existed || rec.SHA256Before == "" {
		t.Fatalf("expected existing file snapshot with hash, got %+v", rec)
	}

	// Simulate broken AI edit
	if err := os.WriteFile(target, []byte("package main\nfunc main() { BROKEN }\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	restored, err := Rollback(st, "call-edit-1")
	if err != nil {
		t.Fatalf("Rollback failed: %v", err)
	}
	if !restored.RolledBack {
		t.Fatalf("expected RolledBack=true")
	}

	gotBytes, err := os.ReadFile(target)
	if err != nil {
		t.Fatal(err)
	}
	if string(gotBytes) != original {
		t.Fatalf("expected %q, got %q", original, string(gotBytes))
	}
}
