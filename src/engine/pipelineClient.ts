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
  generator: 'gemini' | 'local-procedural';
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
): Promise<GeneratedBlockResponse | null> {
  try {
    const durationMs = Math.max(1000, Math.round((block.endS - block.startS) * 1000));
    const res = await fetch('/api/pipeline/generate-block', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: block.idea,
        spokenText: block.spokenText,
        durationMs,
        words: block.wordTimestamps,
        style,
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
}): Promise<{
  blocks: StoryboardBlock[];
  sfxEvents: SfxEvent[];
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
      styleMemory: StyleMemorySnapshot;
    };
  } catch {
    return null;
  }
}
