import React, { useEffect, useRef } from 'react';
import type { AspectFormat, LibraryAsset, StoryboardBlock, StylePreset } from '../types/project';
import { compileBlockProcedural } from '../engine/motionCompiler';
import { renderMotionFrame } from '../engine/motionRenderer';

interface MotionPreviewCanvasProps {
  blocks: StoryboardBlock[];
  stylePreset: StylePreset;
  assets: LibraryAsset[];
  format: AspectFormat;
  currentTimeS: number;
  playing: boolean;
  onTimeUpdate?: (t: number) => void;
  mediaUrl?: string;
  muted?: boolean;
  subtitlesEnabled?: boolean;
  subtitlePosition?: 'bottom' | 'center';
  className?: string;
}

export const MotionPreviewCanvas: React.FC<MotionPreviewCanvasProps> = ({
  blocks,
  stylePreset,
  assets,
  format,
  currentTimeS,
  playing,
  onTimeUpdate,
  mediaUrl,
  muted = true,
  subtitlesEnabled = false,
  subtitlePosition = 'bottom',
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timeRef = useRef(currentTimeS);
  timeRef.current = currentTimeS;

  const totalDurationS =
    blocks.length > 0 ? Math.max(1, blocks[blocks.length - 1].endS) : 5;

  const dims =
    format === '9:16'
      ? { w: 540, h: 960 }
      : format === '1:1'
        ? { w: 720, h: 720 }
        : { w: 960, h: 540 };

  // Sync underlying HTMLVideoElement if provided
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !mediaUrl) return;
    v.muted = muted;
    if (Math.abs(v.currentTime - currentTimeS) > 0.35) {
      v.currentTime = currentTimeS;
    }
    if (playing && v.paused) {
      void v.play().catch(() => {});
    } else if (!playing && !v.paused) {
      v.pause();
    }
  }, [playing, currentTimeS, mediaUrl, muted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let lastPerf = performance.now();

    const drawAt = (t: number) => {
      const clampedT = Math.max(0, Math.min(totalDurationS, t));
      const activeBlock =
        blocks.find((b) => clampedT >= b.startS && clampedT <= b.endS) || blocks[0];
      if (!activeBlock) return;
      const dur = Math.max(0.1, activeBlock.endS - activeBlock.startS);
      const progress = (clampedT - activeBlock.startS) / dur;
      const scene =
        activeBlock.compiledScene ?? compileBlockProcedural(activeBlock, stylePreset);

      renderMotionFrame({
        ctx,
        width: canvas.width,
        height: canvas.height,
        block: activeBlock,
        scene,
        progress,
        globalTimeS: clampedT,
        assets,
        videoElement: videoRef.current,
        subtitlesEnabled,
        subtitlePosition,
      });
    };

    drawAt(timeRef.current);

    if (!playing) return;

    const loop = (now: number) => {
      const dt = (now - lastPerf) / 1000;
      lastPerf = now;
      let nextT = timeRef.current + dt;
      if (nextT >= totalDurationS) nextT = 0;
      timeRef.current = nextT;
      onTimeUpdate?.(nextT);
      drawAt(nextT);
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [
    blocks,
    stylePreset,
    assets,
    playing,
    totalDurationS,
    subtitlesEnabled,
    subtitlePosition,
    onTimeUpdate,
  ]);

  // Redraw immediately when scrubbed while paused
  useEffect(() => {
    if (playing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || blocks.length === 0) return;

    const clampedT = Math.max(0, Math.min(totalDurationS, currentTimeS));
    const activeBlock =
      blocks.find((b) => clampedT >= b.startS && clampedT <= b.endS) || blocks[0];
    const dur = Math.max(0.1, activeBlock.endS - activeBlock.startS);
    const scene =
      activeBlock.compiledScene ?? compileBlockProcedural(activeBlock, stylePreset);

    renderMotionFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      block: activeBlock,
      scene,
      progress: (clampedT - activeBlock.startS) / dur,
      globalTimeS: clampedT,
      assets,
      videoElement: videoRef.current,
      subtitlesEnabled,
      subtitlePosition,
    });
  }, [
    currentTimeS,
    playing,
    blocks,
    stylePreset,
    assets,
    totalDurationS,
    subtitlesEnabled,
    subtitlePosition,
  ]);

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: format === '9:16' ? '9 / 16' : format === '1:1' ? '1 / 1' : '16 / 9',
        maxHeight: format === '9:16' ? '520px' : undefined,
        marginInline: 'auto',
        borderRadius: 12,
        overflow: 'hidden',
        background: '#050507',
      }}
    >
      {mediaUrl && (
        <video
          ref={videoRef}
          src={mediaUrl}
          playsInline
          muted={muted}
          style={{ display: 'none' }}
        />
      )}
      <canvas
        ref={canvasRef}
        width={dims.w}
        height={dims.h}
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
    </div>
  );
};
