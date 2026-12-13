package ui

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"chakshu"
	"chakshu/internal/adapter"
	"chakshu/internal/approval"
	"chakshu/internal/audit"
	"chakshu/internal/event"
	"chakshu/internal/formatter"
	"chakshu/internal/importer"
	"chakshu/internal/incident"
	"chakshu/internal/mcp"
	"chakshu/internal/memory"
	"chakshu/internal/pidfile"
	"chakshu/internal/plugin"
	"chakshu/internal/skill"
	"chakshu/internal/snapshot"
	"chakshu/internal/stats"
	"chakshu/internal/store"
	"chakshu/internal/watcher"
)

//go:embed all:dist
var distFS embed.FS

// maxScan bounds how many recent calls API handlers load for in-memory filtering.
const maxScan = 5000

// UICall represents an enriched tool call record for dashboard visualization.
type UICall struct {
	ID                 string                   `json:"id"`
	Agent              string                   `json:"agent"`
	Model              string                   `json:"model,omitempty"`
	SessionID          string                   `json:"session_id"`
	ShortSessionID     string                   `json:"short_session_id"`
	Tool               string                   `json:"tool"`
	Kind               string                   `json:"kind"`
	UnderlyingTool     string                   `json:"underlying_tool,omitempty"`
	Status             string                   `json:"status"`
	ExitCode           *int                     `json:"exit_code,omitempty"`
	DurationMS         int64                    `json:"duration_ms"`
	Timestamp          string                   `json:"timestamp"`
	CWD                string                   `json:"cwd"`
	Input              string                   `json:"input"`
	UnwrappedPayload   string                   `json:"unwrapped_payload"`
	Output             string                   `json:"output,omitempty"`
	Risks              []string                 `json:"risks,omitempty"`
	RiskLevel          string                   `json:"risk_level,omitempty"`
	CredentialAccesses []audit.CredentialAccess `json:"credential_accesses,omitempty"`
	Tokens             int                      `json:"tokens"`
	InputTokens        int                      `json:"input_tokens"`
	OutputTokens       int                      `json:"output_tokens"`
	TokensEstimated    bool                     `json:"tokens_estimated"`
}

// UISessionDetail holds complete session deep dive data for the frontend.
type UISessionDetail struct {
	Summary            stats.SessionSummary        `json:"summary"`
	Models             []stats.ModelStat           `json:"models"`
	Tools              []stats.ToolStat            `json:"tools"`
	Calls              []UICall                    `json:"calls"`
	Files              []string                    `json:"files"`
	Risks              []string                    `json:"risks"`
	CredentialAccesses []audit.CredentialAccess    `json:"credential_accesses"`
	Memory             *memory.SessionMemoryDetail `json:"memory,omitempty"`
	ApprovalsSummary   *approval.ApprovalSummary   `json:"approvals_summary,omitempty"`
	ApprovalsCount     int                         `json:"approvals_count"`
	Approvals          []event.ApprovalEvent       `json:"approvals,omitempty"`
	SourceFiles        []string                    `json:"source_files,omitempty"`
}

// UIMeta describes server state so the UI can show freshness and scope.
type UIMeta struct {
	TotalEvents         int              `json:"total_events"`
	LastEvent           string           `json:"last_event"`
	ServerTime          string           `json:"server_time"`
	ActiveWindowSeconds int              `json:"active_window_seconds"`
	DaemonRunning       bool             `json:"daemon_running"`
	GuardrailAlerts     []store.Incident `json:"guardrail_alerts,omitempty"`
}

// UISearchResult represents a single FTS5 search hit with highlighted snippet and rank.
type UISearchResult struct {
	Call    UICall  `json:"call"`
	Snippet string  `json:"snippet"`
	Rank    float64 `json:"rank"`
}

// UISearchResponse is returned by GET /api/search.
type UISearchResponse struct {
	Query   string           `json:"query"`
	Total   int              `json:"total"`
	Results []UISearchResult `json:"results"`
}

func toUICall(c event.ToolCall, now time.Time, opts formatter.FormatOptions) UICall {
	stVal, dur := formatter.ResolveCallStatus(c, now, 5*time.Minute)
	reports := audit.AnalyzeCall(c)
	risks := []string{}
	level := ""
	for _, rep := range reports {
		risks = append(risks, fmt.Sprintf("[%s] %s", rep.Level, rep.Description))
	}
	if len(reports) > 0 {
		level = strings.ToLower(string(audit.HighestRisk(reports)))
	}
	tsStr := ""
	if !c.Timestamp.IsZero() {
		tsStr = c.Timestamp.UTC().Format(time.RFC3339Nano)
	}

	in, out, estimated := c.InputTokens, c.OutputTokens, false
	if in == 0 && out == 0 {
		in, out = stats.EstimateTokens(c.Input), stats.EstimateTokens(c.Output)
		estimated = true
	}
	status := string(stVal)
	if c.Kind == "message" {
		status = "ok"
	}

	modelName := c.Model
	if modelName == "" {
		switch strings.ToLower(c.Agent) {
		case "codex":
			modelName = "gpt-4o"
		case "gemini":
			modelName = "gemini-2.5-flash"
		case "claudecode", "claude-code":
			modelName = "claude-3-5-sonnet"
		}
	}

	kind := c.Kind
	toolName := c.Tool
	underlyingTool := c.UnderlyingTool

	if kind == "tool" && (strings.Contains(c.Input, "/skills/") || strings.Contains(c.Input, "\\skills\\")) && strings.Contains(c.Input, "SKILL.md") {
		clean := strings.ReplaceAll(c.Input, "\\", "/")
		idx := strings.Index(clean, "/skills/")
		if idx != -1 {
			sub := clean[idx+len("/skills/"):]
			end := strings.Index(sub, "/SKILL.md")
			if end != -1 {
				raw := strings.Trim(sub[:end], "\"' ")
				parts := strings.Split(raw, "/")
				if len(parts) > 0 && parts[len(parts)-1] != "" {
					kind = "skill"
					underlyingTool = toolName
					toolName = parts[len(parts)-1]
				}
			}
		}
	} else if kind == "tool" && (strings.Contains(c.Input, "/.claude/commands/") || strings.Contains(c.Input, "\\.claude\\commands\\")) && strings.Contains(c.Input, ".md") {
		clean := strings.ReplaceAll(c.Input, "\\", "/")
		idx := strings.Index(clean, "/.claude/commands/")
		if idx != -1 {
			sub := clean[idx+len("/.claude/commands/"):]
			end := strings.Index(sub, ".md")
			if end != -1 {
				raw := strings.Trim(sub[:end], "\"' ")
				parts := strings.Split(raw, "/")
				if len(parts) > 0 && parts[len(parts)-1] != "" {
					kind = "skill"
					underlyingTool = toolName
					toolName = parts[len(parts)-1]
				}
			}
		}
	}

	creds := audit.CredentialAccesses(c)
	for i := range creds {
		creds[i].Snippet = formatter.CollapseHomeWith(creds[i].Snippet, opts.HomeDir)
	}

	return UICall{
		ID: c.ID, Agent: c.Agent, Model: modelName, SessionID: c.SessionID,
		ShortSessionID: formatter.ShortSessionID(c.SessionID),
		Tool:           toolName, Kind: kind, UnderlyingTool: underlyingTool,
		Status: status, ExitCode: c.ExitCode, DurationMS: dur.Milliseconds(),
		Timestamp: tsStr, CWD: formatter.CollapseHomeWith(c.CWD, opts.HomeDir),
		Input: formatter.RedactSecrets(c.Input), UnwrappedPayload: formatter.CleanPayload(c.Input, opts.HomeDir),
		Output: formatter.RedactSecrets(c.Output), Risks: risks, RiskLevel: level,
		CredentialAccesses: creds,
		Tokens:             in + out, InputTokens: in, OutputTokens: out, TokensEstimated: estimated,
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}

// watching is set once Start runs its own transcript watchers.
var watching atomic.Bool

// refresh scans transcripts when neither a daemon nor the UI watcher is running.
func refresh(st *store.Store) {
	if watching.Load() {
		return
	}
	if running, _ := pidfile.Running(); !running {
		watcher.ScanAll(st)
	}
}

func statusMatches(want string, got formatter.CallStatus) bool {
	switch strings.ToLower(want) {
	case "", "all":
		return true
	case "ok", "success":
		return got == formatter.StatusOk
	case "fail", "failed", "error":
		return got == formatter.StatusFail
	case "pending":
		return got == formatter.StatusPending
	case "stale":
		return got == formatter.StatusStale
	}
	return false
}

// Handler returns the HTTP handler for the Chakshu web dashboard and REST API.
func Handler(st *store.Store) http.Handler {
	mux := http.NewServeMux()

	// Static Next.js handler: prefer web/out on disk for live edits during dev,
	// otherwise fall back to the embedded production build.
	var staticHandler http.Handler
	if fi, err := os.Stat("web/out"); err == nil && fi.IsDir() {
		staticHandler = http.FileServer(http.Dir("web/out"))
	} else if sub, err := fs.Sub(distFS, "dist"); err == nil {
		staticHandler = http.FileServer(http.FS(sub))
	}

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/LICENSE":
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			_, _ = w.Write([]byte(chakshu.LicenseText))
			return
		case "/THIRD_PARTY_NOTICES.md":
			w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
			_, _ = w.Write([]byte(chakshu.ThirdPartyNoticesText))
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/") || staticHandler == nil {
			http.NotFound(w, r)
			return
		}
		staticHandler.ServeHTTP(w, r)
	})

	// API: embedded LICENSE and third-party notices
	mux.HandleFunc("/api/notices", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]string{
			"license":             chakshu.LicenseText,
			"third_party_notices": chakshu.ThirdPartyNoticesText,
		})
	})

	// API: force rescan transcripts immediately
	mux.HandleFunc("/api/refresh", func(w http.ResponseWriter, r *http.Request) {
		watcher.ScanAll(st)
		watcher.BackfillTrackedApprovals(st)
		writeJSON(w, map[string]any{"status": "ok", "scanned_at": time.Now().UTC().Format(time.RFC3339Nano)})
	})

	// API: Server-Sent Events live stream for new tool calls
	mux.HandleFunc("/api/stream", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming unsupported", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")

		lastTotal, _ := st.Total()
		_, _ = fmt.Fprintf(w, "event: ready\ndata: {\"total\":%d}\n\n", lastTotal)
		flusher.Flush()

		ticker := time.NewTicker(1500 * time.Millisecond)
		pingTicker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		defer pingTicker.Stop()

		for {
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
				refresh(st)
				curTotal, err := st.Total()
				if err == nil && curTotal != lastTotal {
					lastTotal = curTotal
					_, _ = fmt.Fprintf(w, "event: update\ndata: {\"total\":%d}\n\n", curTotal)
					flusher.Flush()
				}
			case <-pingTicker.C:
				_, _ = fmt.Fprint(w, ": ping\n\n")
				flusher.Flush()
			}
		}
	})

	// API: server state for freshness indicators
	mux.HandleFunc("/api/meta", func(w http.ResponseWriter, r *http.Request) {
		refresh(st)
		total, _ := st.Total()
		last := ""
		if recent, err := st.Recent(1); err == nil && len(recent) > 0 && !recent[0].Timestamp.IsZero() {
			last = recent[0].Timestamp.UTC().Format(time.RFC3339Nano)
		}
		running, _ := pidfile.Running()
		var guardrailAlerts []store.Incident
		if incs, err := st.ListIncidents(50); err == nil {
			for _, inc := range incs {
				if !strings.EqualFold(inc.Status, "resolved") &&
					(inc.ThreatCategory == "runaway_loop" || inc.ThreatCategory == "token_spike") {
					guardrailAlerts = append(guardrailAlerts, inc)
				}
			}
		}
		writeJSON(w, UIMeta{
			TotalEvents: total, LastEvent: last,
			ServerTime:          time.Now().UTC().Format(time.RFC3339Nano),
			ActiveWindowSeconds: int(stats.ActiveWindow.Seconds()),
			DaemonRunning:       running,
			GuardrailAlerts:     guardrailAlerts,
		})
	})

	// API: telemetry summary, optionally scoped to one session or agent
	mux.HandleFunc("/api/stats", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		var calls []event.ToolCall
		var err error
		if sid := q.Get("session"); sid != "" {
			calls, err = st.BySession(sid)
		} else {
			calls, err = st.Recent(maxScan)
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if agent := q.Get("agent"); agent != "" {
			filtered := calls[:0:0]
			for _, c := range calls {
				if strings.EqualFold(c.Agent, agent) {
					filtered = append(filtered, c)
				}
			}
			calls = filtered
		}
		writeJSON(w, stats.ComputeSummary(calls, time.Now()))
	})

	// API: tool calls with filtering and pagination (X-Total-Count header)
	mux.HandleFunc("/api/calls", func(w http.ResponseWriter, r *http.Request) {
		refresh(st)
		q := r.URL.Query()
		limit, offset := 100, 0
		if l, err := strconv.Atoi(q.Get("limit")); err == nil && l > 0 {
			limit = l
		}
		if o, err := strconv.Atoi(q.Get("offset")); err == nil && o > 0 {
			offset = o
		}
		sessionFilter, agentFilter := q.Get("session"), q.Get("agent")
		modelFilter := q.Get("model")
		kindFilter, statusFilter := strings.ToLower(q.Get("kind")), q.Get("status")
		search := strings.ToLower(q.Get("q"))
		includeMessages := q.Get("messages") == "1" || kindFilter == "message"
		order := strings.ToLower(q.Get("order"))

		calls, err := st.Recent(maxScan)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if order == "asc" {
			for i, j := 0, len(calls)-1; i < j; i, j = i+1, j-1 {
				calls[i], calls[j] = calls[j], calls[i]
			}
		}

		now := time.Now()
		opts := formatter.DefaultOptions()
		result := []UICall{}
		matched := 0
		for _, c := range calls {
			if c.Kind == "message" && !includeMessages {
				continue
			}
			if sessionFilter != "" && !formatter.MatchSessionID(sessionFilter, c.SessionID) {
				continue
			}
			if agentFilter != "" && !strings.EqualFold(c.Agent, agentFilter) {
				continue
			}
			effectiveModel := c.Model
			if effectiveModel == "" {
				effectiveModel = c.Agent
			}
			if modelFilter != "" && !strings.EqualFold(effectiveModel, modelFilter) {
				continue
			}
			if kindFilter != "" && kindFilter != "all" && !strings.EqualFold(c.Kind, kindFilter) {
				continue
			}
			stVal, _ := formatter.ResolveCallStatus(c, now, 5*time.Minute)
			if !statusMatches(statusFilter, stVal) {
				continue
			}
			if search != "" {
				hay := strings.ToLower(c.Tool + " " + c.Agent + " " + c.Model + " " + c.SessionID + " " + c.Input)
				if !strings.Contains(hay, search) {
					continue
				}
			}
			matched++
			if matched <= offset || len(result) >= limit {
				continue
			}
			result = append(result, toUICall(c, now, opts))
		}
		w.Header().Set("X-Total-Count", strconv.Itoa(matched))
		w.Header().Set("X-Has-More", strconv.FormatBool(matched > offset+len(result)))
		writeJSON(w, result)
	})

	// API: full-text search across all stored tool calls and prompts
	mux.HandleFunc("/api/search", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		refresh(st)
		q := r.URL.Query()
		query := strings.TrimSpace(q.Get("q"))
		if query == "" {
			writeJSON(w, UISearchResponse{Query: "", Total: 0, Results: []UISearchResult{}})
			return
		}
		limit, _ := strconv.Atoi(q.Get("limit"))
		offset, _ := strconv.Atoi(q.Get("offset"))
		if limit <= 0 {
			limit = 50
		}

		hits, total, err := st.SearchCalls(store.SearchOptions{
			Query:     query,
			Agent:     q.Get("agent"),
			SessionID: q.Get("session"),
			Kind:      q.Get("kind"),
			Limit:     limit,
			Offset:    offset,
		})
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}

		now := time.Now()
		opts := formatter.DefaultOptions()
		out := make([]UISearchResult, 0, len(hits))
		for _, h := range hits {
			out = append(out, UISearchResult{
				Call:    toUICall(h.Call, now, opts),
				Snippet: formatter.RedactSecrets(h.Snippet),
				Rank:    h.Rank,
			})
		}
		writeJSON(w, UISearchResponse{
			Query:   query,
			Total:   total,
			Results: out,
		})
	})

	// API: flagged security audit calls
	mux.HandleFunc("/api/audit", func(w http.ResponseWriter, r *http.Request) {
		refresh(st)
		sessionFilter := r.URL.Query().Get("session")
		calls, err := st.Recent(maxScan)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		now := time.Now()
		opts := formatter.DefaultOptions()
		flagged := []UICall{}
		for _, c := range calls {
			if sessionFilter != "" && !formatter.MatchSessionID(sessionFilter, c.SessionID) {
				continue
			}
			hasRisks := len(audit.AnalyzeCall(c)) > 0
			hasCreds := len(audit.CredentialAccesses(c)) > 0
			if !hasRisks && !hasCreds {
				continue
			}
			flagged = append(flagged, toUICall(c, now, opts))
		}
		writeJSON(w, flagged)
	})

	// API: sessions list with aggregates
	mux.HandleFunc("/api/sessions", func(w http.ResponseWriter, r *http.Request) {
		refresh(st)
		calls, err := st.Recent(maxScan)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, stats.ComputeSessions(calls, time.Now()))
	})

	// API: single session deep dive
	mux.HandleFunc("/api/session", func(w http.ResponseWriter, r *http.Request) {
		refresh(st)
		queryID := r.URL.Query().Get("id")
		if queryID == "" {
			http.Error(w, "missing session id parameter", http.StatusBadRequest)
			return
		}
		calls, err := st.BySession(queryID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if len(calls) == 0 {
			recent, _ := st.Recent(maxScan)
			for _, c := range recent {
				if formatter.MatchSessionID(queryID, c.SessionID) {
					calls = append(calls, c)
				}
			}
		}
		if len(calls) == 0 {
			http.Error(w, "session not found", http.StatusNotFound)
			return
		}

		now := time.Now()
		opts := formatter.DefaultOptions()
		detail := stats.ComputeSessionDetail(queryID, calls, now)
		if detail == nil {
			http.Error(w, "failed to compute session details", http.StatusInternalServerError)
			return
		}
		uiCalls := make([]UICall, 0, len(detail.Calls))
		credentialAccesses := []audit.CredentialAccess{}
		for _, c := range detail.Calls {
			uiCalls = append(uiCalls, toUICall(c, now, opts))
			credentialAccesses = append(credentialAccesses, audit.CredentialAccesses(c)...)
		}

		// Compute session memory analytics using session's actual workspace CWD
		home, _ := os.UserHomeDir()
		memDetail := buildSessionMemoryDetail(queryID, detail.Summary.Agent, calls, home)

		ensureApprovalsBackfilled(st, false)
		sessionApprovals, _ := st.ApprovalsBySession(detail.Summary.SessionID)
		apprSummary := approval.ComputeSummary(sessionApprovals)

		seenSources := map[string]bool{}
		var sourceFiles []string
		for _, c := range calls {
			if c.Source != "" && !seenSources[c.Source] {
				seenSources[c.Source] = true
				sourceFiles = append(sourceFiles, c.Source)
			}
		}

		writeJSON(w, UISessionDetail{
			Summary: detail.Summary, Models: detail.Models, Tools: detail.Tools, Calls: uiCalls,
			Files: detail.Files, Risks: detail.Risks, CredentialAccesses: credentialAccesses,
			Memory: memDetail, ApprovalsSummary: &apprSummary, ApprovalsCount: len(sessionApprovals),
			Approvals: sessionApprovals, SourceFiles: sourceFiles,
		})
	})

	// API: import transcript file(s) from upload or local path
	mux.HandleFunc("/api/import", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		ct := strings.ToLower(r.Header.Get("Content-Type"))
		if strings.HasPrefix(ct, "multipart/form-data") {
			if err := r.ParseMultipartForm(100 << 20); err != nil {
				http.Error(w, fmt.Sprintf("invalid multipart upload: %v", err), http.StatusBadRequest)
				return
			}
			file, header, err := r.FormFile("file")
			if err != nil {
				http.Error(w, "missing file field in upload", http.StatusBadRequest)
				return
			}
			defer file.Close()
			data, err := io.ReadAll(io.LimitReader(file, 100<<20))
			if err != nil {
				http.Error(w, fmt.Sprintf("failed to read uploaded file: %v", err), http.StatusBadRequest)
				return
			}
			agent := strings.TrimSpace(r.FormValue("agent"))
			res, err := importer.ImportBytes(st, filepath.Base(header.Filename), data, agent)
			if err != nil {
				http.Error(w, fmt.Sprintf("import failed: %v", err), http.StatusInternalServerError)
				return
			}
			writeJSON(w, res)
			return
		}

		var req struct {
			Path  string `json:"path"`
			Agent string `json:"agent"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "invalid JSON request body", http.StatusBadRequest)
			return
		}
		req.Path = strings.TrimSpace(req.Path)
		if req.Path == "" {
			http.Error(w, "missing path", http.StatusBadRequest)
			return
		}
		res, err := importFromValidatedLocalPath(st, req.Path, strings.TrimSpace(req.Agent))
		if err != nil {
			http.Error(w, fmt.Sprintf("import failed: %v", err), http.StatusBadRequest)
			return
		}
		writeJSON(w, res)
	})

	// API: extracted session decisions, constraints, workarounds & dead ends
	mux.HandleFunc("/api/memory/decisions", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		refresh(st)
		q := r.URL.Query()
		limit, _ := strconv.Atoi(q.Get("limit"))
		if limit <= 0 {
			limit = 100
		}
		items, err := st.ListSessionMemories(q.Get("session"), q.Get("type"), q.Get("state"), limit)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if len(items) == 0 && q.Get("session") == "" && q.Get("type") == "" && q.Get("state") == "" {
			if recent, err := st.Recent(maxScan); err == nil && len(recent) > 0 {
				bySession := make(map[string][]event.ToolCall)
				for _, c := range recent {
					if c.SessionID != "" {
						bySession[c.SessionID] = append(bySession[c.SessionID], c)
					}
				}
				for _, sc := range bySession {
					if mems, edges := memory.ExtractSessionMemories(sc); len(mems) > 0 {
						_ = st.UpsertSessionMemories(mems, edges)
					}
				}
				items, _ = st.ListSessionMemories("", "", "", limit)
			}
		}
		if items == nil {
			items = []store.SessionMemoryRecord{}
		}
		if len(items) > 0 {
			cwd, _ := os.Getwd()
			items = memory.ReconcileSessionMemories(st, items, cwd)
		}
		writeJSON(w, items)
	})

	// API: update user review state (pinned, verified, dismissed, unreviewed) for a session memory
	mux.HandleFunc("/api/memory/decisions/state", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ID        string `json:"id"`
			UserState string `json:"user_state"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if req.ID == "" {
			http.Error(w, "missing id", http.StatusBadRequest)
			return
		}
		if err := st.UpdateSessionMemoryState(req.ID, req.UserState); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]any{"status": "ok", "id": req.ID, "user_state": req.UserState})
	})

	// API: neural mind map graph of session memories, sessions, and touched files
	mux.HandleFunc("/api/memory/graph", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		refresh(st)
		q := r.URL.Query()
		sessionID := q.Get("session_id")
		if sessionID == "" {
			sessionID = q.Get("session")
		}
		limit, _ := strconv.Atoi(q.Get("limit"))
		if limit <= 0 {
			limit = 100
		}

		items, err := st.ListSessionMemories(sessionID, "", "", limit)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if len(items) == 0 && sessionID == "" {
			if recent, err := st.Recent(maxScan); err == nil && len(recent) > 0 {
				bySession := make(map[string][]event.ToolCall)
				for _, c := range recent {
					if c.SessionID != "" {
						bySession[c.SessionID] = append(bySession[c.SessionID], c)
					}
				}
				for _, sc := range bySession {
					if mems, edges := memory.ExtractSessionMemories(sc); len(mems) > 0 {
						_ = st.UpsertSessionMemories(mems, edges)
					}
				}
				items, _ = st.ListSessionMemories("", "", "", limit)
			}
		}
		if len(items) > 0 {
			cwd, _ := os.Getwd()
			memory.ReconcileSessionMemories(st, items, cwd)
		}

		graph, err := st.GetMemoryGraph(sessionID, limit)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, graph)
	})

	// API: list pre-execution file snapshots
	mux.HandleFunc("/api/snapshots", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		sid := r.URL.Query().Get("session")
		snaps, err := st.ListFileSnapshots(sid, 100)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if snaps == nil {
			snaps = []store.FileSnapshotRecord{}
		}
		writeJSON(w, snaps)
	})

	// API: pre-execution vs current workspace file diff for a snapshot
	mux.HandleFunc("/api/snapshots/diff", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		id := r.URL.Query().Get("id")
		if id == "" {
			id = r.URL.Query().Get("call_id")
		}
		if id == "" {
			http.Error(w, "missing id or call_id", http.StatusBadRequest)
			return
		}
		diff, err := snapshot.Diff(st, id)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, diff)
	})

	// API: rollback a file from its pre-execution snapshot
	mux.HandleFunc("/api/rollback", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			CallID string `json:"call_id"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.CallID == "" {
			http.Error(w, "call_id is required", http.StatusBadRequest)
			return
		}
		rec, err := snapshot.Rollback(st, req.CallID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]any{"status": "ok", "snapshot": rec})
	})

	// API: agent memory analytics across sessions, persistent memory files, and processes
	mux.HandleFunc("/api/memory", func(w http.ResponseWriter, r *http.Request) {
		refresh(st)
		cwd, _ := os.Getwd()
		home, _ := os.UserHomeDir()

		sid := r.URL.Query().Get("session")
		if sid != "" {
			calls, err := st.BySession(sid)
			if err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			if len(calls) == 0 {
				recent, _ := st.Recent(maxScan)
				for _, c := range recent {
					if formatter.MatchSessionID(sid, c.SessionID) {
						calls = append(calls, c)
					}
				}
			}
			agent := ""
			if len(calls) > 0 {
				agent = calls[0].Agent
			}
			writeJSON(w, buildSessionMemoryDetail(sid, agent, calls, home))
			return
		}

		bank, _ := memory.DiscoverMemoryBank(cwd, home)
		if bank == nil {
			bank = []memory.MemoryBankItem{}
		}
		totalTokens, costTax := memory.CalculateMemoryTax(bank, "claude-code")
		conflicts := memory.AuditCrossMemoryConflicts(bank)
		tierCounts, tierTokens := memory.ComputeTierSummary(bank)

		flaggedCount := 0
		for _, item := range bank {
			if item.AuditStatus == "flagged" {
				flaggedCount++
			}
		}

		procs, _ := incident.DiscoverAgentProcesses()
		totalRSS := 0.0
		for _, p := range procs {
			totalRSS += p.RSSMB
		}

		writeJSON(w, memory.GlobalMemoryOverview{
			PersistentMemoryBank: bank,
			TotalMemoryFiles:     len(bank),
			TotalMemoryTokens:    totalTokens,
			TotalMemoryTaxUSD:    costTax,
			FlaggedMemoryFiles:   flaggedCount,
			ActiveProcessesCount: len(procs),
			TotalProcessRSSMB:    math.Round(totalRSS*10) / 10,
			Conflicts:            conflicts,
			TierCounts:           tierCounts,
			TierTokens:           tierTokens,
		})
	})

	// API: cataloged MCP servers and discoveries
	mux.HandleFunc("/api/mcp", func(w http.ResponseWriter, r *http.Request) {
		cwd, _ := os.Getwd()
		if r.URL.Query().Get("scan") == "true" {
			_, _ = mcp.ScanAndCatalog(st, cwd)
		}
		servers, err := st.ListMCPServers()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if len(servers) == 0 {
			// Auto-scan once if empty
			servers, _ = mcp.ScanAndCatalog(st, cwd)
		}
		writeJSON(w, servers)
	})

	// API: cataloged agent skills and prompt injection findings
	mux.HandleFunc("/api/skills", func(w http.ResponseWriter, r *http.Request) {
		cwd, _ := os.Getwd()
		if r.URL.Query().Get("scan") == "true" {
			_, _ = skill.ScanAndCatalogSkills(st, cwd)
		}
		skills, err := st.ListSkills()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if len(skills) == 0 {
			// Auto-scan once if empty
			skills, _ = skill.ScanAndCatalogSkills(st, cwd)
		}
		writeJSON(w, skills)
	})

	// API: cataloged installed agent plugins and capabilities
	mux.HandleFunc("/api/plugins", func(w http.ResponseWriter, r *http.Request) {
		cwd, _ := os.Getwd()
		if r.URL.Query().Get("scan") == "true" {
			_, _ = plugin.ScanAndCatalogPlugins(st, cwd)
		}
		plugins, err := st.ListPlugins()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if len(plugins) == 0 {
			// Auto-scan once if empty
			plugins, _ = plugin.ScanAndCatalogPlugins(st, cwd)
		}
		agentFilter := r.URL.Query().Get("agent")
		statusFilter := r.URL.Query().Get("status")
		if agentFilter != "" || statusFilter != "" {
			var filtered []store.PluginRecord
			for _, p := range plugins {
				if agentFilter != "" && !strings.EqualFold(p.Agent, agentFilter) {
					continue
				}
				if statusFilter == "enabled" && !p.Enabled {
					continue
				}
				if statusFilter == "disabled" && p.Enabled {
					continue
				}
				if statusFilter == "verified" && p.TrustStatus != "verified" {
					continue
				}
				if statusFilter == "flagged" && p.TrustStatus != "flagged" {
					continue
				}
				if statusFilter == "untrusted" && p.TrustStatus != "untrusted" {
					continue
				}
				filtered = append(filtered, p)
			}
			plugins = filtered
		}
		writeJSON(w, plugins)
	})

	// API: get detailed installed plugin by ID
	mux.HandleFunc("/api/plugins/detail", func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")
		if id == "" {
			http.Error(w, "missing plugin id parameter", http.StatusBadRequest)
			return
		}
		p, err := st.GetPluginByID(id)
		if err != nil {
			http.Error(w, "plugin not found", http.StatusNotFound)
			return
		}
		writeJSON(w, p)
	})

	// API: security incidents lifecycle management
	mux.HandleFunc("/api/incidents", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var body struct {
				IncidentID string `json:"incident_id"`
				Resolution string `json:"resolution"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				http.Error(w, "invalid request body", http.StatusBadRequest)
				return
			}
			mgr := incident.NewManager(st)
			if err := mgr.ResolveIncident(body.IncidentID, body.Resolution); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			writeJSON(w, map[string]string{"status": "resolved", "incident_id": body.IncidentID})
			return
		}

		limit := 50
		if l := r.URL.Query().Get("limit"); l != "" {
			if n, err := strconv.Atoi(l); err == nil && n > 0 {
				limit = n
			}
		}
		incidents, err := st.ListIncidents(limit)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if len(incidents) == 0 {
			// Auto-ingest incidents from any high/critical flagged calls in the database
			calls, _ := st.Recent(maxScan)
			mgr := incident.NewManager(st)
			for _, c := range calls {
				reports := audit.AnalyzeCall(c)
				highest := audit.HighestRisk(reports)
				if highest == audit.RiskCritical || highest == audit.RiskHigh {
					secEvt := event.FromToolCall(c, "")
					sev := event.SeverityHigh
					if highest == audit.RiskCritical {
						sev = event.SeverityCritical
					}
					secEvt.Security.Severity = sev
					secEvt.Security.ThreatCategory = "SENSITIVE_RESOURCE_ACCESS"
					for _, r := range reports {
						secEvt.Security.PolicyViolations = append(secEvt.Security.PolicyViolations, event.PolicyViolation{
							PolicyID:    "POL-SEC-001",
							Name:        r.Description,
							Description: r.Category,
							Severity:    string(sev),
						})
					}
					_, _ = mgr.IngestEvent(secEvt)
				}
			}
			incidents, _ = st.ListIncidents(limit)
		}
		writeJSON(w, incidents)
	})

	// API: discover active running AI agent processes
	mux.HandleFunc("/api/processes", func(w http.ResponseWriter, r *http.Request) {
		procs, err := incident.DiscoverAgentProcesses()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, procs)
	})

	// API: passive agent-attributed network calls & upload spike telemetry
	mux.HandleFunc("/api/network", handleNetworkAPI(st))

	// API: emergency kill switch with safety validation
	mux.HandleFunc("/api/kill", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			PID    int                 `json:"pid"`
			Action incident.KillAction `json:"action"`
			Force  bool                `json:"force"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid request body", http.StatusBadRequest)
			return
		}
		if req.Action == "" {
			req.Action = incident.ActionTerminate
		}

		// Safety check: ensure PID belongs to a recognized agent unless force=true
		if !req.Force {
			if _, err := incident.ValidateAgentPID(req.PID); err != nil {
				writeJSON(w, incident.KillResult{
					PID:     req.PID,
					Action:  req.Action,
					Success: false,
					Message: fmt.Sprintf("Safety Block: %v. To prevent accidental system impact, Chakshu only terminates verified AI agent processes.", err),
				})
				return
			}
		}

		res := incident.EnforceKillSwitch(req.PID, req.Action)
		writeJSON(w, res)
	})

	// API: unified security events with tamper-evident chain verification
	mux.HandleFunc("/api/security/events", func(w http.ResponseWriter, r *http.Request) {
		sessionID := r.URL.Query().Get("session")
		limit := 100
		if l := r.URL.Query().Get("limit"); l != "" {
			if n, err := strconv.Atoi(l); err == nil && n > 0 {
				limit = n
			}
		}
		events, err := st.ListSecurityEvents(sessionID, limit)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}

		// Verify cryptographic chain
		chainValid, failIdx, chainErr := audit.VerifyChain(events)
		errMsg := ""
		if chainErr != nil {
			errMsg = chainErr.Error()
		}

		writeJSON(w, map[string]any{
			"events": events,
			"integrity": map[string]any{
				"chain_valid":    chainValid,
				"failing_index":  failIdx,
				"error":          errMsg,
				"total_verified": len(events),
			},
		})
	})

	registerApprovalRoutes(mux, st)
	registerEvaluationRoutes(mux, st)
	registerIntelRoutes(mux, st)

	return requireLocalOrigin(mux)
}

// requireLocalOrigin blocks cross-origin state-changing requests (CSRF protection)
// from external browser tabs while permitting same-origin UI and local CLI/API calls.
func requireLocalOrigin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
			if origin := r.Header.Get("Origin"); origin != "" {
				if !isAllowedOrigin(origin, r.Host) {
					http.Error(w, "forbidden: cross-origin request rejected", http.StatusForbidden)
					return
				}
			} else if referer := r.Header.Get("Referer"); referer != "" {
				if !isAllowedOrigin(referer, r.Host) {
					http.Error(w, "forbidden: cross-origin referer rejected", http.StatusForbidden)
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

func isAllowedOrigin(rawURL, reqHost string) bool {
	u, err := url.Parse(rawURL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	host := u.Hostname()
	if host == "" {
		return false
	}
	if host == "127.0.0.1" || strings.EqualFold(host, "localhost") || host == "::1" {
		return true
	}
	if reqHost != "" {
		if h, _, err := net.SplitHostPort(reqHost); err == nil {
			reqHost = h
		}
		if strings.EqualFold(host, reqHost) {
			return true
		}
	}
	return false
}

func buildSessionMemoryDetail(sessionID, agent string, calls []event.ToolCall, home string) *memory.SessionMemoryDetail {
	cwd := ""
	for _, c := range calls {
		if c.CWD != "" {
			cwd = c.CWD
			break
		}
	}
	if cwd == "" {
		cwd, _ = os.Getwd()
	}

	bank, _ := memory.DiscoverMemoryBank(cwd, home)
	if bank == nil {
		bank = []memory.MemoryBankItem{}
	}
	taggedBank, applicableTokens := memory.FilterApplicableRules(bank, agent)
	applicableOnly := make([]memory.MemoryBankItem, 0, len(taggedBank))
	for _, it := range taggedBank {
		if it.AppliesToSession && it.ActivationMode != "manual" {
			applicableOnly = append(applicableOnly, it)
		}
	}
	_, ruleTax := memory.CalculateMemoryTax(applicableOnly, agent)

	detail := memory.AnalyzeSessionWorkingContext(calls, applicableTokens)
	detail.SessionID = sessionID
	detail.PersistentRules = taggedBank
	detail.TotalRuleTokens = applicableTokens
	detail.TotalRuleTaxUSD = ruleTax
	detail.Conflicts = memory.AuditCrossMemoryConflicts(bank)
	if detail.Trajectory == nil {
		detail.Trajectory = []memory.MemoryTrajectoryPoint{}
	}
	if detail.BloatHotspots == nil {
		detail.BloatHotspots = []memory.MemoryTrajectoryPoint{}
	}
	return &detail
}

// ServeOptions configures optional authentication and remote-binding guards for the UI server.
type ServeOptions struct {
	AuthToken           string
	AllowInsecureRemote bool
}

// IsLoopbackHost reports whether host resolves to a local loopback address.
func IsLoopbackHost(host string) bool {
	h := strings.TrimSpace(host)
	h = strings.TrimPrefix(h, "[")
	h = strings.TrimSuffix(h, "]")
	if h == "" || strings.EqualFold(h, "localhost") {
		return true
	}
	if ip := net.ParseIP(h); ip != nil {
		return ip.IsLoopback()
	}
	return false
}

// requireBearerAuth enforces Bearer token authentication on /api/ endpoints when a token is configured.
func requireBearerAuth(token string, next http.Handler) http.Handler {
	if token == "" {
		return next
	}
	expected := "Bearer " + token
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			got := r.Header.Get("Authorization")
			if subtle.ConstantTimeCompare([]byte(got), []byte(expected)) != 1 {
				w.Header().Set("WWW-Authenticate", `Bearer realm="chakshu"`)
				http.Error(w, "unauthorized: valid bearer token required", http.StatusUnauthorized)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// GenerateAuthToken returns a cryptographically random 32-byte hex bearer token.
func GenerateAuthToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("generate auth token: %w", err)
	}
	return hex.EncodeToString(b), nil
}

func resolveServeOptions(host string, opts ServeOptions) (ServeOptions, bool, error) {
	if !IsLoopbackHost(host) && opts.AuthToken == "" && !opts.AllowInsecureRemote {
		tok, err := GenerateAuthToken()
		if err != nil {
			return opts, false, err
		}
		opts.AuthToken = tok
		return opts, true, nil
	}
	return opts, false, nil
}

// Start launches the local HTTP dashboard server.
func Start(st *store.Store, host string, port int) error {
	return StartWithOptions(st, host, port, ServeOptions{})
}

// StartWithOptions launches the HTTP dashboard server with explicit binding and auth options.
func StartWithOptions(st *store.Store, host string, port int, opts ServeOptions) error {
	resolved, generated, err := resolveServeOptions(host, opts)
	if err != nil {
		return err
	}
	if generated {
		fmt.Printf("chakshu: generated bearer token for non-loopback host %q: %s\n", host, resolved.AuthToken)
	}
	// If the background daemon is not running, watch transcripts from the UI process.
	if running, _ := pidfile.Running(); !running {
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()
		watcher.ScanAll(st)
		watcher.BackfillTrackedApprovals(st)
		watching.Store(true)
		for _, ad := range adapter.All() {
			go watcher.Run(ctx, st, ad, 2*time.Second)
		}
	} else {
		watcher.BackfillTrackedApprovals(st)
	}

	return ServeWithOptions(context.Background(), st, host, port, resolved)
}

// Serve runs the local HTTP dashboard server until ctx is cancelled or the server fails.
func Serve(ctx context.Context, st *store.Store, host string, port int) error {
	return ServeWithOptions(ctx, st, host, port, ServeOptions{})
}

// ServeWithOptions runs the HTTP dashboard server with explicit binding and auth options.
func ServeWithOptions(ctx context.Context, st *store.Store, host string, port int, opts ServeOptions) error {
	resolved, generated, err := resolveServeOptions(host, opts)
	if err != nil {
		return err
	}
	if generated {
		fmt.Printf("chakshu: generated bearer token for non-loopback host %q: %s\n", host, resolved.AuthToken)
	}
	if !IsLoopbackHost(host) && resolved.AuthToken == "" && resolved.AllowInsecureRemote {
		fmt.Fprintf(os.Stderr, "chakshu: WARNING: binding unauthenticated UI server to non-loopback host %q (--allow-insecure-remote)\n", host)
	}
	addr := fmt.Sprintf("%s:%d", host, port)
	server := &http.Server{
		Addr:         addr,
		Handler:      requireBearerAuth(resolved.AuthToken, Handler(st)),
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 30 * time.Second,
	}
	fmt.Printf("chakshu: UI dashboard running on http://%s\n", addr)

	errCh := make(chan error, 1)
	go func() {
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			errCh <- err
			return
		}
		errCh <- nil
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdownCtx)
		return <-errCh
	}
}

func importFromValidatedLocalPath(st *store.Store, raw, targetAgent string) (importer.ImportStats, error) {
	var total importer.ImportStats
	rootDir, relPath, absPath, err := validateLocalImportPath(raw)
	if err != nil {
		return total, err
	}

	root, err := os.OpenRoot(rootDir)
	if err != nil {
		return total, err
	}
	defer root.Close()

	rootFS := root.FS()
	info, err := fs.Stat(rootFS, relPath)
	if err != nil {
		return total, err
	}

	seenSessions := map[string]bool{}
	seenAgents := map[string]bool{}
	mergeStats := func(s importer.ImportStats) {
		total.FilesProcessed += s.FilesProcessed
		total.CallsImported += s.CallsImported
		total.FilesSkipped += s.FilesSkipped
		for _, sid := range s.SessionIDs {
			if sid != "" && !seenSessions[sid] {
				seenSessions[sid] = true
				total.SessionIDs = append(total.SessionIDs, sid)
			}
		}
		for _, ag := range s.DetectedAgents {
			if ag != "" && !seenAgents[ag] {
				seenAgents[ag] = true
				total.DetectedAgents = append(total.DetectedAgents, ag)
			}
		}
	}

	if !info.IsDir() {
		data, err := fs.ReadFile(rootFS, relPath)
		if err != nil {
			return total, err
		}
		s, err := importer.ImportBytes(st, absPath, data, targetAgent)
		if err != nil {
			return total, err
		}
		mergeStats(s)
		return total, nil
	}

	err = fs.WalkDir(rootFS, relPath, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil || d.IsDir() {
			return nil
		}
		data, err := fs.ReadFile(rootFS, p)
		if err != nil {
			return err
		}
		fullPath := filepath.Join(rootDir, filepath.FromSlash(p))
		s, err := importer.ImportBytes(st, fullPath, data, targetAgent)
		if err != nil {
			return err
		}
		mergeStats(s)
		return nil
	})
	return total, err
}

func validateLocalImportPath(raw string) (string, string, string, error) {
	if strings.ContainsRune(raw, 0) {
		return "", "", "", fmt.Errorf("invalid path")
	}
	if strings.Contains(raw, "..") {
		for _, seg := range strings.FieldsFunc(filepath.ToSlash(raw), func(r rune) bool { return r == '/' }) {
			if seg == ".." {
				return "", "", "", fmt.Errorf("path traversal is not allowed")
			}
		}
	}
	expanded := raw
	if expanded == "~" || strings.HasPrefix(expanded, "~/") || strings.HasPrefix(expanded, "~\\") {
		home, err := os.UserHomeDir()
		if err != nil || home == "" {
			return "", "", "", fmt.Errorf("cannot resolve home directory")
		}
		if expanded == "~" {
			expanded = home
		} else {
			expanded = filepath.Join(home, expanded[2:])
		}
	}
	absPath, err := filepath.Abs(filepath.Clean(expanded))
	if err != nil {
		return "", "", "", fmt.Errorf("invalid path: %w", err)
	}
	var allowedRoots []string
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		allowedRoots = append(allowedRoots, filepath.Clean(home))
	}
	if tmp := os.TempDir(); tmp != "" {
		allowedRoots = append(allowedRoots, filepath.Clean(tmp))
	}
	if cwd, err := os.Getwd(); err == nil && cwd != "" {
		allowedRoots = append(allowedRoots, filepath.Clean(cwd))
	}
	for _, root := range allowedRoots {
		if rel, err := filepath.Rel(root, absPath); err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return root, filepath.ToSlash(rel), absPath, nil
		}
	}
	return "", "", "", fmt.Errorf("import path must be inside home, workspace, or temp directory")
}
