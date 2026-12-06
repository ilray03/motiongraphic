import fs from 'node:fs';
import path from 'node:path';
import type { WordTimestamp } from './transcriber';
import { searchLibraryComponents } from './libraryRegistry';
import { loadStyleMemory, findRelevantSolutions } from './styleMemory';
import { callGemini, hasGeminiKey } from './gemini';

export interface SceneStyleOptions {
  name?: string;
  description?: string;
  bg?: string;
  bg2?: string;
  fg?: string;
  accent?: string;
  secondary?: string;
}

export interface SceneRevisionHint {
  atS: number;
  text: string;
}

export interface GeneratedScene {
  html: string;
  drawBody: string;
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
  style?: SceneStyleOptions,
  revisions: SceneRevisionHint[] = [],
): { drawBody: string; componentsUsed: string[] } {
  const revText = revisions.map((r) => r.text).join(' ');
  const lower = `${prompt} ${revText} ${critiqueHints.join(' ')}`.toLowerCase();
  const used = new Set<string>(['kinetic-transition-wipe', 'word-kinetic-pop']);
  const lines: string[] = [];

  const bg = style?.bg || '#060608';
  const bg2 = style?.bg2 || '#181820';
  const fg = style?.fg || '#F4F4F7';
  const accent = style?.accent || '#F3B21B';
  const secondary = style?.secondary || '#FFC84A';
  const isBigger = /bigger|larger|plus grand|gro[s]?/.test(lower);
  const isSlower = /slower|plus lent|calm/.test(lower);
  const hasMustache = /mustache|moustache/.test(lower);
  const timeScale = isSlower ? 0.65 : 1;

  lines.push(
    `MotionLib.drawBackdrop(ctx, w, h, tMs * ${timeScale}, { bg: ${JSON.stringify(bg)}, bg2: ${JSON.stringify(bg2)} });`,
  );

  // Camera zoom-out nested phone -> dusty After Effects
  if (/dézoom|zoom out|pull back|phone|téléphone|after effects|toile|araignée|cobweb|poussiér|dusty/.test(lower)) {
    used.add('camera-zoom-out-nested');
    used.add('after-effects-dusty-cobwebs');
    lines.push(`
      var zoomP = MotionLib.easeOutCubic(MotionLib.clamp01((tMs * ${timeScale}) / ${Math.max(1200, durationMs * 0.78)}));
      var camScale = 2.4 - 1.4 * zoomP;
      ctx.save();
      ctx.translate(w/2, h/2);
      ctx.scale(camScale, camScale);
      ctx.translate(-w/2, -h/2);
      MotionLib.drawDustyNLE(ctx, w, h, tMs * ${timeScale}, { title: 'After Effects · Legacy_Project.aep' });
      // Phone frame in center
      ctx.fillStyle = '#09090c';
      MotionLib.roundRect(ctx, w*0.38, h*0.24, w*0.24, h*0.36, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = ${JSON.stringify(secondary)};
      ctx.font = '600 28px Geist, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SCENE PREVIEW', w*0.5, h*0.42);
      ctx.restore();
    `);
  }

  // Unicorn + Cat + Machine Gun + Lasers + Mountain + Word crash triggers
  if (/licorne|unicorn|chat|cat|mitrailleuse|machine gun|laser|montagne|mountain/.test(lower)) {
    used.add('unicorn-cat-laser');
    used.add('mountain-destructible');
    const t1 = triggers[0]?.ms ?? Math.round(durationMs * 0.45);
    const t2 = triggers[1]?.ms ?? Math.round(durationMs * 0.72);
    const w1 = triggers[0]?.word || 'absolument';
    const w2 = triggers[1]?.word || 'parfait';
    used.add('word-crash-impact');
    used.add('explosion-shatter');
    lines.push(`
      MotionLib.drawMountain(ctx, w, h, tMs * ${timeScale}, { crackAtMs: ${t1}, destroyAtMs: ${t2}, x: w*0.76, y: h*0.78 });
      MotionLib.drawUnicornCat(ctx, w, h, tMs * ${timeScale}, { fireStartMs: 500, laserStartMs: 1200, x: w*0.26, y: h*0.58 });
      MotionLib.drawGlassShatter(ctx, w, h, tMs * ${timeScale}, { atMs: ${t1}, x: w*0.66, y: h*0.44 });
      MotionLib.drawWordCrash(ctx, w, h, tMs * ${timeScale}, { word: ${JSON.stringify(w1)}, triggerMs: ${t1}, hideAtMs: ${t2}, x: w*0.66, y: h*0.42, color: ${JSON.stringify(secondary)} });
      MotionLib.drawWordCrash(ctx, w, h, tMs * ${timeScale}, { word: ${JSON.stringify(w2)}, triggerMs: ${t2}, x: w*0.72, y: h*0.44, color: ${JSON.stringify(fg)} });
    `);
  }

  // Cursor drops flame -> newspaper character catches fire & panics
  if (/journal|newspaper|flamme|flame|feu|fire|panique|panic|curseur|cursor/.test(lower)) {
    used.add('newspaper-character');
    used.add('cursor-drag-drop');
    used.add('fire-panic-particles');
    const dropMs = Math.round(durationMs * 0.36);
    lines.push(`
      MotionLib.drawNewspaperCharacter(ctx, w, h, tMs * ${timeScale}, { panicAtMs: ${dropMs}, x: w*0.5, y: h*0.52 });
      MotionLib.drawFireParticles(ctx, w, h, tMs * ${timeScale}, { igniteAtMs: ${dropMs}, originX: w*0.5, originY: h*0.62 });
      MotionLib.drawCursor(ctx, w, h, tMs * ${timeScale}, { startMs: 120, dropAtMs: ${dropMs}, fromX: w*0.14, fromY: h*0.8, toX: w*0.5, toY: h*0.44, payload: 'flame' });
    `);
  }

  // Robot AI + Loupe + Timeline + Cables + Cloud
  if (/robot|loupe|magnifying|nuage|cloud|câble|cable|timeline|inspect/.test(lower)) {
    used.add('robot-inspector-loupe');
    used.add('cloud-cables-network');
    lines.push(`
      MotionLib.drawCablesCloud(ctx, w, h, tMs * ${timeScale}, { connectStartMs: ${Math.round(durationMs * 0.38)}, cableCount: 8 });
      MotionLib.drawRobotLoupe(ctx, w, h, tMs * ${timeScale}, { x: w*0.5, y: h*0.46, visorLabel: 'motion.skill' });
    `);
  }

  // Charts / Metrics
  if (/graphique|barre|bar|pourcent|percent|%|stat|croissance|grow|chiffre|chart|metric/.test(lower)) {
    used.add('animated-bar-chart');
    lines.push(`MotionLib.drawChart(ctx, w, h, tMs * ${timeScale}, { values: [0.3, 0.48, 0.42, 0.7, 0.85, 1.0] });`);
  }

  // 3D Globe
  if (/globe|monde|world|planète|planet|3d|langue|language|international|carte|map/.test(lower)) {
    used.add('globe-3d-wireframe');
    lines.push(`MotionLib.drawGlobe(ctx, w, h, tMs * ${timeScale}, { cx: w*0.5, cy: h*0.46, radius: ${isBigger ? 250 : 205} });`);
  }

  // Glitch
  if (/glitch|bug|erreur|error|pirat|cyber|slop/.test(lower)) {
    used.add('glitch-chromatic');
    lines.push(`MotionLib.drawGlitch(ctx, w, h, tMs * ${timeScale}, { startMs: 400, endMs: ${Math.round(durationMs * 0.8)} });`);
  }

  // Optional revision visual overlay (e.g. "Give him a fake mustache")
  if (hasMustache) {
    const revAtMs = Math.round((revisions.find((r) => /mustache|moustache/i.test(r.text))?.atS ?? 0) * 1000);
    lines.push(`
      if (tMs >= ${revAtMs}) {
        ctx.save();
        ctx.translate(w * 0.5, h * 0.515);
        ctx.fillStyle = '#181412';
        ctx.beginPath();
        ctx.moveTo(0, -4);
        ctx.quadraticCurveTo(-48, -22, -74, 6);
        ctx.quadraticCurveTo(-36, 18, 0, 4);
        ctx.quadraticCurveTo(36, 18, 74, 6);
        ctx.quadraticCurveTo(48, -22, 0, -4);
        ctx.fill();
        ctx.restore();
      }
    `);
  }

  // Fallback hero card if only base layers matched
  if (used.size <= 2) {
    const headline =
      triggers[0]?.word ||
      prompt.split(/[.,:;]/)[0]?.slice(0, 48) ||
      words.slice(0, 5).map((w) => w.word).join(' ');
    const fontSize = isBigger ? 132 : 108;
    lines.push(`
      var enter = MotionLib.easeOutBack(MotionLib.clamp01((tMs * ${timeScale}) / 550));
      ctx.save();
      ctx.translate(w/2, h*0.46);
      ctx.scale(0.88 + 0.12*enter, 0.88 + 0.12*enter);
      // Accent glow behind headline
      var sg = ctx.createRadialGradient(0, 0, 20, 0, 0, 420);
      sg.addColorStop(0, 'rgba(243,178,27,0.22)');
      sg.addColorStop(1, 'transparent');
      ctx.fillStyle = sg;
      ctx.fillRect(-460, -240, 920, 480);
      ctx.fillStyle = ${JSON.stringify(fg)};
      ctx.font = '700 ${fontSize}px Geist, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(${JSON.stringify(headline)}, 0, -24);
      ctx.fillStyle = ${JSON.stringify(accent)};
      MotionLib.roundRect(ctx, -140 * enter, 54, 280 * enter, 7, 3);
      ctx.fill();
      ctx.restore();
    `);
  }

  // Always render word-synced kinetic subtitles + CRT scanlines + entry fade
  lines.push(`
    MotionLib.drawKineticWords(ctx, w, h, tMs, ${JSON.stringify(words)}, { accent: ${JSON.stringify(accent)}, y: h * 0.87 });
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
  style?: SceneStyleOptions;
  revisions?: SceneRevisionHint[];
  transitionIdea?: string;
}): Promise<GeneratedScene> {
  const {
    prompt,
    durationMs,
    words,
    critiqueHints = [],
    forceLocal = false,
    style,
    revisions = [],
    transitionIdea,
  } = opts;
  const triggers = matchPromptTriggersToWords(prompt, words, durationMs);
  const libMatches = searchLibraryComponents(prompt, 5);
  const styleMemory = loadStyleMemory();
  const relevantSolutions = findRelevantSolutions(prompt, 2);

  // Attempt Gemini LLM generation if API key is configured in .env
  if (!forceLocal && hasGeminiKey()) {
    try {
      const styleBlock = style
        ? `Style actif: ${style.name || 'Custom'} (bg: ${style.bg || '#060608'}, bg2: ${style.bg2 || '#181820'}, fg: ${style.fg || '#F4F4F7'}, accent: ${style.accent || '#F3B21B'}).`
        : '';
      const revBlock =
        revisions.length > 0
          ? `Retouches frame demandées par l'utilisateur :\n${revisions.map((r) => `- @ ${r.atS}s : "${r.text}"`).join('\n')}`
          : '';
      const fewShotBlock =
        relevantSolutions.length > 0
          ? `Exemples réussis en mémoire de style (score >= 85) :\n${relevantSolutions
              .map(
                (s) =>
                  `- "${s.prompt}" (score ${s.score}, composants: ${s.componentsUsed.join(', ')})${s.drawBodySnippet ? `\n  extrait: ${s.drawBodySnippet.slice(0, 260)}` : ''}`,
              )
              .join('\n')}`
          : '';

      const sys = `Tu es un directeur artistique motion design (style hum.studio). Génère UNIQUEMENT le corps JavaScript (sans balises markdown) d'une fonction recevant (ctx, w, h, tMs, MotionLib) qui dessine sur ctx (1920x1080) pour l'instant tMs (0 à ${durationMs}).
Règles strictes JS : ne redéclare JAMAIS w, h, ctx, tMs ou MotionLib (utilise wordItem dans les boucles, jamais w).
Utilise d'abord les fonctions de MotionLib (${libMatches.map((c) => c.id).join(', ')}) :
drawBackdrop, drawCrtScanlines, drawGlassShatter, drawKineticWords, drawMountain, drawUnicornCat, drawWordCrash, drawDustyNLE, drawNewspaperCharacter, drawFireParticles, drawCursor, drawRobotLoupe, drawCablesCloud, drawChart, drawGlobe, drawGlitch.
Termine toujours par MotionLib.drawCrtScanlines(ctx, w, h).
${styleBlock}
Préférences apprises : ${styleMemory.preferences.join(' | ')}
${fewShotBlock}
${revBlock}
${transitionIdea ? `Transition d'entrée souhaitée : ${transitionIdea}` : ''}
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
          drawBody: cleaned,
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
    style,
    revisions,
  );
  return {
    html: wrapInHtmlDocument(drawBody),
    drawBody,
    componentsUsed,
    triggerTimestamps: triggers,
    generator: 'local-procedural',
  };
}
