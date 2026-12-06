import fs from 'node:fs';
import { callGemini, hasGeminiKey } from './gemini';
import type { GeneratedScene } from './sceneGenerator';
import type { RenderResult } from './renderer';
import type { WordTimestamp } from './transcriber';

export interface CritiqueScores {
  fidelity: number;
  readability: number;
  wordTiming: number;
  visualQuality: number;
  smoothness: number;
  average: number;
  fixes: string[];
  evaluator: 'gemini-multimodal' | 'local-visual-critic';
}

const EXPECTED_MOTIFS: Array<{ regex: RegExp; componentIds: string[]; hint: string }> = [
  { regex: /licorne|unicorn|chat|cat|mitrailleuse|machine gun|laser/i, componentIds: ['unicorn-cat-laser', 'unicorn-laser'], hint: 'Include unicorn-laser action layer' },
  { regex: /montagne|mountain|détruit|destroy/i, componentIds: ['mountain-destructible', 'unicorn-laser'], hint: 'Include mountain-destructible layer' },
  { regex: /dézoom|zoom out|pull back|téléphone|phone/i, componentIds: ['camera-zoom-out-nested', 'device-frame'], hint: 'Add continuous camera zoom/device layer' },
  { regex: /after effects|toile|araignée|cobweb|poussiér|dusty/i, componentIds: ['after-effects-dusty-cobwebs', 'device-frame'], hint: 'Render dusty NLE/device overlay' },
  { regex: /journal|newspaper|panique|panic/i, componentIds: ['newspaper-character', 'newspaper-panic', 'mascot-rig'], hint: 'Render character/mascot with panic animation' },
  { regex: /flamme|flame|feu|fire|braise/i, componentIds: ['fire-panic-particles', 'newspaper-panic', 'particles-burst'], hint: 'Add fire/particles system' },
  { regex: /curseur|cursor|dépose|drop|clic|click/i, componentIds: ['cursor-drag-drop', 'fake-ui-prompt', 'newspaper-panic'], hint: 'Animate cursor/UI motion' },
  { regex: /robot|loupe|magnifying/i, componentIds: ['robot-inspector-loupe', 'robot-inspector', 'mascot-rig'], hint: 'Include robot-inspector or mascot-rig layer' },
  { regex: /nuage|cloud|câble|cable/i, componentIds: ['cloud-cables-network', 'robot-inspector'], hint: 'Connect cloud-cables-network beams' },
  { regex: /graphique|barre|bar|pourcent|percent|croissance|grow|stat|chart|metric|counter|ثلاثمئة/i, componentIds: ['animated-bar-chart', 'counter-chart'], hint: 'Render animated counter/bar chart' },
  { regex: /globe|monde|world|3d|planète|planet|carte|map/i, componentIds: ['globe-3d-wireframe', 'globe-wireframe'], hint: 'Render globe-wireframe' },
  { regex: /glitch|bug|slop/i, componentIds: ['glitch-chromatic', 'light-flash', 'glass-shatter'], hint: 'Add glitch/shatter pass' },
  { regex: /chip|cpu|ram|silicon|copper/i, componentIds: ['chip-macro'], hint: 'Render chip-macro layer' },
  { regex: /terminal|code|script/i, componentIds: ['terminal-code'], hint: 'Render terminal-code layer' },
];

/**
 * Fast structural critique used during interactive UI generation when Playwright keyframes
 * are skipped or before running full visual render verification.
 */
export function critiqueSceneStructure(opts: {
  prompt: string;
  scene: GeneratedScene;
  words: WordTimestamp[];
}): CritiqueScores {
  const { prompt, scene, words } = opts;
  const fixes: string[] = [];
  let missingMotifs = 0;

  for (const motif of EXPECTED_MOTIFS) {
    if (
      motif.regex.test(prompt) &&
      !motif.componentIds.some((id) => scene.componentsUsed.includes(id))
    ) {
      missingMotifs += 1;
      fixes.push(motif.hint);
    }
  }

  const hasQuotedWords = /(?:^|[\s(])(?:'[^']{2,40}'|"[^"]{2,40}"|«[^»]{2,40}»|“[^”]{2,40}”)(?=$|[\s.,;:!?)])/.test(prompt);
  const triggerCoverage = hasQuotedWords
    ? scene.triggerTimestamps.length > 0
      ? 92
      : 62
    : words.length > 0
      ? 89
      : 74;

  if (hasQuotedWords && scene.triggerTimestamps.length === 0) {
    fixes.push('Bind quoted trigger words to wordTimestamps');
  }

  const hasSubtitles =
    scene.drawBody.includes('drawKineticWords') ||
    scene.html.includes('drawKineticWords') ||
    scene.componentsUsed.includes('kinetic-text');
  const hasDynamicMotion = /tMs|easeOut|easeInOut|__interpCamera|Math\.sin|Math\.cos/.test(scene.drawBody);
  const fidelity = Math.max(40, Math.min(96, 93 - missingMotifs * 16));
  const readability = hasSubtitles ? 91 : 76;
  const wordTiming = triggerCoverage;
  const visualQuality = scene.drawBody.length > 120 ? 92 : 76;
  const smoothness = hasDynamicMotion ? 94 : 72;
  const average = Math.round((fidelity + readability + wordTiming + visualQuality + smoothness) / 5);

  return {
    fidelity,
    readability,
    wordTiming,
    visualQuality,
    smoothness,
    average,
    fixes,
    evaluator: 'local-visual-critic',
  };
}

export async function critiqueRenderedBlock(opts: {
  prompt: string;
  scene: GeneratedScene;
  render: RenderResult;
  words: WordTimestamp[];
}): Promise<CritiqueScores> {
  const { prompt, scene, render, words } = opts;

  if (hasGeminiKey() && render.keyframePaths.length > 0) {
    try {
      const imageParts = render.keyframePaths.slice(0, 3).map((p) => ({
        inlineData: {
          mimeType: 'image/png',
          data: fs.readFileSync(p).toString('base64'),
        },
      }));
      const evalPrompt = `Évalue ces 3 images clés (début, milieu, fin) d'une animation 1080p générée pour la description :
"${prompt}"
Timestamps des mots : ${JSON.stringify(words.slice(0, 18))}
Réponds UNIQUEMENT en JSON valide :
{"fidelity":0-100,"readability":0-100,"wordTiming":0-100,"visualQuality":0-100,"smoothness":0-100,"fixes":["correction courte si score < 85"]}`;

      const raw = await callGemini([{ text: evalPrompt }, ...imageParts], { temperature: 0.1 });
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Omit<CritiqueScores, 'average' | 'evaluator'>;
        const avg = Math.round(
          (parsed.fidelity +
            parsed.readability +
            parsed.wordTiming +
            parsed.visualQuality +
            parsed.smoothness) /
            5,
        );
        return { ...parsed, average: avg, evaluator: 'gemini-multimodal' };
      }
    } catch {
      // Fall back to deterministic visual critic
    }
  }

  // Local deterministic visual & structural critic over rendered PNGs + scene coverage
  const fixes: string[] = [];
  let missingMotifs = 0;

  for (const motif of EXPECTED_MOTIFS) {
    if (
      motif.regex.test(prompt) &&
      !motif.componentIds.some((id) => scene.componentsUsed.includes(id))
    ) {
      missingMotifs += 1;
      fixes.push(motif.hint);
    }
  }

  const hasQuotedWords = /(?:^|[\s(])(?:'[^']{2,40}'|"[^"]{2,40}"|«[^»]{2,40}»|“[^”]{2,40}”)(?=$|[\s.,;:!?)])/.test(prompt);
  const triggerCoverage = hasQuotedWords
    ? scene.triggerTimestamps.length > 0
      ? 92
      : 62
    : words.length > 0
      ? 89
      : 72;

  if (hasQuotedWords && scene.triggerTimestamps.length === 0) {
    fixes.push('Bind quoted trigger words to wordTimestamps');
  }

  const hasSubtitles =
    scene.html.includes('drawKineticWords') ||
    scene.componentsUsed.includes('kinetic-text');
  const fidelity = Math.max(40, Math.min(96, 93 - missingMotifs * 16));
  const readability = hasSubtitles && render.nonBlankScore >= 80 ? 91 : 74;
  const wordTiming = triggerCoverage;
  const visualQuality = Math.min(95, render.nonBlankScore);
  const smoothness = Math.min(96, Math.max(55, render.frameMotionScore));

  if (render.frameMotionScore < 80) {
    fixes.push('Increase frame-to-frame animation delta across keyframes');
  }

  const average = Math.round(
    (fidelity + readability + wordTiming + visualQuality + smoothness) / 5,
  );

  return {
    fidelity,
    readability,
    wordTiming,
    visualQuality,
    smoothness,
    average,
    fixes,
    evaluator: 'local-visual-critic',
  };
}
