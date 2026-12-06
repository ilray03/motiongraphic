import React, { useState } from 'react';
import { ArrowRight, Music, Pause, Play, Plus, Trash2, Volume2 } from 'lucide-react';
import type {
  FinishingSettings,
  LibraryAsset,
  MusicPreset,
  Project,
  SfxKind,
  StylePreset,
} from '../../types/project';
import { MotionPreviewCanvas } from '../MotionPreviewCanvas';
import { triggerProceduralSfx } from '../../engine/audioEngine';

interface FinishingStepProps {
  project: Project;
  stylePreset: StylePreset;
  assets: LibraryAsset[];
  onUpdateFinishing: (finishing: FinishingSettings) => void;
  onNext: () => void;
}

const SFX_PALETTE: Array<{ kind: SfxKind; label: string }> = [
  { kind: 'whoosh', label: 'Whoosh' },
  { kind: 'pop', label: 'Pop' },
  { kind: 'click', label: 'Click' },
  { kind: 'impact', label: 'Impact' },
  { kind: 'ding', label: 'Ding' },
  { kind: 'laser', label: 'Laser' },
  { kind: 'glitch', label: 'Glitch' },
  { kind: 'riser', label: 'Riser' },
];

export const FinishingStep: React.FC<FinishingStepProps> = ({
  project,
  stylePreset,
  assets,
  onUpdateFinishing,
  onNext,
}) => {
  const [playing, setPlaying] = useState(false);
  const [currentTimeS, setCurrentTimeS] = useState(0);

  const { finishing } = project;
  const totalDurS =
    project.blocks.length > 0 ? project.blocks[project.blocks.length - 1].endS : 10;

  const addSfxAtPlayhead = (kind: SfxKind, label: string) => {
    triggerProceduralSfx(kind, finishing.sfxGain);
    onUpdateFinishing({
      ...finishing,
      sfxEvents: [
        ...finishing.sfxEvents,
        {
          id: `sfx-${Date.now()}`,
          kind,
          label,
          atS: Number(currentTimeS.toFixed(2)),
          volume: 0.8,
        },
      ].sort((a, b) => a.atS - b.atS),
    });
  };

  return (
    <div className="mixer-layout">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
            subtitlesEnabled={finishing.subtitlesEnabled}
            subtitlePosition={finishing.subtitlePosition}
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
        </div>

        {/* 4-track Mixer */}
        <div className="panel" style={{ display: 'grid', gap: 10 }}>
          <h3 style={{ fontSize: 15 }}>Audio &amp; Subtitle Tracks</h3>

          <div className="track-row">
            <span style={{ fontSize: 13 }}>
              <i className="track-dot" style={{ background: 'var(--vo)' }} /> Voice
            </span>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={finishing.voiceGain}
              onChange={(e) =>
                onUpdateFinishing({ ...finishing, voiceGain: Number(e.target.value) })
              }
            />
            <span className="mono" style={{ fontSize: 12, textAlign: 'right' }}>
              {Math.round(finishing.voiceGain * 100)}%
            </span>
          </div>

          <div className="track-row">
            <span style={{ fontSize: 13 }}>
              <i className="track-dot" style={{ background: 'var(--sfx)' }} /> SFX
            </span>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={finishing.sfxGain}
              onChange={(e) =>
                onUpdateFinishing({ ...finishing, sfxGain: Number(e.target.value) })
              }
            />
            <span className="mono" style={{ fontSize: 12, textAlign: 'right' }}>
              {Math.round(finishing.sfxGain * 100)}%
            </span>
          </div>

          <div className="track-row">
            <span style={{ fontSize: 13 }}>
              <i className="track-dot" style={{ background: 'var(--mus)' }} /> Music
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={finishing.musicGain}
              onChange={(e) =>
                onUpdateFinishing({ ...finishing, musicGain: Number(e.target.value) })
              }
            />
            <span className="mono" style={{ fontSize: 12, textAlign: 'right' }}>
              {Math.round(finishing.musicGain * 100)}%
            </span>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="panel" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Volume2 size={15} style={{ color: 'var(--sfx)' }} /> Procedural SFX Library (CC0)
            </h3>
            <span className="mono" style={{ fontSize: 12, color: 'var(--mute)' }}>
              Drop @ {currentTimeS.toFixed(1)}s
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {SFX_PALETTE.map((item) => (
              <button
                key={item.kind}
                type="button"
                className="btn sm"
                onClick={() => addSfxAtPlayhead(item.kind, item.label)}
              >
                <Plus size={12} /> {item.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
            {finishing.sfxEvents.map((ev) => (
              <div
                key={ev.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: 'var(--s1)',
                  fontSize: 12.5,
                }}
              >
                <button
                  type="button"
                  className="btn sm ghost"
                  onClick={() => {
                    setCurrentTimeS(ev.atS);
                    triggerProceduralSfx(ev.kind, finishing.sfxGain);
                  }}
                >
                  {ev.label} <span className="mono">@{ev.atS}s</span>
                </button>
                <button
                  type="button"
                  className="btn sm ghost"
                  onClick={() =>
                    onUpdateFinishing({
                      ...finishing,
                      sfxEvents: finishing.sfxEvents.filter((x) => x.id !== ev.id),
                    })
                  }
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="panel" style={{ display: 'grid', gap: 12 }}>
          <h3 style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Music size={15} style={{ color: 'var(--mus)' }} /> Synth Music &amp; Subtitles
          </h3>

          <div className="field">
            <label>Procedural backing track</label>
            <select
              className="select"
              value={finishing.musicPreset}
              onChange={(e) =>
                onUpdateFinishing({
                  ...finishing,
                  musicPreset: e.target.value as MusicPreset,
                })
              }
            >
              <option value="tech-minimal">Tech Minimal Pulse</option>
              <option value="lofi-pulse">Lo-Fi Warm Chord</option>
              <option value="cinematic-pad">Cinematic Pad</option>
              <option value="none">None</option>
            </select>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={finishing.subtitlesEnabled}
              onChange={(e) =>
                onUpdateFinishing({ ...finishing, subtitlesEnabled: e.target.checked })
              }
            />
            Word-highlighted kinetic subtitles
          </label>

          <button type="button" className="btn p" onClick={onNext}>
            Next: Export <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
};
