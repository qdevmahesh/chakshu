'use client';

import React, { useState, useRef } from 'react';
import { Upload, FolderOpen, X, CheckCircle2, AlertTriangle, FileText, Loader2 } from 'lucide-react';
import { importTranscriptFile, importTranscriptPath } from '../lib/api';
import { ImportResult } from '../lib/types';

interface ImportTranscriptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: ImportResult) => void;
}

const HARNESS_OPTIONS = [
  { value: '', label: 'Auto-detect (Recommended)' },
  { value: 'claude-code', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
  { value: 'gemini', label: 'Gemini / Antigravity' },
  { value: 'cursor', label: 'Cursor' },
  { value: 'generic', label: 'Generic JSON / JSONL' },
];

export const ImportTranscriptModal: React.FC<ImportTranscriptModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const [mode, setMode] = useState<'upload' | 'path'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPath, setLocalPath] = useState('');
  const [agent, setAgent] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setError(null);
    setResult(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      let res: ImportResult;
      if (mode === 'upload') {
        if (!selectedFile) {
          throw new Error('Please choose a transcript file to upload.');
        }
        res = await importTranscriptFile(selectedFile, agent);
      } else {
        if (!localPath.trim()) {
          throw new Error('Please enter a transcript file or directory path.');
        }
        res = await importTranscriptPath(localPath.trim(), agent);
      }
      setResult(res);
      if (res.calls_imported === 0 && res.files_processed === 0) {
        setError('No recognizable transcript events were found in the provided input.');
      } else {
        onImported(res);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      setSelectedFile(f);
      setMode('upload');
      setError(null);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={resetAndClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 540,
          background: 'var(--bg-card, #111622)',
          border: '1px solid var(--border, #263044)',
          borderRadius: 12,
          padding: 20,
          boxShadow: '0 24px 64px rgba(0,0,0,0.45)',
          color: 'var(--text-main, #e2e8f0)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Upload size={16} className="text-accent" />
              Import Harness Transcript
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted, #94a3b8)' }}>
              Import a transcript from any AI agent harness and inspect everything that happened in the session.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Switcher */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            onClick={() => { setMode('upload'); setError(null); }}
            className={`btn-secondary ${mode === 'upload' ? 'active' : ''}`}
            style={{
              flex: 1,
              justifyContent: 'center',
              borderColor: mode === 'upload' ? 'var(--accent, #38bdf8)' : undefined,
              background: mode === 'upload' ? 'rgba(56, 189, 248, 0.12)' : undefined,
            }}
          >
            <Upload size={13} /> Upload File
          </button>
          <button
            type="button"
            onClick={() => { setMode('path'); setError(null); }}
            className={`btn-secondary ${mode === 'path' ? 'active' : ''}`}
            style={{
              flex: 1,
              justifyContent: 'center',
              borderColor: mode === 'path' ? 'var(--accent, #38bdf8)' : undefined,
              background: mode === 'path' ? 'rgba(56, 189, 248, 0.12)' : undefined,
            }}
          >
            <FolderOpen size={13} /> Local File / Directory
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mode === 'upload' ? (
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: `1.5px dashed ${dragOver ? 'var(--accent, #38bdf8)' : 'var(--border, #334155)'}`,
                background: dragOver ? 'rgba(56, 189, 248, 0.08)' : 'rgba(255,255,255,0.02)',
                borderRadius: 10,
                padding: '24px 16px',
                textAlign: 'center',
                cursor: 'pointer',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".jsonl,.json,.log,.txt"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setSelectedFile(f);
                  setError(null);
                }}
              />
              {selectedFile ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <FileText size={24} className="text-accent" />
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{selectedFile.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {(selectedFile.size / 1024).toFixed(1)} KB — click to replace
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <Upload size={24} className="text-muted" />
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    Drop transcript file here or click to browse
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Supports .jsonl, .json, .log from Claude Code, Codex, Gemini, Cursor, or any generic JSONL/JSON harness
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                File or Directory Path
              </label>
              <input
                type="text"
                value={localPath}
                onChange={(e) => setLocalPath(e.target.value)}
                placeholder="/path/to/transcript.jsonl or /path/to/sessions/"
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--border, #334155)',
                  background: 'var(--bg-subtle, #0b0f19)',
                  color: 'inherit',
                  fontSize: 13,
                }}
              />
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Harness / Agent Format
            </label>
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--border, #334155)',
                background: 'var(--bg-subtle, #0b0f19)',
                color: 'inherit',
                fontSize: 13,
              }}
            >
              {HARNESS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: '#fca5a5',
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AlertTriangle size={14} />
              <span>{error}</span>
            </div>
          )}

          {result && result.calls_imported > 0 && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: 'rgba(34, 197, 94, 0.12)',
                border: '1px solid rgba(34, 197, 94, 0.35)',
                color: '#86efac',
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <CheckCircle2 size={14} />
              <span>
                Imported {result.calls_imported} events from {result.files_processed} file(s)
                {result.detected_agents?.length ? ` (${result.detected_agents.join(', ')})` : ''}.
              </span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn-secondary" onClick={resetAndClose} disabled={busy}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={busy || (mode === 'upload' ? !selectedFile : !localPath.trim())}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: 'none',
                background: 'var(--accent, #38bdf8)',
                color: '#0b0f19',
                fontWeight: 700,
                fontSize: 13,
                cursor: busy ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {busy ? <Loader2 size={14} className="spin-icon" /> : <Upload size={14} />}
              <span>{busy ? 'Importing...' : 'Import & Inspect Session'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
