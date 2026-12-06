import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const CACHE_DIR = path.resolve('pipeline/.cache');

export interface GeminiConfig {
  apiKey: string;
  model: string;
  rpmLimit: number;
}

export function getGeminiConfig(): GeminiConfig {
  return {
    apiKey: (process.env.GEMINI_API_KEY || '').trim(),
    model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    rpmLimit: Math.max(1, Number(process.env.GEMINI_RPM_LIMIT || 10)),
  };
}

export function hasGeminiKey(): boolean {
  return getGeminiConfig().apiKey.length > 10;
}

class RateQueue {
  private lastCallMs = 0;
  private queue: Promise<void> = Promise.resolve();

  enqueue<T>(rpmLimit: number, fn: () => Promise<T>): Promise<T> {
    const minIntervalMs = Math.ceil(60_000 / Math.max(1, rpmLimit));
    const run = this.queue.then(async () => {
      const wait = Math.max(0, this.lastCallMs + minIntervalMs - Date.now());
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.lastCallMs = Date.now();
      return fn();
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

const rateQueue = new RateQueue();

function readCache(key: string): string | null {
  try {
    const p = path.join(CACHE_DIR, `${key}.json`);
    if (!fs.existsSync(p)) return null;
    const data = JSON.parse(fs.readFileSync(p, 'utf8')) as { text: string };
    return data.text;
  } catch {
    return null;
  }
}

function writeCache(key: string, text: string): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(path.join(CACHE_DIR, `${key}.json`), JSON.stringify({ text }));
  } catch {
    // Ignore cache write errors
  }
}

export interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

export async function callGemini(
  parts: GeminiPart[],
  opts: { temperature?: number; useCache?: boolean } = {},
): Promise<string> {
  const cfg = getGeminiConfig();
  if (!cfg.apiKey) {
    throw new Error('GEMINI_API_KEY missing in .env');
  }

  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ model: cfg.model, parts }))
    .digest('hex');

  if (opts.useCache !== false) {
    const cached = readCache(hash);
    if (cached) return cached;
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cfg.model,
  )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

  const payload = {
    contents: [{ parts }],
    generationConfig: {
      temperature: opts.temperature ?? 0.3,
    },
  };

  return rateQueue.enqueue(cfg.rpmLimit, async () => {
    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.status === 429 || res.status >= 500) {
          const delay = Math.pow(2, attempt + 1) * 1500;
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        if (!res.ok) {
          const txt = await res.text();
          throw new Error(`Gemini HTTP ${res.status}: ${txt.slice(0, 200)}`);
        }
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const out = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
        if (!out) throw new Error('Empty Gemini response');
        if (opts.useCache !== false) writeCache(hash, out);
        return out;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
    throw lastErr || new Error('Gemini request failed');
  });
}
