package store

import (
	"database/sql"
	"strings"
	"time"
)

const ddlNetworkSchema = `
CREATE TABLE IF NOT EXISTS network_connections (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	pid INTEGER NOT NULL,
	agent TEXT NOT NULL,
	process_name TEXT NOT NULL,
	protocol TEXT NOT NULL,
	remote_addr TEXT NOT NULL,
	remote_port INTEGER NOT NULL,
	resolved_host TEXT NOT NULL DEFAULT '',
	provider TEXT NOT NULL DEFAULT 'unclassified',
	state TEXT NOT NULL DEFAULT '',
	bytes_sent INTEGER NOT NULL DEFAULT 0,
	bytes_recv INTEGER NOT NULL DEFAULT 0,
	delta_sent INTEGER NOT NULL DEFAULT 0,
	delta_recv INTEGER NOT NULL DEFAULT 0,
	is_spike INTEGER NOT NULL DEFAULT 0,
	observed_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS network_baselines (
	agent TEXT NOT NULL,
	provider TEXT NOT NULL,
	avg_delta_sent REAL NOT NULL DEFAULT 0,
	sample_count INTEGER NOT NULL DEFAULT 0,
	updated_at DATETIME NOT NULL,
	PRIMARY KEY (agent, provider)
);`

const ddlNetworkIndices = `
CREATE INDEX IF NOT EXISTS idx_net_conn_observed ON network_connections(observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_net_conn_agent ON network_connections(agent);
CREATE INDEX IF NOT EXISTS idx_net_conn_provider ON network_connections(provider);
CREATE INDEX IF NOT EXISTS idx_net_conn_spike ON network_connections(is_spike);`

// NetworkConnectionRecord represents a persisted agent-attributed network connection snapshot.
type NetworkConnectionRecord struct {
	ID           int64     `json:"id"`
	PID          int       `json:"pid"`
	Agent        string    `json:"agent"`
	ProcessName  string    `json:"process_name"`
	Protocol     string    `json:"protocol"`
	RemoteAddr   string    `json:"remote_addr"`
	RemotePort   int       `json:"remote_port"`
	ResolvedHost string    `json:"resolved_host"`
	Provider     string    `json:"provider"`
	State        string    `json:"state"`
	BytesSent    int64     `json:"bytes_sent"`
	BytesRecv    int64     `json:"bytes_recv"`
	DeltaSent    int64     `json:"delta_sent"`
	DeltaRecv    int64     `json:"delta_recv"`
	IsSpike      bool      `json:"is_spike"`
	ObservedAt   time.Time `json:"observed_at"`
}

// NetworkBaselineRecord tracks rolling upload averages for anomaly detection.
type NetworkBaselineRecord struct {
	Agent        string    `json:"agent"`
	Provider     string    `json:"provider"`
	AvgDeltaSent float64   `json:"avg_delta_sent"`
	SampleCount  int       `json:"sample_count"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// NetworkAgentStat aggregates network usage for a single AI agent.
type NetworkAgentStat struct {
	Agent       string `json:"agent"`
	Connections int    `json:"connections"`
	BytesSent   int64  `json:"bytes_sent"`
	BytesRecv   int64  `json:"bytes_recv"`
	SpikeCount  int    `json:"spike_count"`
}

// NetworkProviderStat aggregates network usage by destination AI provider.
type NetworkProviderStat struct {
	Provider    string `json:"provider"`
	Connections int    `json:"connections"`
	BytesSent   int64  `json:"bytes_sent"`
	BytesRecv   int64  `json:"bytes_recv"`
}

// NetworkSummary provides aggregated network telemetry across agents and providers.
type NetworkSummary struct {
	TotalConnections  int                   `json:"total_connections"`
	TotalDeltaSent    int64                 `json:"total_delta_sent"`
	TotalDeltaRecv    int64                 `json:"total_delta_recv"`
	UnclassifiedCount int                   `json:"unclassified_count"`
	SpikeCount        int                   `json:"spike_count"`
	ByAgent           []NetworkAgentStat    `json:"by_agent"`
	ByProvider        []NetworkProviderStat `json:"by_provider"`
}

// RecordNetworkConnections persists a batch of agent-attributed network connection snapshots.
func (s *Store) RecordNetworkConnections(records []NetworkConnectionRecord) error {
	if len(records) == 0 {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()

	stmt, err := tx.Prepare(`
INSERT INTO network_connections (
	pid, agent, process_name, protocol, remote_addr, remote_port,
	resolved_host, provider, state, bytes_sent, bytes_recv,
	delta_sent, delta_recv, is_spike, observed_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()

	for _, r := range records {
		obs := r.ObservedAt
		if obs.IsZero() {
			obs = time.Now().UTC()
		}
		spikeInt := 0
		if r.IsSpike {
			spikeInt = 1
		}
		if _, err = stmt.Exec(
			r.PID, r.Agent, r.ProcessName, r.Protocol, r.RemoteAddr, r.RemotePort,
			r.ResolvedHost, r.Provider, r.State, r.BytesSent, r.BytesRecv,
			r.DeltaSent, r.DeltaRecv, spikeInt, obs.UTC().Format(time.RFC3339Nano),
		); err != nil {
			return err
		}
	}

	err = tx.Commit()
	return err
}

// ListNetworkConnections queries persisted network connections with optional filters.
func (s *Store) ListNetworkConnections(agent, provider string, spikesOnly bool, limit int) ([]NetworkConnectionRecord, error) {
	if limit <= 0 {
		limit = 100
	}
	var conds []string
	var args []any

	if agent != "" {
		conds = append(conds, "LOWER(agent) = LOWER(?)")
		args = append(args, agent)
	}
	if provider != "" {
		conds = append(conds, "LOWER(provider) = LOWER(?)")
		args = append(args, provider)
	}
	if spikesOnly {
		conds = append(conds, "is_spike = 1")
	}

	where := ""
	if len(conds) > 0 {
		where = "WHERE " + strings.Join(conds, " AND ")
	}
	args = append(args, limit)

	rows, err := s.db.Query(`
SELECT id, pid, agent, process_name, protocol, remote_addr, remote_port,
       resolved_host, provider, state, bytes_sent, bytes_recv,
       delta_sent, delta_recv, is_spike, observed_at
FROM network_connections
`+where+`
ORDER BY observed_at DESC, id DESC
LIMIT ?`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []NetworkConnectionRecord
	for rows.Next() {
		var r NetworkConnectionRecord
		var spikeInt int
		var obsStr string
		if err := rows.Scan(
			&r.ID, &r.PID, &r.Agent, &r.ProcessName, &r.Protocol, &r.RemoteAddr, &r.RemotePort,
			&r.ResolvedHost, &r.Provider, &r.State, &r.BytesSent, &r.BytesRecv,
			&r.DeltaSent, &r.DeltaRecv, &spikeInt, &obsStr,
		); err != nil {
			return nil, err
		}
		r.IsSpike = spikeInt != 0
		r.ObservedAt, _ = time.Parse(time.RFC3339Nano, obsStr)
		out = append(out, r)
	}
	return out, rows.Err()
}

// GetNetworkSummary returns aggregated network metrics since the given timestamp.
func (s *Store) GetNetworkSummary(since time.Time) (NetworkSummary, error) {
	summary := NetworkSummary{
		ByAgent:    []NetworkAgentStat{},
		ByProvider: []NetworkProviderStat{},
	}
	sinceStr := since.UTC().Format(time.RFC3339Nano)

	err := s.db.QueryRow(`
SELECT COUNT(*),
       COALESCE(SUM(delta_sent), 0),
       COALESCE(SUM(delta_recv), 0),
       COALESCE(SUM(CASE WHEN provider = 'unclassified' THEN 1 ELSE 0 END), 0),
       COALESCE(SUM(CASE WHEN is_spike = 1 THEN 1 ELSE 0 END), 0)
FROM network_connections
WHERE observed_at >= ?`, sinceStr).Scan(
		&summary.TotalConnections,
		&summary.TotalDeltaSent,
		&summary.TotalDeltaRecv,
		&summary.UnclassifiedCount,
		&summary.SpikeCount,
	)
	if err != nil {
		return summary, err
	}

	agentRows, err := s.db.Query(`
SELECT agent, COUNT(*), COALESCE(SUM(delta_sent), 0), COALESCE(SUM(delta_recv), 0),
       COALESCE(SUM(CASE WHEN is_spike = 1 THEN 1 ELSE 0 END), 0)
FROM network_connections
WHERE observed_at >= ?
GROUP BY agent
ORDER BY SUM(delta_sent) DESC`, sinceStr)
	if err != nil {
		return summary, err
	}
	defer agentRows.Close()
	for agentRows.Next() {
		var st NetworkAgentStat
		if err := agentRows.Scan(&st.Agent, &st.Connections, &st.BytesSent, &st.BytesRecv, &st.SpikeCount); err != nil {
			return summary, err
		}
		summary.ByAgent = append(summary.ByAgent, st)
	}
	if err := agentRows.Err(); err != nil {
		return summary, err
	}

	provRows, err := s.db.Query(`
SELECT provider, COUNT(*), COALESCE(SUM(delta_sent), 0), COALESCE(SUM(delta_recv), 0)
FROM network_connections
WHERE observed_at >= ?
GROUP BY provider
ORDER BY SUM(delta_sent) DESC`, sinceStr)
	if err != nil {
		return summary, err
	}
	defer provRows.Close()
	for provRows.Next() {
		var st NetworkProviderStat
		if err := provRows.Scan(&st.Provider, &st.Connections, &st.BytesSent, &st.BytesRecv); err != nil {
			return summary, err
		}
		summary.ByProvider = append(summary.ByProvider, st)
	}
	return summary, provRows.Err()
}

// GetNetworkBaseline retrieves the rolling upload baseline for an (agent, provider) pair.
func (s *Store) GetNetworkBaseline(agent, provider string) (*NetworkBaselineRecord, error) {
	row := s.db.QueryRow(`
SELECT agent, provider, avg_delta_sent, sample_count, updated_at
FROM network_baselines
WHERE agent = ? AND provider = ?`, agent, provider)

	var b NetworkBaselineRecord
	var updatedStr string
	if err := row.Scan(&b.Agent, &b.Provider, &b.AvgDeltaSent, &b.SampleCount, &updatedStr); err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	b.UpdatedAt, _ = time.Parse(time.RFC3339Nano, updatedStr)
	return &b, nil
}

// UpdateNetworkBaseline updates the rolling mean of delta_sent using an incremental average.
func (s *Store) UpdateNetworkBaseline(agent, provider string, deltaSent int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	nowStr := time.Now().UTC().Format(time.RFC3339Nano)
	_, err := s.db.Exec(`
INSERT INTO network_baselines (agent, provider, avg_delta_sent, sample_count, updated_at)
VALUES (?, ?, ?, 1, ?)
ON CONFLICT(agent, provider) DO UPDATE SET
	avg_delta_sent = ((network_baselines.avg_delta_sent * network_baselines.sample_count) + excluded.avg_delta_sent) / (network_baselines.sample_count + 1),
	sample_count = network_baselines.sample_count + 1,
	updated_at = excluded.updated_at;`,
		agent, provider, float64(deltaSent), nowStr,
	)
	return err
}
