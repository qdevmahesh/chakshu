package store

import (
	"path/filepath"
	"testing"
	"time"
)

func TestNetworkConnectionsAndSummary(t *testing.T) {
	st, err := Open(filepath.Join(t.TempDir(), "chakshu.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	now := time.Now().UTC()
	recs := []NetworkConnectionRecord{
		{
			PID:          101,
			Agent:        "claude",
			ProcessName:  "claude",
			Protocol:     "TCP",
			RemoteAddr:   "160.79.104.10",
			RemotePort:   443,
			ResolvedHost: "api.anthropic.com",
			Provider:     "anthropic",
			State:        "ESTABLISHED",
			BytesSent:    10240,
			BytesRecv:    40960,
			DeltaSent:    2048,
			DeltaRecv:    8192,
			IsSpike:      false,
			ObservedAt:   now.Add(-2 * time.Minute),
		},
		{
			PID:          102,
			Agent:        "cursor",
			ProcessName:  "curl",
			Protocol:     "TCP",
			RemoteAddr:   "203.0.113.5",
			RemotePort:   443,
			ResolvedHost: "unknown.example.com",
			Provider:     "unclassified",
			State:        "ESTABLISHED",
			BytesSent:    10485760,
			BytesRecv:    1024,
			DeltaSent:    8388608,
			DeltaRecv:    1024,
			IsSpike:      true,
			ObservedAt:   now.Add(-1 * time.Minute),
		},
	}

	if err := st.RecordNetworkConnections(recs); err != nil {
		t.Fatalf("RecordNetworkConnections: %v", err)
	}

	all, err := st.ListNetworkConnections("", "", false, 50)
	if err != nil {
		t.Fatalf("ListNetworkConnections: %v", err)
	}
	if len(all) != 2 {
		t.Fatalf("expected 2 connections, got %d", len(all))
	}

	spikes, err := st.ListNetworkConnections("", "", true, 50)
	if err != nil {
		t.Fatalf("ListNetworkConnections(spikesOnly): %v", err)
	}
	if len(spikes) != 1 || spikes[0].Agent != "cursor" {
		t.Fatalf("expected 1 spike for cursor, got %+v", spikes)
	}

	summary, err := st.GetNetworkSummary(now.Add(-10 * time.Minute))
	if err != nil {
		t.Fatalf("GetNetworkSummary: %v", err)
	}
	if summary.TotalConnections != 2 {
		t.Fatalf("expected 2 total connections, got %d", summary.TotalConnections)
	}
	if summary.UnclassifiedCount != 1 {
		t.Fatalf("expected 1 unclassified, got %d", summary.UnclassifiedCount)
	}
	if summary.SpikeCount != 1 {
		t.Fatalf("expected 1 spike, got %d", summary.SpikeCount)
	}
	if len(summary.ByAgent) != 2 || len(summary.ByProvider) != 2 {
		t.Fatalf("unexpected breakdown: %+v", summary)
	}
}

func TestNetworkBaseline(t *testing.T) {
	st, err := Open(filepath.Join(t.TempDir(), "chakshu.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()

	b, err := st.GetNetworkBaseline("claude", "anthropic")
	if err != nil {
		t.Fatalf("GetNetworkBaseline empty: %v", err)
	}
	if b != nil {
		t.Fatalf("expected nil baseline initially, got %+v", b)
	}

	if err := st.UpdateNetworkBaseline("claude", "anthropic", 1000); err != nil {
		t.Fatalf("UpdateNetworkBaseline 1: %v", err)
	}
	if err := st.UpdateNetworkBaseline("claude", "anthropic", 3000); err != nil {
		t.Fatalf("UpdateNetworkBaseline 2: %v", err)
	}

	b, err = st.GetNetworkBaseline("claude", "anthropic")
	if err != nil {
		t.Fatalf("GetNetworkBaseline: %v", err)
	}
	if b == nil || b.SampleCount != 2 || b.AvgDeltaSent != 2000 {
		t.Fatalf("expected avg 2000 over 2 samples, got %+v", b)
	}
}
