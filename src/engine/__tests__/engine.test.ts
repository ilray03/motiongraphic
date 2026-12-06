import { describe, expect, it } from 'vitest';
import {
  compileBlockProcedural,
  extractAssetMentions,
  extractQuotedTriggers,
  generateLocalMagicIdea,
} from '../motionCompiler';
import { buildSegmentsFromScriptAndWaveform, generateSyntheticWaveform } from '../audioEngine';
import { exportPremiereXml, exportStoryboardJson, getResolutionDimensions } from '../exportEngine';
import { createDemoProject, STYLE_PRESETS } from '../../data/presets';

describe('motion studio compiler & exporters', () => {
  it('extracts quoted trigger phrases and @asset mentions', () => {
    const idea =
      'A cursor drops a flame on @brand_logo and on "absolutely" the word crashes into the mountain.';
    const triggers = extractQuotedTriggers(
      idea,
      'This makes your edit look absolutely perfect.',
    );
    expect(triggers).toHaveLength(1);
    expect(triggers[0].phrase).toBe('absolutely');
    expect(triggers[0].frac).toBeGreaterThan(0.3);

    const mentions = extractAssetMentions(idea);
    expect(mentions).toEqual(['@brand_logo']);

    const exact = extractQuotedTriggers(
      'On "perfect", trigger explosion.',
      'This makes your edit look absolutely perfect.',
      [
        { word: 'This', startMs: 0, endMs: 180 },
        { word: 'perfect.', startMs: 1350, endMs: 1900 },
      ],
      2000,
    );
    expect(exact).toEqual([{ phrase: 'perfect', frac: 0.675 }]);
  });

  it('compiles a prompt and revisions into a procedural SceneGraph', () => {
    const project = createDemoProject();
    const block = project.blocks[3];
    const scene = compileBlockProcedural(block, STYLE_PRESETS[0]);
    expect(scene.layers.length).toBeGreaterThanOrEqual(4);
    expect(scene.layers.some((l) => l.kind === 'character')).toBe(true);
    expect(scene.layers.some((l) => l.kind === 'badge')).toBe(true);
  });

  it('generates Magic storyboard prompts locally without an API key', () => {
    const idea = generateLocalMagicIdea('Revenue grew 300 percent this year.', 1);
    expect(idea.toLowerCase()).toContain('chart');
  });

  it('splits script and waveform into CutSegments', () => {
    const wf = generateSyntheticWaveform(96);
    const segments = buildSegmentsFromScriptAndWaveform(
      'First sentence here. Second sentence follows!',
      10,
      wf,
      true,
    );
    expect(segments).toHaveLength(2);
    expect(segments[0].startS).toBe(0);
    expect(segments[1].endS).toBeCloseTo(10, 1);
  });

  it('exports valid motion.storyboard/1 JSON and Premiere xmeml XML', () => {
    const project = createDemoProject();
    const json = exportStoryboardJson(project);
    expect(json.format).toBe('motion.storyboard/1');
    expect(json.blocks.length).toBe(project.blocks.length);

    const xml = exportPremiereXml(project);
    expect(xml).toContain('<xmeml version="4">');
    expect(xml).toContain('<clipitem id="voice-track">');

    expect(getResolutionDimensions('9:16', '1080p')).toEqual({ width: 1080, height: 1920 });
    expect(getResolutionDimensions('16:9', '4k')).toEqual({ width: 3840, height: 2160 });
  });
});
