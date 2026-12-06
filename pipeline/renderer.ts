import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';

const CHROME_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

export function findLocalBrowserExecutable(): string {
  for (const p of CHROME_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No local Chrome or Edge binary found');
}

export interface RenderResult {
  keyframePaths: string[];
  mp4Path?: string;
  frameMotionScore: number;
  nonBlankScore: number;
  runtimeError?: string;
  renderMs: number;
}

export async function renderSceneWithPlaywright(opts: {
  html: string;
  outDir: string;
  durationMs: number;
  width?: number;
  height?: number;
  audioWavPath?: string;
  fps?: number;
  encodeMp4?: boolean;
  keyframeTimesMs?: number[];
  sharedBrowser?: Browser;
}): Promise<RenderResult> {
  const startPerf = performance.now();
  const {
    html,
    outDir,
    durationMs,
    width = 1920,
    height = 1080,
    audioWavPath,
    fps = 30,
    encodeMp4 = false,
    keyframeTimesMs,
    sharedBrowser,
  } = opts;

  fs.mkdirSync(outDir, { recursive: true });
  const framesDir = path.join(outDir, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });

  const ownBrowser = !sharedBrowser;
  const browser =
    sharedBrowser ||
    (await chromium.launch({
      executablePath: findLocalBrowserExecutable(),
      headless: true,
      args: ['--no-sandbox', '--disable-gpu-sandbox'],
    }));

  const page = await browser.newPage({ viewport: { width, height } });
  const keyframePaths: string[] = [];
  const keyframeBuffers: Buffer[] = [];

  try {
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await page
      .waitForFunction(() => (window as unknown as { __flowReady?: boolean }).__flowReady !== false, {
        timeout: 4000,
      })
      .catch(() => {});

    const kfTimes =
      keyframeTimesMs && keyframeTimesMs.length > 0
        ? keyframeTimesMs
        : [
            Math.round(durationMs * 0.15),
            Math.round(durationMs * 0.5),
            Math.round(durationMs * 0.85),
          ];

    let runtimeError: string | undefined;
    // Capture keyframes for critique & thumbnail preview
    for (let i = 0; i < kfTimes.length; i++) {
      const t = Math.max(0, Math.min(durationMs, kfTimes[i]));
      const errMsg = await page.evaluate((ms) => {
        (window as unknown as { __renderAtTime: (m: number) => void }).__renderAtTime(ms);
        return (window as unknown as { __renderError?: string | null }).__renderError || null;
      }, t);
      if (errMsg && !runtimeError) runtimeError = errMsg;
      const kfPath = path.join(outDir, `keyframe_${i + 1}.png`);
      const buf = await page.screenshot({ path: kfPath, type: 'png' });
      keyframePaths.push(kfPath);
      keyframeBuffers.push(buf);
    }

    // Measure actual visual non-blank diversity & frame-to-frame motion delta across rendered PNGs
    const avgSize =
      keyframeBuffers.reduce((a, b) => a + b.length, 0) / Math.max(1, keyframeBuffers.length);
    const nonBlankScore = avgSize > 35_000 ? 95 : avgSize > 15_000 ? 82 : 45;

    let diffCount = 0;
    for (let i = 1; i < keyframeBuffers.length; i++) {
      if (!keyframeBuffers[i].equals(keyframeBuffers[i - 1])) diffCount += 1;
    }
    const frameMotionScore =
      keyframeBuffers.length > 1
        ? Math.round((diffCount / (keyframeBuffers.length - 1)) * 100)
        : 80;

    let mp4Path: string | undefined;
    if (encodeMp4) {
      const totalFrames = Math.max(15, Math.round((durationMs / 1000) * fps));
      for (let f = 0; f < totalFrames; f++) {
        const tMs = Math.round((f / fps) * 1000);
        await page.evaluate((ms) => {
          (window as unknown as { __renderAtTime: (m: number) => void }).__renderAtTime(ms);
        }, tMs);
        const frameName = `frame_${String(f).padStart(5, '0')}.png`;
        await page.screenshot({ path: path.join(framesDir, frameName), type: 'png' });
      }

      mp4Path = path.join(outDir, 'render_1080p.mp4');
      const ffArgs = ['-y', '-framerate', String(fps), '-i', path.join(framesDir, 'frame_%05d.png')];
      if (audioWavPath && fs.existsSync(audioWavPath)) {
        ffArgs.push('-i', audioWavPath, '-c:a', 'aac', '-shortest');
      }
      ffArgs.push(
        '-r',
        String(fps),
        '-vsync',
        'cfr',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        mp4Path,
      );
      execFileSync(FFMPEG_EXE, ffArgs, { stdio: 'pipe' });
    }

    return {
      keyframePaths,
      mp4Path,
      frameMotionScore: runtimeError ? 0 : frameMotionScore,
      nonBlankScore: runtimeError ? 0 : nonBlankScore,
      runtimeError,
      renderMs: Math.round(performance.now() - startPerf),
    };
  } finally {
    await page.close();
    if (ownBrowser) await browser.close();
  }
}
