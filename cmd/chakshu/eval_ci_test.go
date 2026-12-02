package main

import (
	"path/filepath"
	"testing"

	"chakshu/internal/store"
)

func TestRunEvalCICleanStore(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "eval-ci.db"))
	if err != nil {
		t.Fatalf("store.Open failed: %v", err)
	}
	defer st.Close()

	res, err := runEvalCI(st, "", 70.0)
	if err != nil {
		t.Fatalf("runEvalCI failed: %v", err)
	}
	if !res.Passed || len(res.Regressions) != 0 {
		t.Fatalf("expected clean store to pass eval CI gate, got %+v", res)
	}

	// Non-existent suite should fail gate cleanly without crashing
	resFail, err := runEvalCI(st, "missing-suite", 70.0)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if resFail.Passed || len(resFail.FailureReasons) == 0 {
		t.Fatalf("expected missing suite to fail gate, got %+v", resFail)
	}
}
