import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Code2, Github, Pause, Play, Sparkles } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { MotionPreviewCanvas } from './MotionPreviewCanvas';
import {
  createDemoProject,
  DEFAULT_LIBRARY_ASSETS,
  LANDING_EXAMPLES,
  MAGIC_WAVEFORM,
  STYLE_PRESETS,
} from '../data/presets';
import { compileBlockProcedural } from '../engine/motionCompiler';
import type { StoryboardBlock } from '../types/project';

interface LandingPageProps {
  onLaunchStudio: (initialStep?: 'script' | 'media' | 'cut' | 'storyboard' | 'edit') => void;
  onOpenApiDocs: () => void;
}

const HERO_PHRASE =
  'A cursor drops a flame on a newspaper character: he catches fire and panics.';

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchStudio,
  onOpenApiDocs,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [heroTyped, setHeroTyped] = useState('');
  const [heroRevealed, setHeroRevealed] = useState(false);
  const [heroTime, setHeroTime] = useState(0);

  const demoProject = useMemo(() => createDemoProject(), []);
  const stylePreset = STYLE_PRESETS[0];

  const [demoTime, setDemoTime] = useState(0);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [magicTime, setMagicTime] = useState(0);

  // Build hero block & example blocks
  const heroBlocks: StoryboardBlock[] = useMemo(() => {
    const b: StoryboardBlock = {
      id: 'hero-b',
      order: 0,
      mode: 'animated',
      segmentIds: [],
      startS: 0,
      endS: 6,
      spokenText: 'Drop any asset directly onto a character and animate it in one sentence.',
      idea: HERO_PHRASE,
      transition: 'animated',
      assets: ['@hum_logo'],
      revisions: [],
      status: 'ready',
    };
    b.compiledScene = compileBlockProcedural(b, stylePreset);
    return [b];
  }, [stylePreset]);

  const magicBlocks: StoryboardBlock[] = useMemo(() => {
    const b: StoryboardBlock = {
      id: 'magic-b',
      order: 0,
      mode: 'animated',
      segmentIds: [],
      startS: 0,
      endS: 5,
      spokenText: 'Drop your voice-over and hum builds the storyboard, animation, and sound.',
      idea: 'Animated rising bar chart with glowing saffron highlights and clean cursor.',
      transition: 'animated',
      assets: [],
      revisions: [],
      status: 'ready',
    };
    b.compiledScene = compileBlockProcedural(b, stylePreset);
    return [b];
  }, [stylePreset]);

  const exampleBlocksList = useMemo(
    () =>
      LANDING_EXAMPLES.map((ex, i) => {
        const b: StoryboardBlock = {
          id: ex.id,
          order: i,
          mode: 'animated',
          segmentIds: [],
          startS: 0,
          endS: 4.5,
          spokenText: ex.spokenText,
          idea: ex.idea,
          transition: 'animated',
          assets: [],
          revisions: [],
          status: 'ready',
        };
        b.compiledScene = compileBlockProcedural(b, stylePreset);
        return { ...ex, blocks: [b] };
      }),
    [stylePreset],
  );

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > window.innerHeight * 0.65);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Typewriter effect in hero matching hum.studio
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setHeroTyped(HERO_PHRASE);
      setHeroRevealed(true);
      return;
    }
    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 1;
      setHeroTyped(HERO_PHRASE.slice(0, idx));
      if (idx >= HERO_PHRASE.length) {
        window.clearInterval(timer);
        window.setTimeout(() => setHeroRevealed(true), 280);
      }
    }, 24);
    return () => window.clearInterval(timer);
  }, []);

  // Active block in 8-block Launch Video demo
  const activeDemoIdx = Math.max(
    0,
    demoProject.blocks.findIndex((b) => demoTime >= b.startS && demoTime <= b.endS),
  );
  const activeDemoBlock = demoProject.blocks[activeDemoIdx] || demoProject.blocks[0];
  const blockDur = Math.max(0.1, activeDemoBlock.endS - activeDemoBlock.startS);
  const blockFrac = Math.min(1, Math.max(0, (demoTime - activeDemoBlock.startS) / blockDur));
  const typedLen = Math.round(activeDemoBlock.idea.length * Math.min(1, blockFrac / 0.85));
  const typedText = activeDemoBlock.idea.slice(0, typedLen);

  const formatTime = (t: number) =>
    `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

  const renderIdeaWithAt = (txt: string) =>
    txt.split(/(@[\w-]+)/g).map((part, i) =>
      part.startsWith('@') ? (
        <span key={i} className="at-pill">
          {part}
        </span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      ),
    );

  const visibleMagicWave = MAGIC_WAVEFORM.filter((_, i) => i % 3 !== 2);
  const activeWaveCount = Math.round((magicTime / 5) * visibleMagicWave.length);

  return (
    <div>
      <header className={`top-landing ${scrolled ? 'scrolled' : ''}`}>
        <div className="wrap">
          <a className="logo" href="#top" aria-label="hum-open home">
            <BrandMark size={26} />
            hum-open
          </a>
          <nav aria-label="Sections">
            <a href="#film">Demo</a>
            <a href="#how">How it works</a>
            <a href="#who">Who it&apos;s for</a>
            <a href="#free">Open Source</a>
            <a href="#faq">FAQ</a>
            <button type="button" onClick={onOpenApiDocs}>
              API
            </button>
          </nav>
          <span className="oss-pill">
            <i /> MIT · 100% Free
          </span>
          <a
            className="btn ghost"
            href="https://github.com/ilray03/motiongraphic"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Github size={15} /> GitHub
          </a>
          <button type="button" className="btn p" onClick={() => onLaunchStudio('storyboard')}>
            Open Studio
          </button>
        </div>
      </header>

      <main id="top">
        {/* 1. Fullscreen Hero */}
        <section className={`hero ${heroRevealed ? 'vu' : ''}`}>
          <div className="hero-canvas-wrap">
            <MotionPreviewCanvas
              blocks={heroBlocks}
              stylePreset={STYLE_PRESETS[4]}
              assets={DEFAULT_LIBRARY_ASSETS}
              format="16:9"
              currentTimeS={heroTime}
              playing={heroRevealed}
              onTimeUpdate={setHeroTime}
            />
          </div>
          <div className="hero-voile" />
          <div className="hero-bar">
            <p className="exh-phrase">
              {heroTyped}
              {!heroRevealed && <span className="exh-caret" />}
            </p>
            <button
              type="button"
              className="btn p big"
              onClick={() => onLaunchStudio('storyboard')}
            >
              Launch free studio <ArrowRight size={16} />
            </button>
          </div>
        </section>

        <div className="wrap hero-slogan">
          <h1>
            Video editing, as easy as <em>humming</em>.
          </h1>
          <p className="hero-sub">
            Open-source, local-first AI motion design &amp; video editor. Describe each block in one
            sentence, drop a voice-over, and export up to 4K or Premiere Pro XML for free.
          </p>
        </div>

        {/* 2. Synced Demo Section */}
        <section id="film" className="landing-section">
          <div className="wrap">
            <div className="landing-head">
              <p className="eyebrow">The whole video</p>
              <h2>A complete motion design video, rendered live in your browser.</h2>
            </div>

            <figure className="demo">
              <div className="demo-video">
                <MotionPreviewCanvas
                  blocks={demoProject.blocks}
                  stylePreset={stylePreset}
                  assets={DEFAULT_LIBRARY_ASSETS}
                  format="16:9"
                  currentTimeS={demoTime}
                  playing={demoPlaying}
                  onTimeUpdate={setDemoTime}
                  subtitlesEnabled
                />
                <div className="demo-ctl">
                  <button
                    type="button"
                    className="demo-btn"
                    onClick={() => setDemoPlaying((p) => !p)}
                  >
                    {demoPlaying ? <Pause size={15} /> : <Play size={15} />}
                    {demoPlaying ? 'Pause' : 'Play'}
                  </button>
                </div>
              </div>

              <div className="demo-card">
                <div className="demo-head">
                  <span className="mono">
                    Block <b>{activeDemoIdx + 1}</b>/{demoProject.blocks.length}
                  </span>
                  <span className="mono">
                    {formatTime(activeDemoBlock.startS)} · {blockDur.toFixed(1)} s
                  </span>
                  <span className="demo-bar">
                    <i style={{ width: `${(blockFrac * 100).toFixed(1)}%` }} />
                  </span>
                </div>
                <p className="demo-lbl">The description given to hum-open</p>
                <div className="demo-input">
                  <p>
                    {renderIdeaWithAt(typedText)}
                    <span className="exh-caret" />
                  </p>
                </div>
              </div>

              <p className="demo-legende">
                <b>This demo is rendered in real time</b> by the open-source procedural canvas
                engine, block by block, from these exact prompts.
              </p>
            </figure>
          </div>
        </section>

        {/* 3. Magic Mode */}
        <section id="magique" className="landing-section">
          <div className="wrap">
            <div className="landing-head">
              <p className="eyebrow">Magic mode</p>
              <h2>Even simpler: drop your voice, that&apos;s it.</h2>
              <p>
                hum-open handles the silence cutting, auto-storyboard generation, procedural or LLM
                motion graphics, SFX, and export—with zero subscription.
              </p>
            </div>
            <figure className="mg">
              <div>
                <p className="eyebrow">What you give</p>
                <div className="mg-onde" aria-hidden="true">
                  {visibleMagicWave.map((h, i) => (
                    <i
                      key={i}
                      className={i < activeWaveCount ? 'lu' : undefined}
                      style={{ height: `${Math.max(8, h)}%` }}
                    />
                  ))}
                </div>
                <p className="mg-v">Your voice-over or camera clip</p>
                <p className="mg-l">Auto-cut + Magic storyboard with local rules or Ollama/BYO LLM.</p>
              </div>
              <div>
                <p className="eyebrow" style={{ marginBottom: 12 }}>
                  What hum-open renders back
                </p>
                <div className="clip">
                  <MotionPreviewCanvas
                    blocks={magicBlocks}
                    stylePreset={stylePreset}
                    assets={DEFAULT_LIBRARY_ASSETS}
                    format="16:9"
                    currentTimeS={magicTime}
                    playing
                    onTimeUpdate={setMagicTime}
                    subtitlesEnabled
                  />
                </div>
              </div>
            </figure>
          </div>
        </section>

        {/* 4. 2x2 Examples Grid */}
        <section id="exemples" className="landing-section">
          <div className="wrap">
            <div className="landing-head">
              <p className="eyebrow">Examples</p>
              <h2>One sentence. This motion design.</h2>
              <p>
                Every prompt compiles into keyframed layers, kinetic typography, particles, and
                camera motion directly on HTML5 Canvas.
              </p>
            </div>
            <div className="ex-grid">
              {exampleBlocksList.map((ex, i) => (
                <figure key={ex.id} className="ex">
                  <div className="clip">
                    <MotionPreviewCanvas
                      blocks={ex.blocks}
                      stylePreset={STYLE_PRESETS[i % STYLE_PRESETS.length]}
                      assets={DEFAULT_LIBRARY_ASSETS}
                      format="16:9"
                      currentTimeS={(heroTime + i * 1.1) % 4.5}
                      playing
                    />
                  </div>
                  <figcaption>{ex.caption}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* 5. How it works */}
        <section id="how" className="landing-section">
          <div className="wrap">
            <div className="landing-head">
              <p className="eyebrow">How it works</p>
              <h2>From your face cam to motion design, in four steps.</h2>
            </div>
            <ol className="steps">
              <li>
                <span className="n">01</span>
                <h3>Write your script</h3>
                <p>Write or paste your script, then launch the full-screen teleprompter.</p>
              </li>
              <li>
                <span className="n">02</span>
                <h3>Film or upload voice</h3>
                <p>Record webcam/mic right in the browser or drop any local video or WAV/MP3.</p>
              </li>
              <li>
                <span className="n">03</span>
                <h3>Auto-cut takes</h3>
                <p>Detect silent pauses via Web Audio waveforms and trim/split on a real timeline.</p>
              </li>
              <li>
                <span className="n">04</span>
                <h3>Describe &amp; export</h3>
                <p>Prompt each block, drop frame revisions, mix SFX, and export 4K or Premiere XML.</p>
              </li>
            </ol>
          </div>
        </section>

        {/* 6. Who it's for */}
        <section id="who" className="landing-section">
          <div className="wrap">
            <div className="landing-head">
              <p className="eyebrow">Who it&apos;s for</p>
              <h2>Built for creators who want full control without lock-in.</h2>
            </div>
            <div className="who">
              <div>
                <h3>Creators &amp; indie makers</h3>
                <p>Ship Shorts, Reels, and launch videos fast with zero monthly SaaS tax.</p>
              </div>
              <div>
                <h3>Technical explainers</h3>
                <p>Charts, 3D globes, UI mockups, and word-synced captions out of the box.</p>
              </div>
              <div>
                <h3>Editors &amp; agencies</h3>
                <p>Export standard Premiere Pro XML sequences with separate video, voice, SFX, and music tracks.</p>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Open Source & Free Tier */}
        <section id="free" className="landing-section">
          <div className="wrap">
            <div className="landing-head center">
              <p className="eyebrow">100% Free &amp; Open Source</p>
              <h2>Zero paywalls. Zero mandatory subscriptions.</h2>
              <p>
                Unlike commercial SaaS tools that charge €19–€99/month plus a paid Claude account,
                hum-open runs locally for free under the MIT license.
              </p>
            </div>
            <div className="plans-oss">
              <div className="plan-card hot">
                <span className="plan-tag">Built-in · Default</span>
                <h3>Local Procedural Engine</h3>
                <p className="price">$0</p>
                <ul>
                  <li>Unlimited minutes &amp; revisions</li>
                  <li>1080p &amp; 4K browser Canvas export</li>
                  <li>Web Audio SFX &amp; music synthesizer</li>
                  <li>Premiere Pro XML &amp; JSON export</li>
                </ul>
                <button
                  type="button"
                  className="btn p"
                  onClick={() => onLaunchStudio('storyboard')}
                >
                  <Sparkles size={15} /> Launch Studio
                </button>
              </div>

              <div className="plan-card">
                <span className="plan-tag">Local AI · Private</span>
                <h3>Ollama Integration</h3>
                <p className="price">$0</p>
                <ul>
                  <li>Connect local Ollama (Llama 3.2, Qwen, etc.)</li>
                  <li>100% offline storyboard generation</li>
                  <li>No API keys or cloud upload required</li>
                  <li>Graceful fallback to procedural engine</li>
                </ul>
                <button type="button" className="btn" onClick={() => onLaunchStudio('storyboard')}>
                  Configure in Studio
                </button>
              </div>

              <div className="plan-card">
                <span className="plan-tag">Optional · Bring Your Own Key</span>
                <h3>OpenAI / Gemini / Claude</h3>
                <p className="price">BYOK</p>
                <ul>
                  <li>Direct browser calls with your own key</li>
                  <li>Keys stay in your localStorage only</li>
                  <li>Compatible with OpenRouter &amp; custom URLs</li>
                  <li>Open hum.storyboard/1 JSON spec</li>
                </ul>
                <button type="button" className="btn" onClick={onOpenApiDocs}>
                  <Code2 size={15} /> View JSON Spec
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 8. FAQ */}
        <section id="faq" className="landing-section">
          <div className="wrap">
            <div className="landing-head center">
              <p className="eyebrow">FAQ</p>
              <h2>Everything runs in your browser.</h2>
            </div>
            <div className="faq">
              <details>
                <summary>Do I need a paid Claude or SaaS subscription?</summary>
                <div className="a">
                  <p>
                    No. hum-open includes a built-in procedural motion graphics compiler and renderer
                    that works offline for free. You can optionally hook up local Ollama or any
                    OpenAI/Gemini/Anthropic key if you want LLM-written storyboards.
                  </p>
                </div>
              </details>
              <details>
                <summary>Where are my video, audio, and script files stored?</summary>
                <div className="a">
                  <p>
                    Everything stays on your device in memory and browser storage. Nothing is uploaded
                    to any external server unless you explicitly enable an external LLM endpoint.
                  </p>
                </div>
              </details>
              <details>
                <summary>Can I finish my edit in Premiere Pro or DaVinci Resolve?</summary>
                <div className="a">
                  <p>
                    Yes. Step 7 (Export) lets you download a real rendered video (.webm) directly
                    from your browser, a standard Premiere/Resolve `.xml` timeline (`xmeml`), or a
                    `hum.storyboard/1` JSON file.
                  </p>
                </div>
              </details>
            </div>
          </div>
        </section>

        <div className="wrap">
          <div className="wait">
            <h2>Start editing your next video for free.</h2>
            <p>Jump straight into the 7-step studio with the interactive demo project or your own footage.</p>
            <p style={{ marginTop: 24 }}>
              <button
                type="button"
                className="btn p big"
                onClick={() => onLaunchStudio('storyboard')}
              >
                Open hum-open Studio <ArrowRight size={16} />
              </button>
            </p>
          </div>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="wrap">
          <span className="logo">
            <BrandMark size={20} /> hum-open
          </span>
          <span>MIT Open Source · Inspired by hum.studio</span>
          <nav aria-label="Footer">
            <button type="button" onClick={() => onLaunchStudio('script')}>
              Studio
            </button>
            <button type="button" onClick={onOpenApiDocs}>
              Storyboard Spec
            </button>
            <a
              href="https://github.com/ilray03/motiongraphic"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub Repo
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
};
