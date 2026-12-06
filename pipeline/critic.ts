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

const EXPECTED_MOTIFS: Array<{ regex: RegExp; componentId: string; hint: string }> = [
  { regex: /licorne|chat|mitrailleuse|laser/i, componentId: 'unicorn-cat-laser', hint: 'Include unicorn-cat-laser action layer' },
  { regex: /montagne|détruit/i, componentId: 'mountain-destructible', hint: 'Include mountain-destructible layer' },
  { regex: /dézoom|zoom out|téléphone/i, componentId: 'camera-zoom-out-nested', hint: 'Add continuous camera-zoom-out-nested transform' },
  { regex: /after effects|toile|araignée|poussiér/i, componentId: 'after-effects-dusty-cobwebs', hint: 'Render after-effects-dusty-cobwebs overlay' },
  { regex: /journal|panique/i, componentId: 'newspaper-character', hint: 'Render newspaper-character SVG with panic animation' },
  { regex: /flamme|feu|braise/i, componentId: 'fire-panic-particles', hint: 'Add fire-panic-particles particle system' },
  { regex: /curseur|dépose|clic/i, componentId: 'cursor-drag-drop', hint: 'Animate cursor-drag-drop motion' },
  { regex: /robot|loupe/i, componentId: 'robot-inspector-loupe', hint: 'Include robot-inspector-loupe layer' },
  { regex: /nuage|câble|cable/i, componentId: 'cloud-cables-network', hint: 'Connect cloud-cables-network beams' },
  { regex: /graphique|barre|pourcent|croissance|stat/i, componentId: 'animated-bar-chart', hint: 'Render animated-bar-chart' },
  { regex: /globe|monde|3d|planète|carte/i, componentId: 'globe-3d-wireframe', hint: 'Render globe-3d-wireframe' },
  { regex: /glitch|bug|slop/i, componentId: 'glitch-chromatic', hint: 'Add glitch-chromatic pass' },
];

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
    if (motif.regex.test(prompt) && !scene.componentsUsed.includes(motif.componentId)) {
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

  const hasSubtitles = scene.html.includes('drawKineticWords');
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
