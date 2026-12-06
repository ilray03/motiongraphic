import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Film,
  Merge,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  AiConfig,
  BlockMode,
  LibraryAsset,
  Project,
  SfxEvent,
  StoryboardBlock,
  StylePreset,
  TransitionKind,
} from '../../types/project';
import { MotionPreviewCanvas } from '../MotionPreviewCanvas';
import { extractAssetMentions } from '../../engine/scriptHelpers';
import { exportStoryboardJson } from '../../engine/exportEngine';
import { generateBlockViaPipeline, runMagicPipelineViaApi } from '../../engine/pipelineClient';

interface StoryboardStepProps {
  project: Project;
  styles: StylePreset[];
  assets: LibraryAsset[];
  aiConfig: AiConfig;
  onChangeStyle: (styleId: string) => void;
  onUpdateBlocks: (blocks: StoryboardBlock[]) => void;
  onApplyMagicResult?: (blocks: StoryboardBlock[], sfxEvents?: SfxEvent[], warnings?: string[]) => void;
  onStartEdit: () => void;
}

export const StoryboardStep: React.FC<StoryboardStepProps> = ({
  project,
  styles,
  assets,
  aiConfig,
  onChangeStyle,
  onUpdateBlocks,
  onApplyMagicResult,
  onStartEdit,
}) => {
  const [selectedBlockId, setSelectedBlockId] = useState<string>(project.blocks[0]?.id || '');
  const [search, setSearch] = useState('');
  const [playing, setPlaying] = useState(false);
  const [currentTimeS, setCurrentTimeS] = useState(0);
  const [generatingMagic, setGeneratingMagic] = useState(false);
  const [magicError, setMagicError] = useState('');

  const activeStyle = styles.find((s) => s.id === project.styleId) || styles[0];
  const selectedBlock =
    project.blocks.find((b) => b.id === selectedBlockId) || project.blocks[0];

  const totalDurS =
    project.blocks.length > 0 ? project.blocks[project.blocks.length - 1].endS : 10;

  const filteredBlocks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return project.blocks;
    return project.blocks.filter(
      (b) => b.spokenText.toLowerCase().includes(q) || b.idea.toLowerCase().includes(q),
    );
  }, [project.blocks, search]);

  const updateBlock = (id: string, patch: Partial<StoryboardBlock>) => {
    const next = project.blocks.map((b) => {
      if (b.id !== id) return b;
      const merged: StoryboardBlock = { ...b, ...patch };
      if (typeof patch.idea === 'string') {
        merged.generatedDrawBody = undefined;
        merged.generatedHtml = undefined;
        merged.critiqueScore = undefined;
        merged.cacheKey = undefined;
        merged.status = 'pending';
      }
      merged.assets = [...new Set([...merged.assets, ...extractAssetMentions(merged.idea)])];
      return merged;
    });
    onUpdateBlocks(next);
  };

  const setTransition = (blockId: string, transition: TransitionKind) => {
    updateBlock(blockId, { transition });
  };

  const mergeWithPrevious = (idx: number) => {
    if (idx <= 0 || idx >= project.blocks.length) return;
    const prev = project.blocks[idx - 1];
    const curr = project.blocks[idx];
    const merged: StoryboardBlock = {
      ...prev,
      endS: curr.endS,
      spokenText: `${prev.spokenText} ${curr.spokenText}`.trim(),
      idea: `${prev.idea} ${curr.idea}`.trim(),
      segmentIds: [...prev.segmentIds, ...curr.segmentIds],
      generatedDrawBody: undefined,
      status: 'pending',
    };
    const next = [
      ...project.blocks.slice(0, idx - 1),
      merged,
      ...project.blocks.slice(idx + 1),
    ].map((b, i) => ({ ...b, order: i }));
    onUpdateBlocks(next);
    setSelectedBlockId(merged.id);
  };

  const runMagicStoryboard = async () => {
    setGeneratingMagic(true);
    setMagicError('');
    try {
      const apiRes = await runMagicPipelineViaApi({
        script: project.script,
        segments: project.segments,
        style: activeStyle,
        language: project.language === 'fr' || project.language === 'ar' ? project.language : 'en',
        format: project.format,
      });
      if (apiRes && apiRes.blocks.length > 0) {
        if (onApplyMagicResult) {
          onApplyMagicResult(apiRes.blocks, apiRes.sfxEvents, apiRes.warnings);
        } else {
          onUpdateBlocks(apiRes.blocks);
        }
        setSelectedBlockId(apiRes.blocks[0].id);
        return;
      }

      // If /api/pipeline/magic-pipeline failed, explicitly regenerate each block via /api/pipeline/generate-block or surface error
      if (project.blocks.length === 0) {
        setMagicError('Pipeline server unreachable. Run with `npm run dev` to generate Scene DSL.');
        return;
      }
      const regenerated = await Promise.all(
        project.blocks.map(async (b) => {
          const res = await generateBlockViaPipeline(b, activeStyle, false, {
            language: project.language,
            format: project.format,
          });
          if (!res) {
            throw new Error('Pipeline API unavailable');
          }
          return {
            ...b,
            status: 'ready' as const,
            wordTimestamps: res.words,
            generatedDrawBody: res.drawBody,
            generatedHtml: res.html,
            critiqueScore: res.critique.average,
            componentsUsed: res.componentsUsed,
            generatorKind: res.generator,
            cacheKey: res.cacheKey,
            fallbackUsed: res.fallbackUsed,
            fallbackReason: res.fallbackReason,
            flowPrompt: res.flowPrompt,
            dsl: res.dsl,
            qualityGate: res.qualityGate,
          };
        }),
      );
      onUpdateBlocks(regenerated);
    } catch (err) {
      setMagicError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGeneratingMagic(false);
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed?.format === 'motion.storyboard/1' && Array.isArray(parsed.blocks)) {
          let cursor = 0;
          const imported: StoryboardBlock[] = parsed.blocks.map(
            (item: { until_s?: number | 'end'; type?: BlockMode; idea?: string; assets?: string[]; transition?: TransitionKind }, idx: number) => {
              const endS =
                typeof item.until_s === 'number' && item.until_s > cursor
                  ? item.until_s
                  : cursor + 4;
              const blk: StoryboardBlock = {
                id: `block-imp-${idx + 1}`,
                order: idx,
                mode: item.type || 'animated',
                segmentIds: [],
                startS: Number(cursor.toFixed(2)),
                endS: Number(endS.toFixed(2)),
                spokenText: `Block ${idx + 1}`,
                idea: item.idea || '',
                transition: item.transition || 'animated',
                assets: item.assets || [],
                revisions: [],
                status: 'pending',
              };
              cursor = endS;
              return blk;
            },
          );
          if (imported.length > 0) {
            onUpdateBlocks(imported);
            setSelectedBlockId(imported[0].id);
          }
        }
      } catch {
        // Ignore invalid JSON
      }
    };
    reader.readAsText(file);
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

  return (
    <div className="sb-workspace">
      <div className="sb-main">
        {/* Left Sticky Preview + Style Card */}
        <aside className="sb-left">
          <div className="panel" style={{ padding: 10 }}>
            <MotionPreviewCanvas
              blocks={project.blocks}
              stylePreset={activeStyle}
              assets={assets}
              format={project.format}
              currentTimeS={currentTimeS}
              playing={playing}
              onTimeUpdate={setCurrentTimeS}
              mediaUrl={project.media.url}
              subtitlesEnabled={project.finishing.subtitlesEnabled}
            />
          </div>

          <div className="sb-style-card">
            <span
              className="sb-style-swatch"
              style={{
                background: `linear-gradient(135deg, ${activeStyle.accent}, ${activeStyle.secondary})`,
              }}
            />
            <div className="field" style={{ flex: 1 }}>
              <label>Style</label>
              <select
                className="select"
                style={{ padding: '6px 8px', fontSize: 13 }}
                value={project.styleId}
                onChange={(e) => onChangeStyle(e.target.value)}
              >
                {styles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="panel" style={{ display: 'grid', gap: 8 }}>
            <p style={{ fontSize: 12.5, color: 'var(--mute)' }}>
              AI Engine:{' '}
              <b style={{ color: 'var(--fg)' }}>
                {aiConfig.provider === 'local'
                  ? 'Built-in Local Procedural (Free)'
                  : `${aiConfig.provider} (${aiConfig.model})`}
              </b>
            </p>
            <button
              type="button"
              className="btn p"
              disabled={generatingMagic}
              onClick={() => void runMagicStoryboard()}
            >
              <Wand2 size={14} />{' '}
              {generatingMagic ? 'Generating Scene DSL...' : 'Generate Scene DSL'}
            </button>
            {magicError && (
              <p style={{ fontSize: 12.5, color: 'var(--err)' }}>{magicError}</p>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <label className="btn sm" style={{ flex: 1 }}>
                <Upload size={13} /> Import JSON
                <input type="file" accept=".json" hidden onChange={handleImportJson} />
              </label>
              <button
                type="button"
                className="btn sm"
                style={{ flex: 1 }}
                onClick={() => {
                  const data = JSON.stringify(exportStoryboardJson(project), null, 2);
                  const blob = new Blob([data], { type: 'application/json' });
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = u;
                  a.download = 'storyboard.motion.json';
                  a.click();
                }}
              >
                Export JSON
              </button>
            </div>
          </div>
        </aside>

        {/* Right Block Editor List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <Search
                size={14}
                style={{ position: 'absolute', left: 12, top: 12, color: 'var(--faint)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Search the text or prompt..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const lastEnd =
                  project.blocks.length > 0
                    ? project.blocks[project.blocks.length - 1].endS
                    : 0;
                const nextBlk: StoryboardBlock = {
                  id: `block-${Date.now()}`,
                  order: project.blocks.length,
                  mode: 'animated',
                  segmentIds: [],
                  startS: lastEnd,
                  endS: Number((lastEnd + 4).toFixed(2)),
                  spokenText: 'New storyboard block.',
                  idea: 'Clean kinetic typography with glowing saffron accent.',
                  transition: 'animated',
                  assets: [],
                  revisions: [],
                  status: 'pending',
                };
                onUpdateBlocks([...project.blocks, nextBlk]);
                setSelectedBlockId(nextBlk.id);
              }}
            >
              <Plus size={14} /> Add block
            </button>
          </div>

          <div className="sb-blocks-col">
            {filteredBlocks.map((block, idx) => {
              const isSelected = block.id === selectedBlock?.id;
              const dur = Math.max(0.1, block.endS - block.startS);

              return (
                <React.Fragment key={block.id}>
                  {idx > 0 && (
                    <div className="sb-connector">
                      <button
                        type="button"
                        className="sb-conn-pill"
                        onClick={() => mergeWithPrevious(idx)}
                      >
                        <Merge size={12} /> Merge
                      </button>
                      <button
                        type="button"
                        className={`sb-conn-pill ${block.transition === 'animated' ? 'active' : ''}`}
                        onClick={() => setTransition(block.id, 'animated')}
                      >
                        <Film size={12} /> Animated transition
                      </button>
                      <button
                        type="button"
                        className={`sb-conn-pill ${block.transition === 'cut' ? 'active' : ''}`}
                        onClick={() => setTransition(block.id, 'cut')}
                      >
                        Hard cut
                      </button>
                    </div>
                  )}

                  <div
                    className={`sb-card ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedBlockId(block.id);
                      setCurrentTimeS(block.startS + 0.05);
                    }}
                  >
                    <div className="sb-card-head">
                      <span className="sb-num">{block.order + 1}</span>
                      <span className="sb-spoken">“{block.spokenText}”</span>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--mute)' }}>
                        {fmt(block.startS)}, {dur.toFixed(1)}s
                      </span>
                    </div>

                    {isSelected ? (
                      <>
                        <textarea
                          className="textarea"
                          rows={4}
                          value={block.idea}
                          onChange={(e) => updateBlock(block.id, { idea: e.target.value })}
                          placeholder='Describe what we see on screen. Wrap a spoken word in "quotes" to time an effect, or type @ to attach a library asset.'
                        />

                        <div className="sb-card-foot">
                          {(
                            [
                              ['camera', 'My face cam'],
                              ['mixed', 'My face cam + animation'],
                              ['animated', 'Animation'],
                            ] as Array<[BlockMode, string]>
                          ).map(([modeVal, label]) => (
                            <button
                              key={modeVal}
                              type="button"
                              className={`mode-pill ${block.mode === modeVal ? 'active' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                updateBlock(block.id, { mode: modeVal });
                              }}
                            >
                              {label}
                            </button>
                          ))}

                          {assets.length > 0 && (
                            <button
                              type="button"
                              className="btn sm"
                              style={{ marginLeft: 'auto' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                const mention = assets[0].mention;
                                if (!block.idea.includes(mention)) {
                                  updateBlock(block.id, {
                                    idea: `${block.idea} ${mention}`.trim(),
                                  });
                                }
                              }}
                            >
                              + Add {assets[0].mention}
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <p style={{ fontSize: 13.5, color: 'var(--fg3)' }}>
                        {block.idea || <i>No visual prompt yet</i>}
                      </p>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Blocks Timeline */}
      <div className="sb-bottom-bar">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="btn sm" onClick={() => setPlaying((p) => !p)}>
              {playing ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <span className="mono" style={{ fontSize: 12.5, color: 'var(--fg2)' }}>
              {fmt(currentTimeS)} / {fmt(totalDurS)}
            </span>
          </div>
          <button type="button" className="btn p" onClick={onStartEdit}>
            <Sparkles size={14} /> Start the edit <ArrowRight size={15} />
          </button>
        </div>

        <div className="timeline-track" style={{ minHeight: 54 }}>
          {project.blocks.map((b) => {
            const dur = Math.max(0.8, b.endS - b.startS);
            return (
              <button
                key={b.id}
                type="button"
                className={`tl-block ${b.id === selectedBlock?.id ? 'active' : ''}`}
                style={{ flex: `${dur} 0 ${Math.round(dur * 34)}px` }}
                onClick={() => {
                  setSelectedBlockId(b.id);
                  setCurrentTimeS(b.startS + 0.05);
                }}
              >
                <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {b.order + 1} · {b.idea.slice(0, 32) || b.mode}
                </span>
                <span style={{ fontSize: 11, color: 'var(--fg3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {b.spokenText}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
