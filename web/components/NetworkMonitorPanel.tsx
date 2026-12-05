'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Globe, RefreshCw, AlertTriangle, ArrowUpRight, ArrowDownLeft, Shield } from 'lucide-react';
import { fetchNetworkActivity } from '../lib/api';
import { NetworkConnectionRecord, NetworkResponse } from '../lib/types';
import { formatDateTime } from '../lib/format';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export const NetworkMonitorPanel: React.FC = () => {
  const [data, setData] = useState<NetworkResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'live' | 'history'>('live');
  const [agentFilter, setAgentFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [spikesOnly, setSpikesOnly] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetchNetworkActivity({
        agent: agentFilter || undefined,
        provider: providerFilter || undefined,
        spikes: spikesOnly,
        limit: 100,
      });
      setData(resp);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load network telemetry');
    } finally {
      setLoading(false);
    }
  }, [agentFilter, providerFilter, spikesOnly]);

  useEffect(() => {
    load();
  }, [load]);

  const rows: NetworkConnectionRecord[] = React.useMemo(() => {
    if (!data) return [];
    const base = viewMode === 'live' ? data.live : data.history;
    return base.filter((r) => {
      if (agentFilter && r.agent.toLowerCase() !== agentFilter.toLowerCase()) return false;
      if (providerFilter && r.provider.toLowerCase() !== providerFilter.toLowerCase()) return false;
      if (spikesOnly && !r.is_spike) return false;
      return true;
    });
  }, [data, viewMode, agentFilter, providerFilter, spikesOnly]);

  const summary = data?.summary;

  return (
    <div className="audit-list" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header Banner */}
      <div
        style={{
          padding: '16px 20px',
          borderRadius: '10px',
          background: 'var(--card-bg)',
          border: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', fontWeight: 700 }}>
            <Globe size={16} className="text-accent" />
            <span>Passive Agent Network Monitor (Read-Only, Zero MITM)</span>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '4px' }}>
            Tracks only verified AI agent PIDs, descendant child processes (curl, git, stdio MCP), and local model runtimes. No traffic interception or payload inspection.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={() => setViewMode('live')}
            className={`audit-subtab-btn ${viewMode === 'live' ? 'active' : ''}`}
          >
            Live Sockets ({data?.live.length ?? 0})
          </button>
          <button
            onClick={() => setViewMode('history')}
            className={`audit-subtab-btn ${viewMode === 'history' ? 'active' : ''}`}
          >
            Recorded History ({data?.history.length ?? 0})
          </button>
          <button onClick={load} disabled={loading} className="btn-jump-session" title="Refresh network telemetry">
            <RefreshCw size={12} className={loading ? 'spin' : ''} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
          <div style={{ padding: '14px 16px', borderRadius: '8px', background: 'var(--card-bg)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-dim)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ArrowUpRight size={13} /> 24h Upload Delta
            </div>
            <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>{formatBytes(summary.total_delta_sent)}</div>
          </div>
          <div style={{ padding: '14px 16px', borderRadius: '8px', background: 'var(--card-bg)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-dim)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ArrowDownLeft size={13} /> 24h Download Delta
            </div>
            <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>{formatBytes(summary.total_delta_recv)}</div>
          </div>
          <div style={{ padding: '14px 16px', borderRadius: '8px', background: 'var(--card-bg)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-dim)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Shield size={13} /> Unclassified Endpoints
            </div>
            <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px', color: summary.unclassified_count > 0 ? 'var(--warn)' : 'inherit' }}>
              {summary.unclassified_count}
            </div>
          </div>
          <div style={{ padding: '14px 16px', borderRadius: '8px', background: 'var(--card-bg)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-dim)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={13} /> Upload Spikes
            </div>
            <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px', color: summary.spike_count > 0 ? 'var(--danger)' : 'inherit' }}>
              {summary.spike_count}
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="text"
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          placeholder="Filter by agent (e.g. claude, cursor)"
          style={{
            padding: '6px 10px',
            borderRadius: '6px',
            border: '1px solid var(--border)',
            background: 'var(--bg-secondary)',
            color: 'var(--text)',
            fontSize: '12px',
          }}
        />
        <input
          type="text"
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          placeholder="Filter by provider (e.g. anthropic, unclassified)"
          style={{
            padding: '6px 10px',
            borderRadius: '6px',
            border: '1px solid var(--border)',
            background: 'var(--bg-secondary)',
            color: 'var(--text)',
            fontSize: '12px',
          }}
        />
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
          <input type="checkbox" checked={spikesOnly} onChange={(e) => setSpikesOnly(e.target.checked)} />
          <span>Upload Spikes Only</span>
        </label>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: '8px', background: 'var(--danger-subtle)', color: 'var(--danger)', fontSize: '13px' }}>
          {error}
        </div>
      )}

      {/* Connections Table */}
      {rows.length === 0 ? (
        <div
          style={{
            padding: '32px',
            textAlign: 'center',
            borderRadius: '10px',
            background: 'var(--card-bg)',
            border: '1px solid var(--border)',
            color: 'var(--text-dim)',
            fontSize: '13px',
          }}
        >
          {loading
            ? 'Scanning agent-attributed sockets...'
            : viewMode === 'live'
            ? 'No active AI agent network sockets detected right now.'
            : 'No recorded network history yet. Start the daemon with `chakshu daemon --network` to record telemetry.'}
        </div>
      ) : (
        <div style={{ overflowX: 'auto', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--card-bg)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-dim)' }}>
                <th style={{ padding: '10px 12px' }}>Agent</th>
                <th style={{ padding: '10px 12px' }}>PID / Process</th>
                <th style={{ padding: '10px 12px' }}>Provider</th>
                <th style={{ padding: '10px 12px' }}>Destination</th>
                <th style={{ padding: '10px 12px' }}>State</th>
                <th style={{ padding: '10px 12px' }}>Sent</th>
                <th style={{ padding: '10px 12px' }}>Recv</th>
                <th style={{ padding: '10px 12px' }}>Observed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={`${r.id}-${r.pid}-${r.remote_addr}-${idx}`} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 600 }}>{r.agent}</td>
                  <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)' }}>
                    {r.process_name} ({r.pid})
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        background: r.provider === 'unclassified' ? 'var(--warn-subtle)' : 'var(--bg-secondary)',
                        color: r.provider === 'unclassified' ? 'var(--warn)' : 'var(--text)',
                      }}
                    >
                      {r.provider}
                    </span>
                    {r.is_spike && (
                      <span
                        style={{
                          marginLeft: '6px',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontSize: '10px',
                          fontWeight: 700,
                          background: 'var(--danger-subtle)',
                          color: 'var(--danger)',
                        }}
                      >
                        SPIKE
                      </span>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)' }}>
                    {r.resolved_host ? `${r.resolved_host}:${r.remote_port} (${r.remote_addr})` : `${r.remote_addr}:${r.remote_port}`}
                  </td>
                  <td style={{ padding: '10px 12px', color: 'var(--text-dim)' }}>{r.state || r.protocol}</td>
                  <td style={{ padding: '10px 12px' }}>{formatBytes(viewMode === 'live' ? r.bytes_sent : r.delta_sent || r.bytes_sent)}</td>
                  <td style={{ padding: '10px 12px' }}>{formatBytes(viewMode === 'live' ? r.bytes_recv : r.delta_recv || r.bytes_recv)}</td>
                  <td style={{ padding: '10px 12px', color: 'var(--text-dim)' }}>{r.observed_at ? formatDateTime(r.observed_at) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
