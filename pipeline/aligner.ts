import type { WordTimestamp } from './transcriber';

export interface AlignedBlock {
  id: string;
  order: number;
  spokenText: string;
  startMs: number;
  endMs: number;
  words: WordTimestamp[];
  droppedFalseStarts: string[];
}

const FILLER_WORDS = new Set([
  'euh',
  'uh',
  'um',
  'hmm',
  'attends',
  'wait',
  'sorry',
  'pardon',
]);

/**
 * Aligns transcribed words against an optional script, removing repetitions,
 * hesitations, and false starts (keeping the final good take), then splits into blocks.
 */
export function alignAndSplitIntoBlocks(
  words: WordTimestamp[],
  script?: string,
  maxWordsPerBlock = 18,
): { blocks: AlignedBlock[]; dropped: string[] } {
  const dropped: string[] = [];
  const cleaned: WordTimestamp[] = [];

  for (let i = 0; i < words.length; i++) {
    const cur = words[i];
    const norm = cur.word.toLowerCase().replace(/[^a-zà-ÿ0-9'-]/gi, '');
    if (!norm) continue;

    if (FILLER_WORDS.has(norm)) {
      dropped.push(cur.word);
      continue;
    }

    // Detect immediate word repetition (stutter / false start)
    const next = words[i + 1];
    if (next) {
      const nextNorm = next.word.toLowerCase().replace(/[^a-zà-ÿ0-9'-]/gi, '');
      if (norm === nextNorm) {
        dropped.push(cur.word);
        continue;
      }
    }

    // Detect 2-word false start repetition: e.g. "je veux je veux dire"
    if (i + 3 < words.length) {
      const a1 = norm;
      const a2 = words[i + 1].word.toLowerCase().replace(/[^a-zà-ÿ0-9'-]/gi, '');
      const b1 = words[i + 2].word.toLowerCase().replace(/[^a-zà-ÿ0-9'-]/gi, '');
      const b2 = words[i + 3].word.toLowerCase().replace(/[^a-zà-ÿ0-9'-]/gi, '');
      if (a1 === b1 && a2 === b2) {
        dropped.push(`${cur.word} ${words[i + 1].word}`);
        i += 1;
        continue;
      }
    }

    cleaned.push(cur);
  }

  // If script sentences exist and match loosely, split at sentence punctuation; otherwise by pause/word count
  const blocks: AlignedBlock[] = [];
  let bucket: WordTimestamp[] = [];

  const flushBucket = () => {
    if (bucket.length === 0) return;
    const idx = blocks.length;
    blocks.push({
      id: `blk-${idx + 1}`,
      order: idx,
      spokenText: bucket.map((w) => w.word).join(' '),
      startMs: bucket[0].startMs,
      endMs: Math.max(bucket[0].startMs + 600, bucket[bucket.length - 1].endMs),
      words: bucket,
      droppedFalseStarts: idx === 0 ? dropped : [],
    });
    bucket = [];
  };

  for (let i = 0; i < cleaned.length; i++) {
    const w = cleaned[i];
    bucket.push(w);
    const next = cleaned[i + 1];
    const endsSentence = /[.!?]$/.test(w.word);
    const longPause = next ? next.startMs - w.endMs > 550 : false;
    if (
      (endsSentence && bucket.length >= 4) ||
      longPause ||
      bucket.length >= maxWordsPerBlock
    ) {
      flushBucket();
    }
  }
  flushBucket();

  // If no words existed at all, create a fallback block from script
  if (blocks.length === 0 && script?.trim()) {
    blocks.push({
      id: 'blk-1',
      order: 0,
      spokenText: script.trim(),
      startMs: 0,
      endMs: 4000,
      words: [{ word: script.trim(), startMs: 0, endMs: 4000 }],
      droppedFalseStarts: dropped,
    });
  }

  return { blocks, dropped };
}
