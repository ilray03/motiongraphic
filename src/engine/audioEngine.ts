import type { CutSegment, MusicPreset, SfxKind } from '../types/project';

/**
 * Extracts normalized waveform amplitude peaks (0..100) from an audio/video File or Blob.
 * Falls back cleanly if browser cannot decode a specific codec.
 */
export async function extractWaveformFromBlob(
  blob: Blob,
  bars = 96,
): Promise<{ durationS: number; waveform: number[] }> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channel = audioBuffer.getChannelData(0);
    const durationS = audioBuffer.duration;
    const step = Math.max(1, Math.floor(channel.length / bars));
    const waveform: number[] = [];

    for (let i = 0; i < bars; i++) {
      let peak = 0;
      const start = i * step;
      const end = Math.min(channel.length, start + step);
      for (let j = start; j < end; j++) {
        const v = Math.abs(channel[j]);
        if (v > peak) peak = v;
      }
      waveform.push(Math.max(8, Math.min(100, Math.round(peak * 100))));
    }
    await ctx.close();
    return { durationS, waveform };
  } catch {
    return {
      durationS: 30,
      waveform: generateSyntheticWaveform(bars),
    };
  }
}

export function generateSyntheticWaveform(bars = 96, seed = 7): number[] {
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const wave =
      Math.abs(Math.sin((i + seed) * 0.42)) * 55 +
      Math.abs(Math.cos((i + seed) * 1.15)) * 35 +
      10;
    out.push(Math.min(100, Math.max(8, Math.round(wave))));
  }
  return out;
}

/**
 * Splits a script and duration into CutSegments, using real waveform peaks to mark silent gaps
 * as dropped if auto-cutting silences is enabled.
 */
export function buildSegmentsFromScriptAndWaveform(
  script: string,
  durationS: number,
  waveform: number[],
  dropSilentTakes = true,
): CutSegment[] {
  const sentences = script
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length === 0) {
    return [
      {
        id: 'seg-1',
        index: 0,
        startS: 0,
        endS: Math.max(3, durationS),
        text: 'Voice-over block 1',
        kept: true,
        waveform: waveform.slice(0, 24),
      },
    ];
  }

  const totalChars = sentences.reduce((acc, s) => acc + s.length, 0) || 1;
  const segments: CutSegment[] = [];
  let cursorS = 0;

  sentences.forEach((sentence, idx) => {
    const share = sentence.length / totalChars;
    const segDur = Math.max(1.2, durationS * share);
    const startS = Number(cursorS.toFixed(2));
    const endS = Number(Math.min(durationS, cursorS + segDur).toFixed(2));
    cursorS = endS;

    const wfStart = Math.floor((startS / Math.max(1, durationS)) * waveform.length);
    const wfEnd = Math.max(wfStart + 4, Math.ceil((endS / Math.max(1, durationS)) * waveform.length));
    const slice = waveform.slice(wfStart, wfEnd);
    const avgAmp = slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : 50;
    const isDuplicate =
      idx > 0 &&
      sentences[idx - 1].toLowerCase().slice(0, 14) === sentence.toLowerCase().slice(0, 14);

    segments.push({
      id: `seg-${idx + 1}`,
      index: idx,
      startS,
      endS: endS > startS ? endS : startS + 1.5,
      text: sentence,
      kept: dropSilentTakes ? avgAmp >= 12 && !isDuplicate : true,
      isOtherTake: isDuplicate,
      waveform: slice.length ? slice : generateSyntheticWaveform(12, idx),
    });
  });

  return segments;
}

/**
 * Plays a zero-copyright procedural Web Audio SFX immediately or into a target AudioContext/GainNode.
 */
export function triggerProceduralSfx(
  kind: SfxKind,
  volume = 0.7,
  ctx?: AudioContext,
  destination?: AudioNode,
  whenOffsetS = 0,
): void {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ownCtx = !ctx;
  const audio = ctx ?? new AudioCtx();
  const dest = destination ?? audio.destination;
  const now = audio.currentTime + whenOffsetS;

  const gain = audio.createGain();
  gain.connect(dest);

  if (kind === 'whoosh' || kind === 'riser') {
    const bufferSize = Math.floor(audio.sampleRate * 0.45);
    const buffer = audio.createBuffer(1, bufferSize, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = audio.createBufferSource();
    noise.buffer = buffer;

    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(kind === 'riser' ? 220 : 1200, now);
    filter.frequency.exponentialRampToValueAtTime(kind === 'riser' ? 2400 : 280, now + 0.42);
    filter.Q.value = 1.6;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume * 0.45, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

    noise.connect(filter);
    filter.connect(gain);
    noise.start(now);
    noise.stop(now + 0.45);
  } else if (kind === 'pop' || kind === 'click') {
    const osc = audio.createOscillator();
    osc.type = kind === 'click' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(kind === 'click' ? 1400 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'click' ? 350 : 160, now + 0.08);
    gain.gain.setValueAtTime(volume * 0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.09);
  } else if (kind === 'impact') {
    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.32);
    gain.gain.setValueAtTime(volume * 0.75, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.35);
  } else if (kind === 'ding') {
    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1318.5, now + 0.06);
    gain.gain.setValueAtTime(volume * 0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.45);
  } else if (kind === 'laser' || kind === 'glitch') {
    const osc = audio.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(kind === 'laser' ? 1100 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'laser' ? 180 : 940, now + 0.16);
    gain.gain.setValueAtTime(volume * 0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  if (ownCtx) {
    setTimeout(() => void audio.close(), 650);
  }
}

/**
 * Schedules a subtle synthesized backing track loop during export or preview.
 */
export function startAmbientMusic(
  preset: MusicPreset,
  ctx: AudioContext,
  destination: AudioNode,
  volume: number,
  durationS: number,
): void {
  if (preset === 'none' || volume <= 0.01) return;

  const chords =
    preset === 'tech-minimal'
      ? [220, 261.63, 329.63]
      : preset === 'lofi-pulse'
        ? [196, 246.94, 293.66]
        : [146.83, 220, 261.63];

  const master = ctx.createGain();
  master.gain.value = volume * 0.12;
  master.connect(destination);

  const stepDur = preset === 'tech-minimal' ? 0.5 : 1.0;
  const totalSteps = Math.ceil(durationS / stepDur);

  for (let i = 0; i < totalSteps; i++) {
    const t = ctx.currentTime + i * stepDur;
    const osc = ctx.createOscillator();
    const noteGain = ctx.createGain();
    osc.type = preset === 'cinematic-pad' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(chords[i % chords.length], t);
    noteGain.gain.setValueAtTime(0.001, t);
    noteGain.gain.linearRampToValueAtTime(0.8, t + 0.05);
    noteGain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.92);
    osc.connect(noteGain);
    noteGain.connect(master);
    osc.start(t);
    osc.stop(t + stepDur);
  }
}
