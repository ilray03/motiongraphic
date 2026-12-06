import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { CutSegment, LibraryAsset, Project, StylePreset } from '../../types/project';
import { MotionPreviewCanvas } from '../MotionPreviewCanvas';

interface CutStepProps {
  project: Project;
  stylePreset: StylePreset;
  assets: LibraryAsset[];
  onUpdateSegments: (segments: CutSegment[]) => void;
  onRedoAutoCut: () => void;
  onBuildStoryboard: () => void;
}

export const CutStep: React.FC<CutStepProps> = ({
  project,
  stylePreset,
  assets,
  onUpdateSegments,
  onRedoAutoCut,
  onBuildStoryboard,
}) => {
  const [selectedId, setSelectedId] = useState<string>(project.segments[0]?.id || '');
  const [search, setSearch] = useState('');
  const [playing, setPlaying] = useState(false);
  const [currentTimeS, setCurrentTimeS] = useState(0);
  const [history, setHistory] = useState<CutSegment[][]>([]);

  const pushHistory = (next: CutSegment[]) => {
    setHistory((h) => [...h.slice(-15), project.segments]);
    onUpdateSegments(next);
  };

  const selectedSeg =
    project.segments.find((s) => s.id === selectedId) || project.segments[0];

  const filteredSegments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return project.segments;
    return project.segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [project.segments, search]);

  const recordedS = project.segments.reduce((a, s) => a + (s.endS - s.startS), 0);
  const keptSegments = project.segments.filter((s) => s.kept);
  const keptS = keptSegments.reduce((a, s) => a + (s.endS - s.startS), 0);
  const droppedCount = project.segments.length - keptSegments.length;

  const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

  const splitSelected = () => {
    if (!selectedSeg) return;
    const dur = selectedSeg.endS - selectedSeg.startS;
    if (dur < 0.8) return;
    const midS = Number(((selectedSeg.startS + selectedSeg.endS) / 2).toFixed(2));
    const words = selectedSeg.text.split(/\s+/);
    const half = Math.max(1, Math.floor(words.length / 2));

    const left: CutSegment = {
      ...selectedSeg,
      endS: midS,
      text: words.slice(0, half).join(' '),
      waveform: selectedSeg.waveform.slice(0, Math.ceil(selectedSeg.waveform.length / 2)),
    };
    const right: CutSegment = {
      ...selectedSeg,
      id: `${selectedSeg.id}-b-${Date.now()}`,
      startS: midS,
      text: words.slice(half).join(' ') || selectedSeg.text,
      waveform: selectedSeg.waveform.slice(Math.ceil(selectedSeg.waveform.length / 2)),
    };

    const next = project.segments
      .flatMap((s) => (s.id === selectedSeg.id ? [left, right] : [s]))
      .map((s, idx) => ({ ...s, index: idx }));
    pushHistory(next);
  };

  const toggleKept = (id: string) => {
    const next = project.segments.map((s) => (s.id === id ? { ...s, kept: !s.kept } : s));
    pushHistory(next);
  };

  const toggleOtherTake = () => {
    if (!selectedSeg) return;
    const next = project.segments.map((s) =>
      s.id === selectedSeg.id
        ? { ...s, isOtherTake: !s.isOtherTake, kept: Boolean(s.isOtherTake) }
        : s,
    );
    pushHistory(next);
  };

  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    onUpdateSegments(prev);
  };

  // Keyboard shortcuts matching hum (C=Cut, T=Other take, Backspace=Delete, Space=Play)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key.toLowerCase() === 'c') splitSelected();
      if (e.key.toLowerCase() === 't') toggleOtherTake();
      if (e.key === 'Backspace' && selectedSeg) toggleKept(selectedSeg.id);
      if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="cut-workspace">
      <div className="cut-main">
        {/* Left: Video/Motion Preview */}
        <div className="cut-stage">
          <div className="cut-stage-head">
            <span>
              <b style={{ color: 'var(--fg)' }}>{project.media.name}</b> · local browser proxy
            </span>
            <span className="mono">
              {fmt(currentTimeS)} / {fmt(recordedS)}
            </span>
          </div>
          <div className="cut-video-box">
            <MotionPreviewCanvas
              blocks={project.blocks}
              stylePreset={stylePreset}
              assets={assets}
              format={project.format}
              currentTimeS={currentTimeS}
              playing={playing}
              onTimeUpdate={setCurrentTimeS}
              mediaUrl={project.media.url}
              muted={false}
            />
          </div>
        </div>

        {/* Right: What's kept sidebar */}
        <aside className="cut-sidebar">
          <div className="cut-sidebar-head">
            <span>What&apos;s kept</span>
            <span className="mono" style={{ fontSize: 12, color: 'var(--mute)' }}>
              {keptSegments.length} pieces
            </span>
          </div>
          <div className="cut-search" style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{ position: 'absolute', left: 10, top: 11, color: 'var(--faint)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 30, fontSize: 13 }}
              placeholder="Search what you say"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="cut-list">
            {filteredSegments.map((seg, i) => (
              <button
                key={seg.id}
                type="button"
                className={`cut-item ${seg.id === selectedSeg?.id ? 'active' : ''} ${!seg.kept ? 'dropped' : ''}`}
                onClick={() => {
                  setSelectedId(seg.id);
                  setCurrentTimeS(seg.startS);
                }}
              >
                <span className="cut-item-num">{String(i + 1).padStart(2, '0')}</span>
                <span>{seg.text}</span>
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--mute)' }}>
                  {(seg.endS - seg.startS).toFixed(1)}s
                </span>
              </button>
            ))}
          </div>
          <div className="cut-stats">
            <div>
              Recorded <b>{fmt(recordedS)}</b>
            </div>
            <div>
              Kept <b style={{ color: 'var(--ok-soft)' }}>{fmt(keptS)}</b>
            </div>
            <div>
              Dropped <b>{droppedCount}</b>
            </div>
          </div>
        </aside>
      </div>

      {/* Action bar */}
      <div className="cut-toolbar">
        <button type="button" className="btn" onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button type="button" className="btn" onClick={splitSelected}>
          <Scissors size={14} /> Cut <span className="kbd">C</span>
        </button>
        <button type="button" className="btn" onClick={toggleOtherTake}>
          Other take <span className="kbd">T</span>
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => selectedSeg && toggleKept(selectedSeg.id)}
        >
          <Trash2 size={14} /> {selectedSeg?.kept ? 'Drop' : 'Restore'}{' '}
          <span className="kbd">⌫</span>
        </button>
        <button type="button" className="btn" onClick={undo} disabled={history.length === 0}>
          <Undo2 size={14} /> Undo
        </button>
        <button
          type="button"
          className="btn"
          onClick={onRedoAutoCut}
          style={{ marginLeft: 'auto' }}
        >
          <RotateCcw size={14} /> Redo auto cut
        </button>
        <button type="button" className="btn p" onClick={onBuildStoryboard}>
          <Sparkles size={14} /> Looks good: build the storyboard <ArrowRight size={15} />
        </button>
      </div>

      {/* Bottom Waveform Timeline */}
      <div className="cut-timeline">
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--mute)' }}>
          <span className="mono">V1 · {project.media.name}</span>
          <span>Click a piece to jump · Drag or cut to trim silences</span>
        </div>
        <div className="timeline-track">
          {project.segments.map((seg) => {
            const dur = Math.max(0.8, seg.endS - seg.startS);
            return (
              <button
                key={seg.id}
                type="button"
                className={`tl-block ${seg.id === selectedSeg?.id ? 'active' : ''} ${!seg.kept ? 'dropped' : ''}`}
                style={{ flex: `${dur} 0 ${Math.round(dur * 28)}px` }}
                onClick={() => {
                  setSelectedId(seg.id);
                  setCurrentTimeS(seg.startS);
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
                  {seg.text}
                </span>
                <div className="tl-wave" aria-hidden="true">
                  {seg.waveform.slice(0, 14).map((h, i) => (
                    <i key={i} style={{ height: `${Math.max(15, h)}%` }} />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
