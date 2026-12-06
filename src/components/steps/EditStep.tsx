import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MessageSquarePlus,
  Pause,
  Play,
  RefreshCw,
} from 'lucide-react';
import type { LibraryAsset, Project, StoryboardBlock, StylePreset } from '../../types/project';
import { MotionPreviewCanvas } from '../MotionPreviewCanvas';
import { compileBlockProcedural } from '../../engine/motionCompiler';

interface EditStepProps {
  project: Project;
  stylePreset: StylePreset;
  assets: LibraryAsset[];
  onUpdateBlocks: (blocks: StoryboardBlock[]) => void;
  onNext: () => void;
}

export const EditStep: React.FC<EditStepProps> = ({
  project,
  stylePreset,
  assets,
  onUpdateBlocks,
  onNext,
}) => {
  const [playing, setPlaying] = useState(true);
  const [currentTimeS, setCurrentTimeS] = useState(0);
  const [revText, setRevText] = useState('');

  const totalDurS =
    project.blocks.length > 0 ? project.blocks[project.blocks.length - 1].endS : 5;

  const activeBlock =
    project.blocks.find((b) => currentTimeS >= b.startS && currentTimeS <= b.endS) ||
    project.blocks[0];

  const recompileAll = () => {
    const next = project.blocks.map((b) => ({
      ...b,
      status: 'ready' as const,
      compiledScene: compileBlockProcedural(b, stylePreset),
    }));
    onUpdateBlocks(next);
  };

  const applyRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBlock || !revText.trim()) return;
    const atS = Number(Math.max(0, currentTimeS - activeBlock.startS).toFixed(2));
    const next = project.blocks.map((b) => {
      if (b.id !== activeBlock.id) return b;
      const updated: StoryboardBlock = {
        ...b,
        revisions: [
          ...b.revisions,
          {
            id: `rev-${Date.now()}`,
            atS,
            text: revText.trim(),
            applied: true,
            createdAt: new Date().toISOString(),
          },
        ],
      };
      updated.compiledScene = compileBlockProcedural(updated, stylePreset);
      return updated;
    });
    onUpdateBlocks(next);
    setRevText('');
  };

  const compiled =
    activeBlock?.compiledScene ??
    (activeBlock ? compileBlockProcedural(activeBlock, stylePreset) : null);

  return (
    <div className="edit-grid">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="panel" style={{ padding: 12 }}>
          <MotionPreviewCanvas
            blocks={project.blocks}
            stylePreset={stylePreset}
            assets={assets}
            format={project.format}
            currentTimeS={currentTimeS}
            playing={playing}
            onTimeUpdate={setCurrentTimeS}
            mediaUrl={project.media.url}
            subtitlesEnabled={project.finishing.subtitlesEnabled}
          />
        </div>

        <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="button" className="btn" onClick={() => setPlaying((p) => !p)}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <input
            type="range"
            min={0}
            max={totalDurS}
            step={0.05}
            value={currentTimeS}
            onChange={(e) => {
              setPlaying(false);
              setCurrentTimeS(Number(e.target.value));
            }}
            style={{ flex: 1 }}
          />
          <span className="mono" style={{ fontSize: 13 }}>
            {currentTimeS.toFixed(1)}s / {totalDurS.toFixed(1)}s
          </span>
          <button type="button" className="btn" onClick={recompileAll}>
            <RefreshCw size={14} /> Recompile all
          </button>
          <button type="button" className="btn p" onClick={onNext}>
            Next: Finishing <ArrowRight size={15} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {project.blocks.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`btn sm ${b.id === activeBlock?.id ? 'p' : ''}`}
              onClick={() => setCurrentTimeS(b.startS + 0.05)}
            >
              <CheckCircle2 size={13} /> Block {b.order + 1}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Frame-accurate Revisions + SceneGraph Inspector */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <form className="panel" onSubmit={applyRevision} style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
              <MessageSquarePlus size={15} style={{ color: 'var(--accent)' }} />
              Redo this block (frame feedback)
            </h3>
            {activeBlock && (
              <span className="mono" style={{ fontSize: 12, color: 'var(--mute)' }}>
                Block {activeBlock.order + 1} · @{' '}
                {Math.max(0, currentTimeS - activeBlock.startS).toFixed(1)}s
              </span>
            )}
          </div>
          <p style={{ fontSize: 13, color: 'var(--fg3)' }}>
            Leave a note on this exact frame (e.g. &ldquo;Give him a fake mustache&rdquo;,
            &ldquo;Bigger title, slower&rdquo;, &ldquo;Add globe&rdquo;) and redo the block
            with style memory saved.
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder='e.g. "Bigger title, slower"'
              value={revText}
              onChange={(e) => setRevText(e.target.value)}
            />
            <button type="submit" className="btn p">
              Redo this block
            </button>
          </div>
          {activeBlock && activeBlock.revisions.length > 0 && (
            <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
              {activeBlock.revisions.map((r) => (
                <div
                  key={r.id}
                  style={{
                    fontSize: 12.5,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'var(--s1)',
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>{r.text}</span>
                  <span className="mono" style={{ color: 'var(--ok-soft)' }}>
                    @{r.atS}s · applied
                  </span>
                </div>
              ))}
            </div>
          )}
        </form>

        <div className="panel" style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: 15 }}>Compiled SceneGraph</h3>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--accent)' }}>
              {compiled?.cameraMove} · {compiled?.transitionEffect}
            </span>
          </div>
          <div style={{ display: 'grid', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
            {compiled?.layers.map((layer) => (
              <div
                key={layer.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--s1)',
                  border: '1px solid var(--line)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12.5,
                }}
              >
                <span>
                  <b style={{ color: 'var(--fg)' }}>{layer.kind}</b>{' '}
                  <span style={{ color: 'var(--mute)' }}>· {layer.label}</span>
                </span>
                <span className="mono" style={{ color: 'var(--fg3)' }}>
                  {Math.round(layer.startFrac * 100)}%–{Math.round(layer.endFrac * 100)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
