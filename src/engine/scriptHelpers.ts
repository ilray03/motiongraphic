import type { WordTiming } from '../types/project';

/**
 * Extracts @asset mentions from a storyboard prompt.
 */
export function extractAssetMentions(idea: string): string[] {
  const matches = idea.match(/@[\w-]+/g) || [];
  return [...new Set(matches)];
}

/**
 * Extracts quoted trigger phrases (e.g. "absolutely", “neural”)
 * and maps their exact timing from wordTimestamps when available, falling back
 * to approximate fractional timing inside the spoken block text.
 */
export function extractQuotedTriggers(
  idea: string,
  spokenText: string,
  wordTimestamps?: WordTiming[],
  durationMs?: number,
): Array<{ phrase: string; frac: number }> {
  const regex = /[“"']([^"”']{2,60})[”"']/g;
  const triggers: Array<{ phrase: string; frac: number }> = [];
  const lowerSpoken = spokenText.toLowerCase();

  let match: RegExpExecArray | null;
  while ((match = regex.exec(idea)) !== null) {
    const phrase = match[1].trim();
    if (!phrase) continue;

    let frac: number | null = null;
    if (wordTimestamps && wordTimestamps.length > 0 && durationMs && durationMs > 0) {
      const target = phrase.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const hit = wordTimestamps.find((w) =>
        w.word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').includes(target),
      );
      if (hit) {
        frac = Math.min(0.95, Math.max(0.02, hit.startMs / durationMs));
      }
    }

    if (frac === null) {
      const idx = lowerSpoken.indexOf(phrase.toLowerCase());
      frac =
        idx >= 0 && lowerSpoken.length > 0
          ? Math.min(0.92, Math.max(0.05, idx / lowerSpoken.length))
          : Math.min(0.88, 0.15 + triggers.length * 0.22);
    }

    triggers.push({ phrase, frac });
  }
  return triggers;
}
