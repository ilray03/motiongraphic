import { callGemini, hasGeminiKey } from './gemini';
import { loadStyleMemory, findRelevantSolutions } from './styleMemory';
import type { WordTimestamp } from './transcriber';

export type VisualLanguage = 'A' | 'B' | 'C' | 'D';
export type TargetLanguage = 'en' | 'fr' | 'ar';
export type VideoFormat = '16:9' | '9:16' | '1:1';
export type AnchorKind = 'screen' | 'chip' | 'card' | 'orb' | 'mascot' | 'text' | 'frame';
export type TransitionType =
  | 'zoom-through'
  | 'pull-back-reveal'
  | 'match-cut'
  | 'whip-pan-blur'
  | 'object-sweep'
  | 'glass-shatter'
  | 'ui-dive';

export type DslComponentId =
  | 'parallax-backdrop'
  | 'kinetic-text'
  | 'hud-glass-panel'
  | 'mascot-rig'
  | 'chip-macro'
  | 'terminal-code'
  | 'fake-ui-prompt'
  | 'fake-ui-timeline'
  | 'fake-ui-notifications'
  | 'device-frame'
  | 'particles-burst'
  | 'glass-shatter'
  | 'light-flash'
  | 'counter-chart'
  | 'globe-wireframe'
  | 'newspaper-panic'
  | 'unicorn-laser'
  | 'robot-inspector'
  | 'flow-media';

export interface SceneAnchor {
  kind: AnchorKind;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  color: string;
  label?: string;
}

export interface CameraKeyframe {
  atFrac: number; // 0..1
  zoom: number; // e.g. 0.9 .. 2.4
  panX: number; // normalized -0.4..0.4
  panY: number; // normalized -0.4..0.4
  rotDeg?: number;
}

export interface DslLayer {
  id: string;
  component: DslComponentId;
  startMs: number;
  endMs: number;
  zDepth: number; // 0 (bg) .. 3 (fg) for 2.5D parallax
  triggerWord?: string;
  triggerMs?: number;
  params: Record<string, unknown>;
}

export interface DslSfxCue {
  kind: 'whoosh' | 'impact' | 'click' | 'typing' | 'riser' | 'ding' | 'confetti' | 'laser';
  atMs: number;
  volume?: number;
}

export interface SceneDsl {
  schemaVersion: 'motionforge.dsl/1';
  blockId: string;
  language: TargetLanguage;
  format: VideoFormat;
  visualLanguage: VisualLanguage;
  durationMs: number;
  oneSentenceIdea: string;
  hitWords: string[];
  entryAnchor: SceneAnchor;
  exitAnchor: SceneAnchor;
  overlapMs: number; // >= 400ms
  transition: TransitionType;
  camera: {
    mode: 'push-in' | 'pull-back' | 'drift' | 'pan' | 'shake' | 'orbit';
    intensity: number; // 0.1..1.0
    motionBlur: boolean;
    keyframes: CameraKeyframe[];
  };
  layers: DslLayer[];
  sfxCues: DslSfxCue[];
}

export const VALID_COMPONENTS = new Set<DslComponentId>([
  'parallax-backdrop',
  'kinetic-text',
  'hud-glass-panel',
  'mascot-rig',
  'chip-macro',
  'terminal-code',
  'fake-ui-prompt',
  'fake-ui-timeline',
  'fake-ui-notifications',
  'device-frame',
  'particles-burst',
  'glass-shatter',
  'light-flash',
  'counter-chart',
  'globe-wireframe',
  'newspaper-panic',
  'unicorn-laser',
  'robot-inspector',
  'flow-media',
]);

export const VALID_TRANSITIONS = new Set<TransitionType>([
  'zoom-through',
  'pull-back-reveal',
  'match-cut',
  'whip-pan-blur',
  'object-sweep',
  'glass-shatter',
  'ui-dive',
]);

export const SCENE_DSL_JSON_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'MotionForgeSceneDslV1',
  type: 'object',
  required: [
    'schemaVersion',
    'blockId',
    'language',
    'format',
    'visualLanguage',
    'durationMs',
    'oneSentenceIdea',
    'hitWords',
    'entryAnchor',
    'exitAnchor',
    'overlapMs',
    'transition',
    'camera',
    'layers',
    'sfxCues',
  ],
  properties: {
    schemaVersion: { const: 'motionforge.dsl/1' },
    blockId: { type: 'string', minLength: 1 },
    language: { enum: ['en', 'fr', 'ar'] },
    format: { enum: ['16:9', '9:16', '1:1'] },
    visualLanguage: { enum: ['A', 'B', 'C', 'D'] },
    durationMs: { type: 'number', minimum: 600 },
    oneSentenceIdea: { type: 'string', minLength: 8 },
    hitWords: { type: 'array', items: { type: 'string' } },
    overlapMs: { type: 'number', minimum: 400, maximum: 900 },
    transition: { enum: [...VALID_TRANSITIONS] },
    camera: {
      type: 'object',
      required: ['mode', 'intensity', 'motionBlur', 'keyframes'],
    },
    layers: { type: 'array', minItems: 2 },
    sfxCues: { type: 'array' },
  },
} as const;

export const VISUAL_LANGUAGE_PALETTES: Record<
  VisualLanguage,
  { name: string; bg: string; bg2: string; accent: string; secondary: string; bad: string; fg: string }
> = {
  A: {
    name: 'Neon HUD Explainer',
    bg: '#060A18',
    bg2: '#0E1734',
    accent: '#38BDF8',
    secondary: '#FACC15',
    bad: '#F97316',
    fg: '#F1F5F9',
  },
  B: {
    name: 'Cinematic Gold',
    bg: '#070608',
    bg2: '#17110B',
    accent: '#F59E0B',
    secondary: '#FCD34D',
    bad: '#EF4444',
    fg: '#F8FAFC',
  },
  C: {
    name: 'Perspective Fake UI',
    bg: '#090714',
    bg2: '#181330',
    accent: '#818CF8',
    secondary: '#FACC15',
    bad: '#FB7185',
    fg: '#F5F3FF',
  },
  D: {
    name: 'Pop Device Inserts',
    bg: '#0B0D14',
    bg2: '#1A2033',
    accent: '#38BDF8',
    secondary: '#FACC15',
    bad: '#F43F5E',
    fg: '#FFFFFF',
  },
};

/**
 * Validates a Scene DSL payload against MotionForge structural and quality-gate rules.
 */
export function validateSceneDsl(candidate: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!candidate || typeof candidate !== 'object') {
    return { valid: false, errors: ['Root DSL value must be a JSON object'] };
  }
  const d = candidate as Partial<SceneDsl>;

  if (d.schemaVersion !== 'motionforge.dsl/1') errors.push('schemaVersion must be "motionforge.dsl/1"');
  if (!d.blockId || typeof d.blockId !== 'string') errors.push('blockId is required');
  if (!['en', 'fr', 'ar'].includes(String(d.language))) errors.push('language must be en, fr, or ar');
  if (!['16:9', '9:16', '1:1'].includes(String(d.format))) errors.push('format must be 16:9, 9:16, or 1:1');
  if (!['A', 'B', 'C', 'D'].includes(String(d.visualLanguage))) errors.push('visualLanguage must be A, B, C, or D');
  if (typeof d.durationMs !== 'number' || d.durationMs < 600) errors.push('durationMs must be >= 600');
  if (!d.oneSentenceIdea || d.oneSentenceIdea.trim().length < 8) errors.push('oneSentenceIdea must be >= 8 chars');
  if (!Array.isArray(d.hitWords)) errors.push('hitWords must be an array');
  if (typeof d.overlapMs !== 'number' || d.overlapMs < 400 || d.overlapMs > 900) {
    errors.push('overlapMs must be between 400 and 900 ms for continuous flow');
  }
  if (!VALID_TRANSITIONS.has(d.transition as TransitionType)) {
    errors.push(`transition must be one of ${[...VALID_TRANSITIONS].join(', ')}`);
  }

  for (const anchorKey of ['entryAnchor', 'exitAnchor'] as const) {
    const a = d[anchorKey];
    if (!a || typeof a !== 'object') {
      errors.push(`${anchorKey} is required`);
    } else {
      if (typeof a.x !== 'number' || a.x < 0 || a.x > 1) errors.push(`${anchorKey}.x must be 0..1`);
      if (typeof a.y !== 'number' || a.y < 0 || a.y > 1) errors.push(`${anchorKey}.y must be 0..1`);
      if (typeof a.color !== 'string' || !a.color) errors.push(`${anchorKey}.color is required`);
    }
  }

  if (!d.camera || !Array.isArray(d.camera.keyframes) || d.camera.keyframes.length < 2) {
    errors.push('camera.keyframes must have at least 2 keyframes to prevent static segments');
  } else {
    const kfs = d.camera.keyframes;
    const zoomDelta = Math.abs(kfs[kfs.length - 1].zoom - kfs[0].zoom);
    const panDelta =
      Math.abs(kfs[kfs.length - 1].panX - kfs[0].panX) +
      Math.abs(kfs[kfs.length - 1].panY - kfs[0].panY);
    if (zoomDelta < 0.02 && panDelta < 0.015) {
      errors.push('camera must move continuously (zoomDelta >= 0.02 or panDelta >= 0.015)');
    }
  }

  if (!Array.isArray(d.layers) || d.layers.length < 2) {
    errors.push('layers must include at least 2 layers (backdrop + foreground/typography)');
  } else {
    d.layers.forEach((l, idx) => {
      if (!l || typeof l !== 'object') {
        errors.push(`layers[${idx}] must be an object`);
        return;
      }
      if (!VALID_COMPONENTS.has(l.component)) {
        errors.push(`layers[${idx}].component "${String(l.component)}" is not in component registry`);
      }
      if (typeof l.startMs !== 'number' || typeof l.endMs !== 'number' || l.endMs <= l.startMs) {
        errors.push(`layers[${idx}] must have valid startMs < endMs`);
      }
    });
  }

  if (!Array.isArray(d.sfxCues)) {
    errors.push('sfxCues must be an array');
  }

  return { valid: errors.length === 0, errors };
}

function detectVisualLanguage(prompt: string, fallback: VisualLanguage = 'A'): VisualLanguage {
  const lower = prompt.toLowerCase();
  if (/prompt|ui|timeline|notif|dashboard|terminal|interface|figma|after effects/.test(lower)) return 'C';
  if (/phone|console|game|anime|pixel|device|monitor|pop|badge/.test(lower)) return 'D';
  if (/cinematic|film|gold|vignette|story|dramatic|journal|newspaper/.test(lower)) return 'B';
  if (/cpu|ram|chip|hud|server|cloud|network|code|robot|security|hack|ai/.test(lower)) return 'A';
  return fallback;
}

function pickTransition(prompt: string, idx: number, prevAnchor?: SceneAnchor): TransitionType {
  const lower = prompt.toLowerCase();
  if (/pull back|zoom out|dézoom|legacy|after effects|inside/.test(lower)) return 'pull-back-reveal';
  if (/shatter|explosion|destroy|crash|impact|détruit/.test(lower)) return 'glass-shatter';
  if (/ui|prompt|timeline|interface/.test(lower)) return 'ui-dive';
  if (/chip|zoom|dive|screen|eye/.test(lower)) return 'zoom-through';
  if (prevAnchor) return idx % 2 === 0 ? 'match-cut' : 'whip-pan-blur';
  return 'zoom-through';
}

function resolveHitWordMs(
  word: string,
  words: WordTimestamp[],
  fallbackMs: number,
): number {
  const clean = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!clean) return fallbackMs;
  const hit = words.find((w) =>
    w.word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').includes(clean),
  );
  return hit ? hit.startMs : fallbackMs;
}

/**
 * Deterministic, schema-valid Scene DSL builder driven by STYLE_BIBLE.md rules.
 */
export function buildDeterministicSceneDsl(opts: {
  blockId: string;
  order?: number;
  spokenText: string;
  prompt?: string;
  durationMs: number;
  words: WordTimestamp[];
  language?: TargetLanguage;
  format?: VideoFormat;
  visualLanguage?: VisualLanguage;
  prevExitAnchor?: SceneAnchor;
  revisions?: Array<{ atS: number; text: string }>;
  flowMediaPath?: string;
}): SceneDsl {
  const {
    blockId,
    order = 0,
    spokenText,
    prompt = spokenText,
    durationMs,
    words,
    language = 'en',
    format = '16:9',
    prevExitAnchor,
    revisions = [],
    flowMediaPath,
  } = opts;

  const combined = `${prompt} ${revisions.map((r) => r.text).join(' ')}`;
  const lower = combined.toLowerCase();
  const visualLanguage = opts.visualLanguage || detectVisualLanguage(combined, 'A');
  const pal = VISUAL_LANGUAGE_PALETTES[visualLanguage];
  const transition = pickTransition(combined, order, prevExitAnchor);

  // Extract quoted hitWords or pick salient content words
  const quoted: string[] = [];
  const qRe = /["'«“]([^"'»”]{2,32})["'»”]/g;
  let m: RegExpExecArray | null;
  while ((m = qRe.exec(combined)) !== null) {
    quoted.push(m[1].trim());
  }
  const hitWords =
    quoted.length > 0
      ? quoted.slice(0, 3)
      : words
          .map((w) => w.word.replace(/[^\p{L}\p{N}-]/gu, ''))
          .filter((w) => w.length >= 4)
          .slice(0, 2);
  if (hitWords.length === 0) hitWords.push(words[0]?.word || 'Focus');

  const hit1Ms = resolveHitWordMs(hitWords[0], words, Math.round(durationMs * 0.35));
  const hit2Ms = resolveHitWordMs(hitWords[1] || hitWords[0], words, Math.round(durationMs * 0.68));

  const entryAnchor: SceneAnchor = prevExitAnchor
    ? { ...prevExitAnchor }
    : { kind: 'card', x: 0.5, y: 0.46, color: pal.accent, label: hitWords[0] };

  const exitAnchor: SceneAnchor = {
    kind: /chip|cpu|ram/.test(lower)
      ? 'chip'
      : /phone|device|console|monitor/.test(lower)
        ? 'screen'
        : /robot|mascot|journal|newspaper/.test(lower)
          ? 'mascot'
          : 'card',
    x: 0.5,
    y: 0.48,
    color: pal.secondary,
    label: hitWords[hitWords.length - 1],
  };

  const layers: DslLayer[] = [
    {
      id: `${blockId}-bg`,
      component: 'parallax-backdrop',
      startMs: 0,
      endMs: durationMs,
      zDepth: 0,
      params: { visualLanguage, bg: pal.bg, bg2: pal.bg2, accent: pal.accent },
    },
  ];

  if (flowMediaPath) {
    layers.push({
      id: `${blockId}-flow`,
      component: 'flow-media',
      startMs: 0,
      endMs: durationMs,
      zDepth: 0.8,
      params: { mediaPath: flowMediaPath, borderColor: pal.accent },
    });
  }

  // Visual component matching (supports EN, FR, AR triggers)
  if (/chip|cpu|ram|circuit|trace|hardware|معالج|رقاقة/.test(lower)) {
    layers.push({
      id: `${blockId}-chip`,
      component: 'chip-macro',
      startMs: 100,
      endMs: durationMs,
      zDepth: 1.2,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: { accent: pal.accent, pulseColor: pal.secondary, label: 'CORE_AI' },
    });
  }

  if (/terminal|code|script|command|json|كود|برمجة/.test(lower)) {
    layers.push({
      id: `${blockId}-term`,
      component: 'terminal-code',
      startMs: 160,
      endMs: durationMs,
      zDepth: 1.5,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: { keyword: hitWords[0], accent: pal.secondary },
    });
  }

  if (/prompt|ui|interface|timeline|notif|progress|واجهة/.test(lower)) {
    layers.push({
      id: `${blockId}-ui`,
      component: /timeline/.test(lower)
        ? 'fake-ui-timeline'
        : /notif/.test(lower)
          ? 'fake-ui-notifications'
          : 'fake-ui-prompt',
      startMs: 120,
      endMs: durationMs,
      zDepth: 1.7,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: { accent: pal.accent, keyword: hitWords[0], tiltDeg: -7 },
    });
  }

  if (/phone|console|monitor|device|after effects|legacy|هاتف|شاشة/.test(lower)) {
    layers.push({
      id: `${blockId}-device`,
      component: 'device-frame',
      startMs: 80,
      endMs: durationMs,
      zDepth: 1.5,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: {
        device: /console/.test(lower) ? 'console' : /monitor|after effects/.test(lower) ? 'monitor' : 'phone',
        outlineColor: pal.accent,
        label: hitWords[0],
      },
    });
  }

  if (/journal|newspaper|flamme|flame|fire|panic|panique/.test(lower)) {
    layers.push({
      id: `${blockId}-news`,
      component: 'newspaper-panic',
      startMs: 80,
      endMs: durationMs,
      zDepth: 1.8,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: {
        panicAtMs: hit1Ms,
        hasMustache: /mustache|moustache/.test(lower),
      },
    });
  }

  if (/licorne|unicorn|laser|montagne|mountain/.test(lower)) {
    layers.push({
      id: `${blockId}-uni`,
      component: 'unicorn-laser',
      startMs: 120,
      endMs: durationMs,
      zDepth: 1.9,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: { crackAtMs: hit1Ms, destroyAtMs: hit2Ms, word1: hitWords[0], word2: hitWords[1] || hitWords[0] },
    });
  }

  if (/mascot|happy|sad|angry|robot|agent|ai|ذكاء|روبوت/.test(lower)) {
    const emotion = /panic|fear|error|bad|danger|خطر/.test(lower)
      ? 'panic'
      : /win|success|happy|great|نجاح/.test(lower)
        ? 'happy'
        : /proud|cool|surpass/.test(lower)
          ? 'proud'
          : 'curious';
    layers.push({
      id: `${blockId}-mascot`,
      component: /loupe|inspect/.test(lower) ? 'robot-inspector' : 'mascot-rig',
      startMs: 180,
      endMs: durationMs,
      zDepth: 2.0,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: {
        emotion,
        accent: pal.accent,
        badColor: pal.bad,
        hasMustache: /mustache|moustache/.test(lower),
      },
    });
  }

  if (/chart|bar|percent|%|stat|grow|metric|million|billion|أرقام|نسبة|مليون/.test(lower)) {
    layers.push({
      id: `${blockId}-chart`,
      component: 'counter-chart',
      startMs: 160,
      endMs: durationMs,
      zDepth: 1.6,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: { accent: pal.secondary, values: [0.28, 0.45, 0.41, 0.68, 0.86, 1.0], label: hitWords[0] },
    });
  }

  if (/globe|world|global|language|cloud|internet|عالم|لغات/.test(lower)) {
    layers.push({
      id: `${blockId}-globe`,
      component: 'globe-wireframe',
      startMs: 100,
      endMs: durationMs,
      zDepth: 1.4,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: { accent: pal.accent },
    });
  }

  // Only add HUD glass panel as hero when no specialized hero component matched
  if (layers.length < 2) {
    layers.push({
      id: `${blockId}-hud`,
      component: 'hud-glass-panel',
      startMs: 140,
      endMs: durationMs,
      zDepth: 1.6,
      triggerWord: hitWords[0],
      triggerMs: hit1Ms,
      params: {
        title: hitWords[0].toUpperCase(),
        subtitle: spokenText.length > 42 ? spokenText.slice(0, 42).replace(/\s+\S*$/, '') : spokenText,
        accent: pal.accent,
        badColor: pal.bad,
        isWarning: /bad|error|fail|warning|bug|danger/.test(lower),
      },
    });
  }

  // Scheduled particle burst / flash event at hit word to guarantee rhythm >= 0.8 events/s
  layers.push({
    id: `${blockId}-burst`,
    component: transition === 'glass-shatter' ? 'glass-shatter' : 'particles-burst',
    startMs: Math.max(250, hit1Ms),
    endMs: Math.min(durationMs, Math.max(250, hit1Ms) + 1200),
    zDepth: 2.4,
    triggerWord: hitWords[0],
    triggerMs: hit1Ms,
    params: {
      color: pal.secondary,
      accent: pal.accent,
      mode: /success|win|confetti|perfect|نجاح/.test(lower) ? 'confetti' : 'sparks',
    },
  });

  // Always include word-synced kinetic typography/subtitles with RTL awareness
  layers.push({
    id: `${blockId}-text`,
    component: 'kinetic-text',
    startMs: 0,
    endMs: durationMs,
    zDepth: 2.8,
    triggerWord: hitWords[0],
    triggerMs: hit1Ms,
    params: {
      language,
      rtl: language === 'ar',
      accent: pal.secondary,
      fg: pal.fg,
      hitWords,
      bigger: /bigger|larger|plus grand/.test(lower),
    },
  });

  // Camera keyframes (never static > 0.5s)
  const camMode =
    transition === 'pull-back-reveal'
      ? 'pull-back'
      : transition === 'glass-shatter'
        ? 'shake'
        : order % 3 === 1
          ? 'drift'
          : 'push-in';

  const keyframes: CameraKeyframe[] =
    camMode === 'pull-back'
      ? [
          { atFrac: 0, zoom: 1.45, panX: 0, panY: 0 },
          { atFrac: 0.45, zoom: 1.15, panX: 0.015, panY: -0.01 },
          { atFrac: 1, zoom: 1.0, panX: 0, panY: 0 },
        ]
      : camMode === 'drift'
        ? [
            { atFrac: 0, zoom: 1.02, panX: -0.025, panY: 0.01 },
            { atFrac: 0.5, zoom: 1.07, panX: 0.015, panY: -0.01 },
            { atFrac: 1, zoom: 1.12, panX: 0.03, panY: 0.005 },
          ]
        : [
            { atFrac: 0, zoom: 1.0, panX: 0, panY: 0 },
            { atFrac: 0.5, zoom: 1.07, panX: -0.012, panY: 0.008 },
            { atFrac: 1, zoom: 1.14, panX: 0.01, panY: -0.006 },
          ];

  const sfxCues: DslSfxCue[] = [
    { kind: 'whoosh', atMs: 40, volume: 0.65 },
    {
      kind: transition === 'glass-shatter' ? 'impact' : 'riser',
      atMs: Math.max(180, hit1Ms - 140),
      volume: 0.72,
    },
    { kind: 'click', atMs: Math.min(durationMs - 120, hit2Ms), volume: 0.55 },
  ];

  return {
    schemaVersion: 'motionforge.dsl/1',
    blockId,
    language,
    format,
    visualLanguage,
    durationMs,
    oneSentenceIdea: prompt,
    hitWords,
    entryAnchor,
    exitAnchor,
    overlapMs: 500,
    transition,
    camera: {
      mode: camMode,
      intensity: 0.65,
      motionBlur: true,
      keyframes,
    },
    layers,
    sfxCues,
  };
}

/**
 * Repairs a broken DSL candidate either via Gemini re-prompting with validator errors
 * or deterministically if offline/failed.
 */
export async function repairSceneDsl(
  candidate: unknown,
  errors: string[],
  fallbackOpts: Parameters<typeof buildDeterministicSceneDsl>[0],
  allowLlm = true,
): Promise<SceneDsl> {
  if (allowLlm && hasGeminiKey()) {
    try {
      const repairPrompt = `Fix this MotionForge Scene DSL JSON so it passes validation.
Validator errors:
${errors.map((e) => `- ${e}`).join('\n')}

Return ONLY valid JSON matching schemaVersion "motionforge.dsl/1" (overlapMs >= 400, >= 2 moving camera keyframes, >= 2 valid layers).
Broken JSON:
${JSON.stringify(candidate)}`;
      const raw = await callGemini([{ text: repairPrompt }], { temperature: 0.1 });
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as unknown;
        const check = validateSceneDsl(parsed);
        if (check.valid) return parsed as SceneDsl;
      }
    } catch {
      // Fall through to deterministic repair
    }
  }

  const base = buildDeterministicSceneDsl(fallbackOpts);
  if (candidate && typeof candidate === 'object') {
    const partial = candidate as Partial<SceneDsl>;
    const repaired: SceneDsl = {
      ...base,
      ...partial,
      schemaVersion: 'motionforge.dsl/1',
      overlapMs:
        typeof partial.overlapMs === 'number' && partial.overlapMs >= 400 && partial.overlapMs <= 900
          ? partial.overlapMs
          : base.overlapMs,
      transition: VALID_TRANSITIONS.has(partial.transition as TransitionType)
        ? (partial.transition as TransitionType)
        : base.transition,
      camera:
        partial.camera &&
        Array.isArray(partial.camera.keyframes) &&
        partial.camera.keyframes.length >= 2
          ? partial.camera
          : base.camera,
      layers:
        Array.isArray(partial.layers) &&
        partial.layers.length >= 2 &&
        partial.layers.every((l) => l && VALID_COMPONENTS.has(l.component))
          ? partial.layers
          : base.layers,
      sfxCues: Array.isArray(partial.sfxCues) ? partial.sfxCues : base.sfxCues,
    };
    const check = validateSceneDsl(repaired);
    if (check.valid) return repaired;
  }
  return base;
}

/**
 * Generates and validates a Scene DSL block via Gemini (if available) with automatic
 * validator + repair loop, falling back cleanly to the deterministic DSL builder.
 */
export async function generateValidatedSceneDsl(
  opts: Parameters<typeof buildDeterministicSceneDsl>[0] & { forceLocal?: boolean },
): Promise<{ dsl: SceneDsl; generator: 'gemini-dsl' | 'deterministic-dsl'; repaired: boolean }> {
  if (!opts.forceLocal && hasGeminiKey()) {
    try {
      const mem = loadStyleMemory();
      const sols = findRelevantSolutions(opts.prompt || opts.spokenText, 2);
      const sysPrompt = `You are a MotionForge Scene Director. Output ONLY valid JSON matching schemaVersion "motionforge.dsl/1".
NEVER write animation code. Output declarative layers from: ${[...VALID_COMPONENTS].join(', ')}.
Visual Language: ${opts.visualLanguage || detectVisualLanguage(opts.prompt || opts.spokenText)} (A=Neon HUD, B=Cinematic, C=Perspective Fake UI, D=Pop Inserts).
Duration: ${opts.durationMs}ms. Language: ${opts.language || 'en'}. Format: ${opts.format || '16:9'}.
Entry anchor: ${JSON.stringify(opts.prevExitAnchor || { kind: 'card', x: 0.5, y: 0.48, color: '#38BDF8' })}.
Style preferences: ${mem.preferences.slice(0, 5).join(' | ')}
Top patterns: ${sols.map((s) => `${s.prompt} (${s.componentsUsed.join(',')})`).join(' ; ')}
Word timestamps: ${JSON.stringify(opts.words.slice(0, 22))}
Script: "${opts.spokenText}"
Visual idea: "${opts.prompt || opts.spokenText}"
Constraints: overlapMs between 400 and 800; camera.keyframes must move continuously (>=2 keyframes); include kinetic-text layer.`;

      const raw = await callGemini([{ text: sysPrompt }], { temperature: 0.35 });
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as unknown;
        const check = validateSceneDsl(parsed);
        if (check.valid) {
          return { dsl: parsed as SceneDsl, generator: 'gemini-dsl', repaired: false };
        }
        const repaired = await repairSceneDsl(parsed, check.errors, opts, true);
        return { dsl: repaired, generator: 'gemini-dsl', repaired: true };
      }
    } catch {
      // Fall back to deterministic DSL
    }
  }

  const dsl = buildDeterministicSceneDsl(opts);
  return { dsl, generator: 'deterministic-dsl', repaired: false };
}

/**
 * Exports a ready-to-paste English Google Flow prompt per block (strictly no speech/subtitles/text).
 */
export function exportGoogleFlowPrompt(dsl: SceneDsl): string {
  const pal = VISUAL_LANGUAGE_PALETTES[dsl.visualLanguage];
  const camDesc =
    dsl.camera.mode === 'pull-back'
      ? 'smooth continuous pull-back camera reveal'
      : dsl.camera.mode === 'shake'
        ? 'dynamic camera push-in with brief micro-shake on impact'
        : 'smooth continuous 2.5D parallax push-in camera move';
  // Strip any Arabic/non-ASCII text to guarantee AI-generated video never renders broken text
  const asciiIdea = dsl.oneSentenceIdea.replace(/[^\x20-\x7E]/g, '').trim() || 'High-tech motion graphics visual';
  return [
    `[${dsl.blockId} | ${dsl.format} | ${(dsl.durationMs / 1000).toFixed(1)}s | Style ${dsl.visualLanguage}: ${pal.name}]`,
    `Visual: ${asciiIdea}.`,
    `Camera: ${camDesc}, transition "${dsl.transition}" (${dsl.overlapMs}ms overlap).`,
    `Entry anchor: ${dsl.entryAnchor.kind} (${dsl.entryAnchor.color}) at (${dsl.entryAnchor.x}, ${dsl.entryAnchor.y}).`,
    `Exit anchor: ${dsl.exitAnchor.kind} (${dsl.exitAnchor.color}) at (${dsl.exitAnchor.x}, ${dsl.exitAnchor.y}).`,
    `Lighting & palette: ${pal.bg} backdrop, ${pal.accent} rim light, ${pal.secondary} accent highlights.`,
    `Sound cue: ${dsl.sfxCues.map((s) => `${s.kind} @ ${(s.atMs / 1000).toFixed(2)}s`).join(', ')}.`,
    `Strict constraint: no speech, no subtitles, no text, no watermarks.`,
  ].join(' ');
}
