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
    model: (process.env.GEMINI_MODEL || 'gemini-3.5-flash').trim(),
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
let quotaExhausted = false;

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
  if (quotaExhausted) {
    throw new Error('Gemini quota exhausted for current session');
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
          const txt = await res.text().catch(() => '');
          lastErr = new Error(`Gemini HTTP ${res.status}: ${txt.slice(0, 200)}`);
          if (res.status === 429 && /exceeded your current quota|limit:\s*0/i.test(txt)) {
            quotaExhausted = true;
            throw lastErr;
          }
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
        const isOffline = /fetch failed|ENOTFOUND|ECONNREFUSED|EAI_AGAIN/i.test(lastErr.message);
        if (isOffline && attempt >= 1) break;
        await new Promise((r) => setTimeout(r, isOffline ? 300 : 1200 * (attempt + 1)));
      }
    }
    throw lastErr || new Error('Gemini request failed');
  });
}

/**
 * Optional pluggable Gemini image generator (provider (a) in Architecture).
 * Enforces "no speech, no subtitles, no text" and strips non-ASCII characters (e.g. Arabic)
 * so AI-generated raster images never contain broken text.
 */
export async function generateImageAsset(
  visualPrompt: string,
  outPngPath: string,
): Promise<string | null> {
  const cfg = getGeminiConfig();
  if (!cfg.apiKey || process.env.ENABLE_GEMINI_IMAGES !== '1') return null;

  const cleanAscii =
    visualPrompt.replace(/[^\x20-\x7E]/g, '').trim() || 'High-tech dark studio motion background';
  const safePrompt = `${cleanAscii}. Cinematic lighting, clean vector/3D composition. Strict rule: no speech, no subtitles, no text, no letters, no watermarks.`;
  const imageModel = (process.env.GEMINI_IMAGE_MODEL || 'gemini-2.0-flash-exp-image-generation').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    imageModel,
  )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

  return rateQueue.enqueue(cfg.rpmLimit, async () => {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: safePrompt }] }],
          generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ inlineData?: { mimeType: string; data: string } }> };
        }>;
      };
      const imgPart = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!imgPart?.inlineData?.data) return null;
      fs.mkdirSync(path.dirname(outPngPath), { recursive: true });
      fs.writeFileSync(outPngPath, Buffer.from(imgPart.inlineData.data, 'base64'));
      return outPngPath;
    } catch {
      return null;
    }
  });
}
