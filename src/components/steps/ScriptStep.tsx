import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Maximize2, Play, Pause, Upload, X } from 'lucide-react';
import type { Project } from '../../types/project';

interface ScriptStepProps {
  project: Project;
  onChangeScript: (script: string) => void;
  onApplyScriptToSegments: () => void;
  onNext: () => void;
}

export const ScriptStep: React.FC<ScriptStepProps> = ({
  project,
  onChangeScript,
  onApplyScriptToSegments,
  onNext,
}) => {
  const [prompterOpen, setPrompterOpen] = useState(false);
  const [prompterScrolling, setPrompterScrolling] = useState(false);
  const [prompterSpeed, setPrompterSpeed] = useState(1.2);
  const prompterRef = useRef<HTMLDivElement | null>(null);

  const words = project.script.trim() ? project.script.trim().split(/\s+/).length : 0;
  const estSeconds = Math.max(3, Math.round((words / 145) * 60));

  useEffect(() => {
    if (!prompterOpen || !prompterScrolling) return;
    let raf = 0;
    const step = () => {
      if (prompterRef.current) {
        prompterRef.current.scrollTop += prompterSpeed;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [prompterOpen, prompterScrolling, prompterSpeed]);

  const handleImportTxt = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeScript(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="script-layout">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <p className="eyebrow">Step 1 · Script &amp; Teleprompter</p>
          <h2 style={{ fontSize: 22, marginTop: 4 }}>Write your script</h2>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label className="btn">
            <Upload size={14} /> Import .txt / .md
            <input type="file" accept=".txt,.md" hidden onChange={handleImportTxt} />
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPrompterOpen(true);
              setPrompterScrolling(false);
            }}
          >
            <Maximize2 size={14} /> Open teleprompter
          </button>
          <button
            type="button"
            className="btn p"
            onClick={() => {
              onApplyScriptToSegments();
              onNext();
            }}
          >
            Next: Voice &amp; video <ArrowRight size={15} />
          </button>
        </div>
      </div>

      <textarea
        className="textarea script-editor"
        value={project.script}
        onChange={(e) => onChangeScript(e.target.value)}
        placeholder="Write your script here. Separate blocks or sentences with blank lines or punctuation..."
      />

      <div
        className="panel"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', gap: 20, fontSize: 13.5, color: 'var(--fg3)' }}>
          <span>
            Words: <b className="mono" style={{ color: 'var(--fg)' }}>{words}</b>
          </span>
          <span>
            Est. duration: <b className="mono" style={{ color: 'var(--fg)' }}>{estSeconds}s</b>
          </span>
          <span>
            Paragraphs:{' '}
            <b className="mono" style={{ color: 'var(--fg)' }}>
              {project.script.split(/\n+/).filter((p) => p.trim()).length}
            </b>
          </span>
        </div>
        <button type="button" className="btn sm" onClick={onApplyScriptToSegments}>
          Sync script to Cut segments
        </button>
      </div>

      {prompterOpen && (
        <div className="teleprompter-overlay">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="btn p"
                onClick={() => setPrompterScrolling((s) => !s)}
              >
                {prompterScrolling ? <Pause size={15} /> : <Play size={15} />}
                {prompterScrolling ? 'Pause scroll' : 'Start scroll'}
              </button>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mute)' }}>
                Speed
                <input
                  type="range"
                  min={0.4}
                  max={3.5}
                  step={0.2}
                  value={prompterSpeed}
                  onChange={(e) => setPrompterSpeed(Number(e.target.value))}
                />
              </label>
            </div>
            <button type="button" className="btn" onClick={() => setPrompterOpen(false)}>
              <X size={15} /> Exit teleprompter
            </button>
          </div>
          <div ref={prompterRef} className="teleprompter-text">
            {project.script || 'No script yet.'}
          </div>
        </div>
      )}
    </div>
  );
};
