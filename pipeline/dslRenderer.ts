import fs from 'node:fs';
import path from 'node:path';
import type { SceneDsl, VideoFormat } from './sceneDsl';
import type { WordTimestamp } from './transcriber';

const RUNTIME_JS = fs.readFileSync(path.resolve('library/motion-runtime.js'), 'utf8');

export function getDslDimensions(format: VideoFormat): { width: number; height: number } {
  if (format === '9:16') return { width: 1080, height: 1920 };
  if (format === '1:1') return { width: 1080, height: 1080 };
  return { width: 1920, height: 1080 };
}

/**
 * Compiles a validated SceneDsl into a deterministic drawBody function body `(ctx, w, h, tMs, MotionLib)`
 * supporting 2.5D parallax camera keyframes, temporal supersampling motion blur, anchored transitions,
 * and Arabic RTL kinetic subtitles.
 */
export function compileDslToDrawBody(
  dsl: SceneDsl,
  words: WordTimestamp[],
  flowMediaFrames: string[] = [],
): string {
  const rtlFontLink =
    dsl.language === 'ar'
      ? `/* Arabic RTL font stack: Cairo, Tajawal, Segoe UI */`
      : '';

  return `${rtlFontLink}
var __dsl = ${JSON.stringify(dsl)};
var __words = ${JSON.stringify(words)};
var __flowSrcs = ${JSON.stringify(flowMediaFrames)};
if (typeof window !== 'undefined') {
  window.__flowImages = window.__flowImages || [];
  if (window.__flowSrcKey !== __flowSrcs.length + ':' + (__flowSrcs[0] || '').slice(0, 32)) {
    window.__flowSrcKey = __flowSrcs.length + ':' + (__flowSrcs[0] || '').slice(0, 32);
    window.__flowReady = __flowSrcs.length === 0;
    var __loaded = 0;
    window.__flowImages = __flowSrcs.map(function (src) {
      var img = new Image();
      img.onload = img.onerror = function () {
        __loaded += 1;
        if (__loaded >= __flowSrcs.length) window.__flowReady = true;
      };
      img.src = src;
      return img;
    });
  }
}

function __interpCamera(tMs) {
  var kfs = __dsl.camera.keyframes || [{ atFrac: 0, zoom: 1, panX: 0, panY: 0 }, { atFrac: 1, zoom: 1.12, panX: 0.01, panY: 0 }];
  var frac = MotionLib.clamp01(tMs / Math.max(1, __dsl.durationMs));
  var prev = kfs[0];
  var next = kfs[kfs.length - 1];
  for (var i = 0; i < kfs.length - 1; i++) {
    if (frac >= kfs[i].atFrac && frac <= kfs[i + 1].atFrac) {
      prev = kfs[i];
      next = kfs[i + 1];
      break;
    }
  }
  var span = Math.max(0.0001, next.atFrac - prev.atFrac);
  var localP = MotionLib.easeInOutCubic(MotionLib.clamp01((frac - prev.atFrac) / span));
  return {
    zoom: prev.zoom + (next.zoom - prev.zoom) * localP,
    panX: prev.panX + (next.panX - prev.panX) * localP,
    panY: prev.panY + (next.panY - prev.panY) * localP,
  };
}

function __drawLayersAt(sampleCtx, w, h, sampleMs) {
  var cam = __interpCamera(sampleMs);
  var layers = __dsl.layers || [];
  for (var i = 0; i < layers.length; i++) {
    var l = layers[i];
    if (sampleMs < l.startMs || sampleMs > l.endMs) continue;
    var p = l.params || {};
    var z = typeof l.zDepth === 'number' ? l.zDepth : 1;

    if (l.component === 'parallax-backdrop') {
      MotionLib.drawLanguageBackdrop(sampleCtx, w, h, sampleMs, {
        visualLanguage: p.visualLanguage || __dsl.visualLanguage,
        bg: p.bg,
        bg2: p.bg2,
        accent: p.accent,
      });
      continue;
    }

    if (l.component === 'kinetic-text') {
      MotionLib.drawKineticWordsRtl(sampleCtx, w, h, sampleMs, __words, {
        rtl: !!p.rtl || __dsl.language === 'ar',
        accent: p.accent,
        fg: p.fg,
        hitWords: p.hitWords || __dsl.hitWords,
        bigger: !!p.bigger,
      });
      continue;
    }

    // Apply 2.5D virtual camera parallax proportional to zDepth
    sampleCtx.save();
    var pZoom = 1 + (cam.zoom - 1) * (0.35 + z * 0.45);
    var pPanX = cam.panX * w * (0.35 + z * 0.45);
    var pPanY = cam.panY * h * (0.35 + z * 0.45);
    sampleCtx.translate(w * 0.5 + pPanX, h * 0.5 + pPanY);
    sampleCtx.scale(pZoom, pZoom);
    sampleCtx.translate(-w * 0.5, -h * 0.5);

    if (l.component === 'hud-glass-panel') {
      MotionLib.drawHudGlassPanel(sampleCtx, w, h, sampleMs, p);
    } else if (l.component === 'mascot-rig') {
      MotionLib.drawMascotRig(sampleCtx, w, h, sampleMs, p);
    } else if (l.component === 'chip-macro') {
      MotionLib.drawChipMacro(sampleCtx, w, h, sampleMs, p);
    } else if (l.component === 'terminal-code') {
      MotionLib.drawTerminalCode(sampleCtx, w, h, sampleMs, p);
    } else if (l.component === 'fake-ui-prompt' || l.component === 'fake-ui-timeline' || l.component === 'fake-ui-notifications') {
      var v = l.component === 'fake-ui-timeline' ? 'timeline' : l.component === 'fake-ui-notifications' ? 'notifications' : 'prompt';
      MotionLib.drawFakeUiPerspective(sampleCtx, w, h, sampleMs, Object.assign({}, p, { variant: v }));
    } else if (l.component === 'device-frame') {
      MotionLib.drawDeviceFrame(sampleCtx, w, h, sampleMs, p);
    } else if (l.component === 'particles-burst') {
      MotionLib.drawParticlesBurst(sampleCtx, w, h, sampleMs, Object.assign({}, p, { startMs: l.startMs }));
    } else if (l.component === 'glass-shatter') {
      MotionLib.drawGlassShatter(sampleCtx, w, h, sampleMs, { atMs: l.startMs, x: w * 0.5, y: h * 0.46 });
      MotionLib.drawLightFlash(sampleCtx, w, h, sampleMs, { atMs: l.startMs });
    } else if (l.component === 'light-flash') {
      MotionLib.drawLightFlash(sampleCtx, w, h, sampleMs, { atMs: l.startMs });
    } else if (l.component === 'counter-chart') {
      MotionLib.drawCounterChart(sampleCtx, w, h, sampleMs, p);
    } else if (l.component === 'globe-wireframe') {
      MotionLib.drawGlobe(sampleCtx, w, h, sampleMs, { cx: w * 0.5, cy: h * 0.45, radius: Math.min(w, h) * 0.19 });
    } else if (l.component === 'newspaper-panic') {
      MotionLib.drawNewspaperCharacter(sampleCtx, w, h, sampleMs, { panicAtMs: p.panicAtMs || l.triggerMs || 900, x: w * 0.5, y: h * 0.48 });
      MotionLib.drawFireParticles(sampleCtx, w, h, sampleMs, { igniteAtMs: p.panicAtMs || l.triggerMs || 900, originX: w * 0.5, originY: h * 0.58 });
    } else if (l.component === 'unicorn-laser') {
      MotionLib.drawMountain(sampleCtx, w, h, sampleMs, { crackAtMs: p.crackAtMs || 900, destroyAtMs: p.destroyAtMs || 1800, x: w * 0.74, y: h * 0.72 });
      MotionLib.drawUnicornCat(sampleCtx, w, h, sampleMs, { fireStartMs: 350, laserStartMs: 900, x: w * 0.28, y: h * 0.54 });
    } else if (l.component === 'robot-inspector') {
      MotionLib.drawCablesCloud(sampleCtx, w, h, sampleMs, { connectStartMs: Math.round(__dsl.durationMs * 0.35), cableCount: 8 });
      MotionLib.drawRobotLoupe(sampleCtx, w, h, sampleMs, { x: w * 0.5, y: h * 0.45, visorLabel: 'motionforge' });
    } else if (l.component === 'flow-media' && typeof window !== 'undefined' && window.__flowImages && window.__flowImages.length > 0) {
      var imgs = window.__flowImages;
      var fIdx = Math.min(imgs.length - 1, Math.max(0, Math.floor((sampleMs / Math.max(1, __dsl.durationMs)) * imgs.length)));
      var img = imgs[fIdx];
      if (img && img.complete && img.naturalWidth > 0) {
        var fw = w * 0.78;
        var fh = h * 0.56;
        var fx = (w - fw) / 2;
        var fy = h * 0.16;
        sampleCtx.save();
        MotionLib.roundRect(sampleCtx, fx, fy, fw, fh, 24);
        sampleCtx.clip();
        var coverScale = Math.max(fw / img.naturalWidth, fh / img.naturalHeight) * (1 + 0.06 * (sampleMs / Math.max(1, __dsl.durationMs)));
        var dw = img.naturalWidth * coverScale;
        var dh = img.naturalHeight * coverScale;
        sampleCtx.drawImage(img, w * 0.5 - dw / 2, fy + fh * 0.5 - dh / 2, dw, dh);
        sampleCtx.restore();
        sampleCtx.strokeStyle = p.borderColor || '#38BDF8';
        sampleCtx.lineWidth = 4;
        MotionLib.roundRect(sampleCtx, fx, fy, fw, fh, 24);
        sampleCtx.stroke();
      }
    }
    sampleCtx.restore();
  }

  // Entry anchored transition across the first overlapMs window
  var overlap = Math.max(400, __dsl.overlapMs || 500);
  if (sampleMs < overlap) {
    MotionLib.drawAnchoredTransition(sampleCtx, w, h, sampleMs / overlap, {
      transition: __dsl.transition,
      color: (__dsl.entryAnchor && __dsl.entryAnchor.color) || '#38BDF8',
    });
  }
  MotionLib.drawCrtScanlines(sampleCtx, w, h);
}

// Temporal supersampling motion blur during rapid camera/transition motion
var __camNow = __interpCamera(tMs);
var __camPrev = __interpCamera(Math.max(0, tMs - 33));
var __camSpeed = Math.abs(__camNow.zoom - __camPrev.zoom) + Math.abs(__camNow.panX - __camPrev.panX);
if (__dsl.camera && __dsl.camera.motionBlur && __camSpeed > 0.008) {
  ctx.save();
  ctx.globalAlpha = 0.5;
  __drawLayersAt(ctx, w, h, Math.max(0, tMs - 14));
  ctx.globalAlpha = 0.35;
  __drawLayersAt(ctx, w, h, Math.max(0, tMs - 7));
  ctx.globalAlpha = 1;
  __drawLayersAt(ctx, w, h, tMs);
  ctx.restore();
} else {
  __drawLayersAt(ctx, w, h, tMs);
}
`;
}

export function renderDslToHtml(
  dsl: SceneDsl,
  words: WordTimestamp[],
  flowMediaFrames: string[] = [],
): string {
  const { width, height } = getDslDimensions(dsl.format);
  const drawBody = compileDslToDrawBody(dsl, words, flowMediaFrames);
  const dir = dsl.language === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${dsl.language}" dir="${dir}">
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: #000; }
  canvas { display: block; width: ${width}px; height: ${height}px; }
</style>
</head>
<body>
<canvas id="stage" width="${width}" height="${height}"></canvas>
<script>${RUNTIME_JS}</script>
<script>
  const __stage = document.getElementById('stage');
  const __ctx = __stage.getContext('2d');
  window.__renderError = null;
  window.__renderAtTime = function(tMs) {
    window.__renderError = null;
    try {
      __ctx.clearRect(0, 0, ${width}, ${height});
      (function(ctx, w, h, tMs, MotionLib) {
        ${drawBody}
      })(__ctx, ${width}, ${height}, tMs, window.MotionLib);
    } catch (err) {
      window.__renderError = err && err.message ? err.message : String(err);
    }
  };
  window.__renderAtTime(0);
</script>
</body>
</html>`;
}
