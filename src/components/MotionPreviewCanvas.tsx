import React, { useEffect, useRef } from 'react';
import type { AspectFormat, LibraryAsset, StoryboardBlock, StylePreset } from '../types/project';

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

function drawEmptyOrPendingPreview(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  message: string,
  submessage: string,
): void {
  ctx.save();
  ctx.fillStyle = '#060A18';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '700 22px Geist, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(message, w / 2, h / 2 - 14);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 14px Geist Mono, monospace';
  ctx.fillText(submessage, w / 2, h / 2 + 18);
  ctx.restore();
}

function renderBlockFrame(opts: {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  clampedT: number;
  blocks: StoryboardBlock[];
  stylePreset: StylePreset;
  format: AspectFormat;
}) {
  const { ctx, canvas, clampedT, blocks, stylePreset, format } = opts;
  if (blocks.length === 0) {
    drawEmptyOrPendingPreview(
      ctx,
      canvas.width,
      canvas.height,
      'Empty project — no default demo loaded',
      'Write a script and click Generate Scene DSL',
    );
    return;
  }

  const activeIdx = blocks.findIndex((b) => clampedT >= b.startS && clampedT <= b.endS);
  const idx = activeIdx >= 0 ? activeIdx : 0;
  const activeBlock = blocks[idx];
  if (!activeBlock) return;

  const localS = Math.max(0, clampedT - activeBlock.startS);
  const motionLib = (window as unknown as { MotionLib?: Record<string, unknown> }).MotionLib;

  if (!activeBlock.generatedDrawBody || !motionLib) {
    drawEmptyOrPendingPreview(
      ctx,
      canvas.width,
      canvas.height,
      `Block ${activeBlock.order + 1}: Scene DSL not generated yet`,
      'Click "Generate Storyboard & DSL" to render real pixels',
    );
    return;
  }

  const fn = getCachedDrawFn(activeBlock.generatedDrawBody);
  if (!fn) {
    drawEmptyOrPendingPreview(
      ctx,
      canvas.width,
      canvas.height,
      `Block ${activeBlock.order + 1}: DSL draw error`,
      'Regenerate this block',
    );
    return;
  }

  const srcW = format === '9:16' ? 1080 : format === '1:1' ? 1080 : 1920;
  const srcH = format === '9:16' ? 1920 : format === '1:1' ? 1080 : 1080;

  try {
    ctx.save();
    ctx.fillStyle = stylePreset.bg || '#060A18';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const scale = Math.min(canvas.width / srcW, canvas.height / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const offsetX = (canvas.width - drawW) / 2;
    const offsetY = (canvas.height - drawH) / 2;

    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    fn(ctx, srcW, srcH, localS * 1000, motionLib);
    ctx.restore();
  } catch {
    ctx.restore();
    drawEmptyOrPendingPreview(
      ctx,
      canvas.width,
      canvas.height,
      `Block ${activeBlock.order + 1}: Render error`,
      'Click Regenerate to repair',
    );
  }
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
  format,
  currentTimeS,
  playing,
  onTimeUpdate,
  mediaUrl,
  muted = true,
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
        format,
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
  }, [blocks, stylePreset, format, playing, totalDurationS, onTimeUpdate]);

  useEffect(() => {
    if (playing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const clampedT = Math.max(0, Math.min(totalDurationS, currentTimeS));
    renderBlockFrame({
      ctx,
      canvas,
      clampedT,
      blocks,
      stylePreset,
      format,
    });
  }, [currentTimeS, playing, blocks, stylePreset, format, totalDurationS]);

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
