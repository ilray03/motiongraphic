import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Code2, Download, Film, FileCode, Loader2 } from 'lucide-react';
import type { LibraryAsset, Project, StylePreset } from '../../types/project';
import {
  exportPremiereXml,
  exportStoryboardJson,
  triggerFileDownload,
} from '../../engine/exportEngine';
import { exportMp4ViaPipeline, type ExportMp4Response } from '../../engine/pipelineClient';

interface ExportStepProps {
  project: Project;
  stylePreset: StylePreset;
  assets: LibraryAsset[];
}

export const ExportStep: React.FC<ExportStepProps> = ({
  project,
  stylePreset,
}) => {
  const [rendering, setRendering] = useState(false);
  const [exportRes, setExportRes] = useState<ExportMp4Response | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'motionforge-video';

  const startRender = async () => {
    if (project.blocks.length === 0) {
      setErrorMsg('Cannot export: no blocks exist yet. Write a script and generate Scene DSL first.');
      return;
    }
    setRendering(true);
    setErrorMsg('');
    setExportRes(null);
    try {
      const res = await exportMp4ViaPipeline({
        title: project.title,
        script: project.script,
        language: project.language,
        format: project.format,
        style: stylePreset,
        blocks: project.blocks,
      });
      setExportRes(res);
      const a = document.createElement('a');
      a.href = res.downloadUrl;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'MP4 export failed');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="export-layout">
      <div className="panel" style={{ display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Film size={18} style={{ color: 'var(--accent)' }} />
          <h3 style={{ fontSize: 18 }}>Render H.264 MP4 (Playwright + FFmpeg · 30fps · -14 LUFS)</h3>
        </div>
        <p style={{ fontSize: 14, color: 'var(--fg3)' }}>
          Uses the single deterministic Scene DSL + Playwright + FFmpeg pipeline (identical to CLI
          &amp; benchmark): constant 30 fps H.264 video, sidechain-ducked audio normalized to -14
          LUFS, and real-file Quality Gates.
        </p>

        <button
          type="button"
          className="btn p big"
          disabled={rendering || project.blocks.length === 0}
          onClick={() => void startRender()}
        >
          {rendering ? (
            <>
              <Loader2 size={16} /> Rendering 30fps H.264 MP4 &amp; running Quality Gates...
            </>
          ) : (
            <>
              <Download size={16} /> Export {project.format} 1080p MP4
            </>
          )}
        </button>

        {errorMsg && <p style={{ color: 'var(--err)', fontSize: 13 }}>{errorMsg}</p>}

        {exportRes && (
          <div style={{ display: 'grid', gap: 10 }}>
            <a className="btn" href={exportRes.downloadUrl} download={exportRes.filename}>
              <Download size={14} /> Download {exportRes.filename} again
            </a>

            {exportRes.warnings.length > 0 && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(249,115,22,0.12)',
                  border: '1px solid rgba(249,115,22,0.45)',
                  color: '#FDBA74',
                  fontSize: 12.5,
                  display: 'grid',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                  <AlertTriangle size={14} /> Explicit Fallback / Warnings
                </div>
                {exportRes.warnings.map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>
            )}

            <div
              className="mono"
              style={{
                padding: 10,
                borderRadius: 8,
                background: 'var(--s1)',
                border: '1px solid var(--line)',
                fontSize: 12,
                display: 'grid',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                <CheckCircle2
                  size={14}
                  style={{ color: exportRes.qualityGate.passed ? 'var(--ok-soft)' : 'var(--err)' }}
                />
                Real-File Quality Gates: {exportRes.qualityGate.passed ? 'PASS' : 'FAIL'}
              </div>
              <div>
                Stream: {exportRes.qualityGate.measuredFps ?? 30} fps ·{' '}
                {exportRes.qualityGate.measuredDurationS ?? '?'}s · Max static span:{' '}
                {exportRes.qualityGate.maxStaticSpanS}s
              </div>
              <div>
                Rhythm: {exportRes.qualityGate.eventsPerSecond} events/s · Hard cuts:{' '}
                {exportRes.qualityGate.hardCutCount} · Hit offset:{' '}
                {exportRes.qualityGate.wordHitOffsetMaxFrames} frames
              </div>
              <div>
                Audio: {exportRes.loudness.integratedLufs} LUFS · True peak:{' '}
                {exportRes.loudness.truePeakDb} dBFS
              </div>
              <div>
                /reference:{' '}
                {exportRes.referenceComparison.length > 0
                  ? exportRes.referenceComparison
                      .map((r) => `${r.referenceFile} (cadence ${r.averageEventCadenceS}s)`)
                      .join(', ')
                  : 'Empty (compared against STYLE_BIBLE baseline 0.75-1.25 events/s)'}
              </div>
            </div>
          </div>
        )}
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
            <h3 style={{ fontSize: 18 }}>Scene DSL &amp; Google Flow Prompts</h3>
          </div>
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
                  if (b.flowPrompt) return b.flowPrompt;
                  const asciiIdea = (b.idea || b.spokenText).replace(/[^\x20-\x7E]/g, '').trim() || 'High-tech motion graphics visual';
                  const dur = Math.max(1, b.endS - b.startS).toFixed(1);
                  return `[block-${i + 1} | ${project.format} | ${dur}s | Style A]\nVisual: ${asciiIdea}.\nCamera: continuous 2.5D parallax push-in, anchored transition "${b.transition}" (0.5s overlap).\nStrict constraint: no speech, no subtitles, no text, no watermarks.`;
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
