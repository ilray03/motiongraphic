import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { alignAndSplitIntoBlocks } from '../aligner';
import { searchLibraryComponents } from '../libraryRegistry';
import { generateSceneForBlock, matchPromptTriggersToWords } from '../sceneGenerator';
import {
  addPreference,
  findRelevantSolutions,
  recordTopSolution,
  removePreference,
} from '../styleMemory';
import { buildWordTimestampsFromText } from '../bridgeServer';
import { critiqueSceneStructure } from '../critic';
import {
  buildDeterministicSceneDsl,
  exportGoogleFlowPrompt,
  repairSceneDsl,
  validateSceneDsl,
} from '../sceneDsl';
import { compileDslToDrawBody, getDslDimensions, renderDslToHtml } from '../dslRenderer';
import { evaluateQualityGates } from '../qualityGates';
import { loadFlowMediaDataUris, resolveFlowInboxMedia } from '../flowInbox';

describe('local motion pipeline modules', () => {
  it('aligner removes fillers and duplicate false starts', () => {
    const words = [
      { word: 'euh', startMs: 0, endMs: 200 },
      { word: 'Je', startMs: 250, endMs: 400 },
      { word: 'veux', startMs: 410, endMs: 600 },
      { word: 'Je', startMs: 700, endMs: 850 },
      { word: 'veux', startMs: 860, endMs: 1000 },
      { word: 'montrer', startMs: 1050, endMs: 1400 },
      { word: 'ceci.', startMs: 1420, endMs: 1800 },
    ];
    const { blocks, dropped } = alignAndSplitIntoBlocks(words);
    expect(dropped.length).toBeGreaterThanOrEqual(2);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].spokenText).toBe('Je veux montrer ceci.');
  });

  it('library search finds relevant components before generation', () => {
    const matches = searchLibraryComponents(
      'Un chat sur une licorne géante tire à la mitrailleuse sur la montagne',
      4,
    );
    const ids = matches.map((m) => m.id);
    expect(ids).toContain('unicorn-cat-laser');
    expect(ids).toContain('mountain-destructible');
  });

  it('maps quoted triggers in prompts to exact spoken word timestamps', () => {
    const words = [
      { word: 'The', startMs: 0, endMs: 200 },
      { word: 'results', startMs: 210, endMs: 500 },
      { word: 'look', startMs: 510, endMs: 750 },
      { word: 'absolutely', startMs: 800, endMs: 1300 },
      { word: 'perfect.', startMs: 1350, endMs: 1900 },
    ];
    const triggers = matchPromptTriggersToWords(
      "Sur 'absolutely' le mot s'écrase ; sur 'perfect' il détruit.",
      words,
      2000,
    );
    expect(triggers).toEqual([
      { word: 'absolutely', ms: 800 },
      { word: 'perfect', ms: 1350 },
    ]);
  });

  it('style memory learns preferences and retrieves relevant top solutions', () => {
    const tmpFile = path.join(os.tmpdir(), `style-mem-test-${Date.now()}.json`);
    try {
      addPreference('Keep kinetic titles bold', tmpFile);
      recordTopSolution(
        {
          prompt: 'Unicorn cat firing laser at a mountain',
          score: 95,
          componentsUsed: ['unicorn-cat-laser', 'mountain-destructible'],
          summary: 'Great impact timing',
          recordedAt: new Date().toISOString(),
        },
        tmpFile,
      );
      const hits = findRelevantSolutions('Laser destroying the mountain', 2, tmpFile);
      expect(hits).toHaveLength(1);
      expect(hits[0].score).toBe(95);

      const afterRemove = removePreference('Keep kinetic titles bold', tmpFile);
      expect(afterRemove.preferences).not.toContain('Keep kinetic titles bold');
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('generates revision-aware drawBody and structural critique >= 85', async () => {
    const words = buildWordTimestampsFromText('A newspaper character panics on fire.', 3000);
    const scene = await generateSceneForBlock({
      prompt: 'A cursor drops a flame onto a newspaper character and it panics.',
      durationMs: 3000,
      words,
      revisions: [{ atS: 1.2, text: 'Give him a fake mustache' }],
      forceLocal: true,
    });
    expect(scene.drawBody).toContain('drawNewspaperCharacter');
    expect(scene.drawBody).toContain('tMs >= 1200');
    const critique = critiqueSceneStructure({
      prompt: 'A cursor drops a flame onto a newspaper character and it panics.',
      scene,
      words,
    });
    expect(critique.average).toBeGreaterThanOrEqual(85);
  });

  it('validates and repairs Scene DSL, enforces RTL Arabic + Google Flow ASCII prompts, and passes quality gates', async () => {
    const words = [
      { word: 'مرحبا', startMs: 0, endMs: 400 },
      { word: 'بكم', startMs: 420, endMs: 850 },
      { word: 'بالذكاء', startMs: 900, endMs: 1500 },
      { word: 'الاصطناعي', startMs: 1540, endMs: 2200 },
    ];
    const dsl = buildDeterministicSceneDsl({
      blockId: 'mf-ar-1',
      spokenText: 'مرحبا بكم بالذكاء الاصطناعي',
      prompt: 'Neon HUD panel with Arabic RTL on "بالذكاء"',
      durationMs: 2600,
      words,
      language: 'ar',
      format: '9:16',
      visualLanguage: 'A',
    });

    expect(validateSceneDsl(dsl).valid).toBe(true);
    expect(getDslDimensions(dsl.format)).toEqual({ width: 1080, height: 1920 });

    const html = renderDslToHtml(dsl, words);
    expect(html).toContain('dir="rtl"');
    expect(compileDslToDrawBody(dsl, words)).toContain('drawKineticWordsRtl');

    // Broken DSL repair check
    const broken = { schemaVersion: 'bad', blockId: 'x', overlapMs: 50 };
    const invalid = validateSceneDsl(broken);
    expect(invalid.valid).toBe(false);
    const repaired = await repairSceneDsl(broken, invalid.errors, {
      blockId: 'x',
      spokenText: 'Test sentence here.',
      durationMs: 2500,
      words: buildWordTimestampsFromText('Test sentence here.', 2500),
    }, false);
    expect(validateSceneDsl(repaired).valid).toBe(true);

    // Flow prompt strips Arabic & enforces no text/speech
    const flowPrompt = exportGoogleFlowPrompt(dsl);
    expect(flowPrompt).toContain('no speech, no subtitles, no text');
    expect(/[^\x20-\x7E]/.test(flowPrompt)).toBe(false);

    // Quality gates check
    const gates = evaluateQualityGates({
      dsls: [dsl],
      renders: [{ keyframePaths: [], frameMotionScore: 100, nonBlankScore: 95, renderMs: 50 }],
      wordsByBlock: [words],
    });
    expect(gates.passed).toBe(true);
    expect(gates.wordHitOffsetMaxFrames).toBeLessThanOrEqual(3);
  });

  it('prevents substring false-positives in critic and embeds flow_inbox media into DSL render', () => {
    // Word-boundary check: "notifications" & "catching" must NOT trigger "cat" -> unicorn-laser
    const words = buildWordTimestampsFromText('Notification cards cascade while catching fire.', 3000);
    const dsl = buildDeterministicSceneDsl({
      blockId: 'notif-test',
      spokenText: 'Notification cards cascade while catching fire.',
      prompt: 'Perspective notification stack cascades while catching fire.',
      durationMs: 3000,
      words,
    });
    const critique = critiqueSceneStructure({
      prompt: dsl.oneSentenceIdea,
      scene: {
        html: renderDslToHtml(dsl, words),
        drawBody: compileDslToDrawBody(dsl, words),
        componentsUsed: dsl.layers.map((l) => l.component),
        triggerTimestamps: [],
        generator: 'local-procedural',
      },
      words,
    });
    expect(critique.fixes).not.toContain('Include unicorn-laser action layer');
    expect(critique.average).toBeGreaterThanOrEqual(92);

    // Flow inbox image resolution + data URI embedding
    const tmpInbox = path.join(os.tmpdir(), `flow-inbox-${Date.now()}`);
    fs.mkdirSync(tmpInbox, { recursive: true });
    try {
      const tinyPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64',
      );
      fs.writeFileSync(path.join(tmpInbox, 'blk-flow-1.png'), tinyPng);
      const match = resolveFlowInboxMedia('blk-flow-1', 2500, tmpInbox, tmpInbox);
      expect(match?.kind).toBe('image');
      const uris = loadFlowMediaDataUris(match!.preparedPath, match?.framePaths);
      expect(uris[0]).toMatch(/^data:image\/png;base64,/);

      const flowDsl = buildDeterministicSceneDsl({
        blockId: 'blk-flow-1',
        spokenText: 'Clip inserted from Google Flow.',
        durationMs: 2500,
        words: buildWordTimestampsFromText('Clip inserted from Google Flow.', 2500),
        flowMediaPath: match!.preparedPath,
      });
      const compiled = compileDslToDrawBody(flowDsl, words, uris);
      expect(compiled).toContain('flow-media');
      expect(compiled).toContain('data:image/png;base64,');
    } finally {
      fs.rmSync(tmpInbox, { recursive: true, force: true });
    }
  });
});
