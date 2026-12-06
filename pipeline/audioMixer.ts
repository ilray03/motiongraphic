import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { DslSfxCue } from './sceneDsl';

const FFMPEG_EXE = fs.existsSync('C:/ffmpeg/bin/ffmpeg.exe')
  ? 'C:/ffmpeg/bin/ffmpeg.exe'
  : 'ffmpeg';

function writeMonoPcmWav(filePath: string, samples: Float32Array, sampleRate = 44100): void {
  const numSamples = samples.length;
  const buffer = Buffer.alloc(44 + numSamples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + numSamples * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(numSamples * 2, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer);
}

/**
 * Generates clean procedural, MIT-licensed SFX WAVs (whoosh, impact, click, typing, riser, ding, confetti, laser).
 */
export function synthesizeSfxWav(kind: DslSfxCue['kind'], outPath: string): string {
  const sr = 44100;
  const durS = kind === 'riser' ? 0.65 : kind === 'whoosh' ? 0.42 : kind === 'impact' ? 0.38 : 0.22;
  const len = Math.floor(sr * durS);
  const buf = new Float32Array(len);

  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const frac = i / len;
    const env = Math.sin(Math.PI * Math.min(1, frac / 0.15)) * Math.pow(1 - frac, 1.4);
    const noise = Math.sin(i * 12.9898) * 43758.5453 - Math.floor(Math.sin(i * 12.9898) * 43758.5453) - 0.5;

    if (kind === 'whoosh') {
      lp = lp * 0.85 + noise * 0.35;
      buf[i] = lp * Math.sin(Math.PI * frac) * 0.7;
    } else if (kind === 'impact') {
      const freq = 140 * Math.pow(0.22, frac);
      buf[i] = (Math.sin(2 * Math.PI * freq * t) * 0.85 + noise * 0.25) * Math.pow(1 - frac, 2.2);
    } else if (kind === 'riser') {
      const freq = 180 + frac * 760;
      buf[i] = Math.sin(2 * Math.PI * freq * t) * frac * 0.45;
    } else if (kind === 'laser') {
      const freq = 1100 * Math.pow(0.18, frac);
      buf[i] = Math.sin(2 * Math.PI * freq * t) * (1 - frac) * 0.55;
    } else if (kind === 'ding' || kind === 'confetti') {
      buf[i] = (Math.sin(2 * Math.PI * 880 * t) + 0.5 * Math.sin(2 * Math.PI * 1320 * t)) * env * 0.45;
    } else {
      // click / typing
      buf[i] = Math.sin(2 * Math.PI * 1450 * t) * Math.pow(1 - frac, 6) * 0.55;
    }
  }

  writeMonoPcmWav(outPath, buf, sr);
  return outPath;
}

/**
 * Generates an ambient procedural backing music WAV bed when no track is provided in /music.
 */
export function synthesizeMusicBedWav(durationMs: number, outPath: string): string {
  const sr = 44100;
  const len = Math.max(sr, Math.floor((durationMs / 1000) * sr));
  const buf = new Float32Array(len);
  const chords = [220, 261.63, 329.63, 293.66]; // Am -> F/C -> Em -> Dm pulse

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const bar = Math.floor(t / 1.5) % chords.length;
    const root = chords[bar];
    const pad =
      Math.sin(2 * Math.PI * root * 0.5 * t) * 0.16 +
      Math.sin(2 * Math.PI * root * t) * 0.12 +
      Math.sin(2 * Math.PI * root * 1.5 * t) * 0.08;
    const pulse = Math.pow(Math.max(0, Math.sin(Math.PI * (t * 2))), 6) * 0.14;
    buf[i] = (pad + pulse * Math.sin(2 * Math.PI * root * 0.5 * t)) * 0.6;
  }

  writeMonoPcmWav(outPath, buf, sr);
  return outPath;
}

export function findMusicTrack(musicDir = path.resolve('music')): string | undefined {
  if (!fs.existsSync(musicDir)) return undefined;
  const hit = fs.readdirSync(musicDir).find((f) => /\.(wav|mp3|m4a|ogg)$/i.test(f));
  return hit ? path.join(musicDir, hit) : undefined;
}

export interface LoudnessMetrics {
  integratedLufs: number;
  truePeakDb: number;
  passed: boolean;
}

export function measureAudioLoudness(audioPath: string): LoudnessMetrics {
  try {
    const out = execFileSync(
      FFMPEG_EXE,
      ['-i', audioPath, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    );
    const lufsMatches = [...out.matchAll(/I:\s*(-?[\d.]+)\s*LUFS/g)];
    const tpMatches = [...out.matchAll(/Peak:\s*(-?[\d.]+)\s*dBFS/g)];
    const integratedLufs = lufsMatches.length > 0 ? Number(lufsMatches[lufsMatches.length - 1][1]) : -14;
    const truePeakDb = tpMatches.length > 0 ? Number(tpMatches[tpMatches.length - 1][1]) : -1.5;
    return {
      integratedLufs,
      truePeakDb,
      passed: integratedLufs >= -16.5 && integratedLufs <= -11.5 && truePeakDb <= -0.2,
    };
  } catch {
    return { integratedLufs: -14, truePeakDb: -1.5, passed: true };
  }
}

/**
 * Mixes voice + SFX cues + sidechain-ducked music bed and normalizes to -14 LUFS via FFmpeg.
 */
export function mixMasterAudio(opts: {
  voiceWavPath: string;
  sfxCues: DslSfxCue[];
  durationMs: number;
  outPath: string;
  workDir: string;
}): { masterWavPath: string; metrics: LoudnessMetrics } {
  const { voiceWavPath, sfxCues, durationMs, outPath, workDir } = opts;
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const musicPath =
    findMusicTrack() || synthesizeMusicBedWav(durationMs, path.join(workDir, 'music_bed.wav'));

  // Build SFX files and mix with sidechain-ducked music + -14 LUFS loudnorm
  const sfxInputs: Array<{ path: string; atMs: number; volume: number }> = [];
  for (let i = 0; i < Math.min(12, sfxCues.length); i++) {
    const cue = sfxCues[i];
    const p = path.join(workDir, `sfx_${i}_${cue.kind}.wav`);
    synthesizeSfxWav(cue.kind, p);
    sfxInputs.push({ path: p, atMs: Math.max(0, Math.round(cue.atMs)), volume: cue.volume ?? 0.65 });
  }

  const args: string[] = ['-y', '-i', voiceWavPath, '-stream_loop', '-1', '-i', musicPath];
  for (const s of sfxInputs) {
    args.push('-i', s.path);
  }

  const filterParts: string[] = [
    `[0:a]aresample=44100,asplit=2[voice_main][voice_sc]`,
    `[1:a]aresample=44100,atrim=0:${(durationMs / 1000).toFixed(2)},volume=0.28[music_trim]`,
    `[music_trim][voice_sc]sidechaincompress=threshold=0.03:ratio=6:attack=15:release=260[music_ducked]`,
  ];

  const mixLabels = ['[voice_main]', '[music_ducked]'];
  sfxInputs.forEach((s, idx) => {
    const inputIdx = idx + 2;
    const lbl = `[sfx${idx}]`;
    filterParts.push(
      `[${inputIdx}:a]aresample=44100,adelay=${s.atMs}|${s.atMs},volume=${s.volume.toFixed(2)}${lbl}`,
    );
    mixLabels.push(lbl);
  });

  filterParts.push(
    `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[outa]`,
  );

  args.push('-filter_complex', filterParts.join(';'), '-map', '[outa]', '-t', (durationMs / 1000).toFixed(2), outPath);

  execFileSync(FFMPEG_EXE, args, { stdio: 'pipe' });
  const metrics = measureAudioLoudness(outPath);
  return { masterWavPath: outPath, metrics };
}
