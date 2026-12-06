import React, { useState } from 'react';
import {
  AlertTriangle,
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
  const [errorNote, setErrorNote] = useState('');

  const totalDurS =
    project.blocks.length > 0 ? project.blocks[project.blocks.length - 1].endS : 5;

  const activeBlock =
    project.blocks.find((b) => currentTimeS >= b.startS && currentTimeS <= b.endS) ||
    project.blocks[0];

  const applyGeneratedResult = (
    b: StoryboardBlock,
    res: Awaited<ReturnType<typeof generateBlockViaPipeline>>,
  ): StoryboardBlock => {
    if (!res) {
      throw new Error('Pipeline server unavailable. Run with `npm run dev` to generate Scene DSL.');
    }
    return {
      ...b,
      status: 'ready',
      wordTimestamps: res.words,
      generatedDrawBody: res.drawBody,
      generatedHtml: res.html,
      critiqueScore: res.critique.average,
      componentsUsed: res.componentsUsed,
      generatorKind: res.generator,
      cacheKey: res.cacheKey,
      fallbackUsed: res.fallbackUsed,
      fallbackReason: res.fallbackReason,
      flowPrompt: res.flowPrompt,
      dsl: res.dsl,
      qualityGate: res.qualityGate,
    };
  };

  const recompileAll = async () => {
    setBusy(true);
    setErrorNote('');
    setStatusNote('Generating validated Scene DSL for all blocks...');
    try {
      const next: StoryboardBlock[] = [];
      for (const b of project.blocks) {
        const res = await generateBlockViaPipeline(b, stylePreset, false, {
          language: project.language,
          format: project.format,
        });
        next.push(applyGeneratedResult(b, res));
      }
      onUpdateBlocks(next);
      const fb = next.find((b) => b.fallbackUsed)?.fallbackReason;
      setStatusNote(
        fb
          ? `Compiled ${next.length} blocks (FALLBACK USED: ${fb})`
          : `Compiled ${next.length} blocks via Gemini Scene DSL`,
      );
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Compile failed');
    } finally {
      setBusy(false);
    }
  };

  const generateActiveWithVisualCritique = async () => {
    if (!activeBlock) return;
    setBusy(true);
    setErrorNote('');
    setStatusNote(`Running Playwright keyframe critique on Block ${activeBlock.order + 1}...`);
    try {
      const res = await generateBlockViaPipeline(activeBlock, stylePreset, true, {
        language: project.language,
        format: project.format,
      });
      const updated = applyGeneratedResult(activeBlock, res);
      onUpdateBlocks(project.blocks.map((b) => (b.id === activeBlock.id ? updated : b)));
      setStatusNote(
        `Block ${activeBlock.order + 1}: ${res?.critique.average}/100 (${res?.generator}, ${res?.attempts} try)${res?.fallbackUsed ? ` · FALLBACK: ${res.fallbackReason}` : ''}`,
      );
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Visual critique failed');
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
    setErrorNote('');
    setRevText('');
    setStatusNote(`Rewriting Block ${activeBlock.order + 1} @ ${atS}s & saving style preference...`);
    try {
      const res = await reviseBlockViaPipeline(
        updatedBlock,
        stylePreset,
        { atS, text: note },
        { language: project.language, format: project.format },
      );
      const finalBlock = applyGeneratedResult(updatedBlock, res);
      onUpdateBlocks(project.blocks.map((b) => (b.id === activeBlock.id ? finalBlock : b)));
      setStatusNote(
        `Block ${activeBlock.order + 1} updated (${res?.critique.average}/100) · Style memory learned!`,
      );
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Revision failed');
    } finally {
      setBusy(false);
    }
  };

  const dslObj = activeBlock?.dsl as
    | {
        visualLanguage?: string;
        transition?: string;
        overlapMs?: number;
        layers?: Array<{ id: string; component: string; startMs: number; endMs: number }>;
      }
    | undefined;

  return (
    <div className="edit-grid">
      {/* Left: Video Canvas + Transport */}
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

        <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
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
            <RefreshCw size={14} /> {busy ? 'Working...' : 'Recompile all DSL'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !activeBlock}
            onClick={() => void generateActiveWithVisualCritique()}
          >
            <Sparkles size={14} /> Visual Critique Block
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
              padding: '6px 10px',
              background: 'var(--s1)',
              borderRadius: 8,
              border: '1px solid var(--line)',
            }}
          >
            {statusNote}
          </div>
        )}
        {errorNote && (
          <div
            style={{
              fontSize: 12.5,
              color: 'var(--err)',
              padding: '6px 10px',
              background: 'rgba(239,68,68,0.12)',
              borderRadius: 8,
              border: '1px solid rgba(239,68,68,0.4)',
            }}
          >
            {errorNote}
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

      {/* Right: Frame-accurate Revisions + Scene DSL Inspector */}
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
            Leave feedback on this frame and rewrite only this block&apos;s Scene DSL while
            recording your preference in `style-memory.json`.
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder='e.g. "Bigger title, slower" or "Give him a mustache"'
              value={revText}
              onChange={(e) => setRevText(e.target.value)}
            />
            <button type="submit" className="btn p" disabled={busy || !activeBlock}>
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
            <h3 style={{ fontSize: 15 }}>Validated Scene DSL</h3>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--accent)' }}>
              {activeBlock?.critiqueScore
                ? `${activeBlock.critiqueScore}/100 · ${activeBlock.generatorKind}`
                : 'Not generated'}
            </span>
          </div>

          {activeBlock?.fallbackUsed && (
            <div
              style={{
                fontSize: 12,
                padding: '6px 8px',
                borderRadius: 6,
                background: 'rgba(249,115,22,0.12)',
                color: '#FDBA74',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertTriangle size={13} />
              <span>Fallback used: {activeBlock.fallbackReason}</span>
            </div>
          )}

          {dslObj?.layers ? (
            <div style={{ display: 'grid', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
              <div className="mono" style={{ fontSize: 11.5, color: 'var(--mute)' }}>
                Style {dslObj.visualLanguage} · {dslObj.transition} ({dslObj.overlapMs}ms overlap) · key{' '}
                {activeBlock?.cacheKey?.slice(0, 8)}
              </div>
              {dslObj.layers.map((layer) => (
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
                  <b style={{ color: 'var(--fg)' }}>{layer.component}</b>
                  <span className="mono" style={{ color: 'var(--fg3)' }}>
                    {layer.startMs}–{layer.endMs}ms
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 13, color: 'var(--mute)' }}>
              Click &ldquo;Recompile all DSL&rdquo; to build validated Scene DSL layers for this block.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
