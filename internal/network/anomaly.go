package network

import (
	"context"
	"fmt"
	"log"
	"time"

	"chakshu/internal/store"
)

const (
	spikeMinBytes  int64   = 5 * 1024 * 1024 // 5 MB minimum floor per poll interval
	spikeThreshold float64 = 3.0             // 3x rolling baseline average
)

// EvaluateAndRecord checks each connection's DeltaSent against its rolling baseline,
// flags upload spikes, persists the snapshot, and records an Incident on spikes.
func EvaluateAndRecord(st *store.Store, records []store.NetworkConnectionRecord) ([]store.NetworkConnectionRecord, error) {
	if len(records) == 0 {
		return records, nil
	}

	now := time.Now().UTC()
	for i := range records {
		rec := &records[i]
		if rec.DeltaSent > 0 {
			base, err := st.GetNetworkBaseline(rec.Agent, rec.Provider)
			if err == nil && base != nil && base.SampleCount >= 3 {
				if rec.DeltaSent >= spikeMinBytes && float64(rec.DeltaSent) > spikeThreshold*base.AvgDeltaSent {
					rec.IsSpike = true
					_ = st.SaveIncident(store.Incident{
						ID:             fmt.Sprintf("net-spike-%s-%d-%d", rec.Agent, rec.PID, now.Unix()),
						SessionID:      "system-network",
						Title:          fmt.Sprintf("Upload Spike Detected: %s -> %s", rec.Agent, rec.Provider),
						Severity:       "HIGH",
						Status:         "OPEN",
						ThreatCategory: "network_exfiltration",
						Summary: fmt.Sprintf(
							"Process %s (PID %d, agent %s) uploaded %d bytes to %s (%s:%d), exceeding 3x rolling baseline (%.0f bytes).",
							rec.ProcessName, rec.PID, rec.Agent, rec.DeltaSent, rec.Provider, rec.RemoteAddr, rec.RemotePort, base.AvgDeltaSent,
						),
						TargetResource: fmt.Sprintf("%s:%d", rec.RemoteAddr, rec.RemotePort),
						Agent:          rec.Agent,
						Tool:           rec.ProcessName,
						CreatedAt:      now,
						UpdatedAt:      now,
					})
				}
			}
			_ = st.UpdateNetworkBaseline(rec.Agent, rec.Provider, rec.DeltaSent)
		}
	}

	if err := st.RecordNetworkConnections(records); err != nil {
		return records, err
	}
	return records, nil
}

// PollLoop periodically collects agent-attributed network activity until ctx is cancelled.
func PollLoop(ctx context.Context, st *store.Store, every time.Duration) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()

	prev := make(map[int]ProcessTraffic)
	for {
		records, next, err := CollectOnce(prev)
		if err != nil {
			log.Printf("chakshu network: collection error: %v", err)
		} else {
			prev = next
			if _, err := EvaluateAndRecord(st, records); err != nil {
				log.Printf("chakshu network: store error: %v", err)
			}
		}

		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
