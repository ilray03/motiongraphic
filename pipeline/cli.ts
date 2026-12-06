import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { synthesizeSpeechWithTimestamps, transcribeAudioWithWords } from './transcriber';
import { alignAndSplitIntoBlocks } from './aligner';
import {
  generateValidatedSceneDsl,
  type SceneDsl,
  type TargetLanguage,
  type VideoFormat,
  type VisualLanguage,
} from './sceneDsl';
import { compileDslToDrawBody, getDslDimensions, renderDslToHtml } from './dslRenderer';
import { matchPromptTriggersToWords } from './sceneGenerator';
import { findLocalBrowserExecutable, renderSceneWithPlaywright, type RenderResult } from './renderer';
import { critiqueRenderedBlock } from './critic';
import { mixMasterAudio } from './audioMixer';
import { exportAllFlowPrompts, loadFlowMediaDataUris, resolveFlowInboxMedia } from './flowInbox';
import { evaluateQualityGates } from './qualityGates';
import { generateImageAsset } from './gemini';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

/**
 * MotionForge End-to-end CLI pipeline:
 * script/audio -> word timestamps -> alignment -> Scene DSL + validation -> Flow inbox ->
 * Playwright render + critique loop -> sidechain-ducked -14 LUFS audio -> MP4 + Quality Gates + Flow prompts
 */
async function main() {
  const args = process.argv.slice(2);
  const getArg = (name: string) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : '';
  };

  const scriptText =
    getArg('script') ||
    'Welcome to MotionForge where one sentence builds an animated scene. Copper traces pulse inside the neural core on "neural".';
  const audioInput = getArg('audio');
  const language = (getArg('lang') || 'en') as TargetLanguage;
  const format = (getArg('format') || '16:9') as VideoFormat;
  const visualLanguage = (getArg('style') || 'A') as VisualLanguage;
  const outDir = path.resolve(getArg('out') || 'output/project-run');
  fs.mkdirSync(outDir, { recursive: true });

  const wavPath = audioInput ? path.resolve(audioInput) : path.join(outDir, 'voice.wav');
  const transcription = audioInput
    ? transcribeAudioWithWords(wavPath, scriptText)
    : synthesizeSpeechWithTimestamps(scriptText, wavPath);

  const { blocks, dropped } = alignAndSplitIntoBlocks(transcription.words, scriptText);
  console.log(`Aligned ${blocks.length} block(s); dropped ${dropped.length} repetition/filler(s).`);

  const { width, height } = getDslDimensions(format);
  const browser = await chromium.launch({
    executablePath: findLocalBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const blockMp4s: string[] = [];
  const dsls: SceneDsl[] = [];
  const renders: RenderResult[] = [];
  const wordsByBlock = [];
  let prevAnchor = undefined as SceneDsl['exitAnchor'] | undefined;

  try {
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      const blkDir = path.join(outDir, blk.id);
      const localWords = blk.words.map((w) => ({
        word: w.word,
        startMs: Math.max(0, w.startMs - blk.startMs),
        endMs: Math.max(80, w.endMs - blk.startMs),
      }));
      wordsByBlock.push(localWords);
      const durMs = Math.max(1500, blk.endMs - blk.startMs);
      const flowMedia = resolveFlowInboxMedia(blk.id, durMs, blkDir);
      const optionalGeminiImg =
        !flowMedia
          ? await generateImageAsset(blk.spokenText, path.join(blkDir, 'gemini_bg.png'))
          : null;
      const mediaPath = flowMedia?.preparedPath || optionalGeminiImg || undefined;
      const flowFrames = mediaPath
        ? loadFlowMediaDataUris(mediaPath, flowMedia?.framePaths)
        : [];

      let hints: string[] = [];
      let bestDsl: SceneDsl | null = null;
      let bestHtml = '';
      let bestRender: RenderResult | null = null;

      for (let attempt = 1; attempt <= 5; attempt++) {
        const { dsl } = await generateValidatedSceneDsl({
          blockId: blk.id,
          order: i,
          spokenText: blk.spokenText,
          prompt: hints.length ? `${blk.spokenText} (${hints.join('; ')})` : blk.spokenText,
          durationMs: durMs,
          words: localWords,
          language,
          format,
          visualLanguage,
          prevExitAnchor: prevAnchor,
          flowMediaPath: mediaPath,
        });
        const html = renderDslToHtml(dsl, localWords, flowFrames);
        const drawBody = compileDslToDrawBody(dsl, localWords, flowFrames);
        const kfRender = await renderSceneWithPlaywright({
          html,
          outDir: blkDir,
          durationMs: durMs,
          width,
          height,
          encodeMp4: false,
          sharedBrowser: browser,
        });
        const critique = await critiqueRenderedBlock({
          prompt: blk.spokenText,
          scene: {
            html,
            drawBody,
            componentsUsed: dsl.layers.map((l) => l.component),
            triggerTimestamps: matchPromptTriggersToWords(blk.spokenText, localWords, durMs),
            generator: 'local-procedural',
          },
          render: kfRender,
          words: localWords,
        });

        bestDsl = dsl;
        bestHtml = html;
        bestRender = kfRender;
        if (critique.average >= 80) break;
        hints = [...hints, ...critique.fixes];
      }

      if (bestDsl && bestHtml && bestRender) {
        dsls.push(bestDsl);
        prevAnchor = bestDsl.exitAnchor;
        renders.push(bestRender);
        const fullRender = await renderSceneWithPlaywright({
          html: bestHtml,
          outDir: blkDir,
          durationMs: durMs,
          width,
          height,
          encodeMp4: true,
          sharedBrowser: browser,
        });
        if (fullRender.mp4Path) blockMp4s.push(fullRender.mp4Path);
      }
    }
  } finally {
    await browser.close();
  }

  const allSfx = dsls.flatMap((d, idx) => {
    const offset = blocks[idx]?.startMs ?? 0;
    return d.sfxCues.map((c) => ({ ...c, atMs: c.atMs + offset }));
  });
  const totalDurMs = Math.max(2000, transcription.durationMs);
  const { masterWavPath, metrics } = mixMasterAudio({
    voiceWavPath: wavPath,
    sfxCues: allSfx,
    durationMs: totalDurMs,
    outPath: path.join(outDir, 'master_audio.wav'),
    workDir: path.join(outDir, 'audio_work'),
  });

  let finalMp4: string | undefined;
  if (blockMp4s.length > 0) {
    const concatTxt = path.join(outDir, 'concat.txt');
    fs.writeFileSync(concatTxt, blockMp4s.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
    finalMp4 = path.join(outDir, 'final_1080p.mp4');
    execFileSync(
      FFMPEG_EXE,
      ['-y', '-f', 'concat', '-safe', '0', '-i', concatTxt, '-i', masterWavPath, '-c:v', 'copy', '-c:a', 'aac', '-shortest', finalMp4],
      { stdio: 'pipe' },
    );
  }

  const flowPromptsPath = exportAllFlowPrompts(dsls, path.join(outDir, 'flow_prompts.txt'));
  const qg = evaluateQualityGates({
    dsls,
    renders,
    wordsByBlock,
    mp4Path: finalMp4,
    loudness: metrics,
  });

  fs.writeFileSync(
    path.join(outDir, 'timeline.json'),
    JSON.stringify({ format, language, dsls, qualityGates: qg, loudness: metrics, finalMp4, flowPromptsPath }, null, 2),
  );
  console.log(`MotionForge CLI complete: ${finalMp4 || 'dry-run'} | LUFS=${metrics.integratedLufs} | Gates=${qg.passed ? 'PASS' : 'FAIL'}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
