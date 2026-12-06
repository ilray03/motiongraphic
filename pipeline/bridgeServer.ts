import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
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
  matchPromptTriggersToWords,
  type SceneRevisionHint,
  type SceneStyleOptions,
} from './sceneGenerator';
import {
  computeBlockCacheKey,
  exportGoogleFlowPrompt,
  generateValidatedSceneDsl,
  getHeroComponent,
  type DslComponentId,
  type SceneDsl,
  type TargetLanguage,
  type VideoFormat,
  type VisualLanguage,
} from './sceneDsl';
import { compileDslToDrawBody, getDslDimensions, renderDslToHtml } from './dslRenderer';
import { loadFlowMediaDataUris, resolveFlowInboxMedia } from './flowInbox';
import { evaluateQualityGates } from './qualityGates';
import { critiqueRenderedBlock, critiqueSceneStructure, type CritiqueScores } from './critic';
import { findLocalBrowserExecutable, renderSceneWithPlaywright, type RenderResult } from './renderer';
import { synthesizeSpeechWithTimestamps, type WordTimestamp } from './transcriber';
import { alignAndSplitIntoBlocks } from './aligner';
import { mixMasterAudio } from './audioMixer';
import { inspectReferenceVideos } from './referenceComparator';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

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

function inferVisualLanguage(style?: SceneStyleOptions & { id?: string }): VisualLanguage {
  const id = (style?.id || '').toLowerCase();
  if (id.includes('lang-b') || id.includes('cinematic')) return 'B';
  if (id.includes('lang-c') || id.includes('fake-ui')) return 'C';
  if (id.includes('lang-d') || id.includes('pop')) return 'D';
  return 'A';
}

export async function runGenerateBlock(body: {
  blockId?: string;
  order?: number;
  prompt: string;
  spokenText?: string;
  durationMs?: number;
  words?: WordTimestamp[];
  style?: SceneStyleOptions & { id?: string };
  language?: TargetLanguage;
  format?: VideoFormat;
  prevExitAnchor?: SceneDsl['exitAnchor'];
  previousHeroComponent?: DslComponentId;
  revisions?: SceneRevisionHint[];
  transitionIdea?: string;
  forceLocal?: boolean;
  verifyVisual?: boolean;
}) {
  const blockId = body.blockId || 'block-1';
  const durationMs = Math.max(1000, body.durationMs || 4000);
  const language: TargetLanguage = body.language || 'en';
  const format: VideoFormat = body.format || '16:9';
  const visualLanguage = inferVisualLanguage(body.style);
  const words =
    body.words && body.words.length > 0
      ? body.words
      : buildWordTimestampsFromText(body.spokenText || body.prompt, durationMs);
  const cacheKey = computeBlockCacheKey({
    spokenText: body.spokenText || body.prompt,
    prompt: body.prompt,
    visualLanguage,
    language,
    format,
    durationMs,
    revisions: body.revisions,
  });

  const flowMatch = resolveFlowInboxMedia(blockId, durationMs, `.pipeline-preview/${blockId}`);
  const flowFrames = flowMatch
    ? loadFlowMediaDataUris(flowMatch.preparedPath, flowMatch.framePaths)
    : [];

  let hints: string[] = [];
  let bestDsl: SceneDsl | null = null;
  let fallbackUsed = false;
  let fallbackReason: string | undefined;
  let bestScene = {
    html: '',
    drawBody: '',
    componentsUsed: [] as string[],
    triggerTimestamps: matchPromptTriggersToWords(body.prompt, words, durationMs),
    generator: 'deterministic-dsl' as 'gemini-dsl' | 'deterministic-dsl',
  };
  let critique: CritiqueScores | null = null;
  let attempts = 0;

  for (let attempt = 1; attempt <= 5; attempt++) {
    attempts = attempt;
    const promptWithHints = hints.length ? `${body.prompt} (${hints.join('; ')})` : body.prompt;
    const res = await generateValidatedSceneDsl({
      blockId,
      order: body.order ?? 0,
      spokenText: body.spokenText || body.prompt,
      prompt: promptWithHints,
      durationMs,
      words,
      language,
      format,
      visualLanguage,
      prevExitAnchor: body.prevExitAnchor,
      previousHeroComponent: body.previousHeroComponent,
      revisions: body.revisions,
      flowMediaPath: flowMatch?.preparedPath,
      forceLocal: body.forceLocal || attempt >= 3,
    });
    if (res.fallbackUsed) {
      fallbackUsed = true;
      fallbackReason = res.fallbackReason;
    }
    const { dsl, generator } = res;
    const html = renderDslToHtml(dsl, words, flowFrames);
    const drawBody = compileDslToDrawBody(dsl, words, flowFrames);
    const candidateScene = {
      html,
      drawBody,
      componentsUsed: [...new Set(dsl.layers.map((l) => l.component))],
      triggerTimestamps: matchPromptTriggersToWords(body.prompt, words, durationMs),
      generator,
    };
    const nextCritique = critiqueSceneStructure({
      prompt: body.prompt,
      scene: { ...candidateScene, generator: generator === 'gemini-dsl' ? 'gemini' : 'local-procedural' },
      words,
    });

    if (!critique || nextCritique.average >= critique.average) {
      bestDsl = dsl;
      bestScene = candidateScene;
      critique = nextCritique;
    }
    if (nextCritique.average >= 85) break;
    hints = [...hints, ...nextCritique.fixes];
  }

  // Optional full Playwright + Gemini multimodal visual verification
  let kfRender: RenderResult = { keyframePaths: [], frameMotionScore: 95, nonBlankScore: 95, renderMs: 0 };
  if (body.verifyVisual && bestDsl) {
    try {
      const { width, height } = getDslDimensions(format);
      const browser = await chromium.launch({
        executablePath: findLocalBrowserExecutable(),
        headless: true,
        args: ['--no-sandbox', '--disable-gpu-sandbox'],
      });
      try {
        const tmpOut = `.pipeline-preview/${Date.now()}`;
        kfRender = await renderSceneWithPlaywright({
          html: bestScene.html,
          outDir: tmpOut,
          durationMs,
          width,
          height,
          encodeMp4: false,
          sharedBrowser: browser,
        });
        critique = await critiqueRenderedBlock({
          prompt: body.prompt,
          spokenText: body.spokenText || body.prompt,
          scene: { ...bestScene, generator: bestScene.generator === 'gemini-dsl' ? 'gemini' : 'local-procedural' },
          render: kfRender,
          words,
          previousHeroComponent: body.previousHeroComponent,
          currentHeroComponent: getHeroComponent(bestDsl),
        });
        if (critique.fallbackUsed) {
          fallbackUsed = true;
          fallbackReason = fallbackReason || critique.fallbackReason;
        }
      } finally {
        await browser.close();
      }
    } catch (err) {
      fallbackUsed = true;
      fallbackReason = fallbackReason || (err instanceof Error ? err.message : String(err));
    }
  }

  const finalCritique = critique!;
  const qualityGate = bestDsl
    ? evaluateQualityGates({
        dsls: [bestDsl],
        renders: [kfRender],
        wordsByBlock: [words],
      })
    : undefined;

  if (finalCritique.average >= 85 && !fallbackUsed) {
    recordTopSolution({
      prompt: body.prompt,
      score: finalCritique.average,
      componentsUsed: bestScene.componentsUsed,
      summary: `DSL verified in ${attempts} attempt(s) (${finalCritique.evaluator})`,
      drawBodySnippet: bestScene.drawBody.slice(0, 400),
      recordedAt: new Date().toISOString(),
    });
  }
  try {
    updateComponentScores(bestScene.componentsUsed, finalCritique.average);
  } catch {
    // Ignore
  }

  return {
    ...bestScene,
    cacheKey,
    fallbackUsed,
    fallbackReason,
    dsl: bestDsl,
    heroComponent: bestDsl ? getHeroComponent(bestDsl) : undefined,
    flowPrompt: bestDsl ? exportGoogleFlowPrompt(bestDsl) : undefined,
    qualityGate,
    critique: finalCritique,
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
  style?: SceneStyleOptions & { id?: string };
  language?: TargetLanguage;
  format?: VideoFormat;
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
    blockId: body.blockId,
    prompt: body.prompt,
    spokenText: body.spokenText,
    durationMs: body.durationMs,
    words: body.words,
    style: body.style,
    language: body.language,
    format: body.format,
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
  style?: SceneStyleOptions & { id?: string };
  language?: TargetLanguage;
  format?: VideoFormat;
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
  const warnings: string[] = [];
  let prevAnchor = undefined as SceneDsl['exitAnchor'] | undefined;
  let previousHero: DslComponentId | undefined;

  for (let i = 0; i < rawBlocks.length; i++) {
    const rb = rawBlocks[i];
    const durationMs = Math.max(1000, Math.round((rb.endS - rb.startS) * 1000));
    const idea = await generateMagicIdea(rb.spokenText, i, body.style, body.forceLocal);
    const transitionIdea = i > 0 ? 'Smooth anchored transition and camera handoff' : undefined;
    const generated = await runGenerateBlock({
      blockId: rb.id,
      order: i,
      prompt: idea,
      spokenText: rb.spokenText,
      durationMs,
      words: rb.words,
      style: body.style,
      language: body.language,
      format: body.format,
      prevExitAnchor: prevAnchor,
      previousHeroComponent: previousHero,
      transitionIdea,
      forceLocal: body.forceLocal,
    });
    if (generated.dsl) {
      prevAnchor = generated.dsl.exitAnchor;
      previousHero = generated.heroComponent;
    }
    if (generated.fallbackUsed && generated.fallbackReason && !warnings.includes(generated.fallbackReason)) {
      warnings.push(generated.fallbackReason);
    }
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
      cacheKey: generated.cacheKey,
      fallbackUsed: generated.fallbackUsed,
      fallbackReason: generated.fallbackReason,
      flowPrompt: generated.flowPrompt,
      dsl: generated.dsl as unknown as Record<string, unknown>,
      qualityGate: generated.qualityGate,
    });
  }

  return {
    blocks,
    sfxEvents,
    warnings,
    fallbackUsed: warnings.length > 0,
    fallbackReason: warnings[0],
    styleMemory: loadStyleMemory(),
  };
}

/**
 * Single real UI + CLI export path:
 * Renders all blocks via Playwright (30fps CFR) + dslRenderer, mixes voice + SFX + music (-14 LUFS),
 * muxes to H.264 MP4, and runs real-file Quality Gates + /reference comparison.
 */
export async function runExportMp4(body: {
  title?: string;
  script: string;
  language?: TargetLanguage;
  format?: VideoFormat;
  style?: SceneStyleOptions & { id?: string };
  blocks: Array<{
    id: string;
    order: number;
    startS: number;
    endS: number;
    spokenText: string;
    idea: string;
    revisions?: SceneRevisionHint[];
    wordTimestamps?: WordTimestamp[];
  }>;
}) {
  const language: TargetLanguage = body.language || 'en';
  const format: VideoFormat = body.format || '16:9';
  const { width, height } = getDslDimensions(format);
  const exportsDir = path.resolve('output/exports');
  const workDir = path.join(exportsDir, `run-${Date.now()}`);
  fs.mkdirSync(workDir, { recursive: true });

  const fullSpoken = body.blocks.map((b) => b.spokenText).join(' ').trim() || body.script;
  const voiceWav = path.join(workDir, 'voice.wav');
  const voiceInfo = synthesizeSpeechWithTimestamps(fullSpoken, voiceWav);

  const browser = await chromium.launch({
    executablePath: findLocalBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const blockMp4s: string[] = [];
  const dsls: SceneDsl[] = [];
  const renders: RenderResult[] = [];
  const wordsByBlock: WordTimestamp[][] = [];
  const warnings: string[] = [];
  if (voiceInfo.source !== 'tts-timestamps') {
    warnings.push(`Voice fallback used (${voiceInfo.source})`);
  }

  let prevAnchor: SceneDsl['exitAnchor'] | undefined;
  let previousHero: DslComponentId | undefined;

  try {
    for (let i = 0; i < body.blocks.length; i++) {
      const b = body.blocks[i];
      const durMs = Math.max(1200, Math.round((b.endS - b.startS) * 1000));
      const words =
        b.wordTimestamps && b.wordTimestamps.length > 0
          ? b.wordTimestamps
          : buildWordTimestampsFromText(b.spokenText, durMs);
      wordsByBlock.push(words);

      const gen = await runGenerateBlock({
        blockId: b.id,
        order: i,
        prompt: b.idea || b.spokenText,
        spokenText: b.spokenText,
        durationMs: durMs,
        words,
        style: body.style,
        language,
        format,
        prevExitAnchor: prevAnchor,
        previousHeroComponent: previousHero,
        revisions: b.revisions,
      });

      if (gen.fallbackUsed && gen.fallbackReason && !warnings.includes(gen.fallbackReason)) {
        warnings.push(gen.fallbackReason);
      }

      if (gen.dsl) {
        dsls.push(gen.dsl);
        prevAnchor = gen.dsl.exitAnchor;
        previousHero = gen.heroComponent;
      }

      const blkDir = path.join(workDir, b.id);
      const rendered = await renderSceneWithPlaywright({
        html: gen.html,
        outDir: blkDir,
        durationMs: durMs,
        width,
        height,
        fps: 30,
        encodeMp4: true,
        sharedBrowser: browser,
      });
      renders.push(rendered);
      if (rendered.mp4Path) blockMp4s.push(rendered.mp4Path);
    }
  } finally {
    await browser.close();
  }

  const totalDurMs = dsls.reduce((acc, d) => acc + d.durationMs, 0) || voiceInfo.durationMs;
  let offsetMs = 0;
  const allSfx = dsls.flatMap((d) => {
    const cues = d.sfxCues.map((c) => ({ ...c, atMs: c.atMs + offsetMs }));
    offsetMs += d.durationMs;
    return cues;
  });

  const { masterWavPath, metrics } = mixMasterAudio({
    voiceWavPath: voiceWav,
    sfxCues: allSfx,
    durationMs: totalDurMs,
    outPath: path.join(workDir, 'master_audio.wav'),
    workDir: path.join(workDir, 'audio_work'),
  });

  const slug = (body.title || 'motionforge').toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'motionforge';
  const filename = `${slug}-${Date.now()}.mp4`;
  const finalMp4Path = path.join(exportsDir, filename);

  if (blockMp4s.length > 0) {
    const concatTxt = path.join(workDir, 'concat.txt');
    fs.writeFileSync(concatTxt, blockMp4s.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
    execFileSync(
      FFMPEG_EXE,
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatTxt,
        '-i',
        masterWavPath,
        '-r',
        '30',
        '-vsync',
        'cfr',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        finalMp4Path,
      ],
      { stdio: 'pipe' },
    );
  }

  const qualityGate = evaluateQualityGates({
    dsls,
    renders,
    wordsByBlock,
    mp4Path: finalMp4Path,
    loudness: metrics,
  });
  const refs = inspectReferenceVideos();

  return {
    filename,
    downloadUrl: `/api/exports/${encodeURIComponent(filename)}`,
    qualityGate,
    loudness: metrics,
    referenceComparison: refs,
    warnings,
    fallbackUsed: warnings.length > 0,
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

    if (req.method === 'POST' && url === '/api/pipeline/export-mp4') {
      const body = (await readJsonBody(req)) as Parameters<typeof runExportMp4>[0];
      const result = await runExportMp4(body);
      sendJson(res, 200, result);
      return true;
    }

    if (req.method === 'GET' && url.startsWith('/api/exports/')) {
      const file = path.basename(decodeURIComponent(url.slice('/api/exports/'.length)));
      const fullPath = path.resolve('output/exports', file);
      if (!fs.existsSync(fullPath)) {
        sendJson(res, 404, { error: 'Exported MP4 not found' });
        return true;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
      fs.createReadStream(fullPath).pipe(res);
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
