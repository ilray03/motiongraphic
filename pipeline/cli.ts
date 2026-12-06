import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { synthesizeSpeechWithTimestamps, transcribeAudioWithWords } from './transcriber';
import { alignAndSplitIntoBlocks } from './aligner';
import { generateSceneForBlock } from './sceneGenerator';
import { findLocalBrowserExecutable, renderSceneWithPlaywright } from './renderer';
import { critiqueRenderedBlock } from './critic';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

/**
 * End-to-end CLI pipeline:
 * audio/script -> word timestamps -> alignment -> block scenes -> critique loop -> 1080p MP4 + timeline.json
 */
async function main() {
  const args = process.argv.slice(2);
  const getArg = (name: string) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : '';
  };

  const scriptText =
    getArg('script') ||
    'Un curseur dépose une flamme sur un personnage de journal : il prend feu et panique. Un robot IA inspecte une timeline avec une loupe, des câbles se branchent jusqu a un nuage.';
  const audioInput = getArg('audio');
  const outDir = path.resolve(getArg('out') || 'output/project-run');
  fs.mkdirSync(outDir, { recursive: true });

  const wavPath = audioInput ? path.resolve(audioInput) : path.join(outDir, 'voice.wav');
  const transcription = audioInput
    ? transcribeAudioWithWords(wavPath, scriptText)
    : synthesizeSpeechWithTimestamps(scriptText, wavPath);

  const { blocks, dropped } = alignAndSplitIntoBlocks(transcription.words, scriptText);
  console.log(`Aligned ${blocks.length} block(s); dropped ${dropped.length} repetition/filler(s).`);

  const browser = await chromium.launch({
    executablePath: findLocalBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const blockMp4s: string[] = [];
  const timelineBlocks: Array<Record<string, unknown>> = [];

  try {
    for (const blk of blocks) {
      const blkDir = path.join(outDir, blk.id);
      const localWords = blk.words.map((w) => ({
        word: w.word,
        startMs: Math.max(0, w.startMs - blk.startMs),
        endMs: Math.max(80, w.endMs - blk.startMs),
      }));
      const durMs = Math.max(1500, blk.endMs - blk.startMs);

      let hints: string[] = [];
      let finalHtml = '';
      let finalScore = 0;

      for (let attempt = 1; attempt <= 5; attempt++) {
        const scene = await generateSceneForBlock({
          prompt: blk.spokenText,
          durationMs: durMs,
          words: localWords,
          critiqueHints: hints,
        });
        const kfRender = await renderSceneWithPlaywright({
          html: scene.html,
          outDir: blkDir,
          durationMs: durMs,
          encodeMp4: false,
          sharedBrowser: browser,
        });
        const critique = await critiqueRenderedBlock({
          prompt: blk.spokenText,
          scene,
          render: kfRender,
          words: localWords,
        });
        finalHtml = scene.html;
        finalScore = critique.average;
        if (critique.average >= 85) break;
        hints = [...hints, ...critique.fixes];
      }

      const fullRender = await renderSceneWithPlaywright({
        html: finalHtml,
        outDir: blkDir,
        durationMs: durMs,
        encodeMp4: true,
        sharedBrowser: browser,
      });
      if (fullRender.mp4Path) blockMp4s.push(fullRender.mp4Path);

      timelineBlocks.push({
        id: blk.id,
        startMs: blk.startMs,
        endMs: blk.endMs,
        spokenText: blk.spokenText,
        score: finalScore,
        mp4: fullRender.mp4Path,
      });
    }
  } finally {
    await browser.close();
  }

  // Concat blocks + mux original audio track into final 1080p MP4
  const finalMp4 = path.join(outDir, 'final_1080p.mp4');
  if (blockMp4s.length > 0) {
    const concatList = path.join(outDir, 'concat.txt');
    fs.writeFileSync(
      concatList,
      blockMp4s.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
    );
    execFileSync(
      FFMPEG_EXE,
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatList,
        '-i',
        wavPath,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        finalMp4,
      ],
      { stdio: 'pipe' },
    );
  }

  const timelineJsonPath = path.join(outDir, 'timeline.json');
  fs.writeFileSync(
    timelineJsonPath,
    JSON.stringify({ finalMp4, droppedFalseStarts: dropped, blocks: timelineBlocks }, null, 2),
  );
  console.log(`Export complete: ${finalMp4}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
