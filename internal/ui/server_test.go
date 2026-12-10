package ui

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"chakshu/internal/event"
	"chakshu/internal/store"
)

func TestDashboardServerAndAPI(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "ui_test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	exit0 := 0
	calls := []event.ToolCall{
		{
			ID:        "c-safe",
			Agent:     "gemini",
			SessionID: "01936b8e-0000-0000-0000-000012345678",
			Tool:      "run_command",
			Kind:      "tool",
			Input:     `{"CommandLine":"go test ./..."}`,
			Status:    "success",
			ExitCode:  &exit0,
			Duration:  350 * time.Millisecond,
			Timestamp: time.Now(),
		},
		{
			ID:        "c-risk",
			Agent:     "codex",
			SessionID: "01936b8e-0000-0000-0000-0000ab12cd34",
			Tool:      "exec_command",
			Kind:      "tool",
			Input:     `rm -rf /workspace/.env`,
			Status:    "failed",
			Timestamp: time.Now(),
		},
	}
	if err := st.Commit("trans1", calls, 100); err != nil {
		t.Fatal(err)
	}

	handler := Handler(st)

	// Test 1: GET / (Dashboard HTML)
	{
		req := httptest.NewRequest("GET", "/", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Errorf("GET / returned status %d, want 200", rec.Code)
		}
		if !strings.Contains(rec.Body.String(), "CHAKSHU") {
			t.Errorf("GET / response missing CHAKSHU title")
		}
	}

	// Test 1b: POST /api/refresh (Force rescan)
	{
		req := httptest.NewRequest("POST", "/api/refresh", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Errorf("POST /api/refresh status = %d, want 200", rec.Code)
		}
		var res map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil || res["status"] != "ok" {
			t.Errorf("POST /api/refresh response invalid: %v", res)
		}
	}

	// Test 2: GET /api/stats (Summary)
	{
		req := httptest.NewRequest("GET", "/api/stats", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Errorf("GET /api/stats status = %d, want 200", rec.Code)
		}
		var statRes map[string]interface{}
		if err := json.Unmarshal(rec.Body.Bytes(), &statRes); err != nil {
			t.Fatalf("failed to decode /api/stats JSON: %v", err)
		}
		if statRes["TotalCalls"].(float64) != 2 {
			t.Errorf("TotalCalls = %v, want 2", statRes["TotalCalls"])
		}
	}

	// Test 3: GET /api/calls (Calls list with enrichment)
	{
		req := httptest.NewRequest("GET", "/api/calls?limit=10", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Errorf("GET /api/calls status = %d, want 200", rec.Code)
		}
		var callsRes []UICall
		if err := json.Unmarshal(rec.Body.Bytes(), &callsRes); err != nil {
			t.Fatalf("failed to decode /api/calls JSON: %v", err)
		}
		if len(callsRes) != 2 {
			t.Fatalf("expected 2 calls, got %d", len(callsRes))
		}
		if callsRes[0].ShortSessionID == "" {
			t.Errorf("expected ShortSessionID to be populated")
		}
	}

	// Test 4: GET /api/audit (Flagged risks)
	{
		req := httptest.NewRequest("GET", "/api/audit", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Errorf("GET /api/audit status = %d, want 200", rec.Code)
		}
		var auditRes []UICall
		if err := json.Unmarshal(rec.Body.Bytes(), &auditRes); err != nil {
			t.Fatalf("failed to decode /api/audit JSON: %v", err)
		}
		if len(auditRes) != 1 || auditRes[0].ID != "c-risk" {
			t.Errorf("expected 1 flagged risk call, got %d", len(auditRes))
		}
	}

	// Test 5: GET /api/sessions (Aggregated session list)
	{
		req := httptest.NewRequest("GET", "/api/sessions", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Errorf("GET /api/sessions status = %d, want 200", rec.Code)
		}
		var sessions []map[string]interface{}
		if err := json.Unmarshal(rec.Body.Bytes(), &sessions); err != nil {
			t.Fatalf("failed to decode /api/sessions JSON: %v", err)
		}
		if len(sessions) != 2 {
			t.Errorf("expected 2 sessions, got %d", len(sessions))
		}
	}

	// Test 6: GET /api/session?id=... (Session deep dive)
	{
		req := httptest.NewRequest("GET", "/api/session?id=01936b8e-0000-0000-0000-000012345678", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Errorf("GET /api/session status = %d, want 200", rec.Code)
		}
		var detail UISessionDetail
		if err := json.Unmarshal(rec.Body.Bytes(), &detail); err != nil {
			t.Fatalf("failed to decode /api/session JSON: %v", err)
		}
		if detail.Summary.SessionID != "01936b8e-0000-0000-0000-000012345678" {
			t.Errorf("unexpected detail summary session id: %s", detail.Summary.SessionID)
		}
		if len(detail.Calls) != 1 {
			t.Errorf("expected 1 call in session detail, got %d", len(detail.Calls))
		}
	}
}

func TestCallsPaginationMessagesAndScopedStats(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "p.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	watching.Store(true) // avoid scanning real transcripts in tests

	now := time.Now()
	exit0 := 0
	var calls []event.ToolCall
	for i := 0; i < 5; i++ {
		calls = append(calls, event.ToolCall{ID: fmt.Sprintf("t%d", i), Agent: "codex", SessionID: "sa", Tool: "exec",
			Kind: "tool", Input: "ls", Status: "success", ExitCode: &exit0, Timestamp: now.Add(time.Duration(i) * time.Second)})
	}
	calls = append(calls, event.ToolCall{ID: "m1", Agent: "codex", SessionID: "sa", Tool: "user_prompt", Kind: "message",
		Input: "hello", Status: "success", ExitCode: &exit0, Completed: true, Timestamp: now.Add(10 * time.Second)})
	if err := st.Commit("x", calls, 1); err != nil {
		t.Fatal(err)
	}
	h := Handler(st)

	get := func(url string) (*httptest.ResponseRecorder, []UICall) {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", url, nil))
		var out []UICall
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec, out
	}

	rec, page := get("/api/calls?limit=2&offset=1")
	if len(page) != 2 || rec.Header().Get("X-Total-Count") != "5" || rec.Header().Get("X-Has-More") != "true" {
		t.Errorf("pagination wrong: len=%d total=%s more=%s", len(page), rec.Header().Get("X-Total-Count"), rec.Header().Get("X-Has-More"))
	}
	_, withMsg := get("/api/calls?messages=1&limit=50")
	if len(withMsg) != 6 {
		t.Errorf("messages=1 should include chat turns, got %d", len(withMsg))
	}
	_, onlyMsg := get("/api/calls?kind=message")
	if len(onlyMsg) != 1 || onlyMsg[0].Tool != "user_prompt" {
		t.Errorf("kind=message filter wrong: %+v", onlyMsg)
	}
	_, searched := get("/api/calls?q=nomatch")
	if len(searched) != 0 {
		t.Errorf("search should filter server-side")
	}

	_, descCalls := get("/api/calls?limit=5")
	_, ascCalls := get("/api/calls?limit=5&order=asc")
	if len(descCalls) > 1 && len(ascCalls) > 1 {
		if descCalls[0].ID == ascCalls[0].ID {
			t.Errorf("order=asc should reverse calls compared to order=desc")
		}
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/stats?session=sa", nil))
	var sum map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &sum)
	if sum["TotalCalls"].(float64) != 5 || sum["MessageCount"].(float64) != 1 {
		t.Errorf("scoped stats wrong: %v", sum)
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/meta", nil))
	var meta UIMeta
	if err := json.Unmarshal(rec.Body.Bytes(), &meta); err != nil || meta.TotalEvents != 6 || meta.ActiveWindowSeconds != 300 {
		t.Errorf("meta wrong: %+v err=%v", meta, err)
	}
}

func TestStaticIconServing(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "icon_test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	h := Handler(st)

	for _, endpoint := range []string{"/icon.svg", "/chakshu.svg"} {
		req := httptest.NewRequest("GET", endpoint, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Errorf("GET %s returned code %d, want 200", endpoint, rec.Code)
		}
		body := rec.Body.String()
		if !strings.Contains(body, "<svg") || !strings.Contains(body, "Chakshu Eagle Icon") {
			t.Errorf("GET %s body does not contain Chakshu SVG icon", endpoint)
		}
	}
}

func TestServeGracefulShutdown(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "serve_test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	ctx, cancel := context.WithCancel(context.Background())
	errCh := make(chan error, 1)
	go func() {
		errCh <- Serve(ctx, st, "127.0.0.1", 0)
	}()

	time.Sleep(50 * time.Millisecond)
	cancel()

	select {
	case err := <-errCh:
		if err != nil {
			t.Fatalf("Serve returned error on graceful shutdown: %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("Serve did not shut down within 3s after context cancellation")
	}
}

func TestCSRFOriginProtection(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "csrf_test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	h := Handler(st)

	// Cross-origin POST to sensitive endpoints must be rejected with 403.
	for _, endpoint := range []string{"/api/kill", "/api/rollback"} {
		for _, badOrigin := range []string{"https://evil.example.com", "null"} {
			req := httptest.NewRequest(http.MethodPost, endpoint, strings.NewReader(`{}`))
			req.Header.Set("Origin", badOrigin)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != http.StatusForbidden {
				t.Errorf("POST %s with Origin %q returned %d, want 403", endpoint, badOrigin, rec.Code)
			}
		}

		// Cross-origin Referer without Origin must also be rejected.
		reqRef := httptest.NewRequest(http.MethodPost, endpoint, strings.NewReader(`{}`))
		reqRef.Header.Set("Referer", "https://evil.example.com/attack.html")
		recRef := httptest.NewRecorder()
		h.ServeHTTP(recRef, reqRef)
		if recRef.Code != http.StatusForbidden {
			t.Errorf("POST %s with external Referer returned %d, want 403", endpoint, recRef.Code)
		}

		// Same-origin loopback POST must pass origin check (and hit handler validation -> 400).
		reqLocal := httptest.NewRequest(http.MethodPost, endpoint, strings.NewReader(`{}`))
		reqLocal.Header.Set("Origin", "http://127.0.0.1:7777")
		recLocal := httptest.NewRecorder()
		h.ServeHTTP(recLocal, reqLocal)
		if recLocal.Code == http.StatusForbidden {
			t.Errorf("POST %s with loopback Origin was unexpectedly forbidden", endpoint)
		}
	}
}

func TestIsLoopbackHost(t *testing.T) {
	for _, host := range []string{"", "127.0.0.1", "localhost", "::1", "[::1]"} {
		if !IsLoopbackHost(host) {
			t.Errorf("expected IsLoopbackHost(%q) = true", host)
		}
	}
	for _, host := range []string{"0.0.0.0", "::", "192.168.1.10", "example.com"} {
		if IsLoopbackHost(host) {
			t.Errorf("expected IsLoopbackHost(%q) = false", host)
		}
	}
}

func TestServeWithOptionsAutoGeneratesTokenForRemote(t *testing.T) {
	resolved, generated, err := resolveServeOptions("0.0.0.0", ServeOptions{})
	if err != nil {
		t.Fatalf("resolveServeOptions: %v", err)
	}
	if !generated {
		t.Fatal("expected generated=true for non-loopback host without token")
	}
	if len(resolved.AuthToken) != 64 {
		t.Fatalf("expected 64-char hex token, got len=%d", len(resolved.AuthToken))
	}

	// Explicit AllowInsecureRemote skips token generation.
	resolvedInsecure, generatedInsecure, err := resolveServeOptions("0.0.0.0", ServeOptions{AllowInsecureRemote: true})
	if err != nil || generatedInsecure || resolvedInsecure.AuthToken != "" {
		t.Fatalf("expected no token generation when AllowInsecureRemote=true, got generated=%v err=%v", generatedInsecure, err)
	}
}

func TestRequireBearerAuth(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "bearer_auth_test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	defer st.Close()

	h := requireBearerAuth("secret-token-123", Handler(st))

	// Unauthenticated API request must return 401.
	reqUnauth := httptest.NewRequest(http.MethodGet, "/api/meta", nil)
	recUnauth := httptest.NewRecorder()
	h.ServeHTTP(recUnauth, reqUnauth)
	if recUnauth.Code != http.StatusUnauthorized {
		t.Errorf("GET /api/meta without token returned %d, want 401", recUnauth.Code)
	}

	// Wrong token must return 401.
	reqWrong := httptest.NewRequest(http.MethodGet, "/api/meta", nil)
	reqWrong.Header.Set("Authorization", "Bearer wrong")
	recWrong := httptest.NewRecorder()
	h.ServeHTTP(recWrong, reqWrong)
	if recWrong.Code != http.StatusUnauthorized {
		t.Errorf("GET /api/meta with wrong token returned %d, want 401", recWrong.Code)
	}

	// Valid token must succeed.
	reqOK := httptest.NewRequest(http.MethodGet, "/api/meta", nil)
	reqOK.Header.Set("Authorization", "Bearer secret-token-123")
	recOK := httptest.NewRecorder()
	h.ServeHTTP(recOK, reqOK)
	if recOK.Code != http.StatusOK {
		t.Errorf("GET /api/meta with valid token returned %d, want 200", recOK.Code)
	}
}

func TestImportEndpointAndSessionSourceFiles(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "import_api_test.db")
	st, err := store.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	h := Handler(st)

	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, err := mw.CreateFormFile("file", "harness-run.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	transcript := `{"role":"user","session_id":"sess-imp-1","timestamp":"2026-12-01T10:00:00Z","content":"Check repo"}
{"tool":"bash","session_id":"sess-imp-1","input":{"cmd":"git status"},"output":"clean","exit_code":0,"timestamp":"2026-12-01T10:00:01Z"}
`
	if _, err := fw.Write([]byte(transcript)); err != nil {
		t.Fatal(err)
	}
	_ = mw.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/import", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("POST /api/import returned %d: %s", rec.Code, rec.Body.String())
	}

	var impResp struct {
		FilesProcessed int      `json:"files_processed"`
		CallsImported  int      `json:"calls_imported"`
		SessionIDs     []string `json:"session_ids"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &impResp); err != nil {
		t.Fatalf("decode /api/import: %v", err)
	}
	if impResp.FilesProcessed != 1 || impResp.CallsImported != 2 || len(impResp.SessionIDs) != 1 || impResp.SessionIDs[0] != "sess-imp-1" {
		t.Fatalf("unexpected import response: %+v", impResp)
	}

	reqSess := httptest.NewRequest(http.MethodGet, "/api/session?id=sess-imp-1", nil)
	recSess := httptest.NewRecorder()
	h.ServeHTTP(recSess, reqSess)
	if recSess.Code != http.StatusOK {
		t.Fatalf("GET /api/session returned %d: %s", recSess.Code, recSess.Body.String())
	}
	var detail UISessionDetail
	if err := json.Unmarshal(recSess.Body.Bytes(), &detail); err != nil {
		t.Fatalf("decode /api/session: %v", err)
	}
	if len(detail.SourceFiles) != 1 || detail.SourceFiles[0] != "harness-run.jsonl" {
		t.Fatalf("unexpected SourceFiles: %+v", detail.SourceFiles)
	}

	// Verify path traversal & outside-root rejection on JSON path import
	for _, badPath := range []string{"/etc/passwd", "/tmp/../etc/passwd"} {
		badReq := httptest.NewRequest(http.MethodPost, "/api/import", strings.NewReader(`{"path":"`+badPath+`"}`))
		badReq.Header.Set("Content-Type", "application/json")
		badRec := httptest.NewRecorder()
		h.ServeHTTP(badRec, badReq)
		if badRec.Code != http.StatusBadRequest {
			t.Errorf("POST /api/import path=%q returned %d, want 400", badPath, badRec.Code)
		}
	}
}
