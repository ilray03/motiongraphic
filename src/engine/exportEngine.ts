import type {
  AspectFormat,
  MotionStoryboardExportV1,
  Project,
} from '../types/project';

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
 * Exports the project to motion.storyboard/1 JSON.
 */
export function exportStoryboardJson(project: Project): MotionStoryboardExportV1 {
  return {
    format: 'motion.storyboard/1',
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
  <sequence id="motion-studio-seq">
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
