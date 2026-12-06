import fs from 'node:fs';
import path from 'node:path';

export interface MotionComponentEntry {
  id: string;
  name: string;
  description: string;
  tags: string[];
  params: Record<string, string>;
  exampleRender: string;
  score: number;
}

export interface ComponentLibraryFile {
  version: string;
  components: MotionComponentEntry[];
}

const LIB_PATH = path.resolve('library/components.json');

export function loadComponentLibrary(libPath = LIB_PATH): ComponentLibraryFile {
  return JSON.parse(fs.readFileSync(libPath, 'utf8')) as ComponentLibraryFile;
}

export function saveComponentLibrary(lib: ComponentLibraryFile, libPath = LIB_PATH): void {
  fs.writeFileSync(libPath, JSON.stringify(lib, null, 2));
}

/**
 * Searches the learning library for reusable components matching a prompt before generating new code.
 */
export function searchLibraryComponents(
  prompt: string,
  topK = 5,
  libPath = LIB_PATH,
): MotionComponentEntry[] {
  const lib = loadComponentLibrary(libPath);
  const lower = prompt.toLowerCase();

  const scored = lib.components.map((comp) => {
    let relevance = comp.tags.reduce((acc, tag) => {
      return acc + (lower.includes(tag.toLowerCase()) ? 12 : 0);
    }, 0);
    if (lower.includes(comp.name.toLowerCase())) relevance += 15;
    // Always include kinetic text & transition if relevant or as base layer
    if (comp.id === 'word-kinetic-pop') relevance += 5;
    if (comp.id === 'kinetic-transition-wipe') relevance += 3;
    return { comp, total: relevance + comp.score * 0.1 };
  });

  return scored
    .filter((s) => s.total > 8)
    .sort((a, b) => b.total - a.total)
    .slice(0, topK)
    .map((s) => s.comp);
}

export function updateComponentScores(
  componentIds: string[],
  observedScore: number,
  libPath = LIB_PATH,
): void {
  const lib = loadComponentLibrary(libPath);
  for (const comp of lib.components) {
    if (componentIds.includes(comp.id)) {
      comp.score = Math.round(comp.score * 0.7 + observedScore * 0.3);
    }
  }
  saveComponentLibrary(lib, libPath);
}
