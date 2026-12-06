import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { alignAndSplitIntoBlocks } from './aligner';
import { mixMasterAudio } from './audioMixer';
import { critiqueRenderedBlock } from './critic';
import { compileDslToDrawBody, getDslDimensions, renderDslToHtml } from './dslRenderer';
import {
  evaluateQualityGates,
  measureHardCutsFromVideo,
  measureMaxStaticSpanS,
  probeVideoStreamMetrics,
} from './qualityGates';
import { inspectReferenceVideos } from './referenceComparator';
import { findLocalBrowserExecutable, renderSceneWithPlaywright, type RenderResult } from './renderer';
import {
  computeBlockCacheKey,
  extractScriptKeywords,
  generateValidatedSceneDsl,
  getHeroComponent,
  type DslComponentId,
  type SceneDsl,
} from './sceneDsl';
import { matchPromptTriggersToWords } from './sceneGenerator';
import { synthesizeSpeechWithTimestamps, type WordTimestamp } from './transcriber';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

interface RenderedScriptArtifact {
  name: string;
  script: string;
  mp4Path: string;
  contactSheetPath: string;
  blockFrameDirs: string[];
  blockCacheKeys: string[];
  dsls: SceneDsl[];
  renders: RenderResult[];
  wordsByBlock: WordTimestamp[][];
  midFramePaths: string[];
  integratedLufs: number;
  truePeakDb: number;
  hardCuts: number;
  maxStaticSpanS: number;
  fps: number;
  durationS: number;
  eventsPerSecond: number;
  fallbackReasons: string[];
  fidelityPassed: boolean;
  noConsecutiveRepeatHeroOk: boolean;
}

/**
 * Measures real FFmpeg center-stage ROI SSIM between two video files via stderr.
 */
function measureCenterVideoSsim(mp4A: string, mp4B: string): number {
  const res = spawnSync(
    FFMPEG_EXE,
    [
      '-i',
      mp4A,
      '-i',
      mp4B,
      '-filter_complex',
      '[0:v]crop=960:620:480:140[ca];[1:v]crop=960:620:480:140[cb];[ca][cb]ssim',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  );
  const log = `${res.stdout || ''}\n${res.stderr || ''}`;
  const match = log.match(/All:([\d.]+)/);
  if (!match) {
    throw new Error(`FFmpeg SSIM failed on ${mp4A} vs ${mp4B}`);
  }
  return Number(Number(match[1]).toFixed(4));
}

/**
 * Measures real FFmpeg SSIM between two single PNG frames (1.0 = identical pixels) via stderr.
 */
function measureFrameSsim(pngA: string, pngB: string, centerCrop = false): number {
  const args = centerCrop
    ? [
        '-i',
        pngA,
        '-i',
        pngB,
        '-filter_complex',
        '[0:v]crop=960:620:480:140[ca];[1:v]crop=960:620:480:140[cb];[ca][cb]ssim',
        '-f',
        'null',
        '-',
      ]
    : ['-i', pngA, '-i', pngB, '-lavfi', 'ssim', '-f', 'null', '-'];
  const res = spawnSync(FFMPEG_EXE, args, { encoding: 'utf8' });
  const log = `${res.stdout || ''}\n${res.stderr || ''}`;
  const match = log.match(/All:([\d.]+)/);
  if (!match) {
    throw new Error(`FFmpeg frame SSIM failed on ${pngA} vs ${pngB}`);
  }
  return Number(Number(match[1]).toFixed(4));
}

async function renderScriptEndToEnd(opts: {
  name: string;
  script: string;
  reviewDir: string;
  browser: Browser;
  blockCache?: Map<string, { mp4Path: string; dsl: SceneDsl; render: RenderResult; framesDir: string }>;
}): Promise<RenderedScriptArtifact> {
  const { name, script, reviewDir, browser, blockCache } = opts;
  const workDir = path.join(reviewDir, `_work_${name}`);
  fs.mkdirSync(workDir, { recursive: true });

  const voiceWav = path.join(workDir, 'voice.wav');
  const voice = synthesizeSpeechWithTimestamps(script, voiceWav);
  const { blocks } = alignAndSplitIntoBlocks(voice.words, script, 16);
  const { width, height } = getDslDimensions('16:9');

  const dsls: SceneDsl[] = [];
  const renders: RenderResult[] = [];
  const wordsByBlock: WordTimestamp[][] = [];
  const blockMp4s: string[] = [];
  const blockFrameDirs: string[] = [];
  const blockCacheKeys: string[] = [];
  const midFramePaths: string[] = [];
  const fallbackReasons: string[] = [];

  if (voice.source !== 'tts-timestamps') {
    fallbackReasons.push(`Voice fallback (${voice.source})`);
  }

  let prevAnchor: SceneDsl['exitAnchor'] | undefined;
  let prevHero: DslComponentId | undefined;
  let fidelityPassed = true;

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    const durMs = Math.max(1800, blk.endMs - blk.startMs);
    const localWords = blk.words.map((w) => ({
      word: w.word,
      startMs: Math.max(0, w.startMs - blk.startMs),
      endMs: Math.max(80, w.endMs - blk.startMs),
    }));
    wordsByBlock.push(localWords);

    const cacheKey = computeBlockCacheKey({
      spokenText: blk.spokenText,
      prompt: blk.spokenText,
      visualLanguage: 'A',
      language: 'en',
      format: '16:9',
      durationMs: durMs,
    });
    blockCacheKeys.push(cacheKey);

    const cached = blockCache?.get(cacheKey);
    if (cached && fs.existsSync(cached.mp4Path)) {
      dsls.push(cached.dsl);
      renders.push(cached.render);
      blockMp4s.push(cached.mp4Path);
      blockFrameDirs.push(cached.framesDir);
      if (cached.render.keyframePaths[1]) midFramePaths.push(cached.render.keyframePaths[1]);
      prevAnchor = cached.dsl.exitAnchor;
      prevHero = getHeroComponent(cached.dsl);
      continue;
    }

    const gen = await generateValidatedSceneDsl({
      blockId: `${name}-b${i + 1}`,
      order: i,
      spokenText: blk.spokenText,
      prompt: blk.spokenText,
      durationMs: durMs,
      words: localWords,
      language: 'en',
      format: '16:9',
      visualLanguage: 'A',
      prevExitAnchor: prevAnchor,
      previousHeroComponent: prevHero,
    });

    if (gen.fallbackUsed && gen.fallbackReason && !fallbackReasons.includes(gen.fallbackReason)) {
      fallbackReasons.push(gen.fallbackReason);
    }

    const html = renderDslToHtml(gen.dsl, localWords);
    const drawBody = compileDslToDrawBody(gen.dsl, localWords);
    const blkDir = path.join(workDir, `block_${i + 1}`);

    const rendered = await renderSceneWithPlaywright({
      html,
      outDir: blkDir,
      durationMs: durMs,
      width,
      height,
      fps: 30,
      encodeMp4: true,
      sharedBrowser: browser,
    });

    const critique = await critiqueRenderedBlock({
      prompt: gen.dsl.oneSentenceIdea,
      spokenText: blk.spokenText,
      scene: {
        html,
        drawBody,
        componentsUsed: gen.dsl.layers.map((l) => l.component),
        triggerTimestamps: matchPromptTriggersToWords(blk.spokenText, localWords, durMs),
        generator: gen.generator === 'gemini-dsl' ? 'gemini' : 'local-procedural',
      },
      render: rendered,
      words: localWords,
      previousHeroComponent: prevHero,
      currentHeroComponent: getHeroComponent(gen.dsl),
    });

    if (critique.fallbackUsed && critique.fallbackReason && !fallbackReasons.includes(critique.fallbackReason)) {
      fallbackReasons.push(critique.fallbackReason);
    }

    const keywords = extractScriptKeywords(blk.spokenText, 3);
    const missingKw = keywords.filter((k) => !drawBody.toLowerCase().includes(k.toLowerCase()));
    if (missingKw.length > 0 || critique.average < 80) {
      fidelityPassed = false;
    }

    dsls.push(gen.dsl);
    renders.push(rendered);
    if (rendered.mp4Path) blockMp4s.push(rendered.mp4Path);
    blockFrameDirs.push(path.join(blkDir, 'frames'));
    if (rendered.keyframePaths[1]) midFramePaths.push(rendered.keyframePaths[1]);

    if (blockCache && rendered.mp4Path) {
      blockCache.set(cacheKey, {
        mp4Path: rendered.mp4Path,
        dsl: gen.dsl,
        render: rendered,
        framesDir: path.join(blkDir, 'frames'),
      });
    }

    prevAnchor = gen.dsl.exitAnchor;
    prevHero = getHeroComponent(gen.dsl);
  }

  // Mix audio + SFX + music (-14 LUFS)
  let offsetMs = 0;
  const allSfx = dsls.flatMap((d) => {
    const cues = d.sfxCues.map((c) => ({ ...c, atMs: c.atMs + offsetMs }));
    offsetMs += d.durationMs;
    return cues;
  });
  const totalDurMs = dsls.reduce((a, d) => a + d.durationMs, 0);
  const { masterWavPath, metrics } = mixMasterAudio({
    voiceWavPath: voiceWav,
    sfxCues: allSfx,
    durationMs: totalDurMs,
    outPath: path.join(workDir, 'master_audio.wav'),
    workDir: path.join(workDir, 'audio_work'),
  });

  const concatTxt = path.join(workDir, 'concat.txt');
  fs.writeFileSync(concatTxt, blockMp4s.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
  const mp4Path = path.join(reviewDir, `${name}.mp4`);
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
      mp4Path,
    ],
    { stdio: 'pipe' },
  );

  // Build contact sheet (3x2 full frames across duration) for user visual review
  const contactSheetPath = path.join(reviewDir, `${name}_contact_sheet.png`);
  const sampleFps = (6 / Math.max(2, totalDurMs / 1000)).toFixed(3);
  execFileSync(
    FFMPEG_EXE,
    ['-y', '-i', mp4Path, '-vf', `fps=${sampleFps},scale=480:-1,tile=3x2`, '-frames:v', '1', contactSheetPath],
    { stdio: 'pipe' },
  );

  const gates = evaluateQualityGates({
    dsls,
    renders,
    wordsByBlock,
    mp4Path,
    loudness: metrics,
  });
  const stream = probeVideoStreamMetrics(mp4Path);

  return {
    name,
    script,
    mp4Path,
    contactSheetPath,
    blockFrameDirs,
    blockCacheKeys,
    dsls,
    renders,
    wordsByBlock,
    midFramePaths,
    integratedLufs: metrics.integratedLufs,
    truePeakDb: metrics.truePeakDb,
    hardCuts: measureHardCutsFromVideo(mp4Path),
    maxStaticSpanS: measureMaxStaticSpanS(mp4Path),
    fps: stream.fps ?? 30,
    durationS: stream.durationS ?? Number((totalDurMs / 1000).toFixed(2)),
    eventsPerSecond: gates.eventsPerSecond,
    fallbackReasons,
    fidelityPassed,
    noConsecutiveRepeatHeroOk: gates.noConsecutiveRepeatHeroOk,
  };
}

async function main() {
  const reviewDir = path.resolve('benchmark/review');
  fs.mkdirSync(reviewDir, { recursive: true });

  const scriptCpu =
    'L1 CPU cache keeps hot memory instructions nanoseconds away. Copper traces route every byte straight into the silicon core.';
  const scriptRobot =
    'A curious robot mascot scans the dark vault with glowing eyes. Sudden failure triggers panic sparks until the terminal recovers.';
  const scriptFinance =
    'Quarterly revenue jumped three hundred percent after cutting cloud waste. Global subscriptions scaled across forty countries in one year.';
  const scriptCpuEdited =
    'L1 CPU cache keeps hot memory instructions nanoseconds away. A proud robot mascot celebrates the cache hit with confetti.';

  const browser = await chromium.launch({
    executablePath: findLocalBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const blockCache = new Map<string, { mp4Path: string; dsl: SceneDsl; render: RenderResult; framesDir: string }>();

  try {
    console.log('=== MotionForge Proof Tests (Step 4 & Step 5) ===');
    const cpu = await renderScriptEndToEnd({
      name: 'cpu_cache',
      script: scriptCpu,
      reviewDir,
      browser,
      blockCache,
    });
    const robot = await renderScriptEndToEnd({
      name: 'robot_story',
      script: scriptRobot,
      reviewDir,
      browser,
    });
    const finance = await renderScriptEndToEnd({
      name: 'finance_chart',
      script: scriptFinance,
      reviewDir,
      browser,
    });
    const cpuEdited = await renderScriptEndToEnd({
      name: 'cpu_cache_edited',
      script: scriptCpuEdited,
      reviewDir,
      browser,
      blockCache,
    });

    // 1. DEPENDENCE TEST: 3 different scripts MUST produce visually distinct MP4s (center-stage SSIM < 0.85)
    const ssimCpuRobot = measureCenterVideoSsim(cpu.mp4Path, robot.mp4Path);
    const ssimCpuFinance = measureCenterVideoSsim(cpu.mp4Path, finance.mp4Path);
    const ssimRobotFinance = measureCenterVideoSsim(robot.mp4Path, finance.mp4Path);
    const dependencePassed =
      ssimCpuRobot < 0.85 && ssimCpuFinance < 0.85 && ssimRobotFinance < 0.85;

    // 2. EDIT TEST: editing ONLY sentence 2 keeps Block 1 identical (SSIM >= 0.999) & changes Block 2 (center-stage SSIM < 0.85)
    const b1FrameBefore = path.join(cpu.blockFrameDirs[0], 'frame_00030.png');
    const b1FrameAfter = path.join(cpuEdited.blockFrameDirs[0], 'frame_00030.png');
    const b2FrameBefore = path.join(cpu.blockFrameDirs[1], 'frame_00030.png');
    const b2FrameAfter = path.join(cpuEdited.blockFrameDirs[1], 'frame_00030.png');
    const editB1Ssim = measureFrameSsim(b1FrameBefore, b1FrameAfter, false);
    const editB2Ssim = measureFrameSsim(b2FrameBefore, b2FrameAfter, true);
    const editPassed =
      cpu.blockCacheKeys[0] === cpuEdited.blockCacheKeys[0] &&
      cpu.blockCacheKeys[1] !== cpuEdited.blockCacheKeys[1] &&
      editB1Ssim >= 0.999 &&
      editB2Ssim < 0.85;

    // 3. FIDELITY + NO CONSECUTIVE HERO REPEAT + REAL-FILE GATES
    const all = [cpu, robot, finance, cpuEdited];
    const fidelityPassed = all.every((a) => a.fidelityPassed && a.noConsecutiveRepeatHeroOk);
    const realGatesPassed = all.every(
      (a) =>
        a.maxStaticSpanS <= 0.5 &&
        a.hardCuts <= Math.max(1, Math.floor(a.durationS / 30)) &&
        a.integratedLufs >= -16.5 &&
        a.integratedLufs <= -11.5 &&
        a.fps === 30 &&
        a.eventsPerSecond >= 0.75,
    );

    // 4. Compare with /reference
    const refs = inspectReferenceVideos();
    const refBaseline =
      refs.length > 0
        ? `${refs[0].referenceFile} (cadence ${refs[0].averageEventCadenceS}s)`
        : 'EMPTY /reference -> STYLE_BIBLE baseline (0.75-1.25 events/s, <=0.5s static, <=1 cut/30s, -14 LUFS)';

    console.log('\n--- Proof Test Assertions ---');
    console.log(`Dependence (SSIM < 0.85): cpu-robot=${ssimCpuRobot}, cpu-finance=${ssimCpuFinance}, robot-finance=${ssimRobotFinance} => ${dependencePassed ? 'PASS' : 'FAIL'}`);
    console.log(`Edit Isolation: Block1 SSIM=${editB1Ssim} (>=0.999), Block2 SSIM=${editB2Ssim} (<0.85) => ${editPassed ? 'PASS' : 'FAIL'}`);
    console.log(`Fidelity & No-Repeat-Hero => ${fidelityPassed ? 'PASS' : 'FAIL'}`);
    console.log(`Real-File Gates (30fps, <=0.5s static, <=1 cut/30s, -14 LUFS) => ${realGatesPassed ? 'PASS' : 'FAIL'}`);

    console.log('\n--- Comparison vs /reference ---');
    console.log(`Reference source: ${refBaseline}`);
    console.log('| Video | FPS | Dur(s) | Events/s | MaxStatic(s) | HardCuts | LUFS | Hero Components | Fallback |');
    console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const a of all) {
      const heroes = a.dsls.map((d) => getHeroComponent(d)).join(' -> ');
      console.log(
        `| ${a.name}.mp4 | ${a.fps} | ${a.durationS} | ${a.eventsPerSecond} | ${a.maxStaticSpanS} | ${a.hardCuts} | ${a.integratedLufs} | ${heroes} | ${a.fallbackReasons.join('; ') || 'none'} |`,
      );
    }

    const summary = {
      timestamp: new Date().toISOString(),
      referenceBaseline: refBaseline,
      dependence: { ssimCpuRobot, ssimCpuFinance, ssimRobotFinance, passed: dependencePassed },
      editIsolation: { editB1Ssim, editB2Ssim, passed: editPassed },
      fidelityPassed,
      realGatesPassed,
      artifacts: all.map((a) => ({
        name: a.name,
        mp4Path: path.relative(process.cwd(), a.mp4Path),
        contactSheetPath: path.relative(process.cwd(), a.contactSheetPath),
        fps: a.fps,
        durationS: a.durationS,
        eventsPerSecond: a.eventsPerSecond,
        maxStaticSpanS: a.maxStaticSpanS,
        hardCuts: a.hardCuts,
        integratedLufs: a.integratedLufs,
        truePeakDb: a.truePeakDb,
        heroes: a.dsls.map((d) => getHeroComponent(d)),
        fallbackReasons: a.fallbackReasons,
      })),
    };
    fs.writeFileSync(path.join(reviewDir, 'proof_results.json'), JSON.stringify(summary, null, 2));

    if (!dependencePassed || !editPassed || !fidelityPassed || !realGatesPassed) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
