import type {
  CutSegment,
  SfxEvent,
  StoryboardBlock,
  StylePreset,
  WordTiming,
} from '../types/project';

export interface PipelineStatus {
  available: boolean;
  hasGeminiKey: boolean;
  model: string;
  componentsCount: number;
  styleMemoryCount: number;
  topSolutionsCount: number;
}

export interface StyleMemorySnapshot {
  preferences: string[];
  topSolutions: Array<{
    prompt: string;
    score: number;
    componentsUsed: string[];
    summary: string;
    recordedAt: string;
  }>;
  userFeedbackHistory: Array<{
    blockId: string;
    feedback: string;
    atS?: number;
    recordedAt: string;
  }>;
}

export interface GeneratedBlockResponse {
  html: string;
  drawBody: string;
  componentsUsed: string[];
  triggerTimestamps: Array<{ word: string; ms: number }>;
  generator: 'gemini' | 'local-procedural' | 'gemini-dsl' | 'deterministic-dsl';
  cacheKey?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  heroComponent?: string;
  flowPrompt?: string;
  dsl?: Record<string, unknown>;
  qualityGate?: {
    passed: boolean;
    eventsPerSecond: number;
    hardCutCount: number;
    wordHitOffsetMaxFrames: number;
    failures: string[];
  };
  words: WordTiming[];
  attempts: number;
  critique: {
    fidelity: number;
    readability: number;
    wordTiming: number;
    visualQuality: number;
    smoothness: number;
    average: number;
    fixes: string[];
    evaluator: 'gemini-multimodal' | 'local-visual-critic';
  };
  styleMemory?: StyleMemorySnapshot;
}

export interface ExportMp4Response {
  filename: string;
  downloadUrl: string;
  qualityGate: {
    passed: boolean;
    hardCutCount: number;
    unintentionalHardCuts: number;
    maxStaticSpanS: number;
    eventsPerSecond: number;
    wordHitOffsetMaxFrames: number;
    measuredFps?: number;
    measuredDurationS?: number;
    failures: string[];
  };
  loudness: {
    integratedLufs: number;
    truePeakDb: number;
    passed: boolean;
  };
  referenceComparison: Array<{
    referenceFile: string;
    keyframeCount: number;
    averageEventCadenceS: number;
  }>;
  warnings: string[];
  fallbackUsed: boolean;
}

export async function fetchPipelineStatus(): Promise<PipelineStatus | null> {
  try {
    const res = await fetch('/api/pipeline/status');
    if (!res.ok) return null;
    return (await res.json()) as PipelineStatus;
  } catch {
    return null;
  }
}

export async function fetchStyleMemory(): Promise<StyleMemorySnapshot | null> {
  try {
    const res = await fetch('/api/style-memory');
    if (!res.ok) return null;
    return (await res.json()) as StyleMemorySnapshot;
  } catch {
    return null;
  }
}

export async function mutateStyleMemory(
  action: 'add' | 'remove',
  preference: string,
): Promise<StyleMemorySnapshot | null> {
  try {
    const res = await fetch('/api/style-memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, preference }),
    });
    if (!res.ok) return null;
    return (await res.json()) as StyleMemorySnapshot;
  } catch {
    return null;
  }
}

export async function generateBlockViaPipeline(
  block: StoryboardBlock,
  style: StylePreset,
  verifyVisual = false,
  opts?: { language?: string; format?: string },
): Promise<GeneratedBlockResponse | null> {
  try {
    const durationMs = Math.max(1000, Math.round((block.endS - block.startS) * 1000));
    const res = await fetch('/api/pipeline/generate-block', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        blockId: block.id,
        prompt: block.idea,
        spokenText: block.spokenText,
        durationMs,
        words: block.wordTimestamps,
        style,
        language: opts?.language === 'fr' || opts?.language === 'ar' ? opts.language : 'en',
        format: opts?.format === '9:16' || opts?.format === '1:1' ? opts.format : '16:9',
        revisions: block.revisions.map((r) => ({ atS: r.atS, text: r.text })),
        transitionIdea: block.transitionIdea,
        verifyVisual,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as GeneratedBlockResponse;
  } catch {
    return null;
  }
}

export async function reviseBlockViaPipeline(
  block: StoryboardBlock,
  style: StylePreset,
  latestRevision: { atS: number; text: string },
  opts?: { language?: string; format?: string },
): Promise<GeneratedBlockResponse | null> {
  try {
    const durationMs = Math.max(1000, Math.round((block.endS - block.startS) * 1000));
    const res = await fetch('/api/pipeline/revise-block', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        blockId: block.id,
        prompt: block.idea,
        spokenText: block.spokenText,
        durationMs,
        words: block.wordTimestamps,
        style,
        language: opts?.language === 'fr' || opts?.language === 'ar' ? opts.language : 'en',
        format: opts?.format === '9:16' || opts?.format === '1:1' ? opts.format : '16:9',
        revisions: block.revisions.map((r) => ({ atS: r.atS, text: r.text })),
        latestRevision,
        transitionIdea: block.transitionIdea,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as GeneratedBlockResponse;
  } catch {
    return null;
  }
}

export async function runMagicPipelineViaApi(opts: {
  script: string;
  segments: CutSegment[];
  style: StylePreset;
  language?: string;
  format?: string;
}): Promise<{
  blocks: StoryboardBlock[];
  sfxEvents: SfxEvent[];
  warnings?: string[];
  fallbackUsed?: boolean;
  fallbackReason?: string;
  styleMemory: StyleMemorySnapshot;
} | null> {
  try {
    const res = await fetch('/api/pipeline/magic-pipeline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      blocks: StoryboardBlock[];
      sfxEvents: SfxEvent[];
      warnings?: string[];
      fallbackUsed?: boolean;
      fallbackReason?: string;
      styleMemory: StyleMemorySnapshot;
    };
  } catch {
    return null;
  }
}

export async function exportMp4ViaPipeline(opts: {
  title: string;
  script: string;
  language: string;
  format: string;
  style: StylePreset;
  blocks: StoryboardBlock[];
}): Promise<ExportMp4Response> {
  const res = await fetch('/api/pipeline/export-mp4', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as {
      error?: string;
    };
    throw new Error(err.error || `Export failed (HTTP ${res.status})`);
  }
  return (await res.json()) as ExportMp4Response;
}
