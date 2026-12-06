import type { AiConfig, LibraryAsset, Project, StylePreset } from '../types/project';

export const DEFAULT_AI_CONFIG: AiConfig = {
  provider: 'gemini',
  baseUrl: 'http://localhost:11434',
  model: 'gemini-3.5-flash',
  apiKey: '',
};

/**
 * Vertical slice (Iteration 3): Visual Language A only until all proof tests & quality gates pass.
 */
export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'lang-a-neon-hud',
    name: 'A · Neon HUD Explainer',
    description:
      'Deep navy perspective grid, volumetric light rays, glowing cyan/orange HUD glass panels, mascot emotions & yellow keyword highlights.',
    bg: '#060A18',
    bg2: '#0E1734',
    fg: '#F1F5F9',
    accent: '#38BDF8',
    secondary: '#FACC15',
    fontStyle: 'geist',
    motionEnergy: 'snappy',
  },
];

export const DEFAULT_LIBRARY_ASSETS: LibraryAsset[] = [];

/**
 * Every new MotionForge project starts completely EMPTY — no demo script, no fake audio, no pre-baked blocks.
 */
export function createEmptyProject(): Project {
  return {
    id: `proj-${Date.now()}`,
    title: 'Untitled MotionForge Project',
    format: '16:9',
    language: 'en',
    activeStep: 'script',
    script: '',
    styleId: 'lang-a-neon-hud',
    media: {
      name: '',
      kind: 'demo',
      durationS: 0,
      waveform: [],
    },
    segments: [],
    blocks: [],
    finishing: {
      voiceGain: 1,
      musicGain: 0.25,
      sfxGain: 0.75,
      musicPreset: 'tech-minimal',
      subtitlesEnabled: true,
      subtitlePosition: 'bottom',
      sfxEvents: [],
    },
    pipelineWarnings: [],
    updatedAt: new Date().toISOString(),
  };
}
