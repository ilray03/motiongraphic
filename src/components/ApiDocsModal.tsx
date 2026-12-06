import React from 'react';
import { Copy, X } from 'lucide-react';
import type { Project } from '../types/project';
import { exportStoryboardJson } from '../engine/exportEngine';

interface ApiDocsModalProps {
  project: Project;
  onClose: () => void;
}

export const ApiDocsModal: React.FC<ApiDocsModalProps> = ({ project, onClose }) => {
  const sampleJson = JSON.stringify(exportStoryboardJson(project), null, 2);

  const copyJson = () => {
    void navigator.clipboard?.writeText(sampleJson);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <p className="eyebrow">Open Format</p>
            <h3 style={{ fontSize: 20, marginTop: 4 }}>hum.storyboard/1 Specification</h3>
          </div>
          <button type="button" className="btn sm ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p style={{ color: 'var(--fg3)', fontSize: 14 }}>
          hum-open implements the open <code>hum.storyboard/1</code> JSON format so AI agents,
          CLI scripts, or local LLMs can generate, import, and export motion design projects
          without proprietary lock-in.
        </p>

        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="btn sm"
            onClick={copyJson}
            style={{ position: 'absolute', right: 10, top: 10 }}
          >
            <Copy size={13} /> Copy
          </button>
          <pre
            className="mono"
            style={{
              margin: 0,
              padding: 14,
              borderRadius: 12,
              background: 'var(--base)',
              border: '1px solid var(--line)',
              fontSize: 12,
              lineHeight: 1.5,
              maxHeight: 340,
              overflow: 'auto',
            }}
          >
            {sampleJson}
          </pre>
        </div>
      </div>
    </div>
  );
};
