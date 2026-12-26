'use client';

import React, { useEffect } from 'react';
import { X, Keyboard } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: 'Global',
    items: [
      { keys: ['⌘', 'K'], desc: 'Open global search & command palette' },
      { keys: ['['], desc: 'Collapse or expand navigation sidebar' },
      { keys: ['?'], desc: 'Show keyboard shortcuts' },
      { keys: ['Esc'], desc: 'Close active modal or dialog' },
    ],
  },
  {
    title: 'Quick Navigation (Press G, then key)',
    items: [
      { keys: ['G', 'O'], desc: 'Go to Overview Dashboard' },
      { keys: ['G', 'S'], desc: 'Go to Sessions Explorer' },
      { keys: ['G', 'T'], desc: 'Go to Traces & Tool Calls' },
      { keys: ['G', 'A'], desc: 'Go to Security & Approvals' },
      { keys: ['G', 'M'], desc: 'Go to Memory Analytics' },
      { keys: ['G', 'E'], desc: 'Go to Skill Evaluation' },
      { keys: ['G', 'I'], desc: 'Go to Session Imports' },
      { keys: ['G', 'C'], desc: 'Go to Agent Sources' },
    ],
  },
  {
    title: 'Session Investigation',
    items: [
      { keys: ['J'], desc: 'Select next timeline event' },
      { keys: ['K'], desc: 'Select previous timeline event' },
      { keys: ['Enter'], desc: 'Expand or inspect selected event' },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="shortcuts-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shortcuts-modal-header">
          <div className="shortcuts-modal-title">
            <Keyboard size={16} className="text-accent" aria-hidden="true" />
            <span>Keyboard Shortcuts</span>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
          >
            <X size={15} />
          </button>
        </div>

        <div className="shortcuts-modal-body">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="shortcuts-group">
              <div className="shortcuts-group-title">{group.title}</div>
              <div className="shortcuts-list">
                {group.items.map((item) => (
                  <div key={item.desc} className="shortcuts-row">
                    <span className="shortcuts-desc">{item.desc}</span>
                    <span className="shortcuts-keys">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={k + idx}>
                          {idx > 0 && <span className="shortcuts-then">then</span>}
                          <kbd className="shortcuts-kbd">{k}</kbd>
                        </React.Fragment>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
