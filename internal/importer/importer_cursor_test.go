package importer

import (
	"crypto/sha256"
	"database/sql"
	"encoding/binary"
	"encoding/hex"
	"os"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"

	"chakshu/internal/store"
)

func TestImportCursorStoreDB(t *testing.T) {
	tmp := t.TempDir()
	st, err := store.Open(filepath.Join(tmp, "chakshu.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	sessDir := filepath.Join(tmp, ".cursor", "chats", "projhash", "cli-imp-1")
	if err := os.MkdirAll(sessDir, 0o755); err != nil {
		t.Fatal(err)
	}
	dbPath := filepath.Join(sessDir, "store.db")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE blobs (id TEXT PRIMARY KEY, data BLOB);`); err != nil {
		db.Close()
		t.Fatal(err)
	}

	leaves := [][]byte{
		[]byte(`{"role":"user","content":"Run tests"}`),
		[]byte(`{"role":"assistant","content":[{"type":"tool-call","toolCallId":"tc-imp-1","toolName":"run_terminal_cmd","args":{"command":"go test ./..."}}]}`),
		[]byte(`{"role":"tool","content":[{"type":"tool-result","toolCallId":"tc-imp-1","toolName":"run_terminal_cmd","result":"PASS","isError":false}]}`),
	}
	var rootProto []byte
	for _, leaf := range leaves {
		sum := sha256.Sum256(leaf)
		id := hex.EncodeToString(sum[:])
		if _, err := db.Exec(`INSERT INTO blobs (id, data) VALUES (?, ?)`, id, leaf); err != nil {
			db.Close()
			t.Fatal(err)
		}
		rootProto = append(rootProto, 0x0a)
		rootProto = binary.AppendUvarint(rootProto, uint64(len(sum)))
		rootProto = append(rootProto, sum[:]...)
	}
	rootSum := sha256.Sum256(rootProto)
	rootID := hex.EncodeToString(rootSum[:])
	if _, err := db.Exec(`INSERT INTO blobs (id, data) VALUES (?, ?)`, rootID, rootProto); err != nil {
		db.Close()
		t.Fatal(err)
	}
	metaJSON := `{"agentId":"cli-imp-1","latestRootBlobId":"` + rootID + `","lastUsedModel":"claude-4-sonnet","createdAt":1764669600000}`
	if _, err := db.Exec(`INSERT INTO meta (key, value) VALUES ('0', ?)`, metaJSON); err != nil {
		db.Close()
		t.Fatal(err)
	}
	db.Close()

	stats, err := ImportPath(st, sessDir, "")
	if err != nil {
		t.Fatalf("ImportPath failed: %v", err)
	}
	if stats.FilesProcessed != 1 || stats.CallsImported != 3 {
		t.Fatalf("unexpected ImportStats: %+v", stats)
	}
	calls, err := st.BySession("cli-imp-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(calls) != 2 { // user_prompt + completed run_terminal_cmd
		t.Fatalf("expected 2 stored calls after tool_result merge, got %d", len(calls))
	}
}
