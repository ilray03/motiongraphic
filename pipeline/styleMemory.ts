import fs from 'node:fs';
import path from 'node:path';

export interface StyleMemoryData {
  preferences: string[];
  topSolutions: Array<{
    prompt: string;
    score: number;
    componentsUsed: string[];
    summary: string;
    drawBodySnippet?: string;
    recordedAt: string;
  }>;
  userFeedbackHistory: Array<{
    blockId: string;
    feedback: string;
    atS?: number;
    recordedAt: string;
  }>;
}

const DEFAULT_MEMORY: StyleMemoryData = {
  preferences: [
    'Dark neutral studio backdrop (#060608 -> #17171D) with subtle perspective grid.',
    'Saffron (#F3B21B / #FFC84A) reserved for key focal triggers and active spoken word highlights.',
    'Clear, high-contrast kinetic subtitles synced to exact word timestamps.',
  ],
  topSolutions: [],
  userFeedbackHistory: [],
};

export function loadStyleMemory(filePath = path.resolve('style-memory.json')): StyleMemoryData {
  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(DEFAULT_MEMORY, null, 2));
      return DEFAULT_MEMORY;
    }
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as StyleMemoryData;
  } catch {
    return DEFAULT_MEMORY;
  }
}

export function saveStyleMemory(
  data: StyleMemoryData,
  filePath = path.resolve('style-memory.json'),
): void {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

/**
 * Finds top-scoring past solutions relevant to the current prompt for few-shot guidance.
 */
export function findRelevantSolutions(
  prompt: string,
  topK = 3,
  filePath = path.resolve('style-memory.json'),
): StyleMemoryData['topSolutions'] {
  const mem = loadStyleMemory(filePath);
  const tokens = new Set(
    prompt
      .toLowerCase()
      .split(/[^a-zà-ÿ0-9]+/i)
      .filter((t) => t.length >= 4),
  );
  if (tokens.size === 0) return mem.topSolutions.slice(0, topK);

  return [...mem.topSolutions]
    .map((sol) => {
      const hay = `${sol.prompt} ${sol.componentsUsed.join(' ')}`.toLowerCase();
      let overlap = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) overlap += 1;
      }
      return { sol, rank: overlap * 15 + sol.score * 0.25 };
    })
    .filter((item) => item.rank > 10)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, topK)
    .map((item) => item.sol);
}

export function addPreference(
  preference: string,
  filePath = path.resolve('style-memory.json'),
): StyleMemoryData {
  const trimmed = preference.trim();
  const mem = loadStyleMemory(filePath);
  if (trimmed && !mem.preferences.includes(trimmed)) {
    mem.preferences = [trimmed, ...mem.preferences].slice(0, 16);
    saveStyleMemory(mem, filePath);
  }
  return mem;
}

export function removePreference(
  preference: string,
  filePath = path.resolve('style-memory.json'),
): StyleMemoryData {
  const mem = loadStyleMemory(filePath);
  mem.preferences = mem.preferences.filter((p) => p !== preference);
  saveStyleMemory(mem, filePath);
  return mem;
}

export function recordTopSolution(
  entry: StyleMemoryData['topSolutions'][number],
  filePath = path.resolve('style-memory.json'),
): void {
  const mem = loadStyleMemory(filePath);
  const existingIdx = mem.topSolutions.findIndex((s) => s.prompt === entry.prompt);
  if (existingIdx >= 0) {
    if (entry.score >= mem.topSolutions[existingIdx].score) {
      mem.topSolutions[existingIdx] = entry;
    }
  } else {
    mem.topSolutions.push(entry);
  }
  mem.topSolutions = mem.topSolutions.sort((a, b) => b.score - a.score).slice(0, 20);
  saveStyleMemory(mem, filePath);
}

export function recordUserFeedback(
  blockId: string,
  feedback: string,
  filePath = path.resolve('style-memory.json'),
  atS?: number,
): void {
  const mem = loadStyleMemory(filePath);
  mem.userFeedbackHistory.push({
    blockId,
    feedback,
    atS,
    recordedAt: new Date().toISOString(),
  });
  if (!mem.preferences.includes(feedback)) {
    mem.preferences = [feedback, ...mem.preferences].slice(0, 16);
  }
  saveStyleMemory(mem, filePath);
}
