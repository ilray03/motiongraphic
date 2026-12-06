import { describe, expect, it } from 'vitest';
import { extractAssetMentions, extractQuotedTriggers } from '../scriptHelpers';
import { buildSegmentsFromScriptAndWaveform, generateSyntheticWaveform } from '../audioEngine';
import { exportPremiereXml, exportStoryboardJson, getResolutionDimensions } from '../exportEngine';
import { createEmptyProject, STYLE_PRESETS } from '../../data/presets';

describe('MotionForge studio helpers & exporters', () => {
  it('starts every new project completely empty with Visual Language A', () => {
    const project = createEmptyProject();
    expect(project.script).toBe('');
    expect(project.blocks).toHaveLength(0);
    expect(project.segments).toHaveLength(0);
    expect(project.media.durationS).toBe(0);
    expect(STYLE_PRESETS).toHaveLength(1);
    expect(STYLE_PRESETS[0].id).toBe('lang-a-neon-hud');
  });

  it('extracts quoted trigger phrases and @asset mentions with exact word timing', () => {
    const idea =
      'A cursor drops a flame on @brand_logo and on "absolutely" the word crashes.';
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

  it('exports valid motion.storyboard/1 JSON and Premiere xmeml XML from user blocks', () => {
    const project = createEmptyProject();
    project.title = 'Custom Script Test';
    project.blocks = [
      {
        id: 'b1',
        order: 0,
        mode: 'animated',
        segmentIds: ['seg-1'],
        startS: 0,
        endS: 3.5,
        spokenText: 'CPU cache speeds up memory access.',
        idea: 'Macro CPU chip with L1 cache traces.',
        transition: 'animated',
        assets: [],
        revisions: [],
        status: 'ready',
      },
    ];
    const json = exportStoryboardJson(project);
    expect(json.format).toBe('motion.storyboard/1');
    expect(json.blocks).toHaveLength(1);

    const xml = exportPremiereXml(project);
    expect(xml).toContain('<xmeml version="4">');
    expect(xml).toContain('<clipitem id="voice-track">');

    expect(getResolutionDimensions('9:16', '1080p')).toEqual({ width: 1080, height: 1920 });
    expect(getResolutionDimensions('16:9', '4k')).toEqual({ width: 3840, height: 2160 });
  });
});
