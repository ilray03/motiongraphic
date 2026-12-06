import type {
  AiConfig,
  CompiledScene,
  RevisionNote,
  SceneLayer,
  StoryboardBlock,
  StylePreset,
  WordTiming,
} from '../types/project';

/**
 * Extracts quoted trigger phrases (e.g. "absolutely", “how to edit like me”)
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
      const target = phrase.toLowerCase().replace(/[^a-zà-ÿ0-9]/gi, '');
      const hit = wordTimestamps.find((w) =>
        w.word.toLowerCase().replace(/[^a-zà-ÿ0-9]/gi, '').includes(target),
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

/**
 * Extracts @asset mentions from a storyboard prompt.
 */
export function extractAssetMentions(idea: string): string[] {
  const matches = idea.match(/@[\w-]+/g) || [];
  return [...new Set(matches)];
}

/**
 * Compiles a natural-language storyboard block + optional revisions into a deterministic
 * declarative SceneGraph that renders smoothly at 60fps with zero paid API dependency.
 */
export function compileBlockProcedural(
  block: StoryboardBlock,
  style: StylePreset,
): CompiledScene {
  const text = `${block.idea} ${block.revisions.map((r) => r.text).join(' ')}`.toLowerCase();
  const blockDurMs = Math.max(500, Math.round((block.endS - block.startS) * 1000));
  const quotedTriggers = extractQuotedTriggers(
    block.idea,
    block.spokenText,
    block.wordTimestamps,
    blockDurMs,
  );
  const mentions = [...new Set([...block.assets, ...extractAssetMentions(block.idea)])];

  const layers: SceneLayer[] = [
    {
      id: `${block.id}-bg`,
      kind: 'background',
      label: 'Ambient backdrop',
      startFrac: 0,
      endFrac: 1,
      variant: /meadow|sky|cloud|park/.test(text) ? 'dusk' : 'studio',
    },
    {
      id: `${block.id}-grid`,
      kind: 'grid',
      label: 'Perspective grid',
      startFrac: 0,
      endFrac: 1,
      scale: /bigger|zoom/.test(text) ? 1.25 : 1,
    },
  ];

  let cameraMove: CompiledScene['cameraMove'] = 'pushIn';
  if (/zoom out|pull back|binoculars/.test(text)) cameraMove = 'zoomOut';
  else if (/pan|slide|camera moves/.test(text)) cameraMove = 'panRight';
  else if (/crash|shake|panic|fire|destroy|explode/.test(text)) cameraMove = 'shake';
  else if (/orbit|globe|3d/.test(text)) cameraMove = 'orbit';

  // Detect visual motifs from prompt
  if (/flame|fire|newspaper|panic/.test(text)) {
    layers.push(
      {
        id: `${block.id}-char`,
        kind: 'character',
        label: 'Newspaper character',
        startFrac: 0.05,
        endFrac: 1,
        variant: 'newspaper-fire',
        x: 0.5,
        y: 0.56,
        animation: 'pop',
      },
      {
        id: `${block.id}-particles`,
        kind: 'particles',
        label: 'Fire & embers',
        startFrac: 0.3,
        endFrac: 1,
        variant: 'fire',
        accentColor: '#FF6B2C',
      },
      {
        id: `${block.id}-cursor`,
        kind: 'cursor',
        label: 'Cursor dragging flame',
        startFrac: 0.02,
        endFrac: 0.45,
        x: 0.5,
        y: 0.48,
        variant: 'flame',
      },
    );
  } else if (/unicorn|cat|laser|mountain/.test(text)) {
    layers.push(
      {
        id: `${block.id}-unicorn`,
        kind: 'character',
        label: 'Cat & unicorn scene',
        startFrac: 0,
        endFrac: 1,
        variant: 'unicorn-laser',
        x: 0.46,
        y: 0.58,
      },
      {
        id: `${block.id}-particles`,
        kind: 'particles',
        label: 'Laser & impact sparks',
        startFrac: 0.25,
        endFrac: 1,
        variant: 'laser',
        accentColor: '#FF4FD8',
      },
    );
  } else if (/after effects|cobweb|dusty|spider|timeline|premiere|mac|youtube|prompt/.test(text)) {
    layers.push(
      {
        id: `${block.id}-win`,
        kind: 'uiWindow',
        label: 'App interface frame',
        startFrac: 0.04,
        endFrac: 1,
        text: /after effects/.test(text)
          ? 'After Effects · Legacy Project.aep'
          : /youtube/.test(text)
            ? 'YouTube · After Effects Tutorials (142)'
            : /premiere/.test(text)
              ? 'Premiere Pro · Final Sequence'
              : 'motion · Storyboard Prompt',
        subtext: block.spokenText.slice(0, 88),
        variant: /after effects/.test(text) ? 'dusty-nle' : 'macos',
      },
      {
        id: `${block.id}-tl`,
        kind: 'timeline',
        label: 'Animated keyframes',
        startFrac: 0.14,
        endFrac: 0.96,
      },
      {
        id: `${block.id}-cursor`,
        kind: 'cursor',
        label: 'Interactive pointer',
        startFrac: 0.1,
        endFrac: 0.85,
        x: 0.62,
        y: 0.54,
      },
    );
    if (/cobweb|dusty|spider/.test(text)) {
      layers.push({
        id: `${block.id}-cobweb`,
        kind: 'cobweb',
        label: 'Cobwebs & spider',
        startFrac: 0.12,
        endFrac: 1,
      });
    }
  } else if (/robot|magnifying|skill|cloud|cable/.test(text)) {
    layers.push(
      {
        id: `${block.id}-tl`,
        kind: 'timeline',
        label: 'Motion timeline',
        startFrac: 0,
        endFrac: 0.85,
      },
      {
        id: `${block.id}-robot`,
        kind: 'character',
        label: 'AI inspector robot',
        startFrac: 0.08,
        endFrac: 1,
        variant: 'robot-inspector',
        text: /v2f\.skill/.test(text) ? 'V2F.skill' : 'motion-agent.skill',
        x: 0.5,
        y: 0.52,
      },
      {
        id: `${block.id}-particles`,
        kind: 'particles',
        label: 'Cloud data cables',
        startFrac: 0.45,
        endFrac: 1,
        variant: 'cables',
        accentColor: style.accent,
      },
    );
  } else if (/mustache|cape|chain|sunglasses|thumbs up|brain|kid/.test(text)) {
    layers.push({
      id: `${block.id}-char`,
      kind: 'character',
      label: 'Stylized creator character',
      startFrac: 0.05,
      endFrac: 1,
      variant: 'cool-character',
      text: /mustache/.test(text) ? 'Give him a fake mustache' : undefined,
      x: 0.5,
      y: 0.54,
    });
  } else if (/chart|graph|bar|metric|growth|percent|%|\$|revenue|stats/.test(text)) {
    layers.push({
      id: `${block.id}-chart`,
      kind: 'chart',
      label: 'Animated data chart',
      startFrac: 0.06,
      endFrac: 1,
      text: block.spokenText.slice(0, 42),
    });
  } else if (/globe|world|earth|planet|map|country|france/.test(text)) {
    layers.push({
      id: `${block.id}-globe`,
      kind: 'globe',
      label: '3D wireframe globe',
      startFrac: 0.04,
      endFrac: 1,
    });
  } else {
    layers.push({
      id: `${block.id}-spot`,
      kind: 'spotlight',
      label: 'Accent glow',
      startFrac: 0,
      endFrac: 1,
      accentColor: style.accent,
    });
  }

  // Attach @asset layers so user-uploaded graphics actually appear in the motion scene
  mentions.slice(0, 3).forEach((mention, idx) => {
    layers.push({
      id: `${block.id}-asset-${idx}`,
      kind: 'assetImage',
      label: `Asset ${mention}`,
      assetMention: mention,
      startFrac: 0.1 + idx * 0.14,
      endFrac: 0.96,
      x: 0.24 + idx * 0.26,
      y: 0.32 + (idx % 2) * 0.24,
      scale: /bigger|large|huge/.test(text) ? 1.25 : 1,
      animation: 'pop',
    });
  });

  // Kinetic typography callouts from quoted triggers or spoken sentence headline
  if (quotedTriggers.length > 0) {
    quotedTriggers.forEach((trig, idx) => {
      layers.push({
        id: `${block.id}-qt-${idx}`,
        kind: 'kineticText',
        label: `Callout "${trig.phrase}"`,
        text: trig.phrase,
        startFrac: trig.frac,
        endFrac: Math.min(1, trig.frac + 0.34),
        y: 0.78 - (idx % 2) * 0.54,
        scale: /bigger/.test(text) ? 1.25 : 1,
        animation: /crash|destroy|impact/.test(text) ? 'crash' : 'pop',
      });
    });
  } else {
    const headline =
      block.spokenText.trim().split(/[.!?]/)[0]?.slice(0, 56) ||
      block.idea.trim().slice(0, 56) ||
      `Block ${block.order + 1}`;
    layers.push({
      id: `${block.id}-title`,
      kind: 'kineticText',
      label: 'Kinetic headline',
      text: headline,
      subtext: block.idea.slice(0, 74),
      startFrac: 0.06,
      endFrac: 0.96,
      y: 0.5,
      scale: /bigger/.test(text) ? 1.25 : 1,
      animation: style.motionEnergy === 'intense' ? 'pop' : 'slideUp',
    });
  }

  // Revision markers badge if revisions were applied
  if (block.revisions.length > 0) {
    const latest: RevisionNote = block.revisions[block.revisions.length - 1];
    if (/slower/.test(latest.text.toLowerCase())) {
      layers.forEach((l) => {
        l.animation = 'slideUp';
      });
    }
    layers.push({
      id: `${block.id}-rev-badge`,
      kind: 'badge',
      label: 'Revision applied',
      text: `Rev: ${latest.text.slice(0, 32)}`,
      startFrac: 0.02,
      endFrac: 0.35,
    });
  }

  return {
    palette: {
      bg: style.bg,
      bg2: style.bg2,
      fg: style.fg,
      accent: style.accent,
      secondary: style.secondary,
    },
    cameraMove,
    transitionEffect:
      block.transition === 'cut'
        ? 'cut'
        : /zoom out/.test(text)
          ? 'zoomOut'
          : /flash|crash/.test(text)
            ? 'flash'
            : 'fade',
    layers,
    quotedTriggers,
    generator: 'procedural',
  };
}

/**
 * Generates an automatic storyboard prompt for a spoken block ("Magic Auto-Storyboard").
 * Works locally for free; optionally delegates to user's Ollama / OpenAI / Gemini / Anthropic endpoint.
 */
export function generateLocalMagicIdea(spokenText: string, index: number): string {
  const s = spokenText.trim();
  const lower = s.toLowerCase();
  const words = s.split(/\s+/).filter(Boolean);
  const keyWord = words.find((w) => w.length > 5)?.replace(/[^a-zA-Z0-9'-]/g, '') || words[0] || 'this';

  if (index === 0 || /introduc|welcome|what if|imagine/.test(lower)) {
    return `Dark studio backdrop with subtle perspective grid; on "${keyWord}", kinetic typography pops into focus with a glowing saffron accent bar.`;
  }
  if (/percent|%|\$|number|million|billion|second|hour|year|fast|grow/.test(lower)) {
    return `Clean animated bar chart rising smoothly; on "${keyWord}", the key metric highlights in saffron with a crisp pointer cursor.`;
  }
  if (/world|global|everywhere|language|country|internet|cloud/.test(lower)) {
    return `3D rotating wireframe globe with glowing connection arcs; camera orbits smoothly as "${keyWord}" pulses on screen.`;
  }
  if (/edit|timeline|software|after effects|premiere|code|app|browser|screen/.test(lower)) {
    return `Sleek macOS app window with an animated motion timeline; a cursor clicks into place on "${keyWord}" and keyframes stack cleanly.`;
  }
  if (/ai|agent|robot|auto|magic|claude|model/.test(lower)) {
    return `AI inspector robot scans a glowing timeline with a magnifying glass; cables connect upward to a cloud as "${keyWord}" locks in.`;
  }
  return `Minimalist kinetic typography card with spotlight glow; "${keyWord}" highlights in sync with the voice-over and transitions cleanly.`;
}

/**
 * Optional free/BYO LLM enhancement: calls Ollama (local), OpenAI-compatible, Gemini, or Anthropic
 * if configured by the user. Falls back cleanly to deterministic local generation if provider === 'local'.
 */
export async function generateIdeaWithAi(
  spokenText: string,
  index: number,
  style: StylePreset,
  aiConfig: AiConfig,
): Promise<string> {
  if (aiConfig.provider === 'local') {
    return generateLocalMagicIdea(spokenText, index);
  }

  const systemPrompt = `You are a motion design director. Write ONE concise visual storyboard sentence (max 35 words) describing a motion-graphics scene for this spoken voice-over line. Wrap the key spoken trigger word in double quotes. Style: ${style.name} (${style.description}).`;
  const userPrompt = `Spoken voice-over: "${spokenText}"`;

  try {
    if (aiConfig.provider === 'ollama') {
      const url = `${aiConfig.baseUrl.replace(/\/$/, '')}/api/chat`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: aiConfig.model || 'llama3.2',
          stream: false,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) throw new Error(`Ollama ${res.status}`);
      const data = (await res.json()) as { message?: { content?: string } };
      return data.message?.content?.trim() || generateLocalMagicIdea(spokenText, index);
    }

    if (aiConfig.provider === 'openai') {
      const url = `${(aiConfig.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiConfig.apiKey}`,
        },
        body: JSON.stringify({
          model: aiConfig.model || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 100,
        }),
      });
      if (!res.ok) throw new Error(`OpenAI ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || generateLocalMagicIdea(spokenText, index);
    }

    if (aiConfig.provider === 'gemini') {
      const model = aiConfig.model || 'gemini-3.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(aiConfig.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
        }),
      });
      if (!res.ok) throw new Error(`Gemini ${res.status}`);
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return (
        data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
        generateLocalMagicIdea(spokenText, index)
      );
    }

    if (aiConfig.provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': aiConfig.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: aiConfig.model || 'claude-3-5-sonnet-latest',
          max_tokens: 120,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
      });
      if (!res.ok) throw new Error(`Anthropic ${res.status}`);
      const data = (await res.json()) as { content?: Array<{ text?: string }> };
      return data.content?.[0]?.text?.trim() || generateLocalMagicIdea(spokenText, index);
    }
  } catch {
    return generateLocalMagicIdea(spokenText, index);
  }

  return generateLocalMagicIdea(spokenText, index);
}
