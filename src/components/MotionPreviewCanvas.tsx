import React, { useEffect, useRef } from 'react';
import type { AspectFormat, LibraryAsset, StoryboardBlock, StylePreset } from '../types/project';
import { compileBlockProcedural } from '../engine/motionCompiler';
import { renderMotionFrame } from '../engine/motionRenderer';

type MotionDrawFn = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tMs: number,
  motionLib: Record<string, unknown>,
) => void;

const compiledDrawCache = new Map<string, MotionDrawFn | null>();

function getCachedDrawFn(drawBody: string): MotionDrawFn | null {
  if (compiledDrawCache.has(drawBody)) {
    return compiledDrawCache.get(drawBody) ?? null;
  }
  try {
    const fn = new Function('ctx', 'w', 'h', 'tMs', 'MotionLib', drawBody) as MotionDrawFn;
    compiledDrawCache.set(drawBody, fn);
    return fn;
  } catch {
    compiledDrawCache.set(drawBody, null);
    return null;
  }
}

function renderBlockFrame(opts: {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  clampedT: number;
  blocks: StoryboardBlock[];
  stylePreset: StylePreset;
  assets: LibraryAsset[];
  videoElement: HTMLVideoElement | null;
  subtitlesEnabled: boolean;
  subtitlePosition: 'bottom' | 'center';
}) {
  const {
    ctx,
    canvas,
    clampedT,
    blocks,
    stylePreset,
    assets,
    videoElement,
    subtitlesEnabled,
    subtitlePosition,
  } = opts;
  const activeIdx = blocks.findIndex((b) => clampedT >= b.startS && clampedT <= b.endS);
  const idx = activeIdx >= 0 ? activeIdx : 0;
  const activeBlock = blocks[idx];
  if (!activeBlock) return;

  const dur = Math.max(0.1, activeBlock.endS - activeBlock.startS);
  const localS = Math.max(0, clampedT - activeBlock.startS);
  const progress = localS / dur;

  const motionLib = (window as unknown as { MotionLib?: Record<string, unknown> }).MotionLib;
  if (activeBlock.generatedDrawBody && motionLib) {
    const fn = getCachedDrawFn(activeBlock.generatedDrawBody);
    if (fn) {
      try {
        ctx.save();
        ctx.fillStyle = stylePreset.bg || '#050508';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Fit 1920x1080 coordinate space cleanly inside any format (16:9, 9:16, 1:1)
        const scale = Math.min(canvas.width / 1920, canvas.height / 1080);
        const drawW = 1920 * scale;
        const drawH = 1080 * scale;
        const offsetX = (canvas.width - drawW) / 2;
        const offsetY = (canvas.height - drawH) / 2;

        // Smooth cross-block animated handoff during the first 0.35s
        const transitionT = activeBlock.transition === 'animated' && idx > 0 ? Math.min(1, localS / 0.35) : 1;
        const handoffScale = 1 + (1 - transitionT) * 0.06;

        ctx.translate(offsetX + drawW / 2, offsetY + drawH / 2);
        ctx.scale(scale * handoffScale, scale * handoffScale);
        ctx.translate(-960, -540);
        ctx.globalAlpha = 0.35 + 0.65 * transitionT;

        fn(ctx, 1920, 1080, localS * 1000, motionLib);
        ctx.restore();
        return;
      } catch {
        ctx.restore();
      }
    }
  }

  const scene = activeBlock.compiledScene ?? compileBlockProcedural(activeBlock, stylePreset);
  renderMotionFrame({
    ctx,
    width: canvas.width,
    height: canvas.height,
    block: activeBlock,
    scene,
    progress,
    globalTimeS: clampedT,
    assets,
    videoElement,
    subtitlesEnabled,
    subtitlePosition,
  });
}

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
      renderBlockFrame({
        ctx,
        canvas,
        clampedT,
        blocks,
        stylePreset,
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
    renderBlockFrame({
      ctx,
      canvas,
      clampedT,
      blocks,
      stylePreset,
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
