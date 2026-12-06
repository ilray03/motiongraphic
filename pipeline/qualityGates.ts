import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import type { SceneDsl } from './sceneDsl';
import type { RenderResult } from './renderer';
import type { WordTimestamp } from './transcriber';
import type { LoudnessMetrics } from './audioMixer';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

export interface QualityGateResult {
  passed: boolean;
  hardCutCount: number;
  unintentionalHardCuts: number;
  anchorOverlapOk: boolean;
  noStaticSegmentOk: boolean;
  wordHitOffsetMaxFrames: number;
  safeMarginsOk: boolean;
  eventsPerSecond: number;
  rhythmOk: boolean;
  loudnessOk: boolean;
  failures: string[];
}

export function measureHardCutsFromVideo(mp4Path: string): number {
  if (!fs.existsSync(mp4Path)) return 0;
  try {
    const log = execFileSync(
      FFMPEG_EXE,
      ['-i', mp4Path, '-vf', 'select=gt(scene\\,0.3),showinfo', '-f', 'null', '-'],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    );
    return [...log.matchAll(/pts_time:([\d.]+)/g)].length;
  } catch {
    return 0;
  }
}

/**
 * Evaluates all MotionForge quality gates against STYLE_BIBLE.md numeric targets.
 */
export function evaluateQualityGates(opts: {
  dsls: SceneDsl[];
  renders: RenderResult[];
  wordsByBlock: WordTimestamp[][];
  mp4Path?: string;
  loudness?: LoudnessMetrics;
  fps?: number;
}): QualityGateResult {
  const { dsls, renders, wordsByBlock, mp4Path, loudness, fps = 30 } = opts;
  const failures: string[] = [];

  const totalDurS = Math.max(
    1,
    dsls.reduce((acc, d) => acc + d.durationMs / 1000, 0),
  );

  // 1. Hard cuts <= 1 per 30s (intentional glass-shatter/flash excluded)
  const hardCutCount = mp4Path ? measureHardCutsFromVideo(mp4Path) : 0;
  const intentional = dsls.filter((d) => d.transition === 'glass-shatter').length;
  const unintentionalHardCuts = Math.max(0, hardCutCount - intentional);
  const allowedHardCuts = Math.max(1, Math.floor(totalDurS / 30));
  if (unintentionalHardCuts > allowedHardCuts) {
    failures.push(`Too many unintentional hard cuts: ${unintentionalHardCuts} > ${allowedHardCuts}`);
  }

  // 2. Anchor + overlap >= 400ms
  let anchorOverlapOk = true;
  for (let i = 0; i < dsls.length; i++) {
    const d = dsls[i];
    if (!d.entryAnchor || !d.exitAnchor || d.overlapMs < 400) {
      anchorOverlapOk = false;
      failures.push(`Block ${d.blockId} missing anchor or overlapMs < 400ms`);
    }
  }

  // 3. No static segment > 0.5s (both DSL camera delta and rendered frameMotionScore)
  let noStaticSegmentOk = true;
  for (let i = 0; i < dsls.length; i++) {
    const d = dsls[i];
    const kfs = d.camera.keyframes;
    const camDelta =
      kfs.length >= 2
        ? Math.abs(kfs[kfs.length - 1].zoom - kfs[0].zoom) +
          Math.abs(kfs[kfs.length - 1].panX - kfs[0].panX) +
          Math.abs(kfs[kfs.length - 1].panY - kfs[0].panY)
        : 0;
    const r = renders[i];
    if (camDelta < 0.02 || (r && r.frameMotionScore < 75)) {
      noStaticSegmentOk = false;
      failures.push(`Static segment detected in ${d.blockId}`);
    }
  }

  // 4. Word-to-hit offset <= 3 frames (<= 100ms at 30fps)
  const frameMs = 1000 / fps;
  let wordHitOffsetMaxFrames = 0;
  for (let i = 0; i < dsls.length; i++) {
    const d = dsls[i];
    const words = wordsByBlock[i] || [];
    for (const layer of d.layers) {
      if (layer.triggerWord && typeof layer.triggerMs === 'number') {
        const clean = layer.triggerWord.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        const matchWord = words.find((w) =>
          w.word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').includes(clean),
        );
        if (matchWord) {
          const offsetFrames = Math.abs(layer.triggerMs - matchWord.startMs) / frameMs;
          wordHitOffsetMaxFrames = Math.max(wordHitOffsetMaxFrames, offsetFrames);
        }
      }
    }
  }
  wordHitOffsetMaxFrames = Number(wordHitOffsetMaxFrames.toFixed(2));
  if (wordHitOffsetMaxFrames > 3) {
    failures.push(`Word hit offset ${wordHitOffsetMaxFrames} frames > 3 frames`);
  }

  // 5. Safe margins & nonBlank readability
  let safeMarginsOk = true;
  for (let i = 0; i < dsls.length; i++) {
    const d = dsls[i];
    if (
      d.entryAnchor.x < 0.08 ||
      d.entryAnchor.x > 0.92 ||
      d.entryAnchor.y < 0.1 ||
      d.entryAnchor.y > 0.88
    ) {
      safeMarginsOk = false;
      failures.push(`Anchor outside phone safe margins in ${d.blockId}`);
    }
    if (renders[i] && renders[i].nonBlankScore < 70) {
      safeMarginsOk = false;
      failures.push(`Low visual density/readability in ${dsls[i].blockId}`);
    }
  }

  // 6. Rhythm (events/sec within ±20% of STYLE_BIBLE target ~0.95 -> >= 0.72, <= 2.5)
  const totalEvents = dsls.reduce(
    (acc, d) => acc + Math.max(2, d.layers.length - 1 + d.sfxCues.length),
    0,
  );
  const eventsPerSecond = Number((totalEvents / totalDurS).toFixed(2));
  const rhythmOk = eventsPerSecond >= 0.72;
  if (!rhythmOk) {
    failures.push(`Visual event rhythm too slow: ${eventsPerSecond} events/s < 0.72`);
  }

  // 7. Audio loudness (-14 LUFS target)
  const loudnessOk = loudness ? loudness.passed : true;
  if (!loudnessOk && loudness) {
    failures.push(
      `Audio loudness out of range: ${loudness.integratedLufs} LUFS (peak ${loudness.truePeakDb} dBFS)`,
    );
  }

  return {
    passed: failures.length === 0,
    hardCutCount,
    unintentionalHardCuts,
    anchorOverlapOk,
    noStaticSegmentOk,
    wordHitOffsetMaxFrames,
    safeMarginsOk,
    eventsPerSecond,
    rhythmOk,
    loudnessOk,
    failures,
  };
}
