import type {
  CompiledScene,
  LibraryAsset,
  SceneLayer,
  StoryboardBlock,
} from '../types/project';

const imageCache = new Map<string, HTMLImageElement>();

function getCachedImage(dataUrl: string): HTMLImageElement | null {
  if (!dataUrl) return null;
  const existing = imageCache.get(dataUrl);
  if (existing) return existing.complete ? existing : null;
  const img = new Image();
  img.src = dataUrl;
  imageCache.set(dataUrl, img);
  return null;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface RenderFrameOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  block: StoryboardBlock;
  scene: CompiledScene;
  progress: number; // 0..1 within block
  globalTimeS: number;
  assets: LibraryAsset[];
  videoElement?: HTMLVideoElement | null;
  subtitlesEnabled?: boolean;
  subtitlePosition?: 'bottom' | 'center';
}

export function renderMotionFrame(opts: RenderFrameOptions): void {
  const {
    ctx,
    width,
    height,
    block,
    scene,
    progress,
    globalTimeS,
    assets,
    videoElement,
    subtitlesEnabled = false,
    subtitlePosition = 'bottom',
  } = opts;

  const p = clamp01(progress);
  const { palette } = scene;
  const minDim = Math.min(width, height);

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Camera-only mode
  if (block.mode === 'camera') {
    if (videoElement && videoElement.readyState >= 2) {
      drawVideoCover(ctx, videoElement, width, height);
    } else {
      drawCameraFallback(ctx, width, height, p, block, palette.accent);
    }
    if (subtitlesEnabled) {
      drawSubtitles(ctx, width, height, block.spokenText, p, palette.accent, subtitlePosition);
    }
    ctx.restore();
    return;
  }

  // Global camera transform
  ctx.save();
  let camScale = 1;
  let camDx = 0;
  let camDy = 0;

  if (scene.cameraMove === 'pushIn') {
    camScale = 1 + 0.08 * easeOutCubic(p);
  } else if (scene.cameraMove === 'zoomOut') {
    camScale = 1.18 - 0.18 * easeOutCubic(p);
  } else if (scene.cameraMove === 'panRight') {
    camDx = -width * 0.03 * Math.sin(p * Math.PI);
  } else if (scene.cameraMove === 'shake' && p > 0.35) {
    const mag = minDim * 0.01 * Math.sin(p * 42);
    camDx = mag;
    camDy = Math.cos(p * 37) * mag * 0.6;
  }

  ctx.translate(width / 2 + camDx, height / 2 + camDy);
  ctx.scale(camScale, camScale);
  ctx.translate(-width / 2, -height / 2);

  // Render scene layers
  for (const layer of scene.layers) {
    if (p < layer.startFrac || p > layer.endFrac) continue;
    const localP = clamp01(
      (p - layer.startFrac) / Math.max(0.01, layer.endFrac - layer.startFrac),
    );
    drawLayer(ctx, width, height, layer, localP, globalTimeS, scene, assets, block);
  }

  // Mixed mode overlays the face-cam inside a rounded PiP or split
  if (block.mode === 'mixed') {
    const pipW = width * 0.28;
    const pipH = pipW * (9 / 16);
    const pipX = width - pipW - width * 0.04;
    const pipY = height - pipH - height * 0.06;
    ctx.save();
    drawRoundedRect(ctx, pipX, pipY, pipW, pipH, minDim * 0.025);
    ctx.clip();
    if (videoElement && videoElement.readyState >= 2) {
      drawVideoCover(ctx, videoElement, pipW, pipH, pipX, pipY);
    } else {
      drawCameraFallback(ctx, pipW, pipH, p, block, palette.accent, pipX, pipY);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1.5, minDim * 0.003);
    drawRoundedRect(ctx, pipX, pipY, pipW, pipH, minDim * 0.025);
    ctx.stroke();
  }

  ctx.restore(); // end camera transform

  // Block entry transition flash/fade
  if (scene.transitionEffect === 'fade' && p < 0.08) {
    ctx.fillStyle = `rgba(0,0,0,${(1 - p / 0.08) * 0.7})`;
    ctx.fillRect(0, 0, width, height);
  } else if (scene.transitionEffect === 'flash' && p < 0.06) {
    ctx.fillStyle = `rgba(255,200,74,${(1 - p / 0.06) * 0.4})`;
    ctx.fillRect(0, 0, width, height);
  }

  if (subtitlesEnabled) {
    drawSubtitles(ctx, width, height, block.spokenText, p, palette.accent, subtitlePosition);
  }

  // Subtle CRT scanlines + vignette pass matching showcase aesthetic
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let sy = 0; sy < height; sy += 4) {
    ctx.fillRect(0, sy, width, 1);
  }

  ctx.restore();
}

function drawVideoCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  targetW: number,
  targetH: number,
  offsetX = 0,
  offsetY = 0,
): void {
  const vw = video.videoWidth || targetW;
  const vh = video.videoHeight || targetH;
  const scale = Math.max(targetW / vw, targetH / vh);
  const w = vw * scale;
  const h = vh * scale;
  const x = offsetX + (targetW - w) / 2;
  const y = offsetY + (targetH - h) / 2;
  ctx.drawImage(video, x, y, w, h);
}

function drawCameraFallback(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: number,
  block: StoryboardBlock,
  accent: string,
  ox = 0,
  oy = 0,
): void {
  const g = ctx.createLinearGradient(ox, oy, ox + w, oy + h);
  g.addColorStop(0, '#14151a');
  g.addColorStop(1, '#08090c');
  ctx.fillStyle = g;
  ctx.fillRect(ox, oy, w, h);

  // Stylized talking-head silhouette
  const cx = ox + w / 2;
  const cy = oy + h * 0.48;
  const r = Math.min(w, h) * 0.15;
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.3, r * 0.68, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 1.1, r * 1.25, r * 0.8, 0, Math.PI, 0);
  ctx.fill();

  // Live audio ring
  const pulse = 1 + 0.08 * Math.sin(p * Math.PI * 10);
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.004);
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.3, r * 0.85 * pulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = `500 ${Math.max(10, Math.round(Math.min(w, h) * 0.032))}px Geist, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(`FACE CAM · BLOCK ${block.order + 1}`, cx, oy + h - Math.min(w, h) * 0.08);
}

function drawLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  layer: SceneLayer,
  p: number,
  t: number,
  scene: CompiledScene,
  assets: LibraryAsset[],
  block: StoryboardBlock,
): void {
  const { palette } = scene;
  const minDim = Math.min(w, h);
  const enter = easeOutBack(Math.min(1, p * 3.2));

  switch (layer.kind) {
    case 'background': {
      const g = ctx.createRadialGradient(
        w * 0.5,
        h * 0.35,
        minDim * 0.05,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.78,
      );
      if (layer.variant === 'dusk') {
        g.addColorStop(0, '#1e2238');
        g.addColorStop(0.55, palette.bg2);
        g.addColorStop(1, palette.bg);
      } else {
        g.addColorStop(0, palette.bg2);
        g.addColorStop(1, palette.bg);
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }

    case 'grid': {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      const step = minDim * 0.08 * (layer.scale || 1);
      const drift = (t * 14) % step;
      for (let x = -step + drift; x < w + step; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = -step + drift * 0.5; y < h + step; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'spotlight': {
      const cx = w * (0.5 + 0.14 * Math.sin(t * 0.9));
      const cy = h * (0.45 + 0.08 * Math.cos(t * 0.7));
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, minDim * 0.55);
      grad.addColorStop(0, `${palette.accent}33`);
      grad.addColorStop(0.5, `${palette.secondary}14`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      break;
    }

    case 'uiWindow': {
      const winW = w * 0.74;
      const winH = h * 0.64;
      const winX = (w - winW) / 2;
      const winY = (h - winH) / 2 - h * 0.03;
      const s = 0.86 + 0.14 * enter;

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.translate(-w / 2, -h / 2);

      // Shadow + frame
      ctx.fillStyle = layer.variant === 'dusty-nle' ? '#19191d' : '#121318';
      drawRoundedRect(ctx, winX, winY, winW, winH, minDim * 0.024);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = Math.max(1, minDim * 0.0025);
      ctx.stroke();

      // Titlebar dots
      const dotR = minDim * 0.009;
      const dotY = winY + minDim * 0.034;
      ['#F2726F', '#F3B21B', '#3DD68C'].forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(winX + minDim * 0.036 + i * dotR * 3, dotY, dotR, 0, Math.PI * 2);
        ctx.fill();
      });

      // Title
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = `500 ${Math.round(minDim * 0.025)}px "Geist Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(layer.text || 'motion studio', w / 2, dotY + dotR * 0.5);

      // Typing / prompt box inside window
      const boxX = winX + winW * 0.07;
      const boxY = winY + winH * 0.22;
      const boxW = winW * 0.86;
      const boxH = winH * 0.28;
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, minDim * 0.016);
      ctx.fill();

      const promptTxt = (layer.subtext || block.idea).slice(
        0,
        Math.max(4, Math.floor((layer.subtext || block.idea).length * Math.min(1, p * 1.4))),
      );
      ctx.fillStyle = palette.fg;
      ctx.font = `400 ${Math.round(minDim * 0.028)}px Geist, sans-serif`;
      ctx.textAlign = 'left';
      const lines = wrapText(ctx, promptTxt, boxW - minDim * 0.06).slice(0, 3);
      lines.forEach((line, idx) => {
        ctx.fillText(line, boxX + minDim * 0.03, boxY + minDim * 0.055 + idx * minDim * 0.038);
      });

      ctx.restore();
      break;
    }

    case 'timeline': {
      const tlW = w * 0.66;
      const tlH = h * 0.16;
      const tlX = (w - tlW) / 2;
      const tlY = h * 0.64;

      ctx.save();
      ctx.fillStyle = 'rgba(16,16,20,0.92)';
      drawRoundedRect(ctx, tlX, tlY, tlW, tlH, minDim * 0.018);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.stroke();

      // Stacking blocks/keyframes
      const trackColors = ['#7FA0E0', '#5CC79A', palette.accent, '#F472B6'];
      const count = 6;
      for (let i = 0; i < count; i++) {
        const appear = clamp01((p - i * 0.09) * 3.5);
        if (appear <= 0) continue;
        const bx = tlX + tlW * 0.04 + (i * (tlW * 0.92)) / count;
        const bw = (tlW * 0.84) / count;
        const row = i % 2;
        const by = tlY + tlH * (0.2 + row * 0.42);
        ctx.fillStyle = trackColors[i % trackColors.length];
        ctx.globalAlpha = 0.85 * appear;
        drawRoundedRect(ctx, bx, by, bw * easeOutCubic(appear), tlH * 0.28, minDim * 0.008);
        ctx.fill();
      }

      // Playhead
      ctx.globalAlpha = 1;
      const phX = tlX + tlW * (0.04 + p * 0.9);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = Math.max(2, minDim * 0.004);
      ctx.beginPath();
      ctx.moveTo(phX, tlY);
      ctx.lineTo(phX, tlY + tlH);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'cobweb': {
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${0.28 * enter})`;
      ctx.lineWidth = Math.max(1, minDim * 0.0022);
      // Corner web
      for (let i = 0; i < 6; i++) {
        const ang = (i / 5) * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(w * 0.13, h * 0.18);
        ctx.lineTo(w * 0.13 + Math.cos(ang) * minDim * 0.34, h * 0.18 + Math.sin(ang) * minDim * 0.34);
        ctx.stroke();
      }
      for (let r = 1; r <= 4; r++) {
        ctx.beginPath();
        ctx.arc(w * 0.13, h * 0.18, r * minDim * 0.065, 0, Math.PI / 2);
        ctx.stroke();
      }
      // Spider descending on thread
      const sy = h * (0.18 + 0.38 * easeOutCubic(p));
      const sx = w * 0.8;
      ctx.beginPath();
      ctx.moveTo(sx, h * 0.12);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(sx, sy, minDim * 0.022, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'chart': {
      const bars = [0.35, 0.52, 0.44, 0.72, 0.88, 1.0];
      const chartW = w * 0.56;
      const chartH = h * 0.44;
      const cx = (w - chartW) / 2;
      const cy = h * 0.68;

      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - chartH);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + chartW, cy);
      ctx.stroke();

      const gap = chartW * 0.04;
      const barW = (chartW - gap * (bars.length + 1)) / bars.length;
      bars.forEach((val, idx) => {
        const bp = easeOutBack(clamp01((p - idx * 0.07) * 2.4));
        const bh = chartH * 0.86 * val * bp;
        const bx = cx + gap + idx * (barW + gap);
        ctx.fillStyle = idx === bars.length - 1 ? palette.accent : palette.secondary;
        drawRoundedRect(ctx, bx, cy - bh, barW, Math.max(2, bh), minDim * 0.01);
        ctx.fill();
      });
      ctx.restore();
      break;
    }

    case 'globe': {
      const cx = w * 0.5;
      const cy = h * 0.48;
      const r = minDim * 0.25 * enter;
      ctx.save();
      ctx.strokeStyle = palette.secondary;
      ctx.lineWidth = Math.max(1.5, minDim * 0.003);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating meridian ellipses
      for (let i = 0; i < 4; i++) {
        const phase = (t * 0.8 + (i * Math.PI) / 4) % Math.PI;
        const rx = Math.abs(Math.cos(phase)) * r;
        ctx.strokeStyle = i === 0 ? palette.accent : 'rgba(127,160,224,0.45)';
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(2, rx), r, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Latitude rings
      [-0.5, 0, 0.5].forEach((lat) => {
        const ry = cy + lat * r * 0.8;
        const rw = Math.sqrt(Math.max(0.05, 1 - lat * lat * 0.64)) * r;
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.ellipse(cx, ry, rw, rw * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
      break;
    }

    case 'character': {
      const cx = w * (layer.x ?? 0.5);
      const cy = h * (layer.y ?? 0.52);
      const r = minDim * 0.16 * enter;
      ctx.save();

      if (layer.variant === 'robot-inspector') {
        // AI Robot with visor + magnifying glass + download bar
        ctx.fillStyle = '#EAEAEF';
        drawRoundedRect(ctx, cx - r * 0.9, cy - r * 0.85, r * 1.8, r * 1.45, r * 0.55);
        ctx.fill();
        ctx.fillStyle = '#0E0F12';
        drawRoundedRect(ctx, cx - r * 0.65, cy - r * 0.48, r * 1.3, r * 0.62, r * 0.25);
        ctx.fill();

        // Visor progress bar ("V2F.skill")
        const pct = easeOutCubic(clamp01(p * 1.3));
        ctx.fillStyle = palette.accent;
        drawRoundedRect(ctx, cx - r * 0.45, cy - r * 0.2, r * 0.9 * pct, r * 0.12, r * 0.06);
        ctx.fill();

        ctx.fillStyle = '#fff';
        ctx.font = `600 ${Math.round(r * 0.2)}px "Geist Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(layer.text || 'motion.skill', cx, cy - r * 0.28);

        // Magnifying glass scanning
        const gx = cx + Math.sin(t * 2.5) * r * 0.5;
        const gy = cy + r * 0.35;
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = Math.max(3, r * 0.08);
        ctx.beginPath();
        ctx.arc(gx, gy, r * 0.38, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(gx + r * 0.27, gy + r * 0.27);
        ctx.lineTo(gx + r * 0.62, gy + r * 0.62);
        ctx.stroke();
      } else if (layer.variant === 'unicorn-laser') {
        // Glowing meadow + mountain + lasers
        ctx.fillStyle = '#25233a';
        ctx.beginPath();
        ctx.moveTo(w * 0.55, h * 0.72);
        ctx.lineTo(w * 0.78, h * 0.28);
        ctx.lineTo(w * 0.98, h * 0.72);
        ctx.closePath();
        ctx.fill();

        // Stylized unicorn/cat silhouette
        ctx.fillStyle = '#f4f4f8';
        ctx.beginPath();
        ctx.ellipse(w * 0.28, h * 0.6, r * 0.85, r * 0.48, -0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(w * 0.36, h * 0.46, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        // Horn
        ctx.fillStyle = palette.accent;
        ctx.beginPath();
        ctx.moveTo(w * 0.37, h * 0.38);
        ctx.lineTo(w * 0.42, h * 0.26);
        ctx.lineTo(w * 0.4, h * 0.4);
        ctx.fill();
        // Laser beam from eyes
        if (p > 0.2) {
          ctx.strokeStyle = '#FF3D9A';
          ctx.lineWidth = Math.max(3, minDim * 0.012);
          ctx.beginPath();
          ctx.moveTo(w * 0.38, h * 0.45);
          ctx.lineTo(w * 0.78, h * 0.42);
          ctx.stroke();
        }
      } else {
        // Newspaper cutout / stylized character with optional mustache & sunglasses
        const bounce = Math.abs(Math.sin(t * 7)) * r * 0.06;
        ctx.fillStyle = layer.variant === 'newspaper-fire' ? '#d9d5c9' : '#e5e7eb';
        drawRoundedRect(ctx, cx - r * 0.6, cy - r * 0.7 - bounce, r * 1.2, r * 1.45, r * 0.35);
        ctx.fill();

        // Suit/shoulders
        ctx.fillStyle = layer.variant === 'cool-character' ? '#7c3aed' : '#26272e';
        drawRoundedRect(ctx, cx - r * 0.95, cy + r * 0.45 - bounce, r * 1.9, r * 0.95, r * 0.35);
        ctx.fill();

        // Eyes
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(cx - r * 0.22, cy - r * 0.22 - bounce, r * 0.09, 0, Math.PI * 2);
        ctx.arc(cx + r * 0.22, cy - r * 0.22 - bounce, r * 0.09, 0, Math.PI * 2);
        ctx.fill();

        if (layer.variant === 'cool-character') {
          // Sunglasses drop
          const drop = easeOutBack(clamp01((p - 0.15) * 2.5));
          const sy = cy - r * 0.28 - bounce - (1 - drop) * h * 0.4;
          ctx.fillStyle = '#09090b';
          drawRoundedRect(ctx, cx - r * 0.46, sy, r * 0.4, r * 0.2, 4);
          ctx.fill();
          drawRoundedRect(ctx, cx + r * 0.06, sy, r * 0.4, r * 0.2, 4);
          ctx.fill();
          // Fake mustache
          if (p > 0.35) {
            ctx.fillStyle = '#1a1a1f';
            ctx.beginPath();
            ctx.ellipse(cx - r * 0.12, cy + r * 0.04 - bounce, r * 0.18, r * 0.07, -0.2, 0, Math.PI * 2);
            ctx.ellipse(cx + r * 0.12, cy + r * 0.04 - bounce, r * 0.18, r * 0.07, 0.2, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Mouth panic/talking
          ctx.fillStyle = '#111';
          ctx.beginPath();
          ctx.ellipse(
            cx,
            cy + r * 0.12 - bounce,
            r * 0.18,
            r * (0.08 + 0.08 * Math.abs(Math.sin(t * 14))),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      ctx.restore();
      break;
    }

    case 'particles': {
      ctx.save();
      const count = 24;
      for (let i = 0; i < count; i++) {
        const seed = (i * 137.5) % 1;
        const speed = 0.6 + ((i * 29) % 10) * 0.08;
        const life = (p * speed + seed) % 1;
        if (layer.variant === 'fire') {
          const px = w * 0.5 + (seed - 0.5) * minDim * 0.36;
          const py = h * 0.68 - life * minDim * 0.45;
          const pr = minDim * (0.045 * (1 - life));
          ctx.fillStyle = life < 0.4 ? '#FFC84A' : '#FF5A1F';
          ctx.globalAlpha = 1 - life;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1, pr), 0, Math.PI * 2);
          ctx.fill();
        } else if (layer.variant === 'cables') {
          const sx = w * (0.15 + (i / count) * 0.7);
          ctx.strokeStyle = i % 2 === 0 ? palette.accent : palette.secondary;
          ctx.globalAlpha = 0.45;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx, h * 0.7);
          ctx.quadraticCurveTo(w * 0.5, h * 0.42, w * 0.5, h * 0.08);
          ctx.stroke();
        } else {
          const px = w * (0.35 + life * 0.55);
          const py = h * (0.35 + (seed - 0.5) * 0.4);
          ctx.fillStyle = layer.accentColor || palette.accent;
          ctx.globalAlpha = 1 - life;
          ctx.beginPath();
          ctx.arc(px, py, minDim * 0.012, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      break;
    }

    case 'cursor': {
      const cx = w * (0.2 + easeOutCubic(p) * ((layer.x ?? 0.5) - 0.2));
      const cy = h * (0.8 - easeOutCubic(p) * (0.8 - (layer.y ?? 0.5)));
      const s = minDim * 0.045;
      ctx.save();
      if (layer.variant === 'flame') {
        ctx.fillStyle = '#FF6B2C';
        ctx.beginPath();
        ctx.arc(cx + s * 0.3, cy + s * 0.5, s * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = Math.max(1.5, s * 0.08);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy + s);
      ctx.lineTo(cx + s * 0.35, cy + s * 0.72);
      ctx.lineTo(cx + s * 0.72, cy + s * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'assetImage': {
      const asset = assets.find(
        (a) => a.mention.toLowerCase() === (layer.assetMention || '').toLowerCase(),
      );
      const ax = w * (layer.x ?? 0.25);
      const ay = h * (layer.y ?? 0.32);
      const box = minDim * 0.22 * (layer.scale || 1) * enter;
      ctx.save();
      if (asset && asset.kind === 'image') {
        const img = getCachedImage(asset.dataUrl);
        if (img) {
          drawRoundedRect(ctx, ax - box / 2, ay - box / 2, box, box, minDim * 0.02);
          ctx.clip();
          ctx.drawImage(img, ax - box / 2, ay - box / 2, box, box);
        }
      } else {
        // Stylized asset card badge when asset is referenced via @mention
        ctx.fillStyle = 'rgba(255,255,255,0.09)';
        drawRoundedRect(ctx, ax - box * 0.65, ay - minDim * 0.04, box * 1.3, minDim * 0.08, minDim * 0.015);
        ctx.fill();
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = palette.fg;
        ctx.font = `500 ${Math.round(minDim * 0.028)}px "Geist Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(layer.assetMention || '@asset', ax, ay);
      }
      ctx.restore();
      break;
    }

    case 'kineticText': {
      const text = layer.text || '';
      if (!text) break;
      const scaleAnim =
        layer.animation === 'crash'
          ? 1.8 - 0.8 * easeOutCubic(Math.min(1, p * 4))
          : 0.9 + 0.1 * enter;
      const yOffset = layer.animation === 'slideUp' ? (1 - enter) * minDim * 0.06 : 0;
      const fontSize = Math.round(minDim * (text.length > 26 ? 0.056 : 0.075) * (layer.scale || 1));

      ctx.save();
      ctx.translate(w / 2, h * (layer.y ?? 0.5) + yOffset);
      ctx.scale(scaleAnim, scaleAnim);
      ctx.font = `600 ${fontSize}px Geist, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const lines = wrapText(ctx, text, w * 0.82).slice(0, 3);
      const lineH = fontSize * 1.18;
      const startY = -((lines.length - 1) * lineH) / 2;

      lines.forEach((line, idx) => {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillText(line, 0, startY + idx * lineH + 3);
        ctx.fillStyle = layer.animation === 'crash' ? palette.accent : palette.fg;
        ctx.fillText(line, 0, startY + idx * lineH);
      });

      if (layer.subtext) {
        ctx.font = `400 ${Math.round(minDim * 0.028)}px Geist, sans-serif`;
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillText(layer.subtext, 0, startY + lines.length * lineH + minDim * 0.02);
      }
      ctx.restore();
      break;
    }

    case 'badge': {
      if (!layer.text) break;
      ctx.save();
      ctx.font = `500 ${Math.round(minDim * 0.022)}px "Geist Mono", monospace`;
      const tw = ctx.measureText(layer.text).width + minDim * 0.04;
      const bh = minDim * 0.048;
      ctx.fillStyle = 'rgba(243,178,27,0.18)';
      drawRoundedRect(ctx, minDim * 0.04, minDim * 0.04, tw, bh, bh / 2);
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.stroke();
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(layer.text, minDim * 0.04 + tw / 2, minDim * 0.04 + bh / 2);
      ctx.restore();
      break;
    }
  }
}

function drawSubtitles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  spokenText: string,
  progress: number,
  accent: string,
  position: 'bottom' | 'center',
): void {
  const words = spokenText.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const minDim = Math.min(w, h);
  const activeIdx = Math.min(words.length - 1, Math.floor(progress * words.length));
  const chunkStart = Math.floor(activeIdx / 6) * 6;
  const visibleWords = words.slice(chunkStart, chunkStart + 6);

  const fontSize = Math.round(minDim * 0.042);
  ctx.save();
  ctx.font = `600 ${fontSize}px Geist, system-ui, sans-serif`;
  const spaceW = Math.round(fontSize * 0.35);
  const textWidths = visibleWords.map((word) => ctx.measureText(word).width);
  const totalW =
    textWidths.reduce((a, b) => a + b, 0) + Math.max(0, visibleWords.length - 1) * spaceW;
  const padX = minDim * 0.03;
  const boxH = fontSize * 1.55;
  const boxY = position === 'center' ? h * 0.5 - boxH / 2 : h * 0.86 - boxH / 2;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
  drawRoundedRect(ctx, (w - totalW) / 2 - padX, boxY, totalW + padX * 2, boxH, minDim * 0.02);
  ctx.fill();

  let curX = (w - totalW) / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  visibleWords.forEach((word, i) => {
    const isCurrent = chunkStart + i === activeIdx;
    ctx.fillStyle = isCurrent ? accent : '#FFFFFF';
    ctx.fillText(word, curX, boxY + boxH / 2);
    curX += textWidths[i] + spaceW;
  });
  ctx.restore();
}
