export type AspectFormat = '16:9' | '9:16' | '1:1';

export type StudioStep =
  | 'script'
  | 'media'
  | 'cut'
  | 'storyboard'
  | 'edit'
  | 'finishing'
  | 'export';

export type StudioView = 'project' | 'styles' | 'library';

export type BlockMode = 'camera' | 'mixed' | 'animated';
export type TransitionKind = 'animated' | 'cut';
export type AiProviderKind = 'local' | 'ollama' | 'openai' | 'anthropic' | 'gemini';

export interface AiConfig {
  provider: AiProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface CutSegment {
  id: string;
  index: number;
  startS: number;
  endS: number;
  text: string;
  kept: boolean;
  isOtherTake?: boolean;
  waveform: number[];
}

export interface RevisionNote {
  id: string;
  atS: number;
  text: string;
  applied: boolean;
  createdAt: string;
}

export type SceneLayerKind =
  | 'background'
  | 'grid'
  | 'kineticText'
  | 'uiWindow'
  | 'timeline'
  | 'cursor'
  | 'chart'
  | 'globe'
  | 'character'
  | 'particles'
  | 'spotlight'
  | 'assetImage'
  | 'cobweb'
  | 'badge';

export interface SceneLayer {
  id: string;
  kind: SceneLayerKind;
  label: string;
  startFrac: number;
  endFrac: number;
  text?: string;
  subtext?: string;
  accentColor?: string;
  x?: number;
  y?: number;
  scale?: number;
  animation?: 'pop' | 'slideUp' | 'typewriter' | 'crash' | 'zoomIn' | 'zoomOut' | 'pulse' | 'float';
  assetMention?: string;
  variant?: string;
}

export interface CompiledScene {
  palette: {
    bg: string;
    bg2: string;
    fg: string;
    accent: string;
    secondary: string;
  };
  cameraMove: 'none' | 'pushIn' | 'zoomOut' | 'panRight' | 'shake' | 'orbit';
  transitionEffect: 'fade' | 'zoomOut' | 'slideLeft' | 'flash' | 'cut';
  layers: SceneLayer[];
  quotedTriggers: Array<{ phrase: string; frac: number }>;
  generator: 'procedural' | 'llm';
}

export interface WordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface StoryboardBlock {
  id: string;
  order: number;
  mode: BlockMode;
  segmentIds: string[];
  startS: number;
  endS: number;
  spokenText: string;
  idea: string;
  transition: TransitionKind;
  transitionIdea?: string;
  assets: string[]; // asset mentions e.g. "@brand_logo"
  revisions: RevisionNote[];
  compiledScene?: CompiledScene;
  wordTimestamps?: WordTiming[];
  generatedDrawBody?: string;
  generatedHtml?: string;
  critiqueScore?: number;
  componentsUsed?: string[];
  generatorKind?: 'gemini' | 'local-procedural' | 'gemini-dsl' | 'deterministic-dsl';
  cacheKey?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  flowPrompt?: string;
  dsl?: Record<string, unknown>;
  qualityGate?: {
    passed: boolean;
    eventsPerSecond: number;
    hardCutCount: number;
    wordHitOffsetMaxFrames: number;
    failures: string[];
  };
  status: 'pending' | 'editing' | 'ready';
}

export type SfxKind = 'whoosh' | 'pop' | 'click' | 'impact' | 'glitch' | 'ding' | 'laser' | 'riser';

export interface SfxEvent {
  id: string;
  kind: SfxKind;
  label: string;
  atS: number;
  volume: number;
}

export type MusicPreset = 'none' | 'tech-minimal' | 'lofi-pulse' | 'cinematic-pad';

export interface FinishingSettings {
  voiceGain: number;
  musicGain: number;
  sfxGain: number;
  musicPreset: MusicPreset;
  subtitlesEnabled: boolean;
  subtitlePosition: 'bottom' | 'center';
  sfxEvents: SfxEvent[];
}

export interface StylePreset {
  id: string;
  name: string;
  description: string;
  bg: string;
  bg2: string;
  fg: string;
  accent: string;
  secondary: string;
  fontStyle: 'geist' | 'mono' | 'editorial';
  motionEnergy: 'calm' | 'snappy' | 'intense';
}

export interface LibraryAsset {
  id: string;
  name: string;
  mention: string; // e.g. "@brand_logo"
  kind: 'image' | 'video' | 'audio';
  mimeType: string;
  dataUrl: string;
  width?: number;
  height?: number;
  createdAt: string;
}

export interface MediaSource {
  name: string;
  kind: 'demo' | 'video' | 'audio';
  url?: string;
  durationS: number;
  waveform: number[];
}

export interface Project {
  id: string;
  title: string;
  format: AspectFormat;
  language: string;
  activeStep: StudioStep;
  script: string;
  styleId: string;
  media: MediaSource;
  segments: CutSegment[];
  blocks: StoryboardBlock[];
  finishing: FinishingSettings;
  pipelineWarnings?: string[];
  updatedAt: string;
}

export interface MotionStoryboardExportV1 {
  format: 'motion.storyboard/1';
  title: string;
  aspect: AspectFormat;
  styleId: string;
  blocks: Array<{
    until_s: number | 'end';
    type: BlockMode;
    idea: string;
    assets?: string[];
    transition?: TransitionKind;
    transition_idea?: string;
  }>;
}
