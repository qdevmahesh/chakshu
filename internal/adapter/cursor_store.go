package adapter

import (
	"bytes"
	"database/sql"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

type cursorStoreMeta struct {
	AgentID          string `json:"agentId"`
	LatestRootBlobID string `json:"latestRootBlobId"`
	LastUsedModel    string `json:"lastUsedModel"`
	CreatedAt        any    `json:"createdAt"`
	CreatedAtMs      int64  `json:"createdAtMs"`
	CWD              string `json:"cwd"`
}

type cursorMetaSidecar struct {
	CWD         string `json:"cwd"`
	CreatedAtMs int64  `json:"createdAtMs"`
	UpdatedAtMs int64  `json:"updatedAtMs"`
}

type cursorBlobLeaf struct {
	id   string
	data []byte
}

// HandlesFile reports whether path is a Cursor SQLite session container.
func (Cursor) HandlesFile(path string) bool {
	return strings.HasSuffix(strings.ToLower(path), ".db")
}

// TranscriptVersion returns a change-detecting version token for a Cursor store.db file.
func (Cursor) TranscriptVersion(path string) (int64, error) {
	return cursorStoreVersion(path)
}

// ExtractTranscriptLines reads a Cursor Agent CLI SQLite session database (store.db),
// traverses its content-addressed blob DAG from latestRootBlobId, and returns normalized
// JSON lines compatible with Cursor.Parse.
func (c Cursor) ExtractTranscriptLines(path string) ([][]byte, string, int64, error) {
	version, err := cursorStoreVersion(path)
	if err != nil {
		return nil, "", 0, err
	}

	sessionID := c.SessionID(path)
	sidecar := readCursorMetaSidecar(filepath.Join(filepath.Dir(path), "meta.json"))

	dsn := "file:" + filepath.ToSlash(path) + "?mode=ro&_pragma=busy_timeout(2000)"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, sessionID, version, err
	}
	defer db.Close()

	meta := readCursorStoreMeta(db)
	if sessionID == "" && meta.AgentID != "" {
		sessionID = meta.AgentID
	}

	cwd := meta.CWD
	if cwd == "" {
		cwd = sidecar.CWD
	}

	baseTS := parseCursorAnyTimestamp(meta.CreatedAt)
	if baseTS.IsZero() && meta.CreatedAtMs > 0 {
		baseTS = time.UnixMilli(meta.CreatedAtMs).UTC()
	}
	if baseTS.IsZero() && sidecar.CreatedAtMs > 0 {
		baseTS = time.UnixMilli(sidecar.CreatedAtMs).UTC()
	}

	var leaves []cursorBlobLeaf
	if meta.LatestRootBlobID != "" {
		w := &cursorBlobWalker{
			db:      db,
			visited: make(map[string]bool),
			cwd:     cwd,
		}
		w.walkBlob(strings.ToLower(strings.TrimSpace(meta.LatestRootBlobID)))
		leaves = w.leaves
		if cwd == "" {
			cwd = w.cwd
		}
	}

	if len(leaves) == 0 {
		leaves = readAllJSONBlobs(db)
	}

	lines := make([][]byte, 0, len(leaves))
	for i, leaf := range leaves {
		enriched := enrichCursorLeafJSON(leaf.id, leaf.data, sessionID, meta.LastUsedModel, cwd, baseTS, i)
		if len(enriched) > 0 {
			lines = append(lines, enriched)
		}
	}

	return lines, sessionID, version, nil
}

func cursorStoreVersion(path string) (int64, error) {
	fi, err := os.Stat(path)
	if err != nil {
		return 0, err
	}
	ver := fi.ModTime().UnixNano()
	if walFi, err := os.Stat(path + "-wal"); err == nil {
		if walMod := walFi.ModTime().UnixNano(); walMod > ver {
			ver = walMod
		}
		if walFi.Size() > 0 {
			ver ^= walFi.Size()
		}
	}
	if ver == 0 {
		ver = fi.Size()
	}
	return ver, nil
}

func readCursorMetaSidecar(path string) cursorMetaSidecar {
	var sidecar cursorMetaSidecar
	data, err := os.ReadFile(path)
	if err != nil {
		return sidecar
	}
	_ = json.Unmarshal(data, &sidecar)
	return sidecar
}

func readCursorStoreMeta(db *sql.DB) cursorStoreMeta {
	var meta cursorStoreMeta
	rows, err := db.Query(`SELECT value FROM meta`)
	if err != nil {
		return meta
	}
	defer rows.Close()

	for rows.Next() {
		var raw string
		if err := rows.Scan(&raw); err != nil {
			continue
		}
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		payload := []byte(trimmed)
		if !strings.HasPrefix(trimmed, "{") {
			decoded, err := hex.DecodeString(trimmed)
			if err != nil {
				continue
			}
			payload = bytes.TrimSpace(decoded)
		}
		var candidate cursorStoreMeta
		if json.Unmarshal(payload, &candidate) == nil {
			if candidate.AgentID != "" || candidate.LatestRootBlobID != "" || candidate.LastUsedModel != "" {
				return candidate
			}
			meta = candidate
		}
	}
	return meta
}

type cursorBlobWalker struct {
	db      *sql.DB
	visited map[string]bool
	leaves  []cursorBlobLeaf
	cwd     string
}

func (w *cursorBlobWalker) fetchBlob(id string) ([]byte, bool) {
	var data []byte
	err := w.db.QueryRow(`SELECT data FROM blobs WHERE id = ?`, id).Scan(&data)
	if err != nil || len(data) == 0 {
		return nil, false
	}
	return data, true
}

func (w *cursorBlobWalker) walkBlob(id string) {
	if id == "" || w.visited[id] {
		return
	}
	w.visited[id] = true

	data, ok := w.fetchBlob(id)
	if !ok {
		return
	}

	trimmed := bytes.TrimSpace(data)
	if len(trimmed) > 0 && trimmed[0] == '{' && json.Valid(trimmed) {
		w.leaves = append(w.leaves, cursorBlobLeaf{id: id, data: trimmed})
		return
	}

	w.walkProtoBytes(id, data, 0)
}

func (w *cursorBlobWalker) walkProtoBytes(parentID string, data []byte, depth int) {
	if depth > 8 || len(data) == 0 {
		return
	}
	pos := 0
	for pos < len(data) {
		tag, n := binary.Uvarint(data[pos:])
		if n <= 0 {
			return
		}
		pos += n
		wireType := tag & 0x07
		switch wireType {
		case 0: // varint
			_, vn := binary.Uvarint(data[pos:])
			if vn <= 0 {
				return
			}
			pos += vn
		case 1: // 64-bit
			if pos+8 > len(data) {
				return
			}
			pos += 8
		case 2: // length-delimited
			ln, lnBytes := binary.Uvarint(data[pos:])
			if lnBytes <= 0 || ln > uint64(len(data)-pos-lnBytes) {
				return
			}
			pos += lnBytes
			val := data[pos : pos+int(ln)]
			pos += int(ln)
			w.handleProtoBytesField(parentID, val, depth)
		case 5: // 32-bit
			if pos+4 > len(data) {
				return
			}
			pos += 4
		default:
			return
		}
	}
}

func (w *cursorBlobWalker) handleProtoBytesField(parentID string, val []byte, depth int) {
	if len(val) == 32 {
		ref := hex.EncodeToString(val)
		if _, ok := w.fetchBlob(ref); ok {
			w.walkBlob(ref)
			return
		}
	}
	if len(val) == 64 && isHexASCII(val) {
		ref := strings.ToLower(string(val))
		if _, ok := w.fetchBlob(ref); ok {
			w.walkBlob(ref)
			return
		}
	}

	trimmed := bytes.TrimSpace(val)
	if len(trimmed) > 0 && trimmed[0] == '{' && json.Valid(trimmed) {
		w.leaves = append(w.leaves, cursorBlobLeaf{id: parentID, data: trimmed})
		return
	}

	if w.cwd == "" && looksLikeAbsPath(val) {
		w.cwd = string(val)
		return
	}

	w.walkProtoBytes(parentID, val, depth+1)
}

func readAllJSONBlobs(db *sql.DB) []cursorBlobLeaf {
	rows, err := db.Query(`SELECT id, data FROM blobs ORDER BY rowid ASC`)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var leaves []cursorBlobLeaf
	for rows.Next() {
		var id string
		var data []byte
		if err := rows.Scan(&id, &data); err != nil {
			continue
		}
		trimmed := bytes.TrimSpace(data)
		if len(trimmed) > 0 && trimmed[0] == '{' && json.Valid(trimmed) {
			leaves = append(leaves, cursorBlobLeaf{id: id, data: trimmed})
		}
	}
	return leaves
}

func enrichCursorLeafJSON(blobID string, raw []byte, sessionID, model, cwd string, baseTS time.Time, idx int) []byte {
	var obj map[string]any
	if err := json.Unmarshal(raw, &obj); err != nil {
		return nil
	}
	if _, ok := obj["id"]; !ok && blobID != "" {
		obj["id"] = blobID
	}
	if _, ok := obj["sessionId"]; !ok && sessionID != "" {
		if _, okAlt := obj["session_id"]; !okAlt {
			obj["sessionId"] = sessionID
		}
	}
	if _, ok := obj["model"]; !ok && model != "" {
		obj["model"] = model
	}
	if _, ok := obj["cwd"]; !ok && cwd != "" {
		obj["cwd"] = cwd
	}
	if _, ok := obj["timestamp"]; !ok && !baseTS.IsZero() {
		if _, okAlt := obj["ts"]; !okAlt {
			obj["timestamp"] = baseTS.Add(time.Duration(idx) * time.Millisecond).Format(time.RFC3339Nano)
		}
	}
	out, err := json.Marshal(obj)
	if err != nil {
		return nil
	}
	return out
}

func parseCursorAnyTimestamp(v any) time.Time {
	switch t := v.(type) {
	case float64:
		if t > 0 {
			return time.UnixMilli(int64(t)).UTC()
		}
	case int64:
		if t > 0 {
			return time.UnixMilli(t).UTC()
		}
	case string:
		if ts := parseCursorTimestamp(t); !ts.IsZero() {
			return ts
		}
		if ms, err := strconv.ParseInt(strings.TrimSpace(t), 10, 64); err == nil && ms > 0 {
			return time.UnixMilli(ms).UTC()
		}
	}
	return time.Time{}
}

func isHexASCII(b []byte) bool {
	for _, c := range b {
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return true
}

func looksLikeAbsPath(b []byte) bool {
	if len(b) < 2 || len(b) > 512 {
		return false
	}
	isUnix := b[0] == '/'
	isWin := len(b) >= 3 && ((b[0] >= 'A' && b[0] <= 'Z') || (b[0] >= 'a' && b[0] <= 'z')) && b[1] == ':' && (b[2] == '\\' || b[2] == '/')
	if !isUnix && !isWin {
		return false
	}
	for _, c := range b {
		if c < 0x20 || c == 0x7f {
			return false
		}
	}
	return true
}
