package ui

import (
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"chakshu/internal/ingest"
	"chakshu/internal/intel"
	"chakshu/internal/store"
)

var intelBootstrapMu sync.Mutex

func registerIntelRoutes(mux *http.ServeMux, st *store.Store) {
	mux.HandleFunc("/api/intel/graph", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		ensureIntelBootstrapped(st)

		q := r.URL.Query()
		rootID := strings.TrimSpace(q.Get("root_id"))
		sessionID := strings.TrimPrefix(strings.TrimSpace(q.Get("session_id")), "#")
		depth, _ := strconv.Atoi(q.Get("depth"))
		limit, _ := strconv.Atoi(q.Get("limit"))
		offset, _ := strconv.Atoi(q.Get("offset"))
		if limit <= 0 || limit > 300 {
			limit = 150
		}

		if sessionID != "" && rootID == "" {
			rootID = intel.MakeNodeID(intel.NodeSession, sessionID)
			if existing, _ := st.GetGraphNode(rootID); existing == nil {
				if calls, err := st.BySession(sessionID); err == nil && len(calls) > 0 {
					cwd, _ := os.Getwd()
					_ = ingest.SyncCallsToGraph(st, calls, cwd)
					_ = ingest.SyncKnowledgeToGraph(st, cwd)
				}
			}
			if depth <= 0 {
				depth = 2
			}
		}

		filter := intel.GraphFilter{
			Query:             strings.TrimSpace(q.Get("q")),
			NodeKinds:         parseNodeKindsParam(q.Get("kinds")),
			Relations:         parseRelationsParam(q.Get("relations")),
			Agent:             strings.TrimSpace(q.Get("agent")),
			SessionID:         sessionID,
			DeterministicOnly: q.Get("deterministic_only") == "1" || q.Get("deterministic_only") == "true",
			Limit:             limit,
			Offset:            offset,
		}

		var sub *intel.SubGraph
		var err error
		if rootID != "" {
			sub, err = st.TraverseNeighborhood(rootID, depth, limit, filter)
		} else {
			sub, err = st.GetSubGraph(filter)
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		stats, _ := st.GetGraphStats()
		writeJSON(w, map[string]any{
			"graph": sub,
			"stats": stats,
		})
	})

	mux.HandleFunc("/api/intel/index", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		cwd, _ := os.Getwd()
		idxSum, err := intel.IndexWorkspace(st, intel.DefaultIndexConfig(cwd))
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		_ = ingest.BackfillRecentCallsToGraph(st, cwd, 500)
		_ = ingest.SyncKnowledgeToGraph(st, cwd)
		stats, _ := st.GetGraphStats()
		writeJSON(w, map[string]any{
			"index": idxSum,
			"stats": stats,
		})
	})

	mux.HandleFunc("/api/intel/node", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		if id == "" {
			http.Error(w, "id is required", http.StatusBadRequest)
			return
		}
		node, err := st.GetGraphNode(id)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if node == nil {
			http.Error(w, "node not found", http.StatusNotFound)
			return
		}
		edges, err := st.GetEdgesForNode(id, nil, 200)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		sub, _ := st.TraverseNeighborhood(id, 1, 60, intel.GraphFilter{})
		writeJSON(w, map[string]any{
			"node":         node,
			"edges":        edges,
			"neighborhood": sub,
		})
	})

	mux.HandleFunc("/api/intel/impact", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		ensureIntelBootstrapped(st)
		target := strings.TrimSpace(r.URL.Query().Get("target"))
		if target == "" {
			http.Error(w, "target is required", http.StatusBadRequest)
			return
		}
		depth, _ := strconv.Atoi(r.URL.Query().Get("depth"))
		rep, err := intel.AnalyzeImpact(st, target, depth)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, rep)
	})

	mux.HandleFunc("/api/intel/knowledge", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		ensureIntelBootstrapped(st)
		ov, err := intel.BuildKnowledgeOverview(st)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, ov)
	})

	mux.HandleFunc("/api/intel/activity", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		ensureIntelBootstrapped(st)
		winMin, _ := strconv.Atoi(r.URL.Query().Get("window_minutes"))
		if winMin <= 0 {
			winMin = 15
		}
		rep, err := intel.AnalyzeAgentActivity(st, time.Duration(winMin)*time.Minute)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, rep)
	})
}

func ensureIntelBootstrapped(st *store.Store) {
	stats, err := st.GetGraphStats()
	if err != nil || stats.TotalNodes > 0 {
		return
	}
	intelBootstrapMu.Lock()
	defer intelBootstrapMu.Unlock()
	stats, err = st.GetGraphStats()
	if err != nil || stats.TotalNodes > 0 {
		return
	}
	cwd, _ := os.Getwd()
	_, _ = intel.IndexWorkspace(st, intel.DefaultIndexConfig(cwd))
	_ = ingest.BackfillRecentCallsToGraph(st, cwd, 500)
	_ = ingest.SyncKnowledgeToGraph(st, cwd)
}

func parseNodeKindsParam(raw string) []intel.NodeKind {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	var out []intel.NodeKind
	for _, p := range strings.Split(raw, ",") {
		p = strings.TrimSpace(p)
		if p != "" {
			out = append(out, intel.NodeKind(p))
		}
	}
	return out
}

func parseRelationsParam(raw string) []intel.EdgeRelation {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	var out []intel.EdgeRelation
	for _, p := range strings.Split(raw, ",") {
		p = strings.TrimSpace(p)
		if p != "" {
			out = append(out, intel.EdgeRelation(p))
		}
	}
	return out
}
