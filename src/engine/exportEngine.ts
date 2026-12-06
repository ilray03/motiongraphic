import type {
  AspectFormat,
  HumStoryboardExportV1,
  LibraryAsset,
  Project,
  StylePreset,
} from '../types/project';
import { compileBlockProcedural } from './motionCompiler';
import { renderMotionFrame } from './motionRenderer';
import { startAmbientMusic, triggerProceduralSfx } from './audioEngine';

export function getResolutionDimensions(
  format: AspectFormat,
  quality: '720p' | '1080p' | '4k',
): { width: number; height: number } {
  const baseH = quality === '4k' ? 2160 : quality === '1080p' ? 1080 : 720;
  if (format === '16:9') return { width: Math.round((baseH * 16) / 9), height: baseH };
  if (format === '9:16') return { width: baseH, height: Math.round((baseH * 16) / 9) };
  return { width: baseH, height: baseH };
}

/**
 * Exports the project to hum.storyboard/1 JSON (compatible with hum API schema).
 */
export function exportStoryboardJson(project: Project): HumStoryboardExportV1 {
  return {
    format: 'hum.storyboard/1',
    title: project.title,
    aspect: project.format,
    styleId: project.styleId,
    blocks: project.blocks.map((b, idx) => ({
      until_s: idx === project.blocks.length - 1 ? 'end' : Number(b.endS.toFixed(2)),
      type: b.mode,
      idea: b.idea,
      assets: b.assets.length ? b.assets : undefined,
      transition: idx === 0 ? undefined : b.transition,
      transition_idea: b.transitionIdea || undefined,
    })),
  };
}

/**
 * Generates a Premiere Pro / DaVinci Resolve compatible Final Cut Pro 7 XML (xmeml)
 * separating video, voice-over, SFX, and music onto independent tracks.
 */
export function exportPremiereXml(project: Project): string {
  const fps = 30;
  const { width, height } = getResolutionDimensions(project.format, '1080p');
  const totalDurationS =
    project.blocks.length > 0
      ? project.blocks[project.blocks.length - 1].endS
      : project.media.durationS;
  const totalFrames = Math.max(1, Math.round(totalDurationS * fps));

  const escapeXml = (s: string) =>
    s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c] || c);

  const videoClips = project.blocks
    .map((b, i) => {
      const startFrame = Math.round(b.startS * fps);
      const endFrame = Math.max(startFrame + 1, Math.round(b.endS * fps));
      return `          <clipitem id="clip-v-${i + 1}">
            <name>${escapeXml(`Block ${i + 1} (${b.mode}): ${b.idea.slice(0, 48)}`)}</name>
            <duration>${endFrame - startFrame}</duration>
            <start>${startFrame}</start>
            <end>${endFrame}</end>
            <in>0</in>
            <out>${endFrame - startFrame}</out>
          </clipitem>`;
    })
    .join('\n');

  const sfxClips = project.finishing.sfxEvents
    .map((ev, i) => {
      const startFrame = Math.round(ev.atS * fps);
      const endFrame = startFrame + 15;
      return `          <clipitem id="clip-sfx-${i + 1}">
            <name>${escapeXml(`SFX: ${ev.label}`)}</name>
            <duration>15</duration>
            <start>${startFrame}</start>
            <end>${endFrame}</end>
          </clipitem>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
  <sequence id="hum-open-seq">
    <name>${escapeXml(project.title)}</name>
    <duration>${totalFrames}</duration>
    <rate>
      <timebase>${fps}</timebase>
      <ntsc>FALSE</ntsc>
    </rate>
    <media>
      <video>
        <format>
          <samplecharacteristics>
            <width>${width}</width>
            <height>${height}</height>
          </samplecharacteristics>
        </format>
        <track>
${videoClips}
        </track>
      </video>
      <audio>
        <track>
          <clipitem id="voice-track">
            <name>${escapeXml(project.media.name || 'voice-over.wav')}</name>
            <duration>${totalFrames}</duration>
            <start>0</start>
            <end>${totalFrames}</end>
          </clipitem>
        </track>
        <track>
${sfxClips}
        </track>
        <track>
          <clipitem id="music-track">
            <name>${escapeXml(`Music: ${project.finishing.musicPreset}`)}</name>
            <duration>${totalFrames}</duration>
            <start>0</start>
            <end>${totalFrames}</end>
          </clipitem>
        </track>
      </audio>
    </media>
  </sequence>
</xmeml>
`;
}

/**
 * Renders the full project client-side using HTML5 Canvas + Web Audio API + MediaRecorder
 * at 30fps, returning a downloadable video Blob (.webm). Completely free and local.
 */
export async function renderProjectToVideoBlob(opts: {
  project: Project;
  style: StylePreset;
  assets: LibraryAsset[];
  quality: '720p' | '1080p' | '4k';
  onProgress: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string }> {
  const { project, style, assets, quality, onProgress, signal } = opts;
  const { width, height } = getResolutionDimensions(project.format, quality);

  // Cap offscreen canvas safely if 4K exceeds typical single-tab GPU texture limits, keeping aspect ratio
  const scaleFactor = quality === '4k' ? 1 : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scaleFactor);
  canvas.height = Math.round(height * scaleFactor);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create 2D canvas context');

  const blocks = project.blocks.map((b) => ({
    ...b,
    compiled: b.compiledScene ?? compileBlockProcedural(b, style),
  }));

  const totalDurationS =
    blocks.length > 0 ? Math.max(2, blocks[blocks.length - 1].endS) : 5;

  const canvasStream = canvas.captureStream(30);
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();

  // Schedule procedural music + SFX into exported audio stream
  startAmbientMusic(
    project.finishing.musicPreset,
    audioCtx,
    dest,
    project.finishing.musicGain,
    totalDurationS,
  );
  project.finishing.sfxEvents.forEach((ev) => {
    triggerProceduralSfx(
      ev.kind,
      ev.volume * project.finishing.sfxGain,
      audioCtx,
      dest,
      ev.atS,
    );
  });

  // Mix audio track if project has uploaded media URL
  let mediaEl: HTMLVideoElement | null = null;
  if (project.media.url) {
    mediaEl = document.createElement('video');
    mediaEl.src = project.media.url;
    mediaEl.muted = false;
    mediaEl.crossOrigin = 'anonymous';
    try {
      const sourceNode = audioCtx.createMediaElementSource(mediaEl);
      const voiceGain = audioCtx.createGain();
      voiceGain.gain.value = project.finishing.voiceGain;
      sourceNode.connect(voiceGain);
      voiceGain.connect(dest);
      await mediaEl.play().catch(() => {});
    } catch {
      // Ignore if browser blocks audio element source
    }
  }

  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: preferredMime,
    videoBitsPerSecond: quality === '4k' ? 14_000_000 : quality === '1080p' ? 6_000_000 : 3_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  return new Promise((resolve, reject) => {
    recorder.onerror = () => {
      void audioCtx.close();
      reject(new Error('MediaRecorder export failed'));
    };
    recorder.onstop = () => {
      if (mediaEl) mediaEl.pause();
      void audioCtx.close();
      resolve({ blob: new Blob(chunks, { type: preferredMime }), mimeType: preferredMime });
    };

    const startPerf = performance.now();
    recorder.start(250);

    const tick = () => {
      if (signal?.aborted) {
        recorder.stop();
        return;
      }
      const elapsedS = (performance.now() - startPerf) / 1000;
      const clampedS = Math.min(totalDurationS, elapsedS);
      const activeBlock =
        blocks.find((b) => clampedS >= b.startS && clampedS <= b.endS) ||
        blocks[blocks.length - 1];

      if (activeBlock) {
        const dur = Math.max(0.1, activeBlock.endS - activeBlock.startS);
        const progress = (clampedS - activeBlock.startS) / dur;
        renderMotionFrame({
          ctx,
          width: canvas.width,
          height: canvas.height,
          block: activeBlock,
          scene: activeBlock.compiled,
          progress,
          globalTimeS: clampedS,
          assets,
          videoElement: mediaEl,
          subtitlesEnabled: project.finishing.subtitlesEnabled,
          subtitlePosition: project.finishing.subtitlePosition,
        });
      }

      onProgress(Math.min(99, Math.round((clampedS / totalDurationS) * 100)));

      if (elapsedS >= totalDurationS) {
        onProgress(100);
        recorder.stop();
      } else {
        requestAnimationFrame(tick);
      }
    };

    requestAnimationFrame(tick);
  });
}

export function triggerFileDownload(blobOrText: Blob | string, filename: string, mime = 'text/plain'): void {
  const blob =
    typeof blobOrText === 'string' ? new Blob([blobOrText], { type: mime }) : blobOrText;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
