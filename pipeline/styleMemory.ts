import fs from 'node:fs';
import path from 'node:path';

export interface StyleMemoryData {
  preferences: string[];
  topSolutions: Array<{
    prompt: string;
    score: number;
    componentsUsed: string[];
    summary: string;
    recordedAt: string;
  }>;
  userFeedbackHistory: Array<{
    blockId: string;
    feedback: string;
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
): void {
  const mem = loadStyleMemory(filePath);
  mem.userFeedbackHistory.push({
    blockId,
    feedback,
    recordedAt: new Date().toISOString(),
  });
  if (!mem.preferences.includes(feedback)) {
    mem.preferences = [feedback, ...mem.preferences].slice(0, 12);
  }
  saveStyleMemory(mem, filePath);
}
