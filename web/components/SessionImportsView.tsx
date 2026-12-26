'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Upload,
  FolderOpen,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  ArrowRight,
  Trash2,
  History,
  Copy,
  Sparkles,
} from 'lucide-react';
import { importTranscriptFile, importTranscriptPath } from '../lib/api';
import { ImportResult, SessionSummary } from '../lib/types';
import { SUPPORTED_HARNESSES } from '../lib/agents';
import { formatRelativeTime } from '../lib/format';
import { useToast } from './ui/Toast';

interface SessionImportsViewProps {
  existingSessions: SessionSummary[];
  onImported: (result: ImportResult) => void;
  onOpenSession: (sessionId: string) => void;
}

interface InvalidLine {
  line: number;
  error: string;
  snippet: string;
}

interface FileAnalysis {
  fileName: string;
  fileSizeBytes: number;
  totalLines: number;
  validEvents: number;
  invalidLines: InvalidLine[];
  detectedFormat: string;
  detectedSessionIds: string[];
  duplicateSessionIds: string[];
  sampleEvents: { index: number; type: string; preview: string }[];
  truncatedPreview: boolean;
}

interface ImportHistoryEntry {
  id: string;
  timestamp: string;
  source: string;
  agent: string;
  callsImported: number;
  filesProcessed: number;
  sessionIds: string[];
  status: 'success' | 'error';
  error?: string;
}

const HISTORY_KEY = 'chakshu-import-history-v1';

const HARNESS_OPTIONS = [
  { value: '', label: 'Auto-detect (Recommended)' },
  ...SUPPORTED_HARNESSES,
  { value: 'generic', label: 'Generic JSON / JSONL' },
];

function detectFormatFromRecords(records: Record<string, unknown>[], fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.includes('claude')) return 'claude-code';
  if (lower.includes('codex')) return 'codex';
  if (lower.includes('gemini')) return 'gemini';
  if (lower.includes('cursor')) return 'cursor';

  for (const r of records.slice(0, 15)) {
    if (typeof r.type === 'string' && (r.type === 'assistant' || r.type === 'user') && 'uuid' in r) {
      return 'claude-code';
    }
    if (r.type === 'response_item' || r.type === 'event_msg' || r.type === 'session_meta') {
      return 'codex';
    }
    if ('parts' in r || 'candidates' in r || r.role === 'model') {
      return 'gemini';
    }
    if (typeof r.agent === 'string' && r.agent) {
      return r.agent;
    }
  }
  return 'generic';
}

function extractSessionId(rec: Record<string, unknown>): string | null {
  const candidates = [rec.sessionId, rec.session_id, rec.conversation_id, rec.conversationId, rec.thread_id];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
  }
  if (rec.payload && typeof rec.payload === 'object' && rec.payload !== null) {
    const p = rec.payload as Record<string, unknown>;
    if (typeof p.id === 'string' && p.id) return p.id;
    if (typeof p.session_id === 'string' && p.session_id) return p.session_id;
  }
  return null;
}

export const SessionImportsView: React.FC<SessionImportsViewProps> = ({
  existingSessions,
  onImported,
  onOpenSession,
}) => {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'upload' | 'path'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<FileAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [localPath, setLocalPath] = useState('');
  const [agent, setAgent] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [history, setHistory] = useState<ImportHistoryEntry[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const existingIdSet = useMemo(() => new Set(existingSessions.map((s) => s.session_id)), [existingSessions]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw));
    } catch {
      // ignore
    }
  }, []);

  const appendHistory = (entry: ImportHistoryEntry) => {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 20);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // ignore
    }
    showToast('Import history cleared', 'info');
  };

  const analyzeFile = async (file: File) => {
    setSelectedFile(file);
    setError(null);
    setResult(null);
    setAnalyzing(true);
    try {
      // Read up to first 4MB for instant validation & preview to stay responsive on very large files
      const MAX_PREVIEW_BYTES = 4 * 1024 * 1024;
      const truncatedPreview = file.size > MAX_PREVIEW_BYTES;
      const slice = truncatedPreview ? file.slice(0, MAX_PREVIEW_BYTES) : file;
      const text = await slice.text();

      const invalidLines: InvalidLine[] = [];
      const records: Record<string, unknown>[] = [];
      const sessionSet = new Set<string>();
      const sampleEvents: { index: number; type: string; preview: string }[] = [];

      const trimmed = text.trim();
      let totalLines = 0;

      if (trimmed.startsWith('[') && !truncatedPreview) {
        totalLines = 1;
        try {
          const arr = JSON.parse(trimmed);
          if (Array.isArray(arr)) {
            arr.forEach((item, idx) => {
              if (item && typeof item === 'object') {
                const rec = item as Record<string, unknown>;
                records.push(rec);
                const sid = extractSessionId(rec);
                if (sid) sessionSet.add(sid);
                if (sampleEvents.length < 6) {
                  sampleEvents.push({
                    index: idx + 1,
                    type: String(rec.type || rec.role || rec.tool || 'event'),
                    preview: JSON.stringify(rec).slice(0, 140),
                  });
                }
              }
            });
          }
        } catch (err) {
          invalidLines.push({
            line: 1,
            error: err instanceof Error ? err.message : 'Invalid JSON array',
            snippet: trimmed.slice(0, 80),
          });
        }
      } else {
        const lines = text.split(/\r?\n/);
        // If truncated, drop the final partial line
        const limit = truncatedPreview ? Math.max(0, lines.length - 1) : lines.length;
        for (let i = 0; i < limit; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          totalLines++;
          try {
            const parsed = JSON.parse(line);
            if (parsed && typeof parsed === 'object') {
              const rec = parsed as Record<string, unknown>;
              records.push(rec);
              const sid = extractSessionId(rec);
              if (sid) sessionSet.add(sid);
              if (sampleEvents.length < 6) {
                sampleEvents.push({
                  index: i + 1,
                  type: String(rec.type || rec.role || rec.tool || rec.kind || 'event'),
                  preview: line.slice(0, 140),
                });
              }
            }
          } catch (err) {
            if (invalidLines.length < 25) {
              invalidLines.push({
                line: i + 1,
                error: err instanceof Error ? err.message : 'JSON parse error',
                snippet: line.slice(0, 90),
              });
            }
          }
        }
      }

      const detectedFormat = detectFormatFromRecords(records, file.name);
      const detectedSessionIds = Array.from(sessionSet);
      const duplicateSessionIds = detectedSessionIds.filter((id) => existingIdSet.has(id));

      setAnalysis({
        fileName: file.name,
        fileSizeBytes: file.size,
        totalLines,
        validEvents: records.length,
        invalidLines,
        detectedFormat,
        detectedSessionIds,
        duplicateSessionIds,
        sampleEvents,
        truncatedPreview,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect file');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      setMode('upload');
      analyzeFile(f);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setBusy(true);
    setProgress(20);

    const progressTimer = setInterval(() => {
      setProgress((p) => (p < 85 ? p + 12 : p));
    }, 180);

    try {
      let res: ImportResult;
      if (mode === 'upload') {
        if (!selectedFile) throw new Error('Please choose a JSONL or JSON transcript file.');
        res = await importTranscriptFile(selectedFile, agent);
      } else {
        if (!localPath.trim()) throw new Error('Please enter a local file or directory path.');
        res = await importTranscriptPath(localPath.trim(), agent);
      }
      setProgress(100);
      setResult(res);

      if (res.calls_imported === 0 && res.files_processed === 0) {
        const msg = 'No recognizable transcript events were found in the provided input.';
        setError(msg);
        appendHistory({
          id: `${Date.now()}`,
          timestamp: new Date().toISOString(),
          source: mode === 'upload' ? selectedFile?.name || 'upload' : localPath.trim(),
          agent: agent || analysis?.detectedFormat || 'auto',
          callsImported: 0,
          filesProcessed: 0,
          sessionIds: [],
          status: 'error',
          error: msg,
        });
      } else {
        showToast(`Imported ${res.calls_imported} events successfully`, 'success');
        appendHistory({
          id: `${Date.now()}`,
          timestamp: new Date().toISOString(),
          source: mode === 'upload' ? selectedFile?.name || 'upload' : localPath.trim(),
          agent: res.detected_agents?.join(', ') || agent || analysis?.detectedFormat || 'auto',
          callsImported: res.calls_imported,
          filesProcessed: res.files_processed,
          sessionIds: res.session_ids || [],
          status: 'success',
        });
        onImported(res);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import failed';
      setError(msg);
      appendHistory({
        id: `${Date.now()}`,
        timestamp: new Date().toISOString(),
        source: mode === 'upload' ? selectedFile?.name || 'upload' : localPath.trim(),
        agent: agent || 'auto',
        callsImported: 0,
        filesProcessed: 0,
        sessionIds: [],
        status: 'error',
        error: msg,
      });
    } finally {
      clearInterval(progressTimer);
      setBusy(false);
    }
  };

  return (
    <div className="imp-page">
      <div className="ov-header">
        <div>
          <h1 className="ov-title">Session Imports</h1>
          <p className="ov-subtitle">
            Upload or point to local JSONL / JSON transcripts. Chakshu auto-detects the harness format, validates every line, and flags errors before importing.
          </p>
        </div>
      </div>

      <div className="imp-grid">
        {/* Left: Upload & Validation Studio */}
        <section className="ds-card">
          <div className="ds-card-header">
            <h2 className="ds-card-title">Import Transcript</h2>
            <div className="segmented-control" role="group" aria-label="Import mode">
              <button
                type="button"
                className={`seg-btn ${mode === 'upload' ? 'active' : ''}`}
                onClick={() => {
                  setMode('upload');
                  setError(null);
                }}
              >
                <Upload size={12} /> Upload File
              </button>
              <button
                type="button"
                className={`seg-btn ${mode === 'path' ? 'active' : ''}`}
                onClick={() => {
                  setMode('path');
                  setError(null);
                }}
              >
                <FolderOpen size={12} /> Local Path
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="imp-form">
            {mode === 'upload' ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`imp-dropzone ${dragOver ? 'drag-over' : ''}`}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".jsonl,.json,.log,.txt"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) analyzeFile(f);
                  }}
                />
                {selectedFile ? (
                  <div className="imp-drop-inner">
                    <FileText size={26} className="text-accent" />
                    <div className="imp-file-name">{selectedFile.name}</div>
                    <div className="text-xs text-muted">
                      {(selectedFile.size / 1024).toFixed(1)} KB · Click or drop another file to replace
                    </div>
                  </div>
                ) : (
                  <div className="imp-drop-inner">
                    <Upload size={26} className="text-muted" />
                    <div className="imp-file-name">Drop a JSONL or JSON transcript here</div>
                    <div className="text-xs text-muted">
                      Supports Claude Code, Codex, Gemini CLI, Cursor, and generic JSONL transcripts
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="imp-field">
                <label htmlFor="local-import-path" className="imp-label">
                  Local File or Directory Path
                </label>
                <input
                  id="local-import-path"
                  type="text"
                  value={localPath}
                  onChange={(e) => setLocalPath(e.target.value)}
                  placeholder="/path/to/session.jsonl or /path/to/sessions/"
                  className="imp-input"
                />
                <span className="text-xs text-muted">
                  Chakshu reads directly from local disk without uploading data externally.
                </span>
              </div>
            )}

            <div className="imp-field">
              <label htmlFor="harness-select" className="imp-label">
                Agent / Harness Format
              </label>
              <select
                id="harness-select"
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
                className="imp-input"
              >
                {HARNESS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Client-side Validation & Preview */}
            {analyzing && (
              <div className="imp-banner info">
                <Loader2 size={14} className="spin-icon" />
                <span>Validating JSONL structure and detecting harness format…</span>
              </div>
            )}

            {analysis && !analyzing && (
              <div className="imp-preview-box">
                <div className="imp-preview-head">
                  <span className="imp-preview-title">
                    <Sparkles size={13} className="text-accent" />
                    Pre-Import Validation Summary
                  </span>
                  <span className="status-pill status-pill-info">
                    Format: {analysis.detectedFormat}
                  </span>
                </div>

                <div className="imp-stat-row">
                  <div className="imp-stat">
                    <span className="imp-stat-val">{analysis.validEvents.toLocaleString()}</span>
                    <span className="imp-stat-lbl">Valid events</span>
                  </div>
                  <div className="imp-stat">
                    <span className="imp-stat-val">{analysis.detectedSessionIds.length || 1}</span>
                    <span className="imp-stat-lbl">Session(s)</span>
                  </div>
                  <div className="imp-stat">
                    <span className={`imp-stat-val ${analysis.invalidLines.length > 0 ? 'text-danger' : 'text-success'}`}>
                      {analysis.invalidLines.length}
                    </span>
                    <span className="imp-stat-lbl">Invalid lines</span>
                  </div>
                </div>

                {analysis.truncatedPreview && (
                  <div className="imp-banner info">
                    <AlertTriangle size={13} />
                    <span>Large file detected — preview scanned the first 4 MB. Full file will be imported by the Go backend.</span>
                  </div>
                )}

                {analysis.duplicateSessionIds.length > 0 && (
                  <div className="imp-banner warn">
                    <AlertTriangle size={13} />
                    <span>
                      Duplicate session ID detected ({analysis.duplicateSessionIds[0].slice(0, 12)}…). Existing events will be merged/deduplicated.
                    </span>
                  </div>
                )}

                {analysis.invalidLines.length > 0 && (
                  <div className="imp-invalid-box">
                    <div className="imp-invalid-title">
                      <XCircle size={13} className="text-danger" />
                      <span>Malformed JSONL lines found (not silently discarded):</span>
                    </div>
                    <div className="imp-invalid-list">
                      {analysis.invalidLines.slice(0, 8).map((inv) => (
                        <div key={inv.line} className="imp-invalid-row">
                          <span className="mono-id">Line {inv.line}:</span>
                          <span className="text-danger">{inv.error}</span>
                          <code className="imp-invalid-snippet">{inv.snippet}</code>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {analysis.sampleEvents.length > 0 && (
                  <div className="imp-sample-box">
                    <div className="text-xs text-muted" style={{ marginBottom: 6 }}>
                      Sample detected events:
                    </div>
                    {analysis.sampleEvents.slice(0, 4).map((ev) => (
                      <div key={ev.index} className="imp-sample-row">
                        <span className="mono-id">L{ev.index}</span>
                        <span className="imp-sample-type">{ev.type}</span>
                        <span className="imp-sample-preview">{ev.preview}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {busy && (
              <div className="imp-progress-wrap" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <div className="imp-progress-bar" style={{ width: `${progress}%` }} />
              </div>
            )}

            {error && (
              <div className="imp-banner danger" role="alert">
                <XCircle size={14} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {result && result.calls_imported > 0 && (
              <div className="imp-banner success">
                <CheckCircle2 size={14} className="shrink-0" />
                <div style={{ flex: 1 }}>
                  Imported <b>{result.calls_imported}</b> events from {result.files_processed} file(s)
                  {result.detected_agents?.length ? ` (${result.detected_agents.join(', ')})` : ''}.
                </div>
                {result.session_ids?.[0] && (
                  <button
                    type="button"
                    className="btn-primary-sm"
                    onClick={() => onOpenSession(result.session_ids![0])}
                  >
                    <span>Open Session</span>
                    <ArrowRight size={12} />
                  </button>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="submit"
                className="btn-primary-sm"
                disabled={busy || (mode === 'upload' ? !selectedFile : !localPath.trim())}
              >
                {busy ? <Loader2 size={14} className="spin-icon" /> : <Upload size={14} />}
                <span>{busy ? 'Importing…' : 'Import Session'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right: Import History */}
        <section className="ds-card">
          <div className="ds-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <History size={15} className="text-accent" />
              <h2 className="ds-card-title">Import History</h2>
            </div>
            {history.length > 0 && (
              <button type="button" className="btn-ghost-sm" onClick={clearHistory}>
                <Trash2 size={12} /> Clear
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="ov-empty-inline">
              No imports recorded in this browser yet. Completed imports will appear here for quick access.
            </div>
          ) : (
            <div className="imp-history-list">
              {history.map((h) => (
                <div key={h.id} className="imp-history-item">
                  <div className="imp-history-top">
                    <span className="imp-history-source" title={h.source}>
                      {h.status === 'success' ? (
                        <CheckCircle2 size={13} className="text-success shrink-0" />
                      ) : (
                        <XCircle size={13} className="text-danger shrink-0" />
                      )}
                      <span>{h.source}</span>
                    </span>
                    <span className="text-xs text-muted">{formatRelativeTime(h.timestamp)}</span>
                  </div>
                  <div className="imp-history-meta">
                    <span>{h.agent}</span>
                    <span>·</span>
                    <span>{h.callsImported} events</span>
                    {h.sessionIds[0] && (
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        style={{ marginLeft: 'auto' }}
                        onClick={() => onOpenSession(h.sessionIds[0])}
                      >
                        Inspect <ArrowRight size={11} />
                      </button>
                    )}
                  </div>
                  {h.error && <div className="text-xs text-danger">{h.error}</div>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
