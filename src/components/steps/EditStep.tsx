import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MessageSquarePlus,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type { LibraryAsset, Project, StoryboardBlock, StylePreset } from '../../types/project';
import { MotionPreviewCanvas } from '../MotionPreviewCanvas';
import { compileBlockProcedural } from '../../engine/motionCompiler';
import { generateBlockViaPipeline, reviseBlockViaPipeline } from '../../engine/pipelineClient';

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
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  const totalDurS =
    project.blocks.length > 0 ? project.blocks[project.blocks.length - 1].endS : 5;

  const activeBlock =
    project.blocks.find((b) => currentTimeS >= b.startS && currentTimeS <= b.endS) ||
    project.blocks[0];

  const applyGeneratedResult = (
    b: StoryboardBlock,
    res: Awaited<ReturnType<typeof generateBlockViaPipeline>>,
  ): StoryboardBlock => {
    const compiledScene = compileBlockProcedural(b, stylePreset);
    if (!res) {
      return { ...b, status: 'ready', compiledScene };
    }
    return {
      ...b,
      status: 'ready',
      compiledScene,
      wordTimestamps: res.words,
      generatedDrawBody: res.drawBody,
      generatedHtml: res.html,
      critiqueScore: res.critique.average,
      componentsUsed: res.componentsUsed,
      generatorKind: res.generator,
    };
  };

  const recompileAll = async () => {
    setBusy(true);
    setStatusNote('Generating & critiquing all blocks...');
    try {
      const next = await Promise.all(
        project.blocks.map(async (b) => {
          const res = await generateBlockViaPipeline(b, stylePreset, false);
          return applyGeneratedResult(b, res);
        }),
      );
      onUpdateBlocks(next);
      const aiCount = next.filter((b) => b.generatedDrawBody).length;
      setStatusNote(
        aiCount > 0
          ? `Compiled ${aiCount}/${next.length} blocks via AI Motion Pipeline`
          : 'Compiled all blocks locally',
      );
    } finally {
      setBusy(false);
    }
  };

  const generateActiveWithVisualCritique = async () => {
    if (!activeBlock) return;
    setBusy(true);
    setStatusNote(`Running AI scene + critique on Block ${activeBlock.order + 1}...`);
    try {
      const res = await generateBlockViaPipeline(activeBlock, stylePreset, true);
      const next = project.blocks.map((b) =>
        b.id === activeBlock.id ? applyGeneratedResult(b, res) : b,
      );
      onUpdateBlocks(next);
      setStatusNote(
        res
          ? `Block ${activeBlock.order + 1}: ${res.critique.average}/100 (${res.generator}, ${res.attempts} try)`
          : 'Compiled block locally',
      );
    } finally {
      setBusy(false);
    }
  };

  const applyRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBlock || !revText.trim()) return;
    const note = revText.trim();
    const atS = Number(Math.max(0, currentTimeS - activeBlock.startS).toFixed(2));
    const revisionObj = {
      id: `rev-${Date.now()}`,
      atS,
      text: note,
      applied: true,
      createdAt: new Date().toISOString(),
    };
    const updatedBlock: StoryboardBlock = {
      ...activeBlock,
      revisions: [...activeBlock.revisions, revisionObj],
    };

    setBusy(true);
    setRevText('');
    setStatusNote(`Rewriting Block ${activeBlock.order + 1} @ ${atS}s & saving style preference...`);
    try {
      const res = await reviseBlockViaPipeline(updatedBlock, stylePreset, {
        atS,
        text: note,
      });
      const finalBlock = applyGeneratedResult(updatedBlock, res);
      const next = project.blocks.map((b) => (b.id === activeBlock.id ? finalBlock : b));
      onUpdateBlocks(next);
      setStatusNote(
        res
          ? `Block ${activeBlock.order + 1} updated (${res.critique.average}/100) · Style memory learned!`
          : 'Revision applied locally',
      );
    } finally {
      setBusy(false);
    }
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
          <button type="button" className="btn" disabled={busy} onClick={() => void recompileAll()}>
            <RefreshCw size={14} /> {busy ? 'Working...' : 'Recompile all'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !activeBlock}
            onClick={() => void generateActiveWithVisualCritique()}
          >
            <Sparkles size={14} /> AI Critique Block
          </button>
          <button type="button" className="btn p" onClick={onNext}>
            Next: Finishing <ArrowRight size={15} />
          </button>
        </div>

        {statusNote && (
          <div
            className="mono"
            style={{
              fontSize: 12,
              color: 'var(--accent)',
              padding: '4px 10px',
              background: 'var(--s1)',
              borderRadius: 8,
              border: '1px solid var(--line)',
            }}
          >
            {statusNote}
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {project.blocks.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`btn sm ${b.id === activeBlock?.id ? 'p' : ''}`}
              onClick={() => setCurrentTimeS(b.startS + 0.05)}
            >
              <CheckCircle2 size={13} /> Block {b.order + 1}
              {typeof b.critiqueScore === 'number' && (
                <span className="mono" style={{ opacity: 0.85, fontSize: 11 }}>
                  · {b.critiqueScore}
                </span>
              )}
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
            <button type="submit" className="btn p" disabled={busy}>
              {busy ? 'Redoing...' : 'Redo this block'}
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
            <h3 style={{ fontSize: 15 }}>
              {activeBlock?.generatedDrawBody ? 'AI Motion Runtime + SceneGraph' : 'Compiled SceneGraph'}
            </h3>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--accent)' }}>
              {activeBlock?.critiqueScore
                ? `${activeBlock.critiqueScore}/100 · ${activeBlock.generatorKind || 'pipeline'}`
                : `${compiled?.cameraMove} · ${compiled?.transitionEffect}`}
            </span>
          </div>
          {activeBlock?.componentsUsed && activeBlock.componentsUsed.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {activeBlock.componentsUsed.map((cid) => (
                <span
                  key={cid}
                  className="mono"
                  style={{
                    fontSize: 11,
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: 'rgba(243,178,27,0.12)',
                    color: 'var(--accent)',
                    border: '1px solid rgba(243,178,27,0.3)',
                  }}
                >
                  {cid}
                </span>
              ))}
            </div>
          )}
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
