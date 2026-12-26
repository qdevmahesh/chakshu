'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { UICall, Summary, CredentialAccess, MCPServerRecord, SkillRecord, Incident, AgentProcess, SecurityEventsResponse } from '../lib/types';
import {
  formatDuration,
  formatDateTime,
  getPayloadPreview,
  getAgentColor,
} from '../lib/format';
import {
  fetchMCPServers,
  fetchSkills,
  fetchIncidents,
  resolveIncident,
  enforceKillSwitch,
  fetchAgentProcesses,
  fetchSecurityEvents,
} from '../lib/api';
import { NetworkMonitorPanel } from './NetworkMonitorPanel';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Search,
  ExternalLink,
  CheckCircle2,
  Lock,
  FolderLock,
  Download,
  KeyRound,
  Flame,
  Globe,
  FolderTree,
  Server,
  Package,
  AlertOctagon,
  Power,
  RefreshCw,
  Check,
  Terminal,
  FileText,
  Activity,
  X,
  Play,
  Pause,
  XOctagon,
  Copy,
  ChevronRight,
  Shield,
  Info,
} from 'lucide-react';

interface AuditViewProps {
  auditCalls: UICall[];
  stats: Summary | null;
  refreshTick?: number;
  onSelectCall: (call: UICall) => void;
  onNavigateToSession: (sessionId: string) => void;
}

interface FlattenedCredentialItem extends CredentialAccess {
  callId: string;
  sessionId: string;
  shortSessionId: string;
  agent: string;
  model?: string;
  timestamp: string;
  parentCall: UICall;
}

export const AuditView: React.FC<AuditViewProps> = ({
  auditCalls,
  stats,
  refreshTick = 0,
  onSelectCall,
  onNavigateToSession,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'threats' | 'secrets' | 'mcp' | 'skills' | 'incidents' | 'processes' | 'network'>('threats');
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'high' | 'medium'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'destructive' | 'secrets' | 'remote' | 'traversal'>('all');

  // Enterprise Security Data
  const [mcpServers, setMcpServers] = useState<MCPServerRecord[]>([]);
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [securityIntegrity, setSecurityIntegrity] = useState<SecurityEventsResponse | null>(null);
  const [agentProcesses, setAgentProcesses] = useState<AgentProcess[]>([]);
  const [showProcessesModal, setShowProcessesModal] = useState<boolean>(false);
  const [isLoadingSecurity, setIsLoadingSecurity] = useState(false);
  const [justRescanned, setJustRescanned] = useState(false);
  const [securityLoadError, setSecurityLoadError] = useState<string | null>(null);
  const [killMessage, setKillMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [selectedMcp, setSelectedMcp] = useState<MCPServerRecord | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<SkillRecord | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copyText = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldId);
    setTimeout(() => setCopiedField(null), 1500);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedMcp(null);
        setSelectedSkill(null);
        setShowProcessesModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Load MCP, Skills, Incidents, and Active Agent Processes
  const loadSecurityMetadata = async (scan = false) => {
    setIsLoadingSecurity(true);
    if (scan) setJustRescanned(false);
    const startTime = Date.now();
    try {
      const [mcpData, skillsData, incidentsData, procsData, secData] = await Promise.all([
        fetchMCPServers(scan),
        fetchSkills(scan),
        fetchIncidents(),
        fetchAgentProcesses(),
        fetchSecurityEvents().catch(() => null),
      ]);
      setMcpServers(mcpData || []);
      setSkills(skillsData || []);
      setIncidents(incidentsData || []);
      setAgentProcesses(procsData || []);
      setSecurityIntegrity(secData);
      setSecurityLoadError(null);
      if (scan) {
        const elapsed = Date.now() - startTime;
        if (elapsed < 350) {
          await new Promise((r) => setTimeout(r, 350 - elapsed));
        }
        setJustRescanned(true);
        setTimeout(() => setJustRescanned(false), 1200);
      }
    } catch (err) {
      setSecurityLoadError(err instanceof Error ? err.message : 'Failed to load security metadata');
    } finally {
      setIsLoadingSecurity(false);
    }
  };

  useEffect(() => {
    loadSecurityMetadata(false);
  }, [refreshTick]);

  const handleResolveIncident = async (incidentId: string) => {
    try {
      await resolveIncident(incidentId, 'Reviewed and marked resolved by SecOps auditor');
      await loadSecurityMetadata();
    } catch (err: any) {
      setSecurityLoadError(`Failed to resolve incident: ${err?.message || err}`);
    }
  };

  const handleProcessAction = async (pid: number, action: string) => {
    try {
      const res = await enforceKillSwitch(pid, action);
      setKillMessage({ text: res.message || 'Signal delivered successfully', ok: res.success });
      await loadSecurityMetadata();
    } catch (err: any) {
      setKillMessage({ text: `Execution failed: ${err?.message || err}`, ok: false });
    }
  };

  // Compute Security Posture Score (0 - 100)
  const criticalCount = stats?.CriticalRisks ?? 0;
  const highCount = stats?.HighRisks ?? 0;
  const mediumCount = (stats?.MediumRisks ?? 0) + (stats?.LowRisks ?? 0);

  const postureScore = useMemo(() => {
    let penalty = criticalCount * 18 + highCount * 7 + mediumCount * 2;
    return Math.max(12, Math.min(100, 100 - penalty));
  }, [criticalCount, highCount, mediumCount]);

  const postureStatus = useMemo(() => {
    if (postureScore >= 85) {
      return {
        label: 'Safe & Compliant',
        class: 'gauge-success',
        desc: 'Agent telemetry complies with enterprise safety guardrails. Zero uncontrolled lateral movements or destructive threats.',
      };
    }
    if (postureScore >= 60) {
      return {
        label: 'Guarded / Moderate',
        class: 'gauge-warn',
        desc: 'Detected elevated activity (remote requests or file inspections) that warrant SecOps review.',
      };
    }
    return {
      label: 'High Alert',
      class: 'gauge-danger',
      desc: 'Critical security violations detected: destructive system commands or credential leak patterns intercepted.',
    };
  }, [postureScore]);

  // Aggregate workspace-wide credential accesses across all calls
  const allCredentialItems: FlattenedCredentialItem[] = useMemo(() => {
    const list: FlattenedCredentialItem[] = [];
    auditCalls.forEach((call) => {
      if (call.credential_accesses && call.credential_accesses.length > 0) {
        call.credential_accesses.forEach((cred) => {
          list.push({
            ...cred,
            callId: call.id,
            sessionId: call.session_id,
            shortSessionId: call.short_session_id || call.session_id.slice(0, 8),
            agent: call.agent,
            model: call.model,
            timestamp: cred.timestamp || call.timestamp,
            parentCall: call,
          });
        });
      }
    });
    return list;
  }, [auditCalls]);

  // Determine threat category for a call
  const getCallCategory = (c: UICall): 'destructive' | 'secrets' | 'remote' | 'traversal' | 'other' => {
    const text = ((c.risks || []).join(' ') + ' ' + (c.unwrapped_payload || '') + ' ' + c.input).toLowerCase();
    if (text.includes('destructive') || text.includes('rm -rf') || text.includes('delete') || text.includes('drop table')) {
      return 'destructive';
    }
    if (text.includes('credential') || text.includes('secret') || text.includes('token') || text.includes('.env') || (c.credential_accesses && c.credential_accesses.length > 0)) {
      return 'secrets';
    }
    if (text.includes('remote') || text.includes('curl') || text.includes('wget') || text.includes('reverse shell')) {
      return 'remote';
    }
    if (text.includes('traversal') || text.includes('escape') || text.includes('/etc/') || text.includes('..')) {
      return 'traversal';
    }
    return 'other';
  };

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts = {
      all: 0,
      destructive: 0,
      secrets: 0,
      remote: 0,
      traversal: 0,
    };
    auditCalls.forEach((c) => {
      if (!c.risks || c.risks.length === 0) return;
      counts.all++;
      const cat = getCallCategory(c);
      if (cat === 'destructive') counts.destructive++;
      else if (cat === 'secrets') counts.secrets++;
      else if (cat === 'remote') counts.remote++;
      else if (cat === 'traversal') counts.traversal++;
    });
    return counts;
  }, [auditCalls]);

  // Filtered threat calls
  const filteredThreatCalls = useMemo(() => {
    return auditCalls.filter((c) => {
      const risks = c.risks || [];
      if (risks.length === 0) return false;

      const riskStr = risks.join(' ').toLowerCase();

      // Severity filter
      if (severityFilter === 'critical') {
        const isCrit = riskStr.includes('critical') || riskStr.includes('destructive') || riskStr.includes('credential');
        if (!isCrit) return false;
      }
      if (severityFilter === 'high') {
        const isHigh = riskStr.includes('high') || riskStr.includes('script') || riskStr.includes('traversal');
        if (!isHigh) return false;
      }
      if (severityFilter === 'medium') {
        const isMed = riskStr.includes('medium') || riskStr.includes('low') || riskStr.includes('suspicious');
        if (!isMed) return false;
      }

      // Category filter
      if (categoryFilter !== 'all') {
        const cat = getCallCategory(c);
        if (cat !== categoryFilter) return false;
      }

      // Search query
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        riskStr.includes(q) ||
        c.tool.toLowerCase().includes(q) ||
        c.agent.toLowerCase().includes(q) ||
        (c.model && c.model.toLowerCase().includes(q)) ||
        c.session_id.toLowerCase().includes(q) ||
        (c.unwrapped_payload && c.unwrapped_payload.toLowerCase().includes(q)) ||
        c.input.toLowerCase().includes(q)
      );
    });
  }, [auditCalls, search, severityFilter, categoryFilter]);

  // Filtered credentials list
  const filteredCredentials = useMemo(() => {
    if (!search) return allCredentialItems;
    const q = search.toLowerCase();
    return allCredentialItems.filter((item) =>
      item.variable.toLowerCase().includes(q) ||
      (item.type && item.type.toLowerCase().includes(q)) ||
      (item.access_type && item.access_type.toLowerCase().includes(q)) ||
      item.tool.toLowerCase().includes(q) ||
      item.sessionId.toLowerCase().includes(q) ||
      (item.model && item.model.toLowerCase().includes(q)) ||
      item.agent.toLowerCase().includes(q)
    );
  }, [allCredentialItems, search]);

  // Filtered agent processes by PID, agent name, or command
  const filteredAgentProcesses = useMemo(() => {
    if (!search) return agentProcesses;
    const q = search.toLowerCase();
    return agentProcesses.filter(
      (p) =>
        String(p.pid).includes(q) ||
        p.agent.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.command.toLowerCase().includes(q)
    );
  }, [agentProcesses, search]);

  const agentProcessByName = useMemo(() => {
    const map = new Map<string, AgentProcess>();
    for (const p of agentProcesses) {
      const key = p.agent.toLowerCase();
      if (!map.has(key)) map.set(key, p);
    }
    return map;
  }, [agentProcesses]);

  const renderSemanticValue = (val: string) => {
    if (!val) return <code>••••••••</code>;
    if (val.startsWith('[SECRET:')) {
      return (
        <span className="semantic-tag semantic-tag-secret" title="Secret credential">
          <Lock size={11} />
          <code>{val}</code>
        </span>
      );
    }
    if (val.startsWith('[AUTH:')) {
      return (
        <span className="semantic-tag semantic-tag-auth" title="Auth token">
          <Lock size={11} />
          <code>{val}</code>
        </span>
      );
    }
    return <code className="redacted-val-chip">{val}</code>;
  };

  // 1-Click Executive Report Export
  const handleExportReport = () => {
    const reportData = {
      title: 'Chakshu Executive AI Security Audit Report',
      generated_at: new Date().toISOString(),
      security_posture: {
        score: postureScore,
        status: postureStatus.label,
        critical_risks: criticalCount,
        high_risks: highCount,
        medium_low_risks: mediumCount,
        total_flagged_operations: auditCalls.length,
        total_secret_variables_accessed: allCredentialItems.length,
        total_mcp_servers: mcpServers.length,
        total_agent_skills: skills.length,
        total_active_incidents: incidents.filter((i) => i.status === 'OPEN').length,
      },
      active_guardrails: [
        '100% Semantic Redaction Engine',
        'Destructive Command Shield',
        'Remote Script & Shell Barrier',
        'Workspace Sandbox Containment',
        'Passive Zero-Overhead MCP Discovery',
        'Cryptographic Tamper-Evident Hash Chain',
      ],
      threat_category_breakdown: categoryCounts,
      mcp_server_inventory: mcpServers,
      skill_inventory: skills,
      incidents: incidents,
      threat_incidents: filteredThreatCalls.map((c) => ({
        id: c.id,
        session_id: c.session_id,
        agent: c.agent,
        model: c.model,
        tool: c.tool,
        timestamp: c.timestamp,
        risks: c.risks,
        command_preview: c.unwrapped_payload || c.input,
      })),
      secret_variables_inventory: allCredentialItems.map((item) => ({
        variable: item.variable,
        access_type: item.access_type || item.type,
        tool: item.tool,
        redacted_value: item.redacted_value,
        session_id: item.sessionId,
        agent: item.agent,
        model: item.model,
        timestamp: item.timestamp,
      })),
    };

    const blob = new Blob([JSON.stringify(reportData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chakshu-security-audit-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="audit-view-container">
      {/* 1. Executive Security Posture Banner */}
      <div className={`audit-posture-banner ${postureStatus.class}`}>
        <div className="posture-left">
          <div className={`posture-gauge ${postureStatus.class}`}>
            <span className="gauge-score">{postureScore}</span>
            <span className="gauge-label">/ 100</span>
          </div>
          <div className="posture-content">
            <h2>
              {postureScore >= 85 ? (
                <ShieldCheck size={18} className="text-success" />
              ) : postureScore >= 60 ? (
                <AlertTriangle size={18} className="text-warning" />
              ) : (
                <ShieldAlert size={18} className="text-danger" />
              )}
              <span>Executive Security Posture: {postureStatus.label}</span>
            </h2>
            <p>{postureStatus.desc}</p>
          </div>
        </div>

        <div className="posture-right">
          <div className="guardrails-list">
            <div className="guardrail-chip active" title="All secret keys and credentials are automatically redacted with semantic tags">
              <CheckCircle2 size={12} />
              <span>100% Semantic Redaction</span>
            </div>
            <div className="guardrail-chip active" title="Destructive file and filesystem operations are intercepted and flagged">
              <ShieldAlert size={12} />
              <span>Destructive Shield</span>
            </div>
            <div className="guardrail-chip active" title="Piped remote scripts and reverse shells are blocked">
              <Lock size={12} />
              <span>Remote Exec Barrier</span>
            </div>
            <div className="guardrail-chip active" title="Path traversal and escapes outside project bounds are trapped">
              <FolderLock size={12} />
              <span>Workspace Containment</span>
            </div>
          </div>

          <button
            onClick={handleExportReport}
            className="btn-export-audit"
            title="Download executive JSON compliance & risk report"
          >
            <Download size={13} />
            <span>Export Security Report</span>
          </button>
        </div>
      </div>

      {/* 2. 5 Pillar Metric Cards */}
      <div className="audit-summary-cards">
        <div
          role="button"
          tabIndex={0}
          aria-pressed={activeSubTab === 'threats' && severityFilter === 'critical'}
          className={`audit-stat-card card-critical ${activeSubTab === 'threats' && severityFilter === 'critical' ? 'active-card' : ''}`}
          onClick={() => {
            setActiveSubTab('threats');
            setSeverityFilter(severityFilter === 'critical' ? 'all' : 'critical');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveSubTab('threats');
              setSeverityFilter(severityFilter === 'critical' ? 'all' : 'critical');
            }
          }}
          title="Click to toggle critical security risks filter"
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">Critical Risks</span>
            <Flame size={14} className="text-danger" aria-hidden="true" />
          </div>
          <div className="audit-stat-val text-danger">{criticalCount}</div>
          <div className="audit-stat-desc">Destructive ops & credential leaks</div>
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-pressed={activeSubTab === 'threats' && severityFilter === 'high'}
          className={`audit-stat-card card-high ${activeSubTab === 'threats' && severityFilter === 'high' ? 'active-card' : ''}`}
          onClick={() => {
            setActiveSubTab('threats');
            setSeverityFilter(severityFilter === 'high' ? 'all' : 'high');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveSubTab('threats');
              setSeverityFilter(severityFilter === 'high' ? 'all' : 'high');
            }
          }}
          title="Click to toggle high severity risks filter"
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">High Severity</span>
            <ShieldAlert size={14} className="text-warning" aria-hidden="true" />
          </div>
          <div className="audit-stat-val text-warning">{highCount}</div>
          <div className="audit-stat-desc">Remote execution & path escapes</div>
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-pressed={activeSubTab === 'mcp' || activeSubTab === 'skills'}
          className={`audit-stat-card card-medium ${activeSubTab === 'mcp' || activeSubTab === 'skills' ? 'active-card' : ''}`}
          onClick={() => setActiveSubTab('mcp')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveSubTab('mcp');
            }
          }}
          title="Click to inspect MCP servers & skills inventory"
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">MCP & Skills</span>
            <Server size={14} className="text-accent" aria-hidden="true" />
          </div>
          <div className="audit-stat-val text-accent">{mcpServers.length + skills.length}</div>
          <div className="audit-stat-desc">{mcpServers.length} MCP servers · {skills.length} skills</div>
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-pressed={activeSubTab === 'incidents'}
          className={`audit-stat-card card-incidents ${activeSubTab === 'incidents' ? 'active-card' : ''}`}
          onClick={() => setActiveSubTab('incidents')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveSubTab('incidents');
            }
          }}
          title="Click to triage active security incidents"
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">Active Incidents</span>
            <AlertOctagon size={14} className="text-danger" aria-hidden="true" />
          </div>
          <div className="audit-stat-val text-danger">
            {incidents.filter((i) => (i.status || '').toUpperCase() === 'OPEN').length}
          </div>
          <div className="audit-stat-desc">Triaged across agent sessions</div>
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-pressed={activeSubTab === 'processes'}
          className={`audit-stat-card card-processes ${activeSubTab === 'processes' ? 'active-card' : ''}`}
          onClick={() => setActiveSubTab('processes')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveSubTab('processes');
            }
          }}
          title="Click to inspect and control running AI agent PIDs"
        >
          <div className="audit-stat-header">
            <span className="audit-stat-label">Agent PIDs</span>
            <Power size={14} className={agentProcesses.length > 0 ? 'text-success' : 'text-muted'} />
          </div>
          <div className="audit-stat-val text-success" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>{agentProcesses.length}</span>
            {agentProcesses.length > 0 && (
              <span
                style={{
                  display: 'inline-block',
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: '#10b981',
                  boxShadow: '0 0 8px #10b981',
                }}
                title="Verified active agent processes running on host"
              />
            )}
          </div>
          <div className="audit-stat-desc">Verified OS processes & kill-switch</div>
        </div>
      </div>

      {/* 3. Sub-Tabs Header & Category Pills */}
      <div className="audit-subtabs-row">
        <div className="audit-subtabs">
          <button
            onClick={() => setActiveSubTab('threats')}
            className={`audit-subtab-btn ${activeSubTab === 'threats' ? 'active' : ''}`}
          >
            <ShieldAlert size={13} />
            <span>Threat Incidents ({categoryCounts.all})</span>
          </button>
          <button
            onClick={() => setActiveSubTab('secrets')}
            className={`audit-subtab-btn ${activeSubTab === 'secrets' ? 'active' : ''}`}
          >
            <KeyRound size={13} />
            <span>Secret Variables ({allCredentialItems.length})</span>
          </button>
          <button
            onClick={() => setActiveSubTab('mcp')}
            className={`audit-subtab-btn ${activeSubTab === 'mcp' ? 'active' : ''}`}
          >
            <Server size={13} />
            <span>MCP Security ({mcpServers.length})</span>
          </button>
          <button
            onClick={() => setActiveSubTab('skills')}
            className={`audit-subtab-btn ${activeSubTab === 'skills' ? 'active' : ''}`}
          >
            <Package size={13} />
            <span>Skills Supply-Chain ({skills.length})</span>
          </button>
          <button
            onClick={() => setActiveSubTab('incidents')}
            className={`audit-subtab-btn ${activeSubTab === 'incidents' ? 'active' : ''}`}
          >
            <AlertOctagon size={13} />
            <span>Incidents ({incidents.length})</span>
          </button>
          <button
            onClick={() => setActiveSubTab('processes')}
            className={`audit-subtab-btn ${activeSubTab === 'processes' ? 'active' : ''}`}
          >
            <Power size={13} className={agentProcesses.length > 0 ? 'text-danger' : ''} />
            <span>Agent Processes (PIDs) ({agentProcesses.length})</span>
          </button>
          <button
            onClick={() => setActiveSubTab('network')}
            className={`audit-subtab-btn ${activeSubTab === 'network' ? 'active' : ''}`}
          >
            <Globe size={13} />
            <span>Network</span>
          </button>
        </div>

        {activeSubTab === 'threats' && (
          <div className="threat-taxonomy-chips">
            <button
              onClick={() => setCategoryFilter('all')}
              className={`threat-chip ${categoryFilter === 'all' ? 'active' : ''}`}
            >
              <span>All Threats</span>
            </button>
            <button
              onClick={() => setCategoryFilter('destructive')}
              className={`threat-chip ${categoryFilter === 'destructive' ? 'active' : ''}`}
            >
              <Flame size={12} className="text-danger" />
              <span>Destructive ({categoryCounts.destructive})</span>
            </button>
            <button
              onClick={() => setCategoryFilter('secrets')}
              className={`threat-chip ${categoryFilter === 'secrets' ? 'active' : ''}`}
            >
              <KeyRound size={12} className="text-warning" />
              <span>Credentials ({categoryCounts.secrets})</span>
            </button>
            <button
              onClick={() => setCategoryFilter('remote')}
              className={`threat-chip ${categoryFilter === 'remote' ? 'active' : ''}`}
            >
              <Globe size={12} className="text-accent" />
              <span>Remote Exec ({categoryCounts.remote})</span>
            </button>
            <button
              onClick={() => setCategoryFilter('traversal')}
              className={`threat-chip ${categoryFilter === 'traversal' ? 'active' : ''}`}
            >
              <FolderTree size={12} />
              <span>Path Escape ({categoryCounts.traversal})</span>
            </button>
          </div>
        )}
      </div>

      {/* 4. Toolbar: Search & Emergency Kill Switch Trigger */}
      <div className="audit-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <div className="search-box-table" style={{ flex: 1 }}>
          <Search size={13} className="search-icon" />
          <input
            type="text"
            placeholder={
              activeSubTab === 'threats'
                ? 'Search threat descriptions, commands, agents, models, sessions...'
                : activeSubTab === 'secrets'
                ? 'Search secret variable names, access types, tools, sessions...'
                : activeSubTab === 'mcp'
                ? 'Search MCP servers, commands, paths...'
                : activeSubTab === 'skills'
                ? 'Search skills, manifests, hashes...'
                : activeSubTab === 'processes'
                ? 'Search processes by PID, agent name, or command line...'
                : 'Search security incidents and root causes...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="search-input"
          />
          {search && (
            <button onClick={() => setSearch('')} className="search-clear-btn">
              ×
            </button>
          )}
        </div>

        {activeSubTab === 'threats' && (
          <div className="audit-filter-pills">
            {(['all', 'critical', 'high', 'medium'] as const).map((lvl) => (
              <button
                key={lvl}
                onClick={() => setSeverityFilter(lvl)}
                className={`filter-pill ${severityFilter === lvl ? 'active' : ''}`}
              >
                {lvl.charAt(0).toUpperCase() + lvl.slice(1)}
              </button>
            ))}
          </div>
        )}

        {/* Quick jump to Process Inspector */}
        <button
          onClick={() => setActiveSubTab('processes')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            fontSize: '12px',
            fontWeight: 600,
            borderRadius: '6px',
            background: agentProcesses.length > 0 ? 'rgba(239, 68, 68, 0.12)' : 'var(--bg-secondary)',
            color: agentProcesses.length > 0 ? 'var(--danger)' : 'var(--text-muted)',
            border: `1px solid ${agentProcesses.length > 0 ? 'rgba(239, 68, 68, 0.3)' : 'var(--border)'}`,
            cursor: 'pointer',
          }}
          title="Inspect verified running AI agent processes and emergency controls"
        >
          <Power size={13} className={agentProcesses.length > 0 ? 'text-danger' : ''} />
          <span>Active Agents ({agentProcesses.length})</span>
        </button>
      </div>

      {/* Active Agent Processes Modal */}
      {showProcessesModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setShowProcessesModal(false)}
        >
          <div
            style={{
              background: 'var(--card-bg)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              maxWidth: '750px',
              width: '100%',
              maxHeight: '80vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Power size={16} className="text-danger" />
                  <span>Verified Active AI Agent Processes</span>
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
                  Chakshu scans the OS process table and only allows emergency signals on verified AI agents to prevent accidental system impact.
                </p>
              </div>
              <button
                onClick={() => setShowProcessesModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '16px 20px', overflowY: 'auto', flex: 1 }}>
              {agentProcesses.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: '12px' }}>
                  <ShieldCheck size={36} className="text-success" style={{ margin: '0 auto 10px', display: 'block' }} />
                  <strong>Zero Active AI Agent Processes Detected</strong>
                  <p style={{ margin: '6px 0 0' }}>No active Claude, Codex, Gemini, or Antigravity processes running on your machine.</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {agentProcesses.map((proc) => (
                    <div
                      key={proc.pid}
                      style={{
                        padding: '12px 14px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '14px',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                          <span className="badge badge-agent" style={{ fontWeight: 700 }}>
                            {proc.name}
                          </span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--accent)', fontWeight: 600 }}>
                            PID {proc.pid}
                          </span>
                        </div>
                        <code
                          style={{
                            fontSize: '11px',
                            color: 'var(--text-muted)',
                            display: 'block',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                          title={proc.command}
                        >
                          {proc.command}
                        </code>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        <button
                          onClick={() => handleProcessAction(proc.pid, 'PAUSE')}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 8px',
                            fontSize: '11px',
                            fontWeight: 600,
                            borderRadius: '5px',
                            background: 'var(--warn-subtle)',
                            color: 'var(--warn)',
                            border: '1px solid rgba(245, 158, 11, 0.3)',
                            cursor: 'pointer',
                          }}
                          title="Suspend execution without killing (SIGSTOP)"
                        >
                          <Pause size={10} />
                          <span>Pause</span>
                        </button>
                        <button
                          onClick={() => handleProcessAction(proc.pid, 'RESUME')}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 8px',
                            fontSize: '11px',
                            fontWeight: 600,
                            borderRadius: '5px',
                            background: 'var(--success-subtle)',
                            color: 'var(--success)',
                            border: '1px solid rgba(16, 185, 129, 0.3)',
                            cursor: 'pointer',
                          }}
                          title="Resume paused execution (SIGCONT)"
                        >
                          <Play size={10} />
                          <span>Resume</span>
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Terminate ${proc.name} (PID ${proc.pid})?`)) {
                              handleProcessAction(proc.pid, 'TERMINATE');
                            }
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 10px',
                            fontSize: '11px',
                            fontWeight: 700,
                            borderRadius: '5px',
                            background: 'var(--danger)',
                            color: '#fff',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                          title="Send SIGTERM to terminate agent"
                        >
                          <Power size={11} />
                          <span>Kill</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{
                padding: '12px 20px',
                borderTop: '1px solid var(--border)',
                background: 'var(--bg-secondary)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '11px',
                color: 'var(--text-muted)',
              }}
            >
              <span>{agentProcesses.length} AI agent processes verified</span>
              <button
                onClick={() => loadSecurityMetadata(true)}
                disabled={isLoadingSecurity}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--accent)',
                  cursor: isLoadingSecurity ? 'wait' : 'pointer',
                  fontWeight: 600,
                }}
              >
                <RefreshCw size={11} className={isLoadingSecurity ? 'animate-spin' : ''} />
                <span>{isLoadingSecurity ? 'Refreshing...' : justRescanned ? 'Updated!' : 'Refresh Process List'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Sub-Tab 1: Threat Incidents */}
      {activeSubTab === 'threats' && (
        <div className="audit-list">
          {filteredThreatCalls.length === 0 ? (
            <div className="audit-clean-card">
              <CheckCircle2 size={36} className="text-success" />
              <div className="clean-title">Zero Threat Incidents in this Scope</div>
              <div className="clean-desc">
                No active threats matching your filter criteria. All agent executions adhere to standard safety and containment policies.
              </div>
            </div>
          ) : (
            filteredThreatCalls.map((c) => {
              const preview = getPayloadPreview(c.tool, c.kind, c.unwrapped_payload, c.input);
              const agentStyle = getAgentColor(c.agent);
              const riskStr = (c.risks || []).join(' ').toLowerCase();

              const severityClass =
                riskStr.includes('critical') || riskStr.includes('destructive')
                  ? 'border-critical'
                  : riskStr.includes('high') || riskStr.includes('script')
                  ? 'border-high'
                  : 'border-medium';

              const severityLabel =
                riskStr.includes('critical') || riskStr.includes('destructive')
                  ? 'CRITICAL RISK'
                  : riskStr.includes('high') || riskStr.includes('script')
                  ? 'HIGH SEVERITY'
                  : 'SUSPICIOUS';

              const badgeSeverityClass =
                riskStr.includes('critical') || riskStr.includes('destructive')
                  ? 'threat-badge-critical'
                  : riskStr.includes('high') || riskStr.includes('script')
                  ? 'threat-badge-high'
                  : 'threat-badge-medium';

              return (
                <div
                  key={c.id}
                  className={`audit-item-card ${severityClass}`}
                  onClick={() => onSelectCall(c)}
                >
                  <div className="audit-item-header">
                    <div className="audit-item-title-group">
                      <span className={`incident-threat-badge ${badgeSeverityClass}`}>
                        {severityLabel}
                      </span>
                      <span className={`badge badge-agent ${agentStyle.text}`}>{c.agent}</span>
                      {c.model && (
                        <span className="badge-model-sm" title={`Model: ${c.model}`}>
                          {c.model}
                        </span>
                      )}
                      <span className="audit-tool-name">{c.tool}</span>
                      <span className="audit-time-text">{formatDateTime(c.timestamp)}</span>
                    </div>

                    <div className="audit-item-actions">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateToSession(c.session_id);
                        }}
                        className="btn-jump-session"
                        title="Jump to this session"
                      >
                        <ExternalLink size={12} />
                        <span>#{c.short_session_id || c.session_id.slice(0, 8)}</span>
                      </button>
                    </div>
                  </div>

                  {/* Plain-English Risk Callouts */}
                  <div className="audit-risk-badges">
                    {c.risks?.map((r, i) => (
                      <div key={i} className="risk-callout">
                        <AlertTriangle size={12} className="text-danger" style={{ flexShrink: 0 }} />
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>

                  {/* Command Preview */}
                  <div className="audit-cmd-preview">
                    <pre className="code-box-sm">{preview}</pre>
                  </div>

                  {/* Blast Radius Metadata Row */}
                  <div className="incident-blast-radius">
                    <span className="blast-chip">
                      <strong>Agent:</strong> {c.agent}
                    </span>
                    {c.model && (
                      <span className="blast-chip">
                        <strong>Model:</strong> {c.model}
                      </span>
                    )}
                    <span className="blast-chip">
                      <strong>Status:</strong>{' '}
                      <span className={c.status === 'fail' ? 'text-danger' : 'text-success'}>
                        {c.status.toUpperCase()}
                      </span>
                    </span>
                    <span className="blast-chip">
                      <strong>Latency:</strong> {formatDuration(c.duration_ms)}
                    </span>
                    <span className="blast-chip">
                      <strong>Session:</strong> #{c.short_session_id || c.session_id.slice(0, 8)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 6. Sub-Tab 2: Secret Variables Inventory */}
      {activeSubTab === 'secrets' && (
        <div className="audit-list">
          {filteredCredentials.length === 0 ? (
            <div className="audit-clean-card">
              <ShieldCheck size={36} className="text-success" />
              <div className="clean-title">No Secret Variables Recorded</div>
              <div className="clean-desc">
                No environment variables, API tokens, or secrets matching your query have been accessed by agent executions in this scope.
              </div>
            </div>
          ) : (
            <div className="secrets-table-wrap" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px' }}>
              <table className="secrets-table">
                <thead>
                  <tr>
                    <th>Secret Variable</th>
                    <th>Classification</th>
                    <th>Tool</th>
                    <th>Access Vector</th>
                    <th>Redacted Semantic Fingerprint</th>
                    <th>Agent & Model</th>
                    <th>Session</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCredentials.map((item, idx) => {
                    const agentStyle = getAgentColor(item.agent);
                    return (
                      <tr
                        key={`${item.callId}-${item.variable}-${idx}`}
                        onClick={() => onSelectCall(item.parentCall)}
                        style={{ cursor: 'pointer' }}
                        title="Click to view tool call details"
                      >
                        <td>
                          <div className="secret-var-name">
                            <KeyRound size={12} className="text-accent" />
                            <span>{item.variable || 'SECRET_VAR'}</span>
                          </div>
                        </td>
                        <td>
                          <span className="secret-type-tag">{item.type || item.access_type || 'Secret'}</span>
                        </td>
                        <td>
                          <code className="secret-tool-code">{item.tool}</code>
                        </td>
                        <td>
                          <span className="access-type-text">{item.access_type || 'Direct Read'}</span>
                        </td>
                        <td>
                          {renderSemanticValue(item.redacted_value)}
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <span className={`badge badge-agent ${agentStyle.text}`} style={{ width: 'fit-content' }}>
                              {item.agent}
                            </span>
                            {item.model && (
                              <span className="badge-model-sm-list" style={{ width: 'fit-content' }}>
                                {item.model}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateToSession(item.sessionId);
                            }}
                            className="btn-jump-session"
                            title="Jump to this session"
                          >
                            <ExternalLink size={11} />
                            <span>#{item.shortSessionId}</span>
                          </button>
                        </td>
                        <td>
                          <span className="secret-time-text">{formatDateTime(item.timestamp)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 7. Sub-Tab 3: MCP Security */}
      {activeSubTab === 'mcp' && (
        <div className="audit-list">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Discovered from Claude Desktop, Cursor, and project configurations. Audited for unpinned packages and exposed env secrets.
            </span>
            <button
              onClick={() => loadSecurityMetadata(true)}
              disabled={isLoadingSecurity}
              className="btn-jump-session"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <RefreshCw size={11} className={isLoadingSecurity ? 'animate-spin' : ''} />
              <span>{isLoadingSecurity ? 'Rescanning...' : justRescanned ? 'Rescanned!' : 'Rescan MCP Configs'}</span>
            </button>
          </div>

          {mcpServers.length === 0 ? (
            <div className="audit-clean-card">
              <Server size={36} className="text-muted" />
              <div className="clean-title">No MCP Servers Configured</div>
              <div className="clean-desc">
                No MCP servers found in standard Claude or Cursor configuration paths. When agents configure Model Context Protocol servers, they will be cataloged and audited here with zero overhead.
              </div>
            </div>
          ) : (
            <div className="secrets-table-wrap" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px' }}>
              <div style={{ padding: '6px 12px 10px 12px', fontSize: '11.5px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Info size={13} className="text-accent" />
                <span>Click any row to inspect security flags, unpinned dependencies, exposed secrets, and remediation advice.</span>
              </div>
              <table className="secrets-table">
                <thead>
                  <tr>
                    <th>MCP Server</th>
                    <th>Trust Status</th>
                    <th>Command & Arguments</th>
                    <th>Config Source</th>
                    <th>Exposed Env Secrets</th>
                    <th>Discovered At</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {mcpServers
                    .filter((srv) => {
                      const q = search.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        srv.server_name.toLowerCase().includes(q) ||
                        (srv.command || '').toLowerCase().includes(q) ||
                        (srv.config_path || '').toLowerCase().includes(q)
                      );
                    })
                    .map((srv) => (
                    <tr
                      key={srv.id}
                      className="secrets-row clickable-row"
                      onClick={() => setSelectedMcp(srv)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                          <Server size={13} className="text-accent" />
                          <span>{srv.server_name}</span>
                          {srv.schema_drift && (
                            <span className="incident-threat-badge threat-badge-critical" title={`Pinned hash: ${srv.schema_hash || ''}`}>
                              Schema Drift
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`incident-threat-badge ${
                            srv.trust_status === 'verified'
                              ? 'threat-badge-medium'
                              : srv.trust_status === 'flagged'
                              ? 'threat-badge-high'
                              : 'threat-badge-critical'
                          }`}
                        >
                          {srv.trust_status.toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <code className="code-box-sm" style={{ padding: '2px 6px', fontSize: '11px' }}>
                          {srv.command}
                        </code>
                      </td>
                      <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {srv.config_path}
                      </td>
                      <td>
                        {srv.env_secrets_count > 0 ? (
                          <span className="badge badge-risk" style={{ fontSize: '10px' }}>
                            <AlertTriangle size={10} /> {srv.env_secrets_count} Secrets
                          </span>
                        ) : (
                          <span className="badge badge-ok" style={{ fontSize: '10px' }}>
                            Clean
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {formatDateTime(srv.discovered_at)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn-jump-session"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', padding: '3px 8px' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMcp(srv);
                          }}
                        >
                          <span>Details</span>
                          <ChevronRight size={11} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 8. Sub-Tab 4: Skills Supply-Chain */}
      {activeSubTab === 'skills' && (
        <div className="audit-list">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Agent instruction packages (.gemini/skills, SKILL.md). Verified with cryptographic SHA-256 hashes and prompt-injection scanners.
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <a
                href="#/plugins"
                className="btn-jump-session"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                title="Browse installed agent plugins & bundles in the Plugin Store"
              >
                <Package size={11} className="text-accent" />
                <span>Installed Plugin Store</span>
              </a>
              <button
                onClick={() => loadSecurityMetadata(true)}
                disabled={isLoadingSecurity}
                className="btn-jump-session"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <RefreshCw size={11} className={isLoadingSecurity ? 'animate-spin' : ''} />
                <span>{isLoadingSecurity ? 'Rescanning...' : justRescanned ? 'Rescanned!' : 'Rescan Skills'}</span>
              </button>
            </div>
          </div>

          {skills.length === 0 ? (
            <div className="audit-clean-card">
              <Package size={36} className="text-muted" />
              <div className="clean-title">No Skills Packages Detected</div>
              <div className="clean-desc">
                No SKILL.md manifests found in local agent skill paths. When agents invoke skills or subagents, their manifests and scripts will be cataloged and checked here.
              </div>
            </div>
          ) : (
            <div className="secrets-table-wrap" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px' }}>
              <div style={{ padding: '6px 12px 10px 12px', fontSize: '11.5px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Info size={13} className="text-accent" />
                <span>Click any row to inspect static analysis alerts, instruction override checks, and cryptographic SHA-256 fingerprint.</span>
              </div>
              <table className="secrets-table">
                <thead>
                  <tr>
                    <th>Skill Name</th>
                    <th>Trust Status</th>
                    <th>SHA-256 Integrity Fingerprint</th>
                    <th>Security Findings</th>
                    <th>Manifest Location</th>
                    <th>Last Verified</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {skills
                    .filter((sk) => {
                      const q = search.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        sk.skill_name.toLowerCase().includes(q) ||
                        (sk.manifest_path || '').toLowerCase().includes(q) ||
                        (sk.sha256_hash || '').toLowerCase().includes(q)
                      );
                    })
                    .map((sk) => (
                    <tr
                      key={sk.id}
                      className="secrets-row clickable-row"
                      onClick={() => setSelectedSkill(sk)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                          <Package size={13} className="text-accent" />
                          <span>{sk.skill_name}</span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`incident-threat-badge ${
                            sk.trust_status === 'verified'
                              ? 'threat-badge-medium'
                              : 'threat-badge-critical'
                          }`}
                        >
                          {sk.trust_status.toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <code style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                          {sk.sha256_hash ? sk.sha256_hash.slice(0, 16) + '...' : 'N/A'}
                        </code>
                      </td>
                      <td>
                        {sk.findings_count > 0 ? (
                          <span className="badge badge-risk" style={{ fontSize: '10px' }}>
                            <AlertTriangle size={10} /> {sk.findings_count} Alerts
                          </span>
                        ) : (
                          <span className="badge badge-ok" style={{ fontSize: '10px' }}>
                            Zero Flags
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {sk.manifest_path}
                      </td>
                      <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {formatDateTime(sk.last_seen_at)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn-jump-session"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', padding: '3px 8px' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSkill(sk);
                          }}
                        >
                          <span>Details</span>
                          <ChevronRight size={11} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 9. Sub-Tab 5: Active Incidents */}
      {activeSubTab === 'incidents' && (
        <div className="audit-list">
          {securityIntegrity && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                marginBottom: '8px',
                borderRadius: '8px',
                border: `1px solid ${securityIntegrity.integrity.chain_valid ? 'rgba(34,197,94,0.35)' : 'rgba(239,68,68,0.5)'}`,
                background: securityIntegrity.integrity.chain_valid ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.12)',
                fontSize: '12px',
              }}
            >
              <span>
                <strong>Tamper-Evident Audit Chain:</strong>{' '}
                {securityIntegrity.integrity.chain_valid
                  ? `Verified (${securityIntegrity.events?.length || 0} chained events)`
                  : `Integrity error at index ${securityIntegrity.integrity.failing_index}: ${securityIntegrity.integrity.error || 'hash mismatch'}`}
              </span>
            </div>
          )}
          {securityLoadError && (
            <div style={{ fontSize: 12, color: 'var(--danger)', marginBottom: 8 }}>{securityLoadError}</div>
          )}
          {incidents.length === 0 ? (
            <div className="audit-clean-card">
              <CheckCircle2 size={36} className="text-success" />
              <div className="clean-title">Zero Active Incidents</div>
              <div className="clean-desc">
                No high or critical severity security violations are currently open. When agents trigger destructive operations or credential exfiltration attempts, incidents are aggregated here for triage.
              </div>
            </div>
          ) : (
            incidents
              .filter((inc) => {
                const q = search.trim().toLowerCase();
                if (!q) return true;
                return (
                  (inc.title || '').toLowerCase().includes(q) ||
                  (inc.summary || '').toLowerCase().includes(q) ||
                  (inc.threat_category || '').toLowerCase().includes(q) ||
                  (inc.target_resource || '').toLowerCase().includes(q)
                );
              })
              .map((inc) => (
              <div
                key={inc.id}
                className="audit-item-card"
                style={{
                  borderLeftColor: inc.severity === 'CRITICAL' ? 'var(--danger)' : 'var(--warn)',
                }}
              >
                <div className="audit-item-header">
                  <div className="audit-item-title-group">
                    <span
                      className={`incident-threat-badge ${
                        inc.severity === 'CRITICAL' ? 'threat-badge-critical' : 'threat-badge-high'
                      }`}
                    >
                      {inc.severity}
                    </span>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        background: inc.status === 'RESOLVED' ? 'var(--success-subtle)' : 'var(--danger-subtle)',
                        color: inc.status === 'RESOLVED' ? 'var(--success)' : 'var(--danger)',
                      }}
                    >
                      {inc.status}
                    </span>
                    <strong style={{ fontSize: '13px' }}>{inc.title}</strong>
                    <span className="audit-time-text">{formatDateTime(inc.updated_at)}</span>
                  </div>

                  <div className="audit-item-actions">
                    {inc.status !== 'RESOLVED' && (
                      <button
                        onClick={() => handleResolveIncident(inc.id)}
                        className="btn-jump-session"
                        style={{ color: 'var(--success)', borderColor: 'rgba(16, 185, 129, 0.4)' }}
                        title="Mark incident as resolved"
                      >
                        <Check size={11} />
                        <span>Resolve</span>
                      </button>
                    )}
                    <button
                      onClick={() => onNavigateToSession(inc.session_id)}
                      className="btn-jump-session"
                      title="Jump to incident session trace"
                    >
                      <ExternalLink size={12} />
                      <span>#{inc.session_id.slice(0, 8)}</span>
                    </button>
                  </div>
                </div>

                {/* Target File / Modified Resource Callout */}
                <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {inc.target_resource ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '6px', background: 'var(--accent-subtle)', border: '1px solid rgba(56, 189, 248, 0.3)', color: 'var(--accent)', fontSize: '12px', fontWeight: 700 }}>
                      <FileText size={13} />
                      <span>Modified Target File: <code style={{ fontFamily: 'var(--font-mono)' }}>{inc.target_resource}</code></span>
                    </div>
                  ) : (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {inc.summary}
                    </div>
                  )}
                </div>

                {/* Causal Execution Lineage Graph */}
                {inc.lineage && inc.lineage.length > 0 && (
                  <div style={{ marginTop: '10px', padding: '10px 14px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-dim)', marginBottom: '8px' }}>
                      Causal Execution Lineage & Blast Radius
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: '11px' }}>
                      {inc.lineage.map((step, idx) => (
                        <React.Fragment key={idx}>
                          <span
                            className="blast-chip"
                            style={{
                              fontWeight: idx === inc.lineage!.length - 2 ? 700 : 500,
                              borderColor: idx === inc.lineage!.length - 2 ? 'rgba(56, 189, 248, 0.5)' : undefined,
                              color: idx === inc.lineage!.length - 1 ? 'var(--danger)' : undefined,
                            }}
                          >
                            {step}
                          </span>
                          {idx < inc.lineage!.length - 1 && (
                            <span style={{ color: 'var(--text-dim)', fontSize: '10px' }}>➔</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                )}

                {/* Command / Diff Preview */}
                {inc.payload_preview && (
                  <div className="audit-cmd-preview" style={{ marginTop: '10px' }}>
                    <pre className="code-box-sm">{inc.payload_preview}</pre>
                  </div>
                )}

                {/* Blast Radius Pill Row */}
                <div className="incident-blast-radius">
                  {inc.agent && (
                    <span className="blast-chip">
                      <strong>Agent:</strong> {inc.agent}
                      {(() => {
                        const proc = agentProcessByName.get(inc.agent.toLowerCase());
                        return proc ? (
                          <span style={{ marginLeft: '4px', fontFamily: 'var(--font-mono)', color: 'var(--accent)', fontWeight: 600 }}>
                            (PID {proc.pid})
                          </span>
                        ) : null;
                      })()}
                    </span>
                  )}
                  {inc.model && (
                    <span className="blast-chip">
                      <strong>Model:</strong> {inc.model}
                    </span>
                  )}
                  {inc.tool && (
                    <span className="blast-chip">
                      <strong>Tool:</strong> {inc.tool}
                    </span>
                  )}
                  {inc.target_resource && (
                    <span className="blast-chip" style={{ color: 'var(--accent)' }}>
                      <strong>Resource:</strong> {inc.target_resource}
                    </span>
                  )}
                  <span className="blast-chip">
                    <strong>Session:</strong> #{inc.session_id.slice(0, 8)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 10. Sub-Tab 6: Verified Agent Processes & Emergency Kill-Switch */}
      {activeSubTab === 'processes' && (
        <div className="audit-list">
          {/* Posture / Explanation Card */}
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
                <Power size={16} className="text-danger" />
                <span>Operating System Process Monitor (PID Tracking & Emergency Kill-Switch)</span>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: '12px', color: 'var(--text-muted)', maxWidth: '750px', lineHeight: 1.5 }}>
                Chakshu continuously tracks the local OS process table to correlate AI agent telemetry directly with running process IDs (PIDs).
                To protect your machine, emergency signals (<strong>Pause</strong>, <strong>Resume</strong>, <strong>Terminate</strong>, <strong>Kill</strong>) are strictly restricted to verified AI agent binaries. Non-agent system applications and daemons are shielded from accidental impact.
              </p>
            </div>

            <button
              onClick={() => loadSecurityMetadata(true)}
              disabled={isLoadingSecurity}
              className="btn-export-audit"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              title="Rescan local OS process table"
            >
              <RefreshCw size={13} className={isLoadingSecurity ? 'animate-spin' : ''} />
              <span>{isLoadingSecurity ? 'Rescanning...' : justRescanned ? 'Rescanned!' : 'Rescan Processes'}</span>
            </button>
          </div>

          {/* Action notification banner */}
          {killMessage && (
            <div
              style={{
                marginTop: '12px',
                padding: '10px 14px',
                borderRadius: '8px',
                background: killMessage.ok ? 'var(--success-subtle)' : 'var(--danger-subtle)',
                border: `1px solid ${killMessage.ok ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                color: killMessage.ok ? 'var(--success)' : 'var(--danger)',
                fontSize: '12px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {killMessage.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                <span>{killMessage.text}</span>
              </div>
              <button
                onClick={() => setKillMessage(null)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
              >
                ×
              </button>
            </div>
          )}

          {/* Processes list */}
          {filteredAgentProcesses.length === 0 ? (
            <div className="audit-clean-card" style={{ marginTop: '16px' }}>
              <ShieldCheck size={36} className="text-success" />
              <div className="clean-title">No Matching Agent Processes</div>
              <div className="clean-desc">
                {agentProcesses.length === 0
                  ? 'No active AI agent processes (Claude, Codex, Antigravity, Gemini) were detected running on this host.'
                  : 'No running agent processes matched your search query.'}
              </div>
            </div>
          ) : (
            <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {filteredAgentProcesses.map((proc) => (
                <div
                  key={proc.pid}
                  className="audit-item-card"
                  style={{
                    borderLeft: '4px solid var(--accent)',
                    padding: '16px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span className="badge badge-agent" style={{ fontSize: '12px', padding: '3px 8px', fontWeight: 700 }}>
                        {proc.name}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '13px',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '5px',
                          background: 'var(--accent-subtle)',
                          color: 'var(--accent)',
                          border: '1px solid rgba(56, 189, 248, 0.3)',
                        }}
                      >
                        PID {proc.pid}
                      </span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          background: 'var(--success-subtle)',
                          color: 'var(--success)',
                        }}
                      >
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981' }} />
                        <span>RUNNING (ACTIVE)</span>
                      </span>
                      <span
                        style={{
                          fontSize: '11px',
                          color: 'var(--text-muted)',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          background: 'var(--bg-secondary)',
                          border: '1px solid var(--border)',
                        }}
                        title="Binary verified as safe to signal without impacting system daemons"
                      >
                        ✓ Verified Agent Binary
                      </span>
                      {proc.rss_mb !== undefined && proc.rss_mb > 0 && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background: proc.memory_status === 'leak_warning' ? 'var(--danger-subtle)' : proc.memory_status === 'elevated' ? 'var(--warn-subtle)' : 'var(--bg-secondary)',
                            color: proc.memory_status === 'leak_warning' ? 'var(--danger)' : proc.memory_status === 'elevated' ? 'var(--warn)' : 'var(--text)',
                            border: '1px solid var(--border)',
                          }}
                          title={`Virtual Memory: ${proc.vsz_mb || 0} MB • System %MEM: ${proc.memory_percent || 0}%`}
                        >
                          RAM: {proc.rss_mb} MB {proc.memory_status === 'leak_warning' ? '🚨 Leak Warning' : proc.memory_status === 'elevated' ? '⚠️ Elevated' : ''}
                        </span>
                      )}
                    </div>

                    {/* Killswitch action controls */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        onClick={() => handleProcessAction(proc.pid, 'PAUSE')}
                        className="btn-jump-session"
                        style={{ color: 'var(--warn)', borderColor: 'rgba(245, 158, 11, 0.4)' }}
                        title="Send SIGSTOP to freeze execution and inspect memory without terminating"
                      >
                        <Pause size={12} />
                        <span>Pause (SIGSTOP)</span>
                      </button>
                      <button
                        onClick={() => handleProcessAction(proc.pid, 'RESUME')}
                        className="btn-jump-session"
                        style={{ color: 'var(--success)', borderColor: 'rgba(16, 185, 129, 0.4)' }}
                        title="Send SIGCONT to resume execution"
                      >
                        <Play size={12} />
                        <span>Resume (SIGCONT)</span>
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Are you sure you want to terminate ${proc.name} (PID ${proc.pid})?`)) {
                            handleProcessAction(proc.pid, 'TERMINATE');
                          }
                        }}
                        className="btn-jump-session"
                        style={{ color: 'var(--danger)', borderColor: 'rgba(239, 68, 68, 0.4)' }}
                        title="Send SIGTERM for graceful shutdown"
                      >
                        <Power size={12} />
                        <span>Terminate (SIGTERM)</span>
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`FORCE KILL: Immediately send SIGKILL to PID ${proc.pid}?`)) {
                            handleProcessAction(proc.pid, 'KILL');
                          }
                        }}
                        className="btn-jump-session"
                        style={{ background: 'var(--danger-subtle)', color: 'var(--danger)', borderColor: 'rgba(239, 68, 68, 0.6)', fontWeight: 700 }}
                        title="Emergency hard kill (SIGKILL)"
                      >
                        <XOctagon size={12} />
                        <span>Kill (SIGKILL)</span>
                      </button>
                    </div>
                  </div>

                  {/* Command Line & Binary Execution Box */}
                  <div>
                    <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-dim)', marginBottom: '4px' }}>
                      Process Command & Arguments
                    </div>
                    <pre
                      className="code-box-sm"
                      style={{
                        margin: 0,
                        padding: '8px 12px',
                        background: 'var(--bg-secondary)',
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-main)',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-all',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                      }}
                    >
                      {proc.command}
                    </pre>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 11. Sub-Tab 7: Passive Agent Network Monitor */}
      {activeSubTab === 'network' && <NetworkMonitorPanel />}

      {/* MCP Server Security Details Modal */}
      {selectedMcp && (
        <div className="modal-backdrop" onClick={() => setSelectedMcp(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '800px', maxHeight: '88vh' }}>
            {/* Modal Header */}
            <div className="modal-header">
              <div className="modal-title-group">
                <Server size={18} className="text-accent" />
                <span className="modal-tool-name" style={{ fontSize: '18px' }}>{selectedMcp.server_name}</span>
                <span
                  className={`incident-threat-badge ${
                    selectedMcp.trust_status === 'verified'
                      ? 'threat-badge-medium'
                      : selectedMcp.trust_status === 'flagged'
                      ? 'threat-badge-high'
                      : 'threat-badge-critical'
                  }`}
                  style={{ fontSize: '11px' }}
                >
                  {selectedMcp.trust_status.toUpperCase()}
                </span>
                {selectedMcp.env_secrets_count > 0 ? (
                  <span className="badge badge-risk">
                    <AlertTriangle size={11} /> {selectedMcp.env_secrets_count} Exposed Secrets
                  </span>
                ) : (
                  <span className="badge badge-ok">
                    <ShieldCheck size={11} /> Zero Secrets Exposed
                  </span>
                )}
              </div>
              <button className="btn-close-modal" onClick={() => setSelectedMcp(null)} title="Close (Esc)">
                <X size={18} />
              </button>
            </div>

            {/* Risk / Status Overview Banner */}
            <div
              className="modal-risk-banner"
              style={{
                background:
                  selectedMcp.trust_status === 'untrusted'
                    ? 'rgba(239, 68, 68, 0.12)'
                    : selectedMcp.trust_status === 'flagged'
                    ? 'rgba(245, 158, 11, 0.12)'
                    : 'rgba(16, 185, 129, 0.12)',
                border: `1px solid ${
                  selectedMcp.trust_status === 'untrusted'
                    ? 'rgba(239, 68, 68, 0.4)'
                    : selectedMcp.trust_status === 'flagged'
                    ? 'rgba(245, 158, 11, 0.4)'
                    : 'rgba(16, 185, 129, 0.4)'
                }`,
                borderRadius: '8px',
                padding: '12px 14px',
                marginBottom: '16px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 700,
                  fontSize: '13px',
                  color:
                    selectedMcp.trust_status === 'untrusted'
                      ? 'var(--danger)'
                      : selectedMcp.trust_status === 'flagged'
                      ? '#f59e0b'
                      : '#10b981',
                }}
              >
                {selectedMcp.trust_status === 'untrusted' ? (
                  <>
                    <Flame size={16} />
                    <span>CRITICAL: High-Risk MCP Server Detected</span>
                  </>
                ) : selectedMcp.trust_status === 'flagged' ? (
                  <>
                    <AlertTriangle size={16} />
                    <span>WARNING: Security & Supply-Chain Flags</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={16} />
                    <span>VERIFIED: Clean Configuration</span>
                  </>
                )}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text)', marginTop: '4px', lineHeight: 1.5 }}>
                {selectedMcp.trust_status === 'untrusted'
                  ? 'This MCP server execution configuration contains critical security anomalies such as untrusted shell execution or direct piping of remote scripts.'
                  : selectedMcp.trust_status === 'flagged'
                  ? 'This MCP server configuration triggers audit warnings. It may be running unpinned dependencies or exposing credentials in plaintext.'
                  : 'This MCP server passes all security checks. Commands use pinned binaries and environment variables contain no plaintext secret keys.'}
              </div>
            </div>

            {/* Triggered Flags & Security Findings */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px', letterSpacing: '0.04em' }}>
                Triggered Flags & Security Findings ({selectedMcp.flags?.length || 0})
              </div>
              {selectedMcp.flags && selectedMcp.flags.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {selectedMcp.flags.map((flag, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        padding: '10px 12px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        lineHeight: 1.5,
                      }}
                    >
                      {selectedMcp.trust_status === 'verified' ? (
                        <CheckCircle2 size={15} style={{ color: '#10b981', marginTop: '2px', flexShrink: 0 }} />
                      ) : (
                        <AlertTriangle
                          size={15}
                          style={{
                            color: selectedMcp.trust_status === 'untrusted' ? 'var(--danger)' : '#f59e0b',
                            marginTop: '2px',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <span style={{ color: 'var(--text)' }}>{flag}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  No security flags recorded for this server.
                </div>
              )}
            </div>

            {/* Remediation & Recommended Actions */}
            {selectedMcp.recommendations && selectedMcp.recommendations.length > 0 && (
              <div style={{ marginBottom: '18px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px', letterSpacing: '0.04em' }}>
                  Remediation & Recommended Actions
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {selectedMcp.recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '8px',
                        fontSize: '12px',
                        color: 'var(--text)',
                        padding: '4px 0',
                        lineHeight: 1.4,
                      }}
                    >
                      <CheckCircle2 size={14} className="text-accent" style={{ marginTop: '2px', flexShrink: 0 }} />
                      <span>{rec}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Command & Arguments Breakdown */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                  Command & Execution Arguments
                </span>
                <button
                  onClick={() => copyText(selectedMcp.command, 'command')}
                  className="btn-jump-session"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', padding: '2px 8px' }}
                >
                  {copiedField === 'command' ? <Check size={11} className="text-ok" /> : <Copy size={11} />}
                  <span>{copiedField === 'command' ? 'Copied' : 'Copy Command'}</span>
                </button>
              </div>
              <div className="code-box" style={{ padding: '10px 12px', fontSize: '12px', background: 'var(--bg-secondary)', borderRadius: '6px', border: '1px solid var(--border)' }}>
                <code>{selectedMcp.command}</code>
              </div>
              {selectedMcp.args && selectedMcp.args.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', alignSelf: 'center' }}>Args:</span>
                  {selectedMcp.args.map((arg, idx) => (
                    <span
                      key={idx}
                      style={{
                        fontSize: '11px',
                        padding: '2px 8px',
                        background: 'var(--bg-hover)',
                        border: '1px solid var(--border)',
                        borderRadius: '4px',
                        fontFamily: 'monospace',
                        color: 'var(--text)',
                      }}
                    >
                      {arg}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Environment Variables & Secrets Breakdown */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px', letterSpacing: '0.04em' }}>
                Configured Environment Variables ({Object.keys(selectedMcp.env_vars || {}).length})
              </div>
              {selectedMcp.env_vars && Object.keys(selectedMcp.env_vars).length > 0 ? (
                <div style={{ border: '1px solid var(--border)', borderRadius: '6px', overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)' }}>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontSize: '11px', color: 'var(--text-muted)' }}>Variable Key</th>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontSize: '11px', color: 'var(--text-muted)' }}>Security Classification</th>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontSize: '11px', color: 'var(--text-muted)' }}>Configured Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(selectedMcp.env_vars).map(([k, v]) => {
                        const isSecret = /(?:api[-_]?key|token|secret|password|passwd|auth|access[-_]?key|private)/i.test(k);
                        return (
                          <tr key={k} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                            <td style={{ padding: '8px 12px', fontWeight: 600, fontFamily: 'monospace' }}>
                              {k}
                            </td>
                            <td style={{ padding: '8px 12px' }}>
                              {isSecret ? (
                                <span className="badge badge-risk" style={{ fontSize: '10px' }}>
                                  <KeyRound size={10} /> Exposed Secret
                                </span>
                              ) : (
                                <span className="badge badge-ok" style={{ fontSize: '10px' }}>
                                  Clean
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: 'var(--text-muted)', fontSize: '11.5px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                <span>{v}</span>
                                <button
                                  onClick={() => copyText(v, `env-${k}`)}
                                  className="btn-jump-session"
                                  style={{ padding: '2px 6px', fontSize: '10px' }}
                                  title="Copy value"
                                >
                                  {copiedField === `env-${k}` ? <Check size={10} className="text-ok" /> : <Copy size={10} />}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '6px 0' }}>
                  No custom environment variables defined in configuration.
                </div>
              )}
            </div>

            {/* Config Source & Metadata */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '14px', marginTop: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Configuration Source</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <code style={{ fontSize: '11px', color: 'var(--text)', wordBreak: 'break-all' }}>{selectedMcp.config_path}</code>
                    <button
                      onClick={() => copyText(selectedMcp.config_path, 'config_path')}
                      className="btn-jump-session"
                      style={{ padding: '2px 6px', fontSize: '10px', flexShrink: 0 }}
                      title="Copy config path"
                    >
                      {copiedField === 'config_path' ? <Check size={10} className="text-ok" /> : <Copy size={10} />}
                    </button>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Discovery Timestamp</div>
                  <div style={{ fontSize: '12px', color: 'var(--text)' }}>{formatDateTime(selectedMcp.discovered_at)}</div>
                </div>
                <div>
                  <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Last Audited</div>
                  <div style={{ fontSize: '12px', color: 'var(--text)' }}>{formatDateTime(selectedMcp.last_seen_at)}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Skill Manifest Security Details Modal */}
      {selectedSkill && (
        <div className="modal-backdrop" onClick={() => setSelectedSkill(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '750px', maxHeight: '85vh' }}>
            {/* Modal Header */}
            <div className="modal-header">
              <div className="modal-title-group">
                <Package size={18} className="text-accent" />
                <span className="modal-tool-name" style={{ fontSize: '18px' }}>{selectedSkill.skill_name}</span>
                <span
                  className={`incident-threat-badge ${
                    selectedSkill.trust_status === 'verified'
                      ? 'threat-badge-medium'
                      : 'threat-badge-critical'
                  }`}
                  style={{ fontSize: '11px' }}
                >
                  {selectedSkill.trust_status.toUpperCase()}
                </span>
                {selectedSkill.findings_count > 0 ? (
                  <span className="badge badge-risk">
                    <AlertTriangle size={11} /> {selectedSkill.findings_count} Security Findings
                  </span>
                ) : (
                  <span className="badge badge-ok">
                    <ShieldCheck size={11} /> Zero Flags Detected
                  </span>
                )}
              </div>
              <button className="btn-close-modal" onClick={() => setSelectedSkill(null)} title="Close (Esc)">
                <X size={18} />
              </button>
            </div>

            {/* Risk Banner */}
            <div
              className="modal-risk-banner"
              style={{
                background:
                  selectedSkill.trust_status === 'verified'
                    ? 'rgba(16, 185, 129, 0.12)'
                    : 'rgba(239, 68, 68, 0.12)',
                border: `1px solid ${
                  selectedSkill.trust_status === 'verified'
                    ? 'rgba(16, 185, 129, 0.4)'
                    : 'rgba(239, 68, 68, 0.4)'
                }`,
                borderRadius: '8px',
                padding: '12px 14px',
                marginBottom: '16px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 700,
                  fontSize: '13px',
                  color: selectedSkill.trust_status === 'verified' ? '#10b981' : 'var(--danger)',
                }}
              >
                {selectedSkill.trust_status === 'verified' ? (
                  <>
                    <ShieldCheck size={16} />
                    <span>VERIFIED: Clean Agent Instruction Package</span>
                  </>
                ) : (
                  <>
                    <Flame size={16} />
                    <span>FLAGGED: Prompt Injection or Privilege Risk Found</span>
                  </>
                )}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text)', marginTop: '4px', lineHeight: 1.5 }}>
                {selectedSkill.trust_status === 'verified'
                  ? 'This skill manifest has been cryptographically fingerprinted and scanned for prompt injection directives. No suspicious patterns were detected.'
                  : 'Static inspection detected directives that could attempt to override system constraints, exfiltrate data, or execute elevated shell permissions.'}
              </div>
            </div>

            {/* Findings List */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px', letterSpacing: '0.04em' }}>
                Static Analysis Security Findings ({selectedSkill.findings?.length || selectedSkill.findings_count || 0})
              </div>
              {selectedSkill.findings && selectedSkill.findings.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {selectedSkill.findings.map((finding, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        padding: '10px 12px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        lineHeight: 1.5,
                      }}
                    >
                      <AlertTriangle size={15} style={{ color: 'var(--danger)', marginTop: '2px', flexShrink: 0 }} />
                      <span style={{ color: 'var(--text)' }}>{finding}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 12px',
                    background: 'var(--bg-secondary)',
                    borderRadius: '6px',
                    fontSize: '12px',
                    color: '#10b981',
                  }}
                >
                  <CheckCircle2 size={15} />
                  <span>No security findings detected in this skill manifest.</span>
                </div>
              )}
            </div>

            {/* SHA-256 Fingerprint */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                  SHA-256 Cryptographic Hash Fingerprint
                </span>
                <button
                  onClick={() => copyText(selectedSkill.sha256_hash, 'sha256')}
                  className="btn-jump-session"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', padding: '2px 8px' }}
                >
                  {copiedField === 'sha256' ? <Check size={11} className="text-ok" /> : <Copy size={11} />}
                  <span>{copiedField === 'sha256' ? 'Copied' : 'Copy Hash'}</span>
                </button>
              </div>
              <div className="code-box" style={{ padding: '10px 12px', fontSize: '12px', background: 'var(--bg-secondary)', borderRadius: '6px', border: '1px solid var(--border)' }}>
                <code>{selectedSkill.sha256_hash}</code>
              </div>
            </div>

            {/* Manifest Location & Timestamps */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '14px', marginTop: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Manifest File Path</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <code style={{ fontSize: '11px', color: 'var(--text)', wordBreak: 'break-all' }}>{selectedSkill.manifest_path}</code>
                    <button
                      onClick={() => copyText(selectedSkill.manifest_path, 'manifest_path')}
                      className="btn-jump-session"
                      style={{ padding: '2px 6px', fontSize: '10px', flexShrink: 0 }}
                      title="Copy manifest path"
                    >
                      {copiedField === 'manifest_path' ? <Check size={10} className="text-ok" /> : <Copy size={10} />}
                    </button>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Discovered Timestamp</div>
                  <div style={{ fontSize: '12px', color: 'var(--text)' }}>{formatDateTime(selectedSkill.discovered_at)}</div>
                </div>
                <div>
                  <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Last Verified</div>
                  <div style={{ fontSize: '12px', color: 'var(--text)' }}>{formatDateTime(selectedSkill.last_seen_at)}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
