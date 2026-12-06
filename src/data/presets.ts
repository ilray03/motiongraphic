import type { AiConfig, LibraryAsset, Project, StoryboardBlock, StylePreset } from '../types/project';
import { generateSyntheticWaveform } from '../engine/audioEngine';
import { compileBlockProcedural } from '../engine/motionCompiler';

export const DEFAULT_AI_CONFIG: AiConfig = {
  provider: 'local',
  baseUrl: 'http://localhost:11434',
  model: 'llama3.2',
  apiKey: '',
};

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'lang-a-neon-hud',
    name: 'A · Neon HUD Explainer',
    description: 'Deep navy perspective grid, glowing cyan/orange HUD glass panels, mascot emotions & yellow terminal highlight.',
    bg: '#060A18',
    bg2: '#0E1734',
    fg: '#F1F5F9',
    accent: '#38BDF8',
    secondary: '#FACC15',
    fontStyle: 'geist',
    motionEnergy: 'snappy',
  },
  {
    id: 'lang-b-cinematic',
    name: 'B · Cinematic Gold',
    description: 'Warm golden key light against dark obsidian, shallow DOF bokeh, vignette & subtle grain.',
    bg: '#070608',
    bg2: '#17110B',
    fg: '#F8FAFC',
    accent: '#F59E0B',
    secondary: '#FCD34D',
    fontStyle: 'editorial',
    motionEnergy: 'calm',
  },
  {
    id: 'lang-c-fake-ui',
    name: 'C · Perspective Fake UI',
    description: '2.5D angled violet/indigo prompt box, typing cursor, waveform timelines & notification stack.',
    bg: '#090714',
    bg2: '#181330',
    fg: '#F5F3FF',
    accent: '#818CF8',
    secondary: '#FACC15',
    fontStyle: 'geist',
    motionEnergy: 'snappy',
  },
  {
    id: 'lang-d-pop-inserts',
    name: 'D · Pop Device Inserts',
    description: 'Phone, console & CRT monitor frames with glowing cutout outlines and high-energy pop labels.',
    bg: '#0B0D14',
    bg2: '#1A2033',
    fg: '#FFFFFF',
    accent: '#38BDF8',
    secondary: '#FACC15',
    fontStyle: 'geist',
    motionEnergy: 'intense',
  },
  {
    id: 'auto',
    name: 'Dark Saffron (Classic)',
    description: 'Neutral obsidian surfaces, crisp Geist typography, and warm saffron accents.',
    bg: '#060608',
    bg2: '#141418',
    fg: '#EDEDEF',
    accent: '#F3B21B',
    secondary: '#7FA0E0',
    fontStyle: 'geist',
    motionEnergy: 'snappy',
  },
  {
    id: 'editorial-dark',
    name: 'Editorial Dark',
    description: 'High-contrast documentary typography with measured slide-up motion.',
    bg: '#09090B',
    bg2: '#18181D',
    fg: '#F5F5F7',
    accent: '#5CC79A',
    secondary: '#A9BFEA',
    fontStyle: 'editorial',
    motionEnergy: 'calm',
  },
  {
    id: 'kinetic-type',
    name: 'Kinetic Impact',
    description: 'Bold word crashes, high-energy pop springs, and vibrant saffron highlights.',
    bg: '#000000',
    bg2: '#1A1408',
    fg: '#FFFFFF',
    accent: '#FFC84A',
    secondary: '#F28C2E',
    fontStyle: 'geist',
    motionEnergy: 'intense',
  },
  {
    id: 'blueprint-grid',
    name: 'Blueprint Grid',
    description: 'Technical monospace callouts, 3D wireframe globes, and engineering blue.',
    bg: '#070B14',
    bg2: '#101A30',
    fg: '#E6F0FF',
    accent: '#7FA0E0',
    secondary: '#5CC79A',
    fontStyle: 'mono',
    motionEnergy: 'snappy',
  },
  {
    id: 'retro-print',
    name: 'Newspaper Cutout',
    description: 'Warm archival paper accents paired with expressive cutout characters.',
    bg: '#100E0C',
    bg2: '#211C17',
    fg: '#F4EFE6',
    accent: '#FFB547',
    secondary: '#F2726F',
    fontStyle: 'editorial',
    motionEnergy: 'snappy',
  },
];

export const DEFAULT_LIBRARY_ASSETS: LibraryAsset[] = [
  {
    id: 'asset-logo',
    name: 'Brand logo',
    mention: '@brand_logo',
    kind: 'image',
    mimeType: 'image/svg+xml',
    dataUrl:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFC84A"/><stop offset="100%" stop-color="#F28C2E"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/><path d="M22 74 C36 48 48 48 60 64 C72 80 84 80 98 54" fill="none" stroke="#111214" stroke-width="11" stroke-linecap="round"/></svg>`,
      ),
    createdAt: '2026-12-01T10:00:00Z',
  },
];

export const MAGIC_WAVEFORM = [
  26, 100, 77, 81, 71, 45, 41, 76, 32, 57, 85, 27, 18, 81, 96, 40, 52, 52, 36, 14, 23, 97, 87, 69,
  48, 65, 71, 66, 83, 98, 68, 65, 65, 73, 86, 78, 14, 83, 61, 89, 99, 94, 59, 88, 85, 26, 68, 62,
  41, 28, 89, 81, 86, 86, 92, 24, 47, 68, 71, 89, 96, 17, 94, 68, 59, 37, 62, 84, 87, 85, 56, 63,
  52, 79, 79, 45, 10, 15, 93, 64, 49, 81, 79, 93, 90, 57, 94, 53, 16, 8, 36, 81, 66, 48, 65, 9,
];

export function createDemoProject(): Project {
  const defaultStyle = STYLE_PRESETS[0];
  const rawSegments = [
    {
      text: 'Doing motion design for your videos can take hours of After Effects keyframes.',
      dur: 5.0,
      kept: true,
      idea: 'An After Effects window covered in cobwebs and dust with a spider descending; keyframes pile onto the timeline.',
    },
    {
      text: 'Wait—let me redo that take without stumbling.',
      dur: 2.2,
      kept: false,
      isOtherTake: true,
      idea: '',
    },
    {
      text: 'But now you just describe each block in one sentence and get custom motion graphics.',
      dur: 5.5,
      kept: true,
      idea: 'A cat riding a giant unicorn fires a laser as the word "custom" crashes onto the mountain.',
    },
    {
      text: 'A cursor drops a flame on a newspaper character and he catches fire and panics.',
      dur: 5.0,
      kept: true,
      idea: 'A cursor drops a flame on a newspaper character: he catches fire and panics, with @brand_logo floating behind.',
    },
    {
      text: 'Drop feedback on any exact frame, like giving him a fake mustache or sunglasses.',
      dur: 5.0,
      kept: true,
      idea: 'Give him a fake mustache and sunglasses falling from the sky onto the character.',
    },
    {
      text: 'An AI agent inspects the timeline and connects to any local or cloud model.',
      dur: 5.5,
      kept: true,
      idea: 'An AI robot inspects the motion timeline with a magnifying glass; cables plug upward into a cloud.',
    },
    {
      text: 'Track growth with animated charts, 3D globes, and word-synced subtitles in 100 languages.',
      dur: 5.2,
      kept: true,
      idea: 'Animated rising bar chart transitions into a 3D spinning wireframe globe with "100 languages" callout.',
    },
    {
      text: 'Export directly to 4K video or Premiere Pro XML completely free.',
      dur: 4.5,
      kept: true,
      idea: 'Premiere Pro timeline comes to life with @brand_logo badge and "completely free" kinetic text.',
    },
  ];

  let cursorS = 0;
  const segments = rawSegments.map((seg, idx) => {
    const startS = Number(cursorS.toFixed(2));
    const endS = Number((cursorS + seg.dur).toFixed(2));
    cursorS = endS;
    return {
      id: `seg-${idx + 1}`,
      index: idx,
      startS,
      endS,
      text: seg.text,
      kept: seg.kept,
      isOtherTake: seg.isOtherTake,
      waveform: generateSyntheticWaveform(14, idx * 3 + 2),
    };
  });

  // Build blocks only from kept segments
  let blockCursor = 0;
  const blocks: StoryboardBlock[] = rawSegments
    .map((seg, idx) => ({ seg, idx }))
    .filter(({ seg }) => seg.kept)
    .map(({ seg, idx }, bIdx) => {
      const startS = Number(blockCursor.toFixed(2));
      const endS = Number((blockCursor + seg.dur).toFixed(2));
      blockCursor = endS;

      const block: StoryboardBlock = {
        id: `block-${bIdx + 1}`,
        order: bIdx,
        mode: bIdx === 6 ? 'mixed' : 'animated',
        segmentIds: [`seg-${idx + 1}`],
        startS,
        endS,
        spokenText: seg.text,
        idea: seg.idea,
        transition: bIdx === 2 ? 'cut' : 'animated',
        assets: seg.idea.includes('@brand_logo') ? ['@brand_logo'] : [],
        revisions:
          bIdx === 3
            ? [
                {
                  id: 'rev-1',
                  atS: 2.1,
                  text: 'Give him a fake mustache',
                  applied: true,
                  createdAt: '2026-12-06T10:00:00Z',
                },
              ]
            : [],
        status: 'ready',
      };
      block.compiledScene = compileBlockProcedural(block, defaultStyle);
      return block;
    });

  return {
    id: 'demo-launch',
    title: 'Launch video (Open Demo)',
    format: '16:9',
    language: 'en',
    activeStep: 'storyboard',
    script: rawSegments.map((s) => s.text).join('\n\n'),
    styleId: 'auto',
    media: {
      name: 'demo-voiceover.wav',
      kind: 'demo',
      durationS: Number(cursorS.toFixed(2)),
      waveform: generateSyntheticWaveform(96, 5),
    },
    segments,
    blocks,
    finishing: {
      voiceGain: 1,
      musicGain: 0.35,
      sfxGain: 0.75,
      musicPreset: 'tech-minimal',
      subtitlesEnabled: true,
      subtitlePosition: 'bottom',
      sfxEvents: [
        { id: 'sfx-1', kind: 'whoosh', label: 'Whoosh transition', atS: 5.0, volume: 0.8 },
        { id: 'sfx-2', kind: 'laser', label: 'Laser zap', atS: 7.5, volume: 0.7 },
        { id: 'sfx-3', kind: 'impact', label: 'Fire impact', atS: 12.2, volume: 0.85 },
        { id: 'sfx-4', kind: 'pop', label: 'Mustache pop', atS: 17.5, volume: 0.75 },
        { id: 'sfx-5', kind: 'ding', label: 'Export ding', atS: 32.0, volume: 0.8 },
      ],
    },
    updatedAt: new Date().toISOString(),
  };
}

export const LANDING_EXAMPLES = [
  {
    id: 'ex-unicorn',
    caption:
      'A cat riding a giant unicorn fires a laser as the word "custom" crashes onto the mountain.',
    spokenText: 'You describe each part and get custom motion graphics.',
    idea: 'A cat riding a giant unicorn fires a laser as "custom" crashes onto the mountain.',
  },
  {
    id: 'ex-dusty',
    caption:
      'Zoom out: an After Effects project covered in cobwebs and dust, with a spider descending.',
    spokenText: 'Nobody wants to spend hours inside a dusty timeline.',
    idea: 'Zoom out to a dusty After Effects interface covered in cobwebs and a descending spider.',
  },
  {
    id: 'ex-mustache',
    caption:
      'A frame note "Give him a fake mustache" drops sunglasses and a mustache onto the character.',
    spokenText: 'Leave feedback on any frame and update it instantly.',
    idea: 'Give him a fake mustache and sunglasses dropping onto the character.',
  },
  {
    id: 'ex-robot',
    caption:
      'An AI robot inspects the timeline with a magnifying glass; cables plug upward into the cloud.',
    spokenText: 'Powered by local tools or your own AI model.',
    idea: 'An AI robot inspects the motion timeline with a magnifying glass; cables plug upward into a cloud.',
  },
];
