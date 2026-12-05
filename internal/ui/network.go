package ui

import (
	"net/http"
	"strconv"
	"time"

	"chakshu/internal/network"
	"chakshu/internal/store"
)

// NetworkResponse is returned by GET /api/network.
type NetworkResponse struct {
	Live    []store.NetworkConnectionRecord `json:"live"`
	History []store.NetworkConnectionRecord `json:"history"`
	Summary store.NetworkSummary            `json:"summary"`
}

func handleNetworkAPI(st *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		q := r.URL.Query()
		agent := q.Get("agent")
		provider := q.Get("provider")
		spikesOnly := q.Get("spikes") == "true" || q.Get("spikes") == "1"
		limit := 100
		if l := q.Get("limit"); l != "" {
			if n, err := strconv.Atoi(l); err == nil && n > 0 {
				limit = n
			}
		}

		live, _, _ := network.CollectOnce(nil)
		if live == nil {
			live = []store.NetworkConnectionRecord{}
		}

		history, err := st.ListNetworkConnections(agent, provider, spikesOnly, limit)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if history == nil {
			history = []store.NetworkConnectionRecord{}
		}

		summary, err := st.GetNetworkSummary(time.Now().UTC().Add(-24 * time.Hour))
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}

		writeJSON(w, NetworkResponse{
			Live:    live,
			History: history,
			Summary: summary,
		})
	}
}
