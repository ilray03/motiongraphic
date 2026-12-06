import fs from 'node:fs';
import { callGemini, hasGeminiKey } from './gemini';
import type { GeneratedScene } from './sceneGenerator';
import type { RenderResult } from './renderer';
import type { WordTimestamp } from './transcriber';
import { extractScriptKeywords, type DslComponentId } from './sceneDsl';

export interface CritiqueScores {
  fidelity: number;
  readability: number;
  wordTiming: number;
  visualQuality: number;
  smoothness: number;
  average: number;
  fixes: string[];
  evaluator: 'gemini-multimodal' | 'local-visual-critic';
  fallbackUsed?: boolean;
  fallbackReason?: string;
  keywordsChecked?: string[];
}

const EXPECTED_MOTIFS: Array<{ regex: RegExp; componentIds: string[]; hint: string }> = [
  { regex: /\b(licorne|unicorn|chat|cat|mitrailleuse|machine gun|laser)\b/i, componentIds: ['unicorn-cat-laser', 'unicorn-laser'], hint: 'Include unicorn-laser action layer' },
  { regex: /\b(montagne|mountain|détruit|destroy)\b/i, componentIds: ['mountain-destructible', 'unicorn-laser'], hint: 'Include mountain-destructible layer' },
  { regex: /\b(dézoom|zoom out|pull back|téléphone|phone|smartphone)\b/i, componentIds: ['camera-zoom-out-nested', 'device-frame'], hint: 'Add continuous camera zoom/device layer' },
  { regex: /\b(after effects|toile|araignée|cobweb|cobwebs|poussiér|dusty)\b/i, componentIds: ['after-effects-dusty-cobwebs', 'device-frame'], hint: 'Render dusty NLE/device overlay' },
  { regex: /\b(journal|newspaper|panique|panic|panicking)\b/i, componentIds: ['newspaper-character', 'newspaper-panic', 'mascot-rig'], hint: 'Render character/mascot with panic animation' },
  { regex: /\b(flamme|flame|feu|fire|braise)\b/i, componentIds: ['fire-panic-particles', 'newspaper-panic', 'particles-burst'], hint: 'Add fire/particles system' },
  { regex: /\b(curseur|cursor|dépose|drop|clic|click)\b/i, componentIds: ['cursor-drag-drop', 'fake-ui-prompt', 'newspaper-panic'], hint: 'Animate cursor/UI motion' },
  { regex: /\b(robot|loupe|magnifying)\b/i, componentIds: ['robot-inspector-loupe', 'robot-inspector', 'mascot-rig'], hint: 'Include robot-inspector or mascot-rig layer' },
  { regex: /\b(nuage|cloud|câble|cable|cables)\b/i, componentIds: ['cloud-cables-network', 'robot-inspector'], hint: 'Connect cloud-cables-network beams' },
  { regex: /\b(graphique|barre|bar|bars|pourcent|percent|croissance|grow|stat|chart|metric|counter)\b|ثلاثمئة/i, componentIds: ['animated-bar-chart', 'counter-chart'], hint: 'Render animated counter/bar chart' },
  { regex: /\b(globe|monde|world|3d|planète|planet|carte|map)\b/i, componentIds: ['globe-3d-wireframe', 'globe-wireframe'], hint: 'Render globe-wireframe' },
  { regex: /\b(glitch|bug|slop)\b/i, componentIds: ['glitch-chromatic', 'light-flash', 'glass-shatter'], hint: 'Add glitch/shatter pass' },
  { regex: /\b(chip|cpu|ram|silicon|copper)\b/i, componentIds: ['chip-macro'], hint: 'Render chip-macro layer' },
  { regex: /\b(terminal|code|script)\b/i, componentIds: ['terminal-code'], hint: 'Render terminal-code layer' },
  { regex: /\b(notification|notifications|notif|card|cards)\b/i, componentIds: ['fake-ui-notifications'], hint: 'Render fake-ui-notifications stack' },
  { regex: /\b(prompt|timeline)\b/i, componentIds: ['fake-ui-prompt', 'fake-ui-timeline', 'robot-inspector'], hint: 'Render perspective fake-ui prompt or timeline' },
  { regex: /\b(mascot|mascotte)\b/i, componentIds: ['mascot-rig'], hint: 'Render mascot-rig character' },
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
  spokenText?: string;
  scene: GeneratedScene;
  render: RenderResult;
  words: WordTimestamp[];
  previousHeroComponent?: DslComponentId;
  currentHeroComponent?: DslComponentId;
}): Promise<CritiqueScores> {
  const {
    prompt,
    spokenText = prompt,
    scene,
    render,
    words,
    previousHeroComponent,
    currentHeroComponent,
  } = opts;
  const keywords = extractScriptKeywords(spokenText, 4);
  let fallbackReason: string | undefined;

  if (hasGeminiKey() && render.keyframePaths.length > 0) {
    try {
      const imageParts = render.keyframePaths.slice(0, 3).map((p) => ({
        inlineData: {
          mimeType: 'image/png',
          data: fs.readFileSync(p).toString('base64'),
        },
      }));
      const evalPrompt = `Evaluate these 3 keyframes (start, middle, end) of a 1080p motion-design block for:
Prompt: "${prompt}"
Spoken text: "${spokenText}"
Key nouns/verbs that MUST be visually represented: ${JSON.stringify(keywords)}
Word timestamps: ${JSON.stringify(words.slice(0, 18))}
Respond ONLY with valid JSON:
{"fidelity":0-100,"readability":0-100,"wordTiming":0-100,"visualQuality":0-100,"smoothness":0-100,"missingKeywords":["any keyword not visible"],"fixes":["short fix if score < 85"]}`;

      const raw = await callGemini([{ text: evalPrompt }, ...imageParts], { temperature: 0.1 });
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Omit<CritiqueScores, 'average' | 'evaluator'> & {
          missingKeywords?: string[];
        };
        const avg = Math.round(
          (parsed.fidelity +
            parsed.readability +
            parsed.wordTiming +
            parsed.visualQuality +
            parsed.smoothness) /
            5,
        );
        return {
          ...parsed,
          average: avg,
          evaluator: 'gemini-multimodal',
          fallbackUsed: false,
          keywordsChecked: keywords,
        };
      }
      fallbackReason = 'Gemini multimodal returned non-JSON response';
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err);
    }
  } else {
    fallbackReason = hasGeminiKey()
      ? 'No rendered keyframe PNGs provided'
      : 'GEMINI_API_KEY not configured in .env';
  }

  // Deterministic rendered-frame & semantic noun/verb check (explicitly flagged fallbackUsed: true)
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

  if (previousHeroComponent && currentHeroComponent && previousHeroComponent === currentHeroComponent) {
    missingMotifs += 1;
    fixes.push(`Hero component "${currentHeroComponent}" repeated from previous block`);
  }

  const hay = `${scene.drawBody} ${scene.html}`.toLowerCase();
  const missingKeywords = keywords.filter((kw) => !hay.includes(kw.toLowerCase()));
  if (missingKeywords.length > 0) {
    fixes.push(`Missing script keywords in scene: ${missingKeywords.join(', ')}`);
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
  const fidelity = Math.max(40, Math.min(96, 93 - missingMotifs * 16 - missingKeywords.length * 8));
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
    fallbackUsed: true,
    fallbackReason,
    keywordsChecked: keywords,
  };
}
