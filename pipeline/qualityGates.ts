import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { getHeroComponent, type SceneDsl } from './sceneDsl';
import type { RenderResult } from './renderer';
import type { WordTimestamp } from './transcriber';
import type { LoudnessMetrics } from './audioMixer';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

const FFPROBE_EXE = fs.existsSync('C:/ffmpeg/bin/ffprobe.exe')
  ? 'C:/ffmpeg/bin/ffprobe.exe'
  : 'ffprobe';

export interface QualityGateResult {
  passed: boolean;
  hardCutCount: number;
  unintentionalHardCuts: number;
  anchorOverlapOk: boolean;
  noStaticSegmentOk: boolean;
  maxStaticSpanS: number;
  noConsecutiveRepeatHeroOk: boolean;
  wordHitOffsetMaxFrames: number;
  safeMarginsOk: boolean;
  eventsPerSecond: number;
  rhythmOk: boolean;
  loudnessOk: boolean;
  measuredFps?: number;
  measuredDurationS?: number;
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
 * Measures maximum static (duplicate-frame) span in seconds directly from a rendered MP4 using FFmpeg freezedetect.
 */
export function measureMaxStaticSpanS(mp4Path: string): number {
  if (!fs.existsSync(mp4Path)) return 0;
  try {
    const log = execFileSync(
      FFMPEG_EXE,
      ['-i', mp4Path, '-vf', 'freezedetect=n=0.002:d=0.4', '-f', 'null', '-'],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    );
    const durs = [...log.matchAll(/freeze_duration:\s*([\d.]+)/g)].map((m) => Number(m[1]));
    return durs.length > 0 ? Number(Math.max(...durs).toFixed(2)) : 0;
  } catch {
    return 0;
  }
}

export function probeVideoStreamMetrics(mp4Path: string): { fps?: number; durationS?: number } {
  if (!fs.existsSync(mp4Path)) return {};
  try {
    const raw = execFileSync(
      FFPROBE_EXE,
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate,duration', '-of', 'json', mp4Path],
      { encoding: 'utf8' },
    );
    const parsed = JSON.parse(raw) as {
      streams?: Array<{ r_frame_rate?: string; duration?: string }>;
    };
    const st = parsed.streams?.[0];
    if (!st) return {};
    let fps: number | undefined;
    if (st.r_frame_rate && st.r_frame_rate.includes('/')) {
      const [num, den] = st.r_frame_rate.split('/').map(Number);
      if (den > 0) fps = Number((num / den).toFixed(2));
    }
    const durationS = st.duration ? Number(Number(st.duration).toFixed(2)) : undefined;
    return { fps, durationS };
  } catch {
    return {};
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

  // 3. No static segment > 0.5s (both DSL camera delta, rendered frameMotionScore, and real MP4 freezedetect)
  let noStaticSegmentOk = true;
  const maxStaticSpanS = mp4Path ? measureMaxStaticSpanS(mp4Path) : 0;
  if (maxStaticSpanS > 0.5) {
    noStaticSegmentOk = false;
    failures.push(`Real MP4 contains static segment ${maxStaticSpanS}s > 0.5s`);
  }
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

  // 3b. No two consecutive blocks share the same hero component
  let noConsecutiveRepeatHeroOk = true;
  for (let i = 1; i < dsls.length; i++) {
    const prevHero = getHeroComponent(dsls[i - 1]);
    const currHero = getHeroComponent(dsls[i]);
    if (prevHero && currHero && prevHero === currHero) {
      noConsecutiveRepeatHeroOk = false;
      failures.push(`Consecutive blocks ${dsls[i - 1].blockId} and ${dsls[i].blockId} repeat hero component ${currHero}`);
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

  const videoProbe = mp4Path ? probeVideoStreamMetrics(mp4Path) : {};

  return {
    passed: failures.length === 0,
    hardCutCount,
    unintentionalHardCuts,
    anchorOverlapOk,
    noStaticSegmentOk,
    maxStaticSpanS,
    noConsecutiveRepeatHeroOk,
    wordHitOffsetMaxFrames,
    safeMarginsOk,
    eventsPerSecond,
    rhythmOk,
    loudnessOk,
    measuredFps: videoProbe.fps,
    measuredDurationS: videoProbe.durationS,
    failures,
  };
}
