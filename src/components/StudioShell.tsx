import React, { useEffect, useState } from 'react';
import {
  Bot,
  Brain,
  FolderOpen,
  Home,
  Palette,
  Plus,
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
  SfxEvent,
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
  generateSyntheticWaveform,
} from '../engine/audioEngine';
import {
  fetchPipelineStatus,
  fetchStyleMemory,
  mutateStyleMemory,
  runMagicPipelineViaApi,
  type PipelineStatus,
  type StyleMemorySnapshot,
} from '../engine/pipelineClient';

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
  const [pipelineStatus, setPipelineStatus] = useState<PipelineStatus | null>(null);
  const [styleMemory, setStyleMemory] = useState<StyleMemorySnapshot | null>(null);
  const [newRule, setNewRule] = useState('');

  useEffect(() => {
    void fetchPipelineStatus().then((st) => {
      if (st) setPipelineStatus(st);
    });
  }, []);

  useEffect(() => {
    if (view === 'styles') {
      void fetchStyleMemory().then((mem) => {
        if (mem) setStyleMemory(mem);
      });
    }
  }, [view]);

  const activeStyle = styles.find((s) => s.id === project.styleId) || styles[0];

  const setStep = (step: StudioStep) => {
    setView('project');
    onUpdateProject({ ...project, activeStep: step, updatedAt: new Date().toISOString() });
  };

  const syncScriptToSegments = () => {
    const wordCount = project.script.trim() ? project.script.trim().split(/\s+/).length : 0;
    const estDurationS =
      project.media.durationS > 0
        ? project.media.durationS
        : Math.max(3, Math.round((wordCount / 140) * 60));
    const wf =
      project.media.waveform.length > 0
        ? project.media.waveform
        : generateSyntheticWaveform(96, wordCount + 3);
    const segments = buildSegmentsFromScriptAndWaveform(
      project.script,
      estDurationS,
      wf,
      true,
    );
    // Invalidate stale blocks whenever script/segments are rebuilt
    onUpdateProject({
      ...project,
      media: { ...project.media, durationS: estDurationS, waveform: wf },
      segments,
      blocks: [],
      pipelineWarnings: [],
      updatedAt: new Date().toISOString(),
    });
  };

  const buildStoryboardFromCut = async (segments: CutSegment[]) => {
    const kept = segments.filter((s) => s.kept);
    const source = kept.length > 0 ? kept : segments;
    let cursor = 0;

    const draftBlocks: StoryboardBlock[] = source.map((seg, idx) => {
      const dur = Math.max(1.2, seg.endS - seg.startS);
      const startS = Number(cursor.toFixed(2));
      const endS = Number((cursor + dur).toFixed(2));
      cursor = endS;

      const existing = project.blocks.find((b) => b.spokenText === seg.text);
      return {
        id: `block-${idx + 1}`,
        order: idx,
        mode: existing?.mode || 'animated',
        segmentIds: [seg.id],
        startS,
        endS,
        spokenText: seg.text,
        idea: existing?.idea || seg.text,
        transition: existing?.transition || 'animated',
        assets: existing?.assets || [],
        revisions: existing?.revisions || [],
        generatedDrawBody: existing?.generatedDrawBody,
        generatedHtml: existing?.generatedHtml,
        dsl: existing?.dsl,
        cacheKey: existing?.cacheKey,
        status: existing?.generatedDrawBody ? 'ready' : 'pending',
      };
    });

    onUpdateProject({
      ...project,
      segments,
      blocks: draftBlocks,
      activeStep: 'storyboard',
      updatedAt: new Date().toISOString(),
    });

    const apiRes = await runMagicPipelineViaApi({
      script: project.script,
      segments: source,
      style: activeStyle,
      language: project.language === 'fr' || project.language === 'ar' ? project.language : 'en',
      format: project.format,
    });
    if (apiRes && apiRes.blocks.length > 0) {
      onUpdateProject({
        ...project,
        segments,
        blocks: apiRes.blocks,
        activeStep: 'storyboard',
        pipelineWarnings: apiRes.warnings || [],
        finishing:
          apiRes.sfxEvents.length > 0
            ? { ...project.finishing, sfxEvents: apiRes.sfxEvents }
            : project.finishing,
        updatedAt: new Date().toISOString(),
      });
    }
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
          motion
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
          <span className="free-badge">
            {pipelineStatus?.available
              ? pipelineStatus.hasGeminiKey
                ? `AI Pipeline · ${pipelineStatus.model}`
                : 'AI Pipeline · Local'
              : 'Local Engine · Free'}
          </span>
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
        {((project.pipelineWarnings && project.pipelineWarnings.length > 0) ||
          project.blocks.some((b) => b.fallbackUsed)) && (
          <div
            role="alert"
            style={{
              maxWidth: 1120,
              margin: '12px auto 0',
              padding: '10px 14px',
              borderRadius: 10,
              background: 'rgba(249, 115, 22, 0.14)',
              border: '1px solid rgba(249, 115, 22, 0.5)',
              color: '#FDBA74',
              fontSize: 13,
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span>
              <b>Fallback used:</b>{' '}
              {(
                project.pipelineWarnings?.[0] ||
                project.blocks.find((b) => b.fallbackReason)?.fallbackReason ||
                'LLM unavailable — deterministic script-driven DSL active'
              )}
            </span>
          </div>
        )}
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
                            generatedDrawBody: undefined,
                            status: 'pending' as const,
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

            <div className="panel" style={{ display: 'grid', gap: 12, marginTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <p className="eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Brain size={14} style={{ color: 'var(--accent)' }} /> Learned AI Style Memory
                  </p>
                  <h3 style={{ fontSize: 17, marginTop: 4 }}>
                    Rules taught from your frame feedback &amp; top renders
                  </h3>
                </div>
                {styleMemory && (
                  <span className="mono" style={{ fontSize: 12, color: 'var(--mute)' }}>
                    {styleMemory.preferences.length} rules · {styleMemory.topSolutions.length} saved solutions
                  </span>
                )}
              </div>

              {styleMemory ? (
                <>
                  <form
                    style={{ display: 'flex', gap: 8 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newRule.trim()) return;
                      const rule = newRule.trim();
                      setNewRule('');
                      void mutateStyleMemory('add', rule).then((updated) => {
                        if (updated) setStyleMemory(updated);
                      });
                    }}
                  >
                    <input
                      className="input"
                      placeholder='Teach a persistent style rule (e.g. "Keep kinetic titles large with saffron underline")'
                      value={newRule}
                      onChange={(e) => setNewRule(e.target.value)}
                    />
                    <button type="submit" className="btn p">
                      <Plus size={14} /> Teach rule
                    </button>
                  </form>

                  <div style={{ display: 'grid', gap: 6 }}>
                    {styleMemory.preferences.map((pref) => (
                      <div
                        key={pref}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'var(--s1)',
                          border: '1px solid var(--line)',
                          fontSize: 13,
                        }}
                      >
                        <span>{pref}</span>
                        <button
                          type="button"
                          className="btn sm ghost"
                          title="Forget rule"
                          onClick={() => {
                            void mutateStyleMemory('remove', pref).then((updated) => {
                              if (updated) setStyleMemory(updated);
                            });
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>

                  {styleMemory.topSolutions.length > 0 && (
                    <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--mute)' }}>
                        TOP LEARNED SCENES (FEW-SHOT EXAMPLES)
                      </div>
                      {styleMemory.topSolutions.slice(0, 4).map((sol) => (
                        <div
                          key={`${sol.prompt}-${sol.recordedAt}`}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: 'var(--s0)',
                            border: '1px solid var(--line)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                            fontSize: 12.5,
                          }}
                        >
                          <span style={{ color: 'var(--fg3)' }}>{sol.prompt}</span>
                          <span className="mono" style={{ color: 'var(--accent)', whiteSpace: 'nowrap' }}>
                            {sol.score}/100
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--mute)' }}>
                  Run the local dev server (`npm run dev`) to inspect and edit live `style-memory.json` rules.
                </p>
              )}
            </div>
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
            onBuildStoryboard={() => void buildStoryboardFromCut(project.segments)}
          />
        )}

        {view === 'project' && project.activeStep === 'storyboard' && (
          <StoryboardStep
            project={project}
            styles={styles}
            assets={assets}
            aiConfig={aiConfig}
            onChangeStyle={(styleId) => {
              onUpdateProject({
                ...project,
                styleId,
                blocks: project.blocks.map((b) => ({
                  ...b,
                  generatedDrawBody: undefined,
                  status: 'pending' as const,
                })),
              });
            }}
            onUpdateBlocks={(blocks) => onUpdateProject({ ...project, blocks })}
            onApplyMagicResult={(blocks, sfxEvents?: SfxEvent[], warnings?: string[]) =>
              onUpdateProject({
                ...project,
                blocks,
                pipelineWarnings: warnings ?? [],
                finishing:
                  sfxEvents && sfxEvents.length > 0
                    ? { ...project.finishing, sfxEvents }
                    : project.finishing,
                updatedAt: new Date().toISOString(),
              })
            }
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
                    placeholder="llama3.2 / gpt-4o-mini / gemini-3.5-flash"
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
