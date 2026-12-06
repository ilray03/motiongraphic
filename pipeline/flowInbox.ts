import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { exportGoogleFlowPrompt, type SceneDsl } from './sceneDsl';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

export interface FlowInboxMatch {
  blockId: string;
  sourceFile: string;
  kind: 'video' | 'image';
  preparedPath: string;
  framePaths?: string[];
  fps?: number;
}

export function ensureFlowInbox(dir = path.resolve('flow_inbox')): string {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'README.md'),
      `# flow_inbox\n\nDrop clips or images generated in Google Flow here named after your block ID (e.g. \`blk-1.mp4\`, \`block-2.png\`).\nMotionForge automatically matches them to the block, re-times clips to voice duration with FFmpeg, and composites them inside the continuous flow engine.\n`,
    );
  }
  return dir;
}

/**
 * Scans flow_inbox/ for clips/images matching block IDs (e.g., blk-1.mp4 or b01.mp4)
 * and re-times video clips to match the block's exact voice duration.
 */
export function resolveFlowInboxMedia(
  blockId: string,
  targetDurationMs: number,
  workDir: string,
  inboxDir = path.resolve('flow_inbox'),
): FlowInboxMatch | null {
  ensureFlowInbox(inboxDir);
  const files = fs
    .readdirSync(inboxDir)
    .filter((f) => /\.(mp4|mov|webm|png|jpg|jpeg|webp)$/i.test(f));

  const normBlock = blockId.toLowerCase().replace(/[^a-z0-9]/g, '');
  const match = files.find((f) => {
    const stem = path.basename(f, path.extname(f)).toLowerCase().replace(/[^a-z0-9]/g, '');
    return stem === normBlock || stem.startsWith(normBlock);
  });
  if (!match) return null;

  const sourceFile = path.join(inboxDir, match);
  const isImage = /\.(png|jpg|jpeg|webp)$/i.test(match);
  if (isImage) {
    return { blockId, sourceFile, kind: 'image', preparedPath: sourceFile };
  }

  // Re-time video clip cleanly to targetDurationMs using FFmpeg and extract deterministic frame sequence
  fs.mkdirSync(workDir, { recursive: true });
  const preparedPath = path.join(workDir, `${blockId}_flow_retimed.mp4`);
  const framesDir = path.join(workDir, `${blockId}_flow_frames`);
  const sampleFps = 10;
  try {
    const durS = Math.max(0.6, targetDurationMs / 1000).toFixed(2);
    execFileSync(
      FFMPEG_EXE,
      ['-y', '-stream_loop', '-1', '-i', sourceFile, '-t', durS, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', preparedPath],
      { stdio: 'pipe' },
    );
    fs.mkdirSync(framesDir, { recursive: true });
    execFileSync(
      FFMPEG_EXE,
      ['-y', '-i', preparedPath, '-vf', `fps=${sampleFps},scale=960:-2`, '-q:v', '4', path.join(framesDir, 'f_%04d.jpg')],
      { stdio: 'pipe' },
    );
    const framePaths = fs
      .readdirSync(framesDir)
      .filter((f) => f.endsWith('.jpg'))
      .sort()
      .map((f) => path.join(framesDir, f));
    return { blockId, sourceFile, kind: 'video', preparedPath, framePaths, fps: sampleFps };
  } catch {
    return { blockId, sourceFile, kind: 'video', preparedPath: sourceFile };
  }
}

/**
 * Encodes an image or extracted Flow clip frames as data URIs for deterministic Canvas rendering.
 */
export function loadFlowMediaDataUris(
  mediaPath: string,
  framePaths?: string[],
): string[] {
  if (framePaths && framePaths.length > 0) {
    return framePaths
      .filter((p) => fs.existsSync(p))
      .slice(0, 60)
      .map((p) => `data:image/jpeg;base64,${fs.readFileSync(p).toString('base64')}`);
  }
  if (!mediaPath || !fs.existsSync(mediaPath)) return [];
  const ext = path.extname(mediaPath).toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return [`data:${mime};base64,${fs.readFileSync(mediaPath).toString('base64')}`];
  }
  return [];
}

export function exportAllFlowPrompts(
  dsls: SceneDsl[],
  outPath = path.resolve('output/flow_prompts.txt'),
): string {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const content = dsls.map((d) => exportGoogleFlowPrompt(d)).join('\n\n');
  fs.writeFileSync(outPath, content, 'utf8');
  return outPath;
}
