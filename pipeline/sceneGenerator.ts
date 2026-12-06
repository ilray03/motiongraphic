import fs from 'node:fs';
import path from 'node:path';
import type { WordTimestamp } from './transcriber';
import { searchLibraryComponents } from './libraryRegistry';
import { loadStyleMemory } from './styleMemory';
import { callGemini, hasGeminiKey } from './gemini';

export interface GeneratedScene {
  html: string;
  componentsUsed: string[];
  triggerTimestamps: Array<{ word: string; ms: number }>;
  generator: 'gemini' | 'local-procedural';
}

const RUNTIME_JS = fs.readFileSync(path.resolve('library/motion-runtime.js'), 'utf8');

/**
 * Matches quoted phrases in the visual prompt against actual spoken word timestamps.
 */
export function matchPromptTriggersToWords(
  prompt: string,
  words: WordTimestamp[],
  durationMs: number,
): Array<{ word: string; ms: number }> {
  const matches: Array<{ word: string; ms: number }> = [];
  const regex = /(?:^|[\s(])(?:'([^']{2,40})'|"([^"]{2,40})"|«([^»]{2,40})»|“([^”]{2,40})”)(?=$|[\s.,;:!?)])/g;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(prompt)) !== null) {
    const rawPhrase = (m[1] || m[2] || m[3] || m[4] || '').trim();
    const target = rawPhrase.toLowerCase();
    const found = words.find((w) =>
      w.word.toLowerCase().replace(/[^a-zà-ÿ0-9]/gi, '').includes(target.replace(/[^a-zà-ÿ0-9]/gi, '')),
    );
    const ms = found
      ? found.startMs
      : Math.round(durationMs * Math.min(0.88, 0.25 + matches.length * 0.28));
    matches.push({ word: rawPhrase, ms });
  }
  return matches;
}

function buildLocalSceneBody(
  prompt: string,
  durationMs: number,
  words: WordTimestamp[],
  triggers: Array<{ word: string; ms: number }>,
  critiqueHints: string[] = [],
): { drawBody: string; componentsUsed: string[] } {
  const lower = `${prompt} ${critiqueHints.join(' ')}`.toLowerCase();
  const used = new Set<string>(['kinetic-transition-wipe', 'word-kinetic-pop']);
  const lines: string[] = [];

  lines.push(`MotionLib.drawBackdrop(ctx, w, h, tMs, { bg: '#060608', bg2: '#181820' });`);

  // Camera zoom-out nested phone -> dusty After Effects
  if (/dézoom|zoom out|téléphone|after effects|toile|araignée|poussiér/.test(lower)) {
    used.add('camera-zoom-out-nested');
    used.add('after-effects-dusty-cobwebs');
    lines.push(`
      var zoomP = MotionLib.easeOutCubic(MotionLib.clamp01(tMs / ${Math.max(1200, durationMs * 0.78)}));
      var camScale = 2.4 - 1.4 * zoomP;
      ctx.save();
      ctx.translate(w/2, h/2);
      ctx.scale(camScale, camScale);
      ctx.translate(-w/2, -h/2);
      MotionLib.drawDustyNLE(ctx, w, h, tMs, { title: 'After Effects · Legacy_Project.aep' });
      // Phone frame in center
      ctx.fillStyle = '#09090c';
      MotionLib.roundRect(ctx, w*0.38, h*0.24, w*0.24, h*0.36, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#FFC84A';
      ctx.font = '600 28px Geist, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SCENE PREVIEW', w*0.5, h*0.42);
      ctx.restore();
    `);
  }

  // Unicorn + Cat + Machine Gun + Lasers + Mountain + Word crash triggers
  if (/licorne|chat|mitrailleuse|laser|montagne/.test(lower)) {
    used.add('unicorn-cat-laser');
    used.add('mountain-destructible');
    const t1 = triggers[0]?.ms ?? Math.round(durationMs * 0.45);
    const t2 = triggers[1]?.ms ?? Math.round(durationMs * 0.72);
    const w1 = triggers[0]?.word || 'absolument';
    const w2 = triggers[1]?.word || 'parfait';
    used.add('word-crash-impact');
    used.add('explosion-shatter');
    lines.push(`
      MotionLib.drawMountain(ctx, w, h, tMs, { crackAtMs: ${t1}, destroyAtMs: ${t2}, x: w*0.76, y: h*0.78 });
      MotionLib.drawUnicornCat(ctx, w, h, tMs, { fireStartMs: 500, laserStartMs: 1200, x: w*0.26, y: h*0.58 });
      MotionLib.drawGlassShatter(ctx, w, h, tMs, { atMs: ${t1}, x: w*0.66, y: h*0.44 });
      MotionLib.drawWordCrash(ctx, w, h, tMs, { word: ${JSON.stringify(w1)}, triggerMs: ${t1}, hideAtMs: ${t2}, x: w*0.66, y: h*0.42, color: '#FFC84A' });
      MotionLib.drawWordCrash(ctx, w, h, tMs, { word: ${JSON.stringify(w2)}, triggerMs: ${t2}, x: w*0.72, y: h*0.44, color: '#FFFFFF' });
    `);
  }

  // Cursor drops flame -> newspaper character catches fire & panics
  if (/journal|flamme|feu|panique|curseur/.test(lower)) {
    used.add('newspaper-character');
    used.add('cursor-drag-drop');
    used.add('fire-panic-particles');
    const dropMs = Math.round(durationMs * 0.36);
    lines.push(`
      MotionLib.drawNewspaperCharacter(ctx, w, h, tMs, { panicAtMs: ${dropMs}, x: w*0.5, y: h*0.52 });
      MotionLib.drawFireParticles(ctx, w, h, tMs, { igniteAtMs: ${dropMs}, originX: w*0.5, originY: h*0.62 });
      MotionLib.drawCursor(ctx, w, h, tMs, { startMs: 120, dropAtMs: ${dropMs}, fromX: w*0.14, fromY: h*0.8, toX: w*0.5, toY: h*0.44, payload: 'flame' });
    `);
  }

  // Robot AI + Loupe + Timeline + Cables + Cloud
  if (/robot|loupe|nuage|câble|cable|timeline|inspect/.test(lower)) {
    used.add('robot-inspector-loupe');
    used.add('cloud-cables-network');
    lines.push(`
      MotionLib.drawCablesCloud(ctx, w, h, tMs, { connectStartMs: ${Math.round(durationMs * 0.38)}, cableCount: 8 });
      MotionLib.drawRobotLoupe(ctx, w, h, tMs, { x: w*0.5, y: h*0.46, visorLabel: 'motion.skill' });
    `);
  }

  // Charts / Metrics
  if (/graphique|barre|pourcent|%|stat|croissance|chiffre|chart/.test(lower)) {
    used.add('animated-bar-chart');
    lines.push(`MotionLib.drawChart(ctx, w, h, tMs, { values: [0.3, 0.48, 0.42, 0.7, 0.85, 1.0] });`);
  }

  // 3D Globe
  if (/globe|monde|planète|3d|langue|international|carte/.test(lower)) {
    used.add('globe-3d-wireframe');
    lines.push(`MotionLib.drawGlobe(ctx, w, h, tMs, { cx: w*0.5, cy: h*0.46, radius: 205 });`);
  }

  // Glitch
  if (/glitch|bug|erreur|pirat|cyber|slop/.test(lower)) {
    used.add('glitch-chromatic');
    lines.push(`MotionLib.drawGlitch(ctx, w, h, tMs, { startMs: 400, endMs: ${Math.round(durationMs * 0.8)} });`);
  }

  // Fallback hero card if only base layers matched
  if (used.size <= 2) {
    const headline =
      triggers[0]?.word ||
      prompt.split(/[.,:;]/)[0]?.slice(0, 48) ||
      words.slice(0, 5).map((w) => w.word).join(' ');
    lines.push(`
      var enter = MotionLib.easeOutBack(MotionLib.clamp01(tMs / 550));
      ctx.save();
      ctx.translate(w/2, h*0.46);
      ctx.scale(0.88 + 0.12*enter, 0.88 + 0.12*enter);
      // Saffron glow behind headline
      var sg = ctx.createRadialGradient(0, 0, 20, 0, 0, 420);
      sg.addColorStop(0, 'rgba(243,178,27,0.22)');
      sg.addColorStop(1, 'transparent');
      ctx.fillStyle = sg;
      ctx.fillRect(-460, -240, 920, 480);
      ctx.fillStyle = '#F4F4F7';
      ctx.font = '700 108px Geist, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(${JSON.stringify(headline)}, 0, -24);
      ctx.fillStyle = '#F3B21B';
      MotionLib.roundRect(ctx, -140 * enter, 54, 280 * enter, 7, 3);
      ctx.fill();
      ctx.restore();
    `);
  }

  // Always render word-synced kinetic subtitles + CRT scanlines + entry fade
  lines.push(`
    MotionLib.drawKineticWords(ctx, w, h, tMs, ${JSON.stringify(words)}, { accent: '#F3B21B', y: h * 0.87 });
    MotionLib.drawCrtScanlines(ctx, w, h);
    if (tMs < 240) {
      ctx.fillStyle = 'rgba(0,0,0,' + (1 - tMs / 240) + ')';
      ctx.fillRect(0, 0, w, h);
    }
  `);

  return { drawBody: lines.join('\n'), componentsUsed: [...used] };
}

function wrapInHtmlDocument(drawBody: string): string {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 0; width: 1920px; height: 1080px; overflow: hidden; background: #000; }
  canvas { display: block; width: 1920px; height: 1080px; }
</style>
</head>
<body>
<canvas id="stage" width="1920" height="1080"></canvas>
<script>${RUNTIME_JS}</script>
<script>
  const __stage = document.getElementById('stage');
  const __ctx = __stage.getContext('2d');
  window.__renderError = null;
  window.__renderAtTime = function(tMs) {
    window.__renderError = null;
    try {
      __ctx.clearRect(0, 0, 1920, 1080);
      (function(ctx, w, h, tMs, MotionLib) {
        ${drawBody}
      })(__ctx, 1920, 1080, tMs, window.MotionLib);
    } catch (err) {
      window.__renderError = err && err.message ? err.message : String(err);
    }
  };
  window.__renderAtTime(0);
</script>
</body>
</html>`;
}

export async function generateSceneForBlock(opts: {
  prompt: string;
  durationMs: number;
  words: WordTimestamp[];
  critiqueHints?: string[];
  forceLocal?: boolean;
}): Promise<GeneratedScene> {
  const { prompt, durationMs, words, critiqueHints = [], forceLocal = false } = opts;
  const triggers = matchPromptTriggersToWords(prompt, words, durationMs);
  const libMatches = searchLibraryComponents(prompt, 5);
  const styleMemory = loadStyleMemory();

  // Attempt Gemini LLM generation if API key is configured in .env
  if (!forceLocal && hasGeminiKey()) {
    try {
      const sys = `Tu es un directeur artistique motion design. Génère UNIQUEMENT le corps JavaScript (sans balises markdown) d'une fonction recevant (ctx, w, h, tMs, MotionLib) qui dessine sur ctx (1920x1080) pour l'instant tMs (0 à ${durationMs}).
Règles strictes JS : ne redéclare JAMAIS w, h, ctx, tMs ou MotionLib (utilise wordItem dans les boucles, jamais w).
Utilise d'abord les fonctions de MotionLib (${libMatches.map((c) => c.id).join(', ')}) :
drawBackdrop, drawCrtScanlines, drawGlassShatter, drawKineticWords, drawMountain, drawUnicornCat, drawWordCrash, drawDustyNLE, drawNewspaperCharacter, drawFireParticles, drawCursor, drawRobotLoupe, drawCablesCloud, drawChart, drawGlobe, drawGlitch.
Termine toujours par MotionLib.drawCrtScanlines(ctx, w, h).
Préférences de style : ${styleMemory.preferences.join(' | ')}
Timestamps mots : ${JSON.stringify(words.slice(0, 24))}
${critiqueHints.length ? `Corrections demandées : ${critiqueHints.join('; ')}` : ''}
Retourne du JS pur valide sans balises.`;

      const jsBody = await callGemini([{ text: `${sys}\n\nDescription scène : "${prompt}"` }]);
      const cleaned = jsBody.replace(/^```(?:js|javascript)?\s*/i, '').replace(/```\s*$/, '').trim();
      // Validate JS syntax before returning
      new Function('ctx', 'w', 'h', 'tMs', 'MotionLib', cleaned);
      if (cleaned.includes('MotionLib') || cleaned.includes('ctx.')) {
        return {
          html: wrapInHtmlDocument(cleaned),
          componentsUsed: libMatches.map((c) => c.id),
          triggerTimestamps: triggers,
          generator: 'gemini',
        };
      }
    } catch {
      // Fall back cleanly to deterministic local generator
    }
  }

  const { drawBody, componentsUsed } = buildLocalSceneBody(
    prompt,
    durationMs,
    words,
    triggers,
    critiqueHints,
  );
  return {
    html: wrapInHtmlDocument(drawBody),
    componentsUsed,
    triggerTimestamps: triggers,
    generator: 'local-procedural',
  };
}
