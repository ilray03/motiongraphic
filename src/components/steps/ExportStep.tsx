import React, { useState } from 'react';
import { Code2, Download, Film, FileCode, Loader2 } from 'lucide-react';
import type { LibraryAsset, Project, StylePreset } from '../../types/project';
import {
  exportPremiereXml,
  exportStoryboardJson,
  renderProjectToVideoBlob,
  triggerFileDownload,
} from '../../engine/exportEngine';

interface ExportStepProps {
  project: Project;
  stylePreset: StylePreset;
  assets: LibraryAsset[];
}

export const ExportStep: React.FC<ExportStepProps> = ({
  project,
  stylePreset,
  assets,
}) => {
  const [quality, setQuality] = useState<'720p' | '1080p' | '4k'>('1080p');
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'motion-video';

  const startRender = async () => {
    setRendering(true);
    setProgress(0);
    setErrorMsg('');
    setDownloadUrl(null);
    try {
      const { blob } = await renderProjectToVideoBlob({
        project,
        style: stylePreset,
        assets,
        quality,
        onProgress: setProgress,
      });
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      triggerFileDownload(blob, `${slug}-${quality}.webm`, blob.type);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="export-layout">
      <div className="panel" style={{ display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Film size={18} style={{ color: 'var(--accent)' }} />
          <h3 style={{ fontSize: 18 }}>Render Video (Free · Local Browser)</h3>
        </div>
        <p style={{ fontSize: 14, color: 'var(--fg3)' }}>
          Captures the live 30fps motion canvas mixed with voice, SFX, music, and subtitles
          directly inside your browser—no watermarks, no minutes limit.
        </p>

        <div className="field">
          <label>Resolution</label>
          <select
            className="select"
            value={quality}
            onChange={(e) => setQuality(e.target.value as '720p' | '1080p' | '4k')}
            disabled={rendering}
          >
            <option value="720p">720p HD (Fast)</option>
            <option value="1080p">1080p Full HD</option>
            <option value="4k">4K Ultra HD (2160p)</option>
          </select>
        </div>

        <button
          type="button"
          className="btn p big"
          disabled={rendering}
          onClick={() => void startRender()}
        >
          {rendering ? (
            <>
              <Loader2 size={16} /> Rendering {progress}%...
            </>
          ) : (
            <>
              <Download size={16} /> Render &amp; Download {quality.toUpperCase()} (.webm)
            </>
          )}
        </button>

        {rendering && (
          <div
            style={{
              height: 6,
              borderRadius: 4,
              background: 'var(--s2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progress}%`,
                height: '100%',
                background: 'var(--accent)',
                transition: 'width 0.15s',
              }}
            />
          </div>
        )}

        {downloadUrl && (
          <a className="btn" href={downloadUrl} download={`${slug}-${quality}.webm`}>
            <Download size={14} /> Download {slug}-{quality}.webm again
          </a>
        )}
        {errorMsg && <p style={{ color: 'var(--err)', fontSize: 13 }}>{errorMsg}</p>}
      </div>

      <div style={{ display: 'grid', gap: 14 }}>
        <div className="panel" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileCode size={18} style={{ color: 'var(--vid)' }} />
            <h3 style={{ fontSize: 18 }}>Premiere Pro / DaVinci Resolve</h3>
          </div>
          <p style={{ fontSize: 14, color: 'var(--fg3)' }}>
            Export a standard Final Cut Pro 7 XML (`xmeml`) sequence containing separate video
            blocks, voice-over, SFX markers, and music tracks.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() =>
              triggerFileDownload(
                exportPremiereXml(project),
                `${slug}-premiere.xml`,
                'application/xml',
              )
            }
          >
            <Download size={14} /> Download Premiere XML (.xml)
          </button>
        </div>

        <div className="panel" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Code2 size={18} style={{ color: 'var(--vo)' }} />
            <h3 style={{ fontSize: 18 }}>motion.storyboard/1 + FFmpeg</h3>
          </div>
          <p style={{ fontSize: 14, color: 'var(--fg3)' }}>
            Need `.mp4` (H.264) instead of `.webm`? Transcode locally with FFmpeg:
          </p>
          <pre
            className="mono"
            style={{
              margin: 0,
              padding: 10,
              borderRadius: 8,
              background: 'var(--base)',
              border: '1px solid var(--line)',
              fontSize: 12,
              overflowX: 'auto',
            }}
          >
            {`ffmpeg -i ${slug}-${quality}.webm -c:v libx264 -crf 18 -c:a aac ${slug}.mp4`}
          </pre>
          <button
            type="button"
            className="btn"
            onClick={() =>
              triggerFileDownload(
                JSON.stringify(exportStoryboardJson(project), null, 2),
                `${slug}.storyboard.json`,
                'application/json',
              )
            }
          >
            <Download size={14} /> Download motion.storyboard/1 JSON
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const flowText = project.blocks
                .map((b, i) => {
                  const asciiIdea = (b.idea || b.spokenText).replace(/[^\x20-\x7E]/g, '').trim() || 'High-tech motion graphics visual';
                  const dur = Math.max(1, b.endS - b.startS).toFixed(1);
                  return `[block-${i + 1} | ${project.format} | ${dur}s | Style ${stylePreset.name}]\nVisual: ${asciiIdea}.\nCamera: continuous 2.5D parallax push-in, anchored transition "${b.transition}" (0.5s overlap).\nPalette: ${stylePreset.bg} backdrop, ${stylePreset.accent} rim light, ${stylePreset.secondary} highlights.\nStrict constraint: no speech, no subtitles, no text, no watermarks.`;
                })
                .join('\n\n');
              triggerFileDownload(flowText, `${slug}-google-flow-prompts.txt`, 'text/plain');
            }}
          >
            <Download size={14} /> Export Google Flow Prompts (.txt)
          </button>
        </div>
      </div>
    </div>
  );
};
