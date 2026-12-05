'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { PluginRecord, PluginCapabilities } from '../lib/types';
import { fetchPlugins } from '../lib/api';
import { formatDateTime } from '../lib/format';
import {
  Package,
  Search,
  RefreshCw,
  Server,
  Zap,
  BookOpen,
  Anchor,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  X,
  Copy,
  Check,
  LayoutGrid,
  List,
  Info,
} from 'lucide-react';

interface PluginStoreViewProps {
  refreshTick?: number;
  onNavigateToAudit?: () => void;
}

export const PluginStoreView: React.FC<PluginStoreViewProps> = ({ refreshTick = 0, onNavigateToAudit }) => {
  const [plugins, setPlugins] = useState<PluginRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [justRescanned, setJustRescanned] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [trustFilter, setTrustFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [capabilityFilter, setCapabilityFilter] = useState<'all' | 'skills' | 'mcp' | 'mcp_or_hooks' | 'rules' | 'hooks'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [selectedPlugin, setSelectedPlugin] = useState<PluginRecord | null>(null);
  const [modalTab, setModalTab] = useState<'overview' | 'skills' | 'mcp' | 'rules' | 'hooks' | 'security'>('overview');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = async (scan = false) => {
    if (scan) {
      setIsRefreshing(true);
      setJustRescanned(false);
    } else {
      setLoading(true);
    }
    setLoadError(null);
    const startTime = Date.now();
    try {
      const data = await fetchPlugins({ scan });
      setPlugins(data || []);
      if (scan) {
        const elapsed = Date.now() - startTime;
        if (elapsed < 350) {
          await new Promise((r) => setTimeout(r, 350 - elapsed));
        }
        setJustRescanned(true);
        setTimeout(() => setJustRescanned(false), 1200);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load plugins');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, [refreshTick]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPlugin(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const copyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(id);
    setTimeout(() => setCopiedField(null), 1500);
  };

  // Metrics
  const totalCount = plugins.length;
  const enabledCount = plugins.filter((p) => p.enabled).length;
  const verifiedCount = plugins.filter((p) => p.trust_status === 'verified').length;
  const flaggedCount = plugins.filter((p) => p.trust_status === 'flagged').length;
  const untrustedCount = plugins.filter((p) => p.trust_status === 'untrusted').length;
  const totalSkills = plugins.reduce((acc, p) => acc + (p.skills_count || 0), 0);
  const totalMCPServers = plugins.reduce((acc, p) => acc + (p.mcp_servers_count || 0), 0);
  const totalHooks = plugins.reduce((acc, p) => acc + (p.hooks_count || 0), 0);

  // Filtered List
  const filteredPlugins = useMemo(() => {
    return plugins.filter((p) => {
      if (agentFilter !== 'all' && p.agent.toLowerCase() !== agentFilter.toLowerCase()) {
        return false;
      }
      if (trustFilter === 'alerts') {
        const st = (p.trust_status || '').toLowerCase();
        if (st !== 'flagged' && st !== 'untrusted') return false;
      } else if (trustFilter !== 'all' && p.trust_status.toLowerCase() !== trustFilter.toLowerCase()) {
        return false;
      }
      if (statusFilter === 'enabled' && !p.enabled) return false;
      if (statusFilter === 'disabled' && p.enabled) return false;

      if (capabilityFilter === 'skills' && (p.skills_count || 0) === 0) return false;
      if (capabilityFilter === 'mcp' && (p.mcp_servers_count || 0) === 0) return false;
      if (capabilityFilter === 'mcp_or_hooks' && (p.mcp_servers_count || 0) === 0 && (p.hooks_count || 0) === 0) return false;
      if (capabilityFilter === 'rules' && (p.rules_count || 0) === 0) return false;
      if (capabilityFilter === 'hooks' && (p.hooks_count || 0) === 0) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${p.plugin_name} ${p.display_name} ${p.author} ${p.description} ${p.agent} ${p.capabilities}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [plugins, agentFilter, trustFilter, statusFilter, capabilityFilter, search]);

  const parseCaps = (raw: string): PluginCapabilities => {
    try {
      if (!raw || raw === 'null') {
        return { skills: [], rules: [], mcp_servers: [], hooks: [] };
      }
      const parsed = JSON.parse(raw) || {};
      return {
        skills: Array.isArray(parsed.skills) ? parsed.skills : [],
        rules: Array.isArray(parsed.rules) ? parsed.rules : [],
        mcp_servers: Array.isArray(parsed.mcp_servers) ? parsed.mcp_servers : [],
        hooks: Array.isArray(parsed.hooks) ? parsed.hooks : [],
      };
    } catch {
      return { skills: [], rules: [], mcp_servers: [], hooks: [] };
    }
  };

  const getAgentTheme = (agent: string) => {
    const norm = (agent || '').toLowerCase();
    if (norm.includes('claude')) {
      return {
        color: '#ea580c',
        bg: 'rgba(234, 88, 12, 0.1)',
        border: 'rgba(234, 88, 12, 0.25)',
      };
    }
    if (norm.includes('gemini')) {
      return {
        color: '#0284c7',
        bg: 'rgba(2, 132, 199, 0.1)',
        border: 'rgba(2, 132, 199, 0.25)',
      };
    }
    if (norm.includes('cursor')) {
      return {
        color: '#0891b2',
        bg: 'rgba(8, 145, 178, 0.1)',
        border: 'rgba(8, 145, 178, 0.25)',
      };
    }
    if (norm.includes('antigravity')) {
      return {
        color: '#7c3aed',
        bg: 'rgba(124, 58, 237, 0.1)',
        border: 'rgba(124, 58, 237, 0.25)',
      };
    }
    return {
      color: '#059669',
      bg: 'rgba(5, 150, 105, 0.1)',
      border: 'rgba(5, 150, 105, 0.25)',
    };
  };

  return (
    <div className="audit-view-container" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* 1. Header Posture Banner */}
      <div
        className="audit-posture-banner"
        style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--border)',
          borderRadius: '12px',
          padding: '20px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '12px',
              background: 'var(--accent-subtle)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)',
            }}
          >
            <Package size={28} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h1 style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '-0.3px', margin: 0, color: 'var(--text)' }}>
                Installed Plugin Store
              </h1>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  background: 'var(--accent-subtle)',
                  color: 'var(--accent)',
                  border: '1px solid var(--border)',
                }}
              >
                Local Registry
              </span>
            </div>
            <p style={{ margin: '5px 0 0', fontSize: '13px', color: 'var(--text-muted)', maxWidth: '650px', lineHeight: 1.45 }}>
              Local-first registry of plugins and extensions installed across Antigravity, Claude Code, Gemini CLI, and Cursor.
              Audit bundled skills, exposed MCP servers, and lifecycle hooks with zero external telemetry.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            className="btn-export-audit"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 16px', fontWeight: 600 }}
            title="Scan workspace and agent roots for newly installed plugins"
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
            <span>{isRefreshing ? 'Scanning Roots...' : justRescanned ? 'Rescanned!' : 'Rescan Plugins'}</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid var(--danger)', color: 'var(--danger)', fontSize: 13 }}>
          {loadError}
        </div>
      )}

      {/* 2. Key Metric Cards */}
      <div className="audit-summary-cards">
        <div
          className={`audit-stat-card ${
            statusFilter === 'all' && trustFilter === 'all' && capabilityFilter === 'all' && agentFilter === 'all' && !search
              ? 'active-card'
              : ''
          }`}
          onClick={() => {
            setStatusFilter('all');
            setTrustFilter('all');
            setCapabilityFilter('all');
            setAgentFilter('all');
            setSearch('');
          }}
          style={{ cursor: 'pointer' }}
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">Total Installed</span>
            <Package size={14} className="text-accent" />
          </div>
          <div className="audit-stat-val text-accent">{totalCount}</div>
          <div className="audit-stat-desc">{enabledCount} enabled · {totalCount - enabledCount} disabled</div>
        </div>

        <div
          className={`audit-stat-card ${trustFilter === 'verified' ? 'active-card' : ''}`}
          onClick={() => setTrustFilter(trustFilter === 'verified' ? 'all' : 'verified')}
          style={{ cursor: 'pointer' }}
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">Verified Safe</span>
            <ShieldCheck size={14} className="text-success" />
          </div>
          <div className="audit-stat-val text-success">{verifiedCount}</div>
          <div className="audit-stat-desc">Zero suspicious hooks or injection vectors</div>
        </div>

        <div
          className={`audit-stat-card ${trustFilter === 'alerts' || trustFilter === 'flagged' || trustFilter === 'untrusted' ? 'active-card' : ''}`}
          onClick={() => setTrustFilter(trustFilter === 'alerts' ? 'all' : 'alerts')}
          style={{ cursor: 'pointer' }}
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">Security Alerts</span>
            <ShieldAlert size={14} className={untrustedCount > 0 ? 'text-danger' : 'text-warning'} />
          </div>
          <div className={`audit-stat-val ${untrustedCount > 0 ? 'text-danger' : 'text-warning'}`}>
            {flaggedCount + untrustedCount}
          </div>
          <div className="audit-stat-desc">
            {untrustedCount > 0 ? `${untrustedCount} untrusted · ${flaggedCount} flagged` : `${flaggedCount} flagged warning(s)`}
          </div>
        </div>

        <div
          className={`audit-stat-card ${capabilityFilter === 'skills' ? 'active-card' : ''}`}
          onClick={() => setCapabilityFilter(capabilityFilter === 'skills' ? 'all' : 'skills')}
          style={{ cursor: 'pointer' }}
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">Bundled Skills</span>
            <Zap size={14} style={{ color: '#eab308' }} />
          </div>
          <div className="audit-stat-val" style={{ color: '#eab308' }}>{totalSkills}</div>
          <div className="audit-stat-desc">Instruction packages across plugins</div>
        </div>

        <div
          className={`audit-stat-card ${capabilityFilter === 'mcp_or_hooks' ? 'active-card' : ''}`}
          onClick={() => setCapabilityFilter(capabilityFilter === 'mcp_or_hooks' ? 'all' : 'mcp_or_hooks')}
          style={{ cursor: 'pointer' }}
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">MCP & Hooks</span>
            <Server size={14} className="text-accent" />
          </div>
          <div className="audit-stat-val text-accent">{totalMCPServers + totalHooks}</div>
          <div className="audit-stat-desc">{totalMCPServers} MCP servers · {totalHooks} lifecycle hooks</div>
        </div>
      </div>

      {/* 3. Toolbar: Search, Filters & View Mode */}
      <div
        style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--border)',
          borderRadius: '10px',
          padding: '14px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          {/* Search Box */}
          <div className="search-box-table" style={{ flex: 1, minWidth: '260px' }}>
            <Search size={14} className="search-icon" />
            <input
              type="text"
              placeholder="Search plugins by name, author, description, skills, or agent..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: '100%', background: 'transparent', border: 'none', color: 'var(--text)', paddingLeft: '32px' }}
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* View Mode Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'var(--bg-secondary)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border)' }}>
            <button
              onClick={() => setViewMode('grid')}
              style={{
                background: viewMode === 'grid' ? 'var(--card-bg)' : 'transparent',
                color: viewMode === 'grid' ? 'var(--accent)' : 'var(--text-muted)',
                border: 'none',
                padding: '5px 10px',
                borderRadius: '6px',
                boxShadow: viewMode === 'grid' ? '0 1px 3px rgba(0,0,0,0.2)' : 'none',
              }}
              title="App-Store Grid View"
            >
              <LayoutGrid size={14} />
              <span>Cards</span>
            </button>
            <button
              onClick={() => setViewMode('table')}
              style={{
                background: viewMode === 'table' ? 'var(--card-bg)' : 'transparent',
                color: viewMode === 'table' ? 'var(--accent)' : 'var(--text-muted)',
                border: 'none',
                padding: '5px 10px',
                borderRadius: '6px',
                boxShadow: viewMode === 'table' ? '0 1px 3px rgba(0,0,0,0.2)' : 'none',
              }}
              title="Inventory Table View"
            >
              <List size={14} />
              <span>Table</span>
            </button>
          </div>
        </div>

        {/* Filter Chips Row */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingTop: '4px' }}>
          {/* Agent Filter Chips */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', marginRight: '4px' }}>
              Agent:
            </span>
            {['all', 'antigravity', 'claude-code', 'gemini', 'cursor', 'workspace'].map((agent) => (
              <button
                key={agent}
                onClick={() => setAgentFilter(agent)}
                style={{
                  fontSize: '11.5px',
                  padding: '3px 10px',
                  borderRadius: '16px',
                  border: '1px solid',
                  borderColor: agentFilter === agent ? 'var(--accent)' : 'var(--border)',
                  background: agentFilter === agent ? 'var(--accent-subtle)' : 'transparent',
                  color: agentFilter === agent ? 'var(--accent)' : 'var(--text-muted)',
                  fontWeight: agentFilter === agent ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                {agent === 'all' ? 'All Agents' : agent === 'claude-code' ? 'Claude Code' : agent.charAt(0).toUpperCase() + agent.slice(1)}
              </button>
            ))}
          </div>

          {/* Status & Trust Filters */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <select
              value={trustFilter}
              onChange={(e) => setTrustFilter(e.target.value)}
              style={{ fontSize: '11.5px', padding: '5px 10px', borderRadius: '6px', background: 'var(--card-bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="all">All Trust Ratings</option>
              <option value="verified">✓ Verified Only</option>
              <option value="alerts">⚠ Security Alerts (Flagged &amp; Untrusted)</option>
              <option value="flagged">⚠️ Flagged Only</option>
              <option value="untrusted">🚨 Untrusted Only</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              style={{ fontSize: '11.5px', padding: '5px 10px', borderRadius: '6px', background: 'var(--card-bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="all">All Statuses</option>
              <option value="enabled">Enabled Only</option>
              <option value="disabled">Disabled Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4. Main Content: Grid vs Table */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
          <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 12px' }} />
          <div>Discovering installed agent plugins...</div>
        </div>
      ) : filteredPlugins.length === 0 ? (
        <div className="audit-clean-card" style={{ padding: '60px 20px' }}>
          <Package size={44} className="text-muted" style={{ marginBottom: '16px' }} />
          <div className="clean-title" style={{ fontSize: '18px' }}>
            {plugins.length === 0 ? 'No Installed Plugins Detected' : 'No Matching Plugins Found'}
          </div>
          <div className="clean-desc" style={{ maxWidth: '600px', margin: '8px auto 20px' }}>
            {plugins.length === 0
              ? 'Chakshu scans workspace (.agents/plugins, plugins/) and global roots (~/.gemini/plugins, ~/.claude/plugins, ~/.cursor/extensions) for manifest bundles. Add a plugin or extension to your agent to inspect it here.'
              : 'Try clearing your search filters or resetting the agent selector.'}
          </div>
          {plugins.length > 0 && (
            <button
              onClick={() => {
                setSearch('');
                setAgentFilter('all');
                setTrustFilter('all');
                setStatusFilter('all');
                setCapabilityFilter('all');
              }}
              className="btn-jump-session"
              style={{ padding: '6px 14px' }}
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        /* Store Card Grid */
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
            gap: '16px',
          }}
        >
          {filteredPlugins.map((p) => {
            const agentTheme = getAgentTheme(p.agent);

            return (
              <div
                key={p.id}
                className="audit-item-card"
                onClick={() => {
                  setSelectedPlugin(p);
                  setModalTab('overview');
                }}
                style={{
                  background: 'var(--card-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '16px',
                  cursor: 'pointer',
                  transition: 'transform 0.15s ease, border-color 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--accent)';
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div>
                  {/* Top Row: Icon + Name + Trust Badge */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '10px',
                          background: agentTheme.bg,
                          border: `1px solid ${agentTheme.border}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: agentTheme.color,
                          fontWeight: 800,
                          fontSize: '15px',
                        }}
                      >
                        {(p.display_name || p.plugin_name || 'PL').slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)' }}>
                            {p.display_name || p.plugin_name}
                          </span>
                          {p.version && (
                            <span
                              style={{
                                fontSize: '10.5px',
                                fontFamily: 'var(--font-mono)',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: 'var(--bg-secondary)',
                                color: 'var(--text-muted)',
                                border: '1px solid var(--border)',
                              }}
                            >
                              v{p.version}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              color: agentTheme.color,
                              textTransform: 'uppercase',
                              letterSpacing: '0.4px',
                            }}
                          >
                            {p.agent}
                          </span>
                          {p.author && (
                            <>
                              <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>•</span>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>by {p.author}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`incident-threat-badge ${
                        p.trust_status === 'verified'
                          ? 'threat-badge-medium'
                          : p.trust_status === 'flagged'
                          ? 'threat-badge-high'
                          : 'threat-badge-critical'
                      }`}
                      style={{ fontSize: '10.5px', padding: '2px 8px' }}
                    >
                      {p.trust_status.toUpperCase()}
                    </span>
                  </div>

                  {/* Description */}
                  <p
                    style={{
                      margin: '14px 0 0',
                      fontSize: '12.5px',
                      color: 'var(--text-muted)',
                      lineHeight: 1.45,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      height: '36px',
                    }}
                  >
                    {p.description || 'Custom packaged bundle for agent workflows, skills, and tools.'}
                  </p>
                </div>

                {/* Bottom Section: Capability Chips & Action */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' }}>
                    {p.skills_count > 0 && (
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 600,
                          padding: '2px 7px',
                          borderRadius: '5px',
                          background: 'rgba(234, 179, 8, 0.1)',
                          color: '#eab308',
                          border: '1px solid rgba(234, 179, 8, 0.25)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Zap size={10} /> {p.skills_count} Skill{p.skills_count > 1 ? 's' : ''}
                      </span>
                    )}
                    {p.mcp_servers_count > 0 && (
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 600,
                          padding: '2px 7px',
                          borderRadius: '5px',
                          background: 'var(--accent-subtle)',
                          color: 'var(--accent)',
                          border: '1px solid rgba(56, 189, 248, 0.25)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Server size={10} /> {p.mcp_servers_count} MCP
                      </span>
                    )}
                    {p.rules_count > 0 && (
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 600,
                          padding: '2px 7px',
                          borderRadius: '5px',
                          background: 'rgba(139, 92, 246, 0.1)',
                          color: 'var(--purple)',
                          border: '1px solid rgba(139, 92, 246, 0.25)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <BookOpen size={10} /> {p.rules_count} Rule{p.rules_count > 1 ? 's' : ''}
                      </span>
                    )}
                    {p.hooks_count > 0 && (
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 600,
                          padding: '2px 7px',
                          borderRadius: '5px',
                          background: 'rgba(16, 185, 129, 0.1)',
                          color: 'var(--success)',
                          border: '1px solid rgba(16, 185, 129, 0.25)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Anchor size={10} /> {p.hooks_count} Hook{p.hooks_count > 1 ? 's' : ''}
                      </span>
                    )}
                    {p.skills_count === 0 && p.mcp_servers_count === 0 && p.rules_count === 0 && p.hooks_count === 0 && (
                      <span style={{ fontSize: '10.5px', color: 'var(--text-dim)' }}>Core extension manifest</span>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      borderTop: '1px solid var(--border)',
                      paddingTop: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span
                        style={{
                          width: '7px',
                          height: '7px',
                          borderRadius: '50%',
                          background: p.enabled ? '#10b981' : 'var(--text-dim)',
                        }}
                      />
                      <span style={{ fontSize: '11px', color: p.enabled ? 'var(--text-muted)' : 'var(--text-dim)' }}>
                        {p.enabled ? 'Active' : 'Disabled'}
                      </span>
                    </div>

                    <button
                      className="btn-jump-session"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', padding: '4px 10px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPlugin(p);
                        setModalTab('overview');
                      }}
                    >
                      <span>Inspect Bundle</span>
                      <ChevronRight size={12} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Inventory Table View */
        <div className="secrets-table-wrap" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px' }}>
          <table className="secrets-table">
            <thead>
              <tr>
                <th>Plugin Name</th>
                <th>Agent</th>
                <th>Trust Status</th>
                <th>Status</th>
                <th>Bundled Components</th>
                <th>Location</th>
                <th>Audited</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPlugins.map((p) => (
                <tr
                  key={p.id}
                  className="secrets-row clickable-row"
                  onClick={() => {
                    setSelectedPlugin(p);
                    setModalTab('overview');
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                      <Package size={14} className="text-accent" />
                      <span>{p.display_name || p.plugin_name}</span>
                      {p.version && <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>v{p.version}</span>}
                    </div>
                  </td>
                  <td>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: getAgentTheme(p.agent).color }}>
                      {p.agent}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`incident-threat-badge ${
                        p.trust_status === 'verified'
                          ? 'threat-badge-medium'
                          : p.trust_status === 'flagged'
                          ? 'threat-badge-high'
                          : 'threat-badge-critical'
                      }`}
                    >
                      {p.trust_status.toUpperCase()}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontSize: '11px', color: p.enabled ? 'var(--success)' : 'var(--text-dim)' }}>
                      {p.enabled ? '● Enabled' : '○ Disabled'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      {p.skills_count > 0 && <span className="badge badge-tag">{p.skills_count} Skills</span>}
                      {p.mcp_servers_count > 0 && <span className="badge badge-tag">{p.mcp_servers_count} MCP</span>}
                      {p.rules_count > 0 && <span className="badge badge-tag">{p.rules_count} Rules</span>}
                      {p.hooks_count > 0 && <span className="badge badge-tag">{p.hooks_count} Hooks</span>}
                    </div>
                  </td>
                  <td style={{ fontSize: '11px', color: 'var(--text-muted)', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.install_path}
                  </td>
                  <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {formatDateTime(p.last_seen_at)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className="btn-jump-session"
                      style={{ padding: '3px 8px', fontSize: '11px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPlugin(p);
                        setModalTab('overview');
                      }}
                    >
                      <span>Details</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. Deep-Dive Plugin Details Modal */}
      {selectedPlugin && (
        <div className="modal-backdrop" onClick={() => setSelectedPlugin(null)}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '820px', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
          >
            {/* Modal Header */}
            <div className="modal-header">
              <div className="modal-title-group" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Package size={20} className="text-accent" />
                <span className="modal-tool-name" style={{ fontSize: '18px', fontWeight: 800 }}>
                  {selectedPlugin.display_name || selectedPlugin.plugin_name}
                </span>
                {selectedPlugin.version && (
                  <span className="code-box-sm" style={{ padding: '2px 6px', fontSize: '11px' }}>
                    v{selectedPlugin.version}
                  </span>
                )}
                <span
                  className={`incident-threat-badge ${
                    selectedPlugin.trust_status === 'verified'
                      ? 'threat-badge-medium'
                      : selectedPlugin.trust_status === 'flagged'
                      ? 'threat-badge-high'
                      : 'threat-badge-critical'
                  }`}
                  style={{ fontSize: '11px' }}
                >
                  {selectedPlugin.trust_status.toUpperCase()}
                </span>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '12px',
                    background: selectedPlugin.enabled ? 'var(--success-subtle)' : 'var(--bg-secondary)',
                    color: selectedPlugin.enabled ? 'var(--success)' : 'var(--text-dim)',
                    border: '1px solid var(--border)',
                  }}
                >
                  {selectedPlugin.enabled ? 'Active / Enabled' : 'Disabled'}
                </span>
              </div>

              <button
                className="btn-modal-close"
                onClick={() => setSelectedPlugin(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Sub-Navigation Tabs */}
            <div
              style={{
                display: 'flex',
                gap: '8px',
                borderBottom: '1px solid var(--border)',
                padding: '0 20px',
                background: 'var(--bg-secondary)',
              }}
            >
              {[
                { id: 'overview', label: 'Overview', icon: Info },
                { id: 'skills', label: `Skills (${selectedPlugin.skills_count})`, icon: Zap },
                { id: 'mcp', label: `MCP Servers (${selectedPlugin.mcp_servers_count})`, icon: Server },
                { id: 'rules', label: `Rules (${selectedPlugin.rules_count})`, icon: BookOpen },
                { id: 'hooks', label: `Hooks (${selectedPlugin.hooks_count})`, icon: Anchor },
                { id: 'security', label: `Security & Integrity`, icon: ShieldCheck },
              ].map((tab) => {
                const IconComponent = tab.icon;
                const active = modalTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setModalTab(tab.id as any)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      borderBottom: active ? '2px solid var(--accent)' : '2px solid transparent',
                      color: active ? 'var(--accent)' : 'var(--text-muted)',
                      fontWeight: active ? 700 : 500,
                      padding: '12px 14px',
                      borderRadius: 0,
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <IconComponent size={13} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Modal Body */}
            <div style={{ padding: '20px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Tab 1: Overview */}
              {modalTab === 'overview' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', marginBottom: '4px' }}>
                      Description
                    </div>
                    <p style={{ margin: 0, fontSize: '13px', color: 'var(--text)', lineHeight: 1.5 }}>
                      {selectedPlugin.description || 'No description provided in manifest.'}
                    </p>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>
                        Target Ecosystem
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px', color: getAgentTheme(selectedPlugin.agent).color }}>
                        {selectedPlugin.agent}
                      </div>
                    </div>

                    <div style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>
                        Author
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px', color: 'var(--text)' }}>
                        {selectedPlugin.author || 'Ecosystem Standard'}
                      </div>
                    </div>
                  </div>

                  {/* Paths */}
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Manifest File Location
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '11.5px',
                      }}
                    >
                      <span style={{ wordBreak: 'break-all' }}>{selectedPlugin.manifest_path}</span>
                      <button
                        onClick={() => copyText(selectedPlugin.manifest_path, 'manifest_path')}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                        title="Copy manifest path"
                      >
                        {copiedField === 'manifest_path' ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Install Directory
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '11.5px',
                      }}
                    >
                      <span style={{ wordBreak: 'break-all' }}>{selectedPlugin.install_path}</span>
                      <button
                        onClick={() => copyText(selectedPlugin.install_path, 'install_path')}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                        title="Copy install directory"
                      >
                        {copiedField === 'install_path' ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Skills */}
              {modalTab === 'skills' && (
                <div>
                  {selectedPlugin.skills_count === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                      <Zap size={32} style={{ margin: '0 auto 8px', color: 'var(--text-dim)' }} />
                      <div>No skills packages bundled in this plugin.</div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        The following progressive-disclosure skills are exported by this plugin under <code>skills/*/SKILL.md</code>:
                      </div>
                      {parseCaps(selectedPlugin.capabilities).skills.map((skillName, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '10px 14px',
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                            <Zap size={14} style={{ color: '#eab308' }} />
                            <span>{skillName}</span>
                          </div>
                          <span className="code-box-sm" style={{ fontSize: '10.5px' }}>
                            skills/{skillName}/SKILL.md
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: MCP Servers */}
              {modalTab === 'mcp' && (
                <div>
                  {selectedPlugin.mcp_servers_count === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                      <Server size={32} style={{ margin: '0 auto 8px', color: 'var(--text-dim)' }} />
                      <div>No MCP servers declared in this plugin.</div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Model Context Protocol servers declared in <code>mcp_config.json</code>:
                      </div>
                      {parseCaps(selectedPlugin.capabilities).mcp_servers.map((srvName, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '10px 14px',
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                            <Server size={14} className="text-accent" />
                            <span>{srvName}</span>
                          </div>
                          <span className="badge badge-tag">Exposed MCP Toolset</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 4: Rules */}
              {modalTab === 'rules' && (
                <div>
                  {selectedPlugin.rules_count === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                      <BookOpen size={32} style={{ margin: '0 auto 8px', color: 'var(--text-dim)' }} />
                      <div>No custom rules bundled in this plugin.</div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        The following guidelines and rules files are loaded when this plugin is active:
                      </div>
                      {parseCaps(selectedPlugin.capabilities).rules.map((ruleName, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '10px 14px',
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                            <BookOpen size={14} style={{ color: 'var(--purple)' }} />
                            <span>{ruleName}</span>
                          </div>
                          <span className="code-box-sm" style={{ fontSize: '10.5px' }}>
                            rules/{ruleName}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 5: Hooks */}
              {modalTab === 'hooks' && (
                <div>
                  {selectedPlugin.hooks_count === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                      <Anchor size={32} style={{ margin: '0 auto 8px', color: 'var(--text-dim)' }} />
                      <div>No lifecycle hooks configured in this plugin.</div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Agent lifecycle events intercepted by <code>hooks.json</code>:
                      </div>
                      {parseCaps(selectedPlugin.capabilities).hooks.map((hookName, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '10px 14px',
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                            <Anchor size={14} style={{ color: 'var(--success)' }} />
                            <span>{hookName}</span>
                          </div>
                          <span className="badge badge-tag">Hook Trigger</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 6: Security & Integrity */}
              {modalTab === 'security' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* Status Card */}
                  <div
                    style={{
                      padding: '14px 18px',
                      borderRadius: '8px',
                      background:
                        selectedPlugin.trust_status === 'verified'
                          ? 'var(--success-subtle)'
                          : selectedPlugin.trust_status === 'flagged'
                          ? 'var(--warn-subtle)'
                          : 'var(--danger-subtle)',
                      border: `1px solid ${
                        selectedPlugin.trust_status === 'verified'
                          ? 'rgba(16, 185, 129, 0.4)'
                          : selectedPlugin.trust_status === 'flagged'
                          ? 'rgba(245, 158, 11, 0.4)'
                          : 'rgba(239, 68, 68, 0.4)'
                      }`,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    {selectedPlugin.trust_status === 'verified' ? (
                      <CheckCircle2 size={20} className="text-success" />
                    ) : (
                      <AlertTriangle size={20} className={selectedPlugin.trust_status === 'untrusted' ? 'text-danger' : 'text-warning'} />
                    )}
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '13px' }}>
                        Supply-Chain Rating: {selectedPlugin.trust_status.toUpperCase()}
                      </div>
                      <div style={{ fontSize: '12px', marginTop: '2px' }}>
                        {selectedPlugin.trust_status === 'verified'
                          ? 'Passed static analysis: no destructive hook commands, credential leaks, or instruction overrides found.'
                          : 'Potential security warnings or instruction overrides detected in plugin bundle.'}
                      </div>
                    </div>
                  </div>

                  {/* Findings */}
                  {selectedPlugin.findings && selectedPlugin.findings.length > 0 && (
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', marginBottom: '6px' }}>
                        Security Alerts ({selectedPlugin.findings.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {selectedPlugin.findings.map((f, i) => (
                          <div
                            key={i}
                            style={{
                              padding: '8px 12px',
                              background: 'var(--danger-subtle)',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              borderRadius: '6px',
                              color: 'var(--danger)',
                              fontSize: '12px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                            }}
                          >
                            <AlertTriangle size={14} />
                            <span>{f}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* SHA-256 Hash */}
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Bundle Integrity Fingerprint (SHA-256)
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '11px',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span style={{ wordBreak: 'break-all' }}>{selectedPlugin.sha256_hash || 'N/A'}</span>
                      <button
                        onClick={() => copyText(selectedPlugin.sha256_hash, 'sha256_hash')}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                        title="Copy SHA-256 hash"
                      >
                        {copiedField === 'sha256_hash' ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '14px 20px',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'flex-end',
                background: 'var(--bg-secondary)',
              }}
            >
              <button onClick={() => setSelectedPlugin(null)} className="btn-jump-session" style={{ padding: '6px 14px' }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
