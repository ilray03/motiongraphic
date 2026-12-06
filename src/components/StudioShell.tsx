import React, { useState } from 'react';
import {
  Bot,
  FolderOpen,
  Home,
  Palette,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AiConfig,
  AiProviderKind,
  CutSegment,
  LibraryAsset,
  Project,
  StoryboardBlock,
  StudioStep,
  StudioView,
  StylePreset,
} from '../types/project';
import { BrandMark } from './BrandMark';
import { ScriptStep } from './steps/ScriptStep';
import { MediaStep } from './steps/MediaStep';
import { CutStep } from './steps/CutStep';
import { StoryboardStep } from './steps/StoryboardStep';
import { EditStep } from './steps/EditStep';
import { FinishingStep } from './steps/FinishingStep';
import { ExportStep } from './steps/ExportStep';
import {
  buildSegmentsFromScriptAndWaveform,
} from '../engine/audioEngine';
import { compileBlockProcedural, generateLocalMagicIdea } from '../engine/motionCompiler';

interface StudioShellProps {
  project: Project;
  styles: StylePreset[];
  assets: LibraryAsset[];
  aiConfig: AiConfig;
  onUpdateProject: (project: Project) => void;
  onUpdateStyles: (styles: StylePreset[]) => void;
  onUpdateAssets: (assets: LibraryAsset[]) => void;
  onUpdateAiConfig: (cfg: AiConfig) => void;
  onResetDemo: () => void;
  onBackToLanding: () => void;
}

const STEPS: Array<{ id: StudioStep; num: number; label: string }> = [
  { id: 'script', num: 1, label: 'Script' },
  { id: 'media', num: 2, label: 'Voice & video' },
  { id: 'cut', num: 3, label: 'Cut' },
  { id: 'storyboard', num: 4, label: 'Storyboard' },
  { id: 'edit', num: 5, label: 'Edit' },
  { id: 'finishing', num: 6, label: 'Finishing' },
  { id: 'export', num: 7, label: 'Export' },
];

export const StudioShell: React.FC<StudioShellProps> = ({
  project,
  styles,
  assets,
  aiConfig,
  onUpdateProject,
  onUpdateStyles,
  onUpdateAssets,
  onUpdateAiConfig,
  onResetDemo,
  onBackToLanding,
}) => {
  const [view, setView] = useState<StudioView>('project');
  const [aiModalOpen, setAiModalOpen] = useState(false);

  const activeStyle = styles.find((s) => s.id === project.styleId) || styles[0];

  const setStep = (step: StudioStep) => {
    setView('project');
    onUpdateProject({ ...project, activeStep: step, updatedAt: new Date().toISOString() });
  };

  const syncScriptToSegments = () => {
    const segments = buildSegmentsFromScriptAndWaveform(
      project.script,
      project.media.durationS,
      project.media.waveform,
      true,
    );
    onUpdateProject({ ...project, segments, updatedAt: new Date().toISOString() });
  };

  const buildStoryboardFromCut = (segments: CutSegment[]) => {
    const kept = segments.filter((s) => s.kept);
    const source = kept.length > 0 ? kept : segments;
    let cursor = 0;

    const blocks: StoryboardBlock[] = source.map((seg, idx) => {
      const dur = Math.max(1.0, seg.endS - seg.startS);
      const startS = Number(cursor.toFixed(2));
      const endS = Number((cursor + dur).toFixed(2));
      cursor = endS;

      const existing = project.blocks[idx];
      const idea = existing?.idea || generateLocalMagicIdea(seg.text, idx);
      const blk: StoryboardBlock = {
        id: `block-${idx + 1}`,
        order: idx,
        mode: existing?.mode || 'animated',
        segmentIds: [seg.id],
        startS,
        endS,
        spokenText: seg.text,
        idea,
        transition: existing?.transition || 'animated',
        assets: existing?.assets || [],
        revisions: existing?.revisions || [],
        status: 'ready',
      };
      blk.compiledScene = compileBlockProcedural(blk, activeStyle);
      return blk;
    });

    onUpdateProject({
      ...project,
      segments,
      blocks,
      activeStep: 'storyboard',
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAssetUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const baseName = file.name.replace(/\.[^.]+$/, '');
      const mention = '@' + baseName.replace(/[^a-zA-Z0-9_-]+/g, '_');
      const kind = file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('audio/')
          ? 'audio'
          : 'image';
      onUpdateAssets([
        ...assets,
        {
          id: `asset-${Date.now()}`,
          name: baseName,
          mention,
          kind,
          mimeType: file.type,
          dataUrl: reader.result,
          createdAt: new Date().toISOString(),
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="studio-shell">
      <header className="studio-top">
        <button
          type="button"
          className="logo"
          onClick={onBackToLanding}
          title="Back to landing page"
        >
          <BrandMark size={24} />
          hum-open
        </button>

        <span className="studio-sep">/</span>

        <input
          className="studio-proj-title"
          aria-label="Project title"
          value={project.title}
          onChange={(e) => onUpdateProject({ ...project, title: e.target.value })}
        />

        <nav className="studio-steps" aria-label="Editing steps">
          {STEPS.map((st) => (
            <button
              key={st.id}
              type="button"
              className={`step-tab ${view === 'project' && project.activeStep === st.id ? 'active' : ''}`}
              onClick={() => setStep(st.id)}
            >
              <span className="num">{st.num}</span>
              {st.label}
            </button>
          ))}
        </nav>

        <div className="studio-right">
          <button
            type="button"
            className={`btn sm ${view === 'styles' ? 'p' : 'ghost'}`}
            onClick={() => setView(view === 'styles' ? 'project' : 'styles')}
          >
            <Palette size={14} /> Styles
          </button>
          <button
            type="button"
            className={`btn sm ${view === 'library' ? 'p' : 'ghost'}`}
            onClick={() => setView(view === 'library' ? 'project' : 'library')}
          >
            <FolderOpen size={14} /> Library ({assets.length})
          </button>
          <button type="button" className="btn sm" onClick={() => setAiModalOpen(true)}>
            <Bot size={14} />{' '}
            {aiConfig.provider === 'local' ? 'AI: Local Free' : `AI: ${aiConfig.provider}`}
          </button>
          <span className="free-badge">Open Source · Free</span>
          <button
            type="button"
            className="btn sm ghost"
            title="Reset demo project"
            onClick={onResetDemo}
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            className="btn sm ghost"
            title="Back to landing"
            onClick={onBackToLanding}
          >
            <Home size={14} />
          </button>
        </div>
      </header>

      <main className="studio-body">
        {view === 'styles' && (
          <div style={{ maxWidth: 960, width: '100%', margin: '28px auto', padding: '0 20px', display: 'grid', gap: 16 }}>
            <div>
              <p className="eyebrow">Styles</p>
              <h2 style={{ fontSize: 22, marginTop: 4 }}>Choose or customize your visual direction</h2>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {styles.map((st) => {
                const active = st.id === project.styleId;
                return (
                  <div
                    key={st.id}
                    className="panel"
                    style={{
                      borderColor: active ? 'var(--accent)' : 'var(--line)',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        className="sb-style-swatch"
                        style={{
                          background: `linear-gradient(135deg, ${st.accent}, ${st.secondary})`,
                        }}
                      />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 15 }}>{st.name}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--mute)' }}>
                          {st.motionEnergy} · {st.fontStyle}
                        </div>
                      </div>
                    </div>
                    <p style={{ fontSize: 13.5, color: 'var(--fg3)' }}>{st.description}</p>
                    <button
                      type="button"
                      className={`btn sm ${active ? 'p' : ''}`}
                      onClick={() => {
                        onUpdateProject({
                          ...project,
                          styleId: st.id,
                          blocks: project.blocks.map((b) => ({
                            ...b,
                            compiledScene: compileBlockProcedural(b, st),
                          })),
                        });
                        setView('project');
                      }}
                    >
                      {active ? 'Active style' : 'Use this style'}
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="btn"
              style={{ justifySelf: 'start' }}
              onClick={() => {
                const id = `custom-${Date.now()}`;
                const created: StylePreset = {
                  id,
                  name: `Custom Style ${styles.length + 1}`,
                  description: 'Custom dark studio theme with emerald & violet highlights.',
                  bg: '#07070A',
                  bg2: '#161422',
                  fg: '#F5F5F7',
                  accent: '#5CC79A',
                  secondary: '#A78BFA',
                  fontStyle: 'geist',
                  motionEnergy: 'snappy',
                };
                onUpdateStyles([...styles, created]);
              }}
            >
              + Create custom style preset
            </button>
          </div>
        )}

        {view === 'library' && (
          <div style={{ maxWidth: 960, width: '100%', margin: '28px auto', padding: '0 20px', display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <p className="eyebrow">Asset Library</p>
                <h2 style={{ fontSize: 22, marginTop: 4 }}>Upload logos, screenshots &amp; memes (@mention)</h2>
              </div>
              <label className="btn p">
                <Upload size={14} /> Upload image
                <input type="file" accept="image/*" hidden onChange={handleAssetUpload} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
              {assets.map((asset) => (
                <div key={asset.id} className="panel" style={{ display: 'grid', gap: 10 }}>
                  {asset.kind === 'image' && (
                    <img
                      src={asset.dataUrl}
                      alt={asset.name}
                      style={{ width: '100%', height: 120, objectFit: 'contain', background: '#070709', borderRadius: 8 }}
                    />
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 500, fontSize: 14 }}>{asset.name}</div>
                      <div className="mono" style={{ fontSize: 12, color: 'var(--accent)' }}>
                        {asset.mention}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn sm ghost"
                      onClick={() => onUpdateAssets(assets.filter((a) => a.id !== asset.id))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'project' && project.activeStep === 'script' && (
          <ScriptStep
            project={project}
            onChangeScript={(script) => onUpdateProject({ ...project, script })}
            onApplyScriptToSegments={syncScriptToSegments}
            onNext={() => setStep('media')}
          />
        )}

        {view === 'project' && project.activeStep === 'media' && (
          <MediaStep
            project={project}
            onUpdateMedia={(media, rebuild) => {
              const segments = rebuild
                ? buildSegmentsFromScriptAndWaveform(
                    project.script,
                    media.durationS,
                    media.waveform,
                    true,
                  )
                : project.segments;
              onUpdateProject({ ...project, media, segments });
            }}
            onUpdateFormat={(format) => onUpdateProject({ ...project, format })}
            onUpdateLanguage={(language) => onUpdateProject({ ...project, language })}
            onNext={() => setStep('cut')}
          />
        )}

        {view === 'project' && project.activeStep === 'cut' && (
          <CutStep
            project={project}
            stylePreset={activeStyle}
            assets={assets}
            onUpdateSegments={(segments) => onUpdateProject({ ...project, segments })}
            onRedoAutoCut={syncScriptToSegments}
            onBuildStoryboard={() => buildStoryboardFromCut(project.segments)}
          />
        )}

        {view === 'project' && project.activeStep === 'storyboard' && (
          <StoryboardStep
            project={project}
            styles={styles}
            assets={assets}
            aiConfig={aiConfig}
            onChangeStyle={(styleId) => {
              const nextStyle = styles.find((s) => s.id === styleId) || styles[0];
              onUpdateProject({
                ...project,
                styleId,
                blocks: project.blocks.map((b) => ({
                  ...b,
                  compiledScene: compileBlockProcedural(b, nextStyle),
                })),
              });
            }}
            onUpdateBlocks={(blocks) => onUpdateProject({ ...project, blocks })}
            onStartEdit={() => setStep('edit')}
          />
        )}

        {view === 'project' && project.activeStep === 'edit' && (
          <EditStep
            project={project}
            stylePreset={activeStyle}
            assets={assets}
            onUpdateBlocks={(blocks) => onUpdateProject({ ...project, blocks })}
            onNext={() => setStep('finishing')}
          />
        )}

        {view === 'project' && project.activeStep === 'finishing' && (
          <FinishingStep
            project={project}
            stylePreset={activeStyle}
            assets={assets}
            onUpdateFinishing={(finishing) => onUpdateProject({ ...project, finishing })}
            onNext={() => setStep('export')}
          />
        )}

        {view === 'project' && project.activeStep === 'export' && (
          <ExportStep project={project} stylePreset={activeStyle} assets={assets} />
        )}
      </main>

      {aiModalOpen && (
        <div className="modal-backdrop" onClick={() => setAiModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p className="eyebrow">Free &amp; BYO AI Engine</p>
                <h3 style={{ fontSize: 19, marginTop: 4 }}>Storyboard AI Provider</h3>
              </div>
              <button
                type="button"
                className="btn sm ghost"
                onClick={() => setAiModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <p style={{ fontSize: 13.5, color: 'var(--fg3)' }}>
              The built-in <b>Local Procedural</b> engine works completely free with no API key.
              Optionally connect local <b>Ollama</b> or your own API key (saved only in your
              browser&apos;s localStorage).
            </p>

            <div className="field">
              <label>Provider</label>
              <select
                className="select"
                value={aiConfig.provider}
                onChange={(e) =>
                  onUpdateAiConfig({
                    ...aiConfig,
                    provider: e.target.value as AiProviderKind,
                  })
                }
              >
                <option value="local">Local Procedural (100% Free, Offline)</option>
                <option value="ollama">Ollama (Free Local LLM)</option>
                <option value="openai">OpenAI / OpenAI-Compatible (BYOK)</option>
                <option value="gemini">Google Gemini (BYOK)</option>
                <option value="anthropic">Anthropic Claude (BYOK)</option>
              </select>
            </div>

            {aiConfig.provider !== 'local' && (
              <>
                {(aiConfig.provider === 'ollama' || aiConfig.provider === 'openai') && (
                  <div className="field">
                    <label>Base URL</label>
                    <input
                      className="input"
                      value={aiConfig.baseUrl}
                      onChange={(e) =>
                        onUpdateAiConfig({ ...aiConfig, baseUrl: e.target.value })
                      }
                      placeholder={
                        aiConfig.provider === 'ollama'
                          ? 'http://localhost:11434'
                          : 'https://api.openai.com/v1'
                      }
                    />
                  </div>
                )}
                <div className="field">
                  <label>Model</label>
                  <input
                    className="input"
                    value={aiConfig.model}
                    onChange={(e) => onUpdateAiConfig({ ...aiConfig, model: e.target.value })}
                    placeholder="llama3.2 / gpt-4o-mini / gemini-2.0-flash"
                  />
                </div>
                {aiConfig.provider !== 'ollama' && (
                  <div className="field">
                    <label>API Key (stored locally only)</label>
                    <input
                      className="input"
                      type="password"
                      value={aiConfig.apiKey}
                      onChange={(e) =>
                        onUpdateAiConfig({ ...aiConfig, apiKey: e.target.value })
                      }
                      placeholder="sk-..."
                    />
                  </div>
                )}
              </>
            )}

            <button type="button" className="btn p" onClick={() => setAiModalOpen(false)}>
              Save configuration
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
