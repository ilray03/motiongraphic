import type { IncomingMessage, ServerResponse } from 'node:http';
import { chromium } from 'playwright-core';
import { getGeminiConfig, hasGeminiKey, callGemini } from './gemini';
import { loadComponentLibrary, updateComponentScores } from './libraryRegistry';
import {
  addPreference,
  loadStyleMemory,
  recordTopSolution,
  recordUserFeedback,
  removePreference,
} from './styleMemory';
import {
  generateSceneForBlock,
  type SceneRevisionHint,
  type SceneStyleOptions,
} from './sceneGenerator';
import { critiqueRenderedBlock, critiqueSceneStructure, type CritiqueScores } from './critic';
import { findLocalBrowserExecutable, renderSceneWithPlaywright } from './renderer';
import type { WordTimestamp } from './transcriber';
import { alignAndSplitIntoBlocks } from './aligner';

/**
 * Builds evenly spaced word timestamps from spokenText when real ASR timestamps are absent.
 */
export function buildWordTimestampsFromText(
  spokenText: string,
  durationMs: number,
): WordTimestamp[] {
  const tokens = spokenText
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const totalWeight = tokens.reduce((acc, w) => acc + Math.max(2, w.length), 0);
  const usableMs = Math.max(400, durationMs - 160);
  let cursor = 80;
  return tokens.map((word) => {
    const share = (Math.max(2, word.length) / totalWeight) * usableMs;
    const startMs = Math.round(cursor);
    cursor += share;
    const endMs = Math.max(startMs + 80, Math.round(cursor - 20));
    return { word, startMs, endMs };
  });
}

function suggestSfxForIdea(
  idea: string,
  startS: number,
  endS: number,
  index: number,
): { kind: 'whoosh' | 'pop' | 'click' | 'impact' | 'glitch' | 'ding' | 'laser' | 'riser'; label: string; atS: number } {
  const lower = idea.toLowerCase();
  const mid = Number(((startS + endS) / 2).toFixed(2));
  if (/laser|unicorn|licorne|destroy|détruit|explosion|crash/.test(lower)) {
    return { kind: 'laser', label: `Laser impact · B${index + 1}`, atS: mid };
  }
  if (/glitch|bug|slop|cyber/.test(lower)) {
    return { kind: 'glitch', label: `Glitch pass · B${index + 1}`, atS: Number((startS + 0.4).toFixed(2)) };
  }
  if (/chart|bar|graphique|metric|percent|pourcent/.test(lower)) {
    return { kind: 'riser', label: `Chart rise · B${index + 1}`, atS: Number((startS + 0.25).toFixed(2)) };
  }
  if (/cursor|curseur|click|clic|flame|flamme/.test(lower)) {
    return { kind: 'click', label: `Cursor snap · B${index + 1}`, atS: mid };
  }
  if (/impact|shatter|boom/.test(lower)) {
    return { kind: 'impact', label: `Impact hit · B${index + 1}`, atS: mid };
  }
  return {
    kind: index % 2 === 0 ? 'whoosh' : 'pop',
    label: `${index % 2 === 0 ? 'Transition whoosh' : 'Word pop'} · B${index + 1}`,
    atS: Number((startS + 0.12).toFixed(2)),
  };
}

function buildSmartMagicIdea(spokenText: string, index: number): string {
  const lower = spokenText.toLowerCase();
  const words = spokenText.trim().split(/\s+/).filter(Boolean);
  const keyWord =
    words.find((w) => w.length > 5)?.replace(/[^a-zA-Z0-9à-ÿ'-]/gi, '') ||
    words[0] ||
    'focus';

  if (index === 0 || /introduc|welcome|what if|imagine|bonjour|voici/.test(lower)) {
    return `Dark studio backdrop with subtle perspective grid; on "${keyWord}", kinetic typography pops into focus with a glowing saffron accent bar.`;
  }
  if (/after effects|legacy|dust|cobweb|slow|old|tedious|boring|hours/.test(lower)) {
    return `Continuous camera zoom out from a glowing mobile preview revealing dusty After Effects timelines with cobwebs; on "${keyWord}", modern studio grid takes over.`;
  }
  if (/flame|fire|burn|panic|newspaper|flamme|feu|journal/.test(lower)) {
    return `A cursor drags a glowing flame onto a newspaper character; on "${keyWord}", it ignites with stylized fire particles and panics.`;
  }
  if (/percent|%|\$|number|million|billion|second|hour|year|fast|grow|chart|metric/.test(lower)) {
    return `Clean animated bar chart rising smoothly; on "${keyWord}", the key metric highlights in saffron with a crisp pointer cursor.`;
  }
  if (/world|global|everywhere|language|country|internet|cloud|globe/.test(lower)) {
    return `3D rotating wireframe globe with glowing connection arcs; camera orbits smoothly as "${keyWord}" pulses on screen.`;
  }
  if (/ai|agent|robot|auto|magic|claude|gemini|hum|model|inspector/.test(lower)) {
    return `AI inspector robot scans a glowing timeline with a magnifying glass; cables connect upward to a cloud as "${keyWord}" locks in.`;
  }
  if (/glitch|bug|slop|error|broken/.test(lower)) {
    return `RGB chromatic glitch slices pulse across the frame on "${keyWord}", snapping cleanly back to crisp editorial typography.`;
  }
  return `Minimalist kinetic typography card with spotlight glow; "${keyWord}" highlights in sync with the voice-over and transitions cleanly.`;
}

async function generateMagicIdea(
  spokenText: string,
  index: number,
  style?: SceneStyleOptions,
  forceLocal = false,
): Promise<string> {
  if (!forceLocal && hasGeminiKey()) {
    try {
      const mem = loadStyleMemory();
      const prompt = `You are a motion design director (hum.studio style). Write ONE concise visual storyboard sentence (max 32 words) for this spoken voice-over line. Wrap the key spoken trigger word in double quotes.
Style: ${style?.name || 'Saffron Dark'} (${style?.description || 'Dark obsidian studio with saffron highlights'}).
Learned preferences: ${mem.preferences.slice(0, 4).join(' | ')}
Spoken voice-over: "${spokenText}"`;
      const raw = await callGemini([{ text: prompt }], { temperature: 0.45 });
      const cleaned = raw.replace(/^["'`]+|["'`]+$/g, '').trim();
      if (cleaned.length >= 12) return cleaned;
    } catch {
      // Fallback to local smart prompt
    }
  }
  return buildSmartMagicIdea(spokenText, index);
}

export async function runGenerateBlock(body: {
  prompt: string;
  spokenText?: string;
  durationMs?: number;
  words?: WordTimestamp[];
  style?: SceneStyleOptions;
  revisions?: SceneRevisionHint[];
  transitionIdea?: string;
  forceLocal?: boolean;
  verifyVisual?: boolean;
}) {
  const durationMs = Math.max(1000, body.durationMs || 4000);
  const words =
    body.words && body.words.length > 0
      ? body.words
      : buildWordTimestampsFromText(body.spokenText || body.prompt, durationMs);

  let hints: string[] = [];
  let bestScene = await generateSceneForBlock({
    prompt: body.prompt,
    durationMs,
    words,
    style: body.style,
    revisions: body.revisions,
    transitionIdea: body.transitionIdea,
    forceLocal: body.forceLocal,
  });
  let critique: CritiqueScores = critiqueSceneStructure({
    prompt: body.prompt,
    scene: bestScene,
    words,
  });
  let attempts = 1;

  for (let attempt = 2; attempt <= 3 && critique.average < 85; attempt++) {
    attempts = attempt;
    hints = [...hints, ...critique.fixes];
    const candidate = await generateSceneForBlock({
      prompt: body.prompt,
      durationMs,
      words,
      critiqueHints: hints,
      style: body.style,
      revisions: body.revisions,
      transitionIdea: body.transitionIdea,
      forceLocal: body.forceLocal,
    });
    const nextCritique = critiqueSceneStructure({
      prompt: body.prompt,
      scene: candidate,
      words,
    });
    if (nextCritique.average >= critique.average) {
      bestScene = candidate;
      critique = nextCritique;
    }
  }

  // Optional full Playwright + Gemini multimodal visual verification
  if (body.verifyVisual) {
    try {
      const browser = await chromium.launch({
        executablePath: findLocalBrowserExecutable(),
        headless: true,
        args: ['--no-sandbox', '--disable-gpu-sandbox'],
      });
      try {
        const tmpOut = `.pipeline-preview/${Date.now()}`;
        const kf = await renderSceneWithPlaywright({
          html: bestScene.html,
          outDir: tmpOut,
          durationMs,
          encodeMp4: false,
          sharedBrowser: browser,
        });
        critique = await critiqueRenderedBlock({
          prompt: body.prompt,
          scene: bestScene,
          render: kf,
          words,
        });
      } finally {
        await browser.close();
      }
    } catch {
      // Keep structural critique if headless browser is unavailable
    }
  }

  if (critique.average >= 85) {
    recordTopSolution({
      prompt: body.prompt,
      score: critique.average,
      componentsUsed: bestScene.componentsUsed,
      summary: `Verified in ${attempts} attempt(s) (${critique.evaluator})`,
      drawBodySnippet: bestScene.drawBody.slice(0, 400),
      recordedAt: new Date().toISOString(),
    });
    try {
      updateComponentScores(bestScene.componentsUsed, critique.average);
    } catch {
      // Ignore if library file is read-only
    }
  }

  return {
    ...bestScene,
    critique,
    words,
    attempts,
  };
}

export async function runReviseBlock(body: {
  blockId: string;
  prompt: string;
  spokenText?: string;
  durationMs?: number;
  words?: WordTimestamp[];
  style?: SceneStyleOptions;
  revisions: SceneRevisionHint[];
  latestRevision: SceneRevisionHint;
  transitionIdea?: string;
  forceLocal?: boolean;
}) {
  if (body.latestRevision?.text?.trim()) {
    recordUserFeedback(
      body.blockId,
      body.latestRevision.text.trim(),
      undefined,
      body.latestRevision.atS,
    );
  }
  const generated = await runGenerateBlock({
    prompt: body.prompt,
    spokenText: body.spokenText,
    durationMs: body.durationMs,
    words: body.words,
    style: body.style,
    revisions: body.revisions,
    transitionIdea: body.transitionIdea,
    forceLocal: body.forceLocal,
  });
  return {
    ...generated,
    styleMemory: loadStyleMemory(),
  };
}

export async function runMagicPipeline(body: {
  script: string;
  segments?: Array<{
    id: string;
    startS: number;
    endS: number;
    text: string;
    kept?: boolean;
  }>;
  style?: SceneStyleOptions;
  forceLocal?: boolean;
}) {
  const sourceSegments = (body.segments || []).filter((s) => s.kept !== false);
  const rawBlocks =
    sourceSegments.length > 0
      ? sourceSegments.map((seg, idx) => ({
          id: `block-${idx + 1}`,
          order: idx,
          segmentIds: [seg.id],
          startS: seg.startS,
          endS: seg.endS,
          spokenText: seg.text,
          words: buildWordTimestampsFromText(
            seg.text,
            Math.max(1000, Math.round((seg.endS - seg.startS) * 1000)),
          ),
        }))
      : (() => {
          const fallbackWords = buildWordTimestampsFromText(body.script || '', 12000);
          const aligned = alignAndSplitIntoBlocks(fallbackWords, body.script);
          return aligned.blocks.map((b, idx) => ({
            id: `block-${idx + 1}`,
            order: idx,
            segmentIds: [] as string[],
            startS: Number((b.startMs / 1000).toFixed(2)),
            endS: Number((b.endMs / 1000).toFixed(2)),
            spokenText: b.spokenText,
            words: b.words.map((w) => ({
              word: w.word,
              startMs: Math.max(0, w.startMs - b.startMs),
              endMs: Math.max(80, w.endMs - b.startMs),
            })),
          }));
        })();

  const blocks = [];
  const sfxEvents = [];
  for (let i = 0; i < rawBlocks.length; i++) {
    const rb = rawBlocks[i];
    const durationMs = Math.max(1000, Math.round((rb.endS - rb.startS) * 1000));
    const idea = await generateMagicIdea(rb.spokenText, i, body.style, body.forceLocal);
    const transitionIdea = i > 0 ? 'Smooth kinetic wipe and camera scale handoff' : undefined;
    const generated = await runGenerateBlock({
      prompt: idea,
      spokenText: rb.spokenText,
      durationMs,
      words: rb.words,
      style: body.style,
      transitionIdea,
      forceLocal: body.forceLocal,
    });
    const sfx = suggestSfxForIdea(idea, rb.startS, rb.endS, i);
    sfxEvents.push({
      id: `sfx-magic-${i + 1}`,
      kind: sfx.kind,
      label: sfx.label,
      atS: sfx.atS,
      volume: 0.72,
    });
    blocks.push({
      id: rb.id,
      order: i,
      mode: 'animated' as const,
      segmentIds: rb.segmentIds,
      startS: rb.startS,
      endS: rb.endS,
      spokenText: rb.spokenText,
      idea,
      transition: 'animated' as const,
      transitionIdea,
      assets: [],
      revisions: [],
      status: 'ready' as const,
      wordTimestamps: rb.words,
      generatedDrawBody: generated.drawBody,
      generatedHtml: generated.html,
      critiqueScore: generated.critique.average,
      componentsUsed: generated.componentsUsed,
      generatorKind: generated.generator,
    });
  }

  return {
    blocks,
    sfxEvents,
    styleMemory: loadStyleMemory(),
  };
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

/**
 * Vite dev/preview middleware handler exposing local AI pipeline endpoints under /api/*.
 */
export async function handlePipelineApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<boolean> {
  const url = (req.url || '').split('?')[0];
  if (!url.startsWith('/api/')) return false;

  try {
    if (req.method === 'GET' && url === '/api/pipeline/status') {
      const cfg = getGeminiConfig();
      const lib = loadComponentLibrary();
      const mem = loadStyleMemory();
      sendJson(res, 200, {
        available: true,
        hasGeminiKey: hasGeminiKey(),
        model: cfg.model,
        componentsCount: lib.components.length,
        styleMemoryCount: mem.preferences.length,
        topSolutionsCount: mem.topSolutions.length,
      });
      return true;
    }

    if (req.method === 'GET' && url === '/api/style-memory') {
      sendJson(res, 200, loadStyleMemory());
      return true;
    }

    if (req.method === 'POST' && url === '/api/style-memory') {
      const body = await readJsonBody(req);
      const action = body.action === 'remove' ? 'remove' : 'add';
      const pref = typeof body.preference === 'string' ? body.preference : '';
      const updated = action === 'remove' ? removePreference(pref) : addPreference(pref);
      sendJson(res, 200, updated);
      return true;
    }

    if (req.method === 'POST' && url === '/api/pipeline/generate-block') {
      const body = (await readJsonBody(req)) as Parameters<typeof runGenerateBlock>[0];
      const result = await runGenerateBlock(body);
      sendJson(res, 200, result);
      return true;
    }

    if (req.method === 'POST' && url === '/api/pipeline/revise-block') {
      const body = (await readJsonBody(req)) as Parameters<typeof runReviseBlock>[0];
      const result = await runReviseBlock(body);
      sendJson(res, 200, result);
      return true;
    }

    if (req.method === 'POST' && url === '/api/pipeline/magic-pipeline') {
      const body = (await readJsonBody(req)) as Parameters<typeof runMagicPipeline>[0];
      const result = await runMagicPipeline(body);
      sendJson(res, 200, result);
      return true;
    }

    sendJson(res, 404, { error: 'Unknown API endpoint' });
    return true;
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : String(err),
    });
    return true;
  }
}
