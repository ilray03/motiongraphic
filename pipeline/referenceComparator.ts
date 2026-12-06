import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

export interface ReferenceComparison {
  referenceFile: string;
  keyframeCount: number;
  sceneCutTimestampsS: number[];
  averageEventCadenceS: number;
}

/**
 * Inspects any reference videos placed in /reference:
 * extracts keyframes + computes editing event cadence via FFmpeg scene change filter.
 */
export function inspectReferenceVideos(
  refDir = path.resolve('reference'),
  outDir = path.resolve('benchmark/reference_analysis'),
): ReferenceComparison[] {
  if (!fs.existsSync(refDir)) return [];
  const files = fs
    .readdirSync(refDir)
    .filter((f) => /\.(mp4|mov|webm|mkv)$/i.test(f));
  if (files.length === 0) return [];

  fs.mkdirSync(outDir, { recursive: true });
  const results: ReferenceComparison[] = [];

  for (const file of files) {
    const fullPath = path.join(refDir, file);
    const refOut = path.join(outDir, file.replace(/[^a-z0-9_-]/gi, '_'));
    fs.mkdirSync(refOut, { recursive: true });

    try {
      // Extract up to 5 evenly spaced keyframes
      execFileSync(
        FFMPEG_EXE,
        [
          '-y',
          '-i',
          fullPath,
          '-vf',
          'select=gt(scene\\,0.3)',
          '-vsync',
          'vfr',
          '-frames:v',
          '5',
          path.join(refOut, 'kf_%02d.png'),
        ],
        { stdio: 'pipe' },
      );

      // Detect scene cut timestamps for rhythm/cadence comparison
      const log = execFileSync(
        FFMPEG_EXE,
        ['-i', fullPath, '-vf', 'select=gt(scene\\,0.3),showinfo', '-f', 'null', '-'],
        { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
      );

      const ptsMatches = [...log.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
      let avgCadence = 0;
      if (ptsMatches.length > 1) {
        const deltas: number[] = [];
        for (let i = 1; i < ptsMatches.length; i++) {
          deltas.push(ptsMatches[i] - ptsMatches[i - 1]);
        }
        avgCadence = Number(
          (deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(2),
        );
      }

      const kfs = fs.readdirSync(refOut).filter((x) => x.endsWith('.png'));
      results.push({
        referenceFile: file,
        keyframeCount: kfs.length,
        sceneCutTimestampsS: ptsMatches,
        averageEventCadenceS: avgCadence,
      });
    } catch {
      results.push({
        referenceFile: file,
        keyframeCount: 0,
        sceneCutTimestampsS: [],
        averageEventCadenceS: 0,
      });
    }
  }

  return results;
}
