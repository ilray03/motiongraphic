# DECISIONS.md — Architecture & Technical Decisions

## 1. Core Rendering Architecture: Scene DSL (JSON) + Deterministic Renderer
- **Decision**: Instead of having the LLM generate arbitrary raw JavaScript/HTML code per block, the LLM produces a **strict, JSON-Schema-validated Scene DSL** (`pipeline/sceneDsl.ts`), which is executed by a deterministic Canvas/SVG renderer (`library/motion-runtime.js` + `pipeline/dslRenderer.ts`) inside headless Chromium (`playwright-core`) and muxed via FFmpeg.
- **Why**:
  1. Eliminates syntax errors, broken variable shadowing, and un-critiquable black-box code.
  2. Allows automated schema validation + repair loop (feeding exact Zod/AJV-style field errors back into the LLM).
  3. Guarantees deterministic frame-accurate rendering (`window.__renderAtTime(tMs)`), temporal supersampling motion blur, and exact anchor continuity (`entryAnchor` / `exitAnchor`) across 0.4–0.8s overlaps.
  4. Keeps MotionForge 100% free of Remotion's >3-person commercial license and GSAP's animation-builder restriction.

## 2. Reference Channel Study & Environment Constraints
- **Channels requested**: `https://youtube.com/@v2f`, `https://youtu.be/MqX07QDwR_U`, `https://youtube.com/@overfl-0-w`.
- **Verification**:
  - `@v2f` (`MqX07QDwR_U`: *"I taught an AI how to edit... It surpassed me"*) and `@overfl-0-w` (*"overfl0w — par V2F"*, motion design by Elsa Fabre) were verified via web search.
  - Sandbox environment has no direct outbound network access for `yt-dlp` / headless YouTube playback, and Python is only a Windows Store stub (`yt-dlp` is not installed).
  - **Fallback adopted**: Per project instructions, `STYLE_BIBLE.md` quantifies the baseline style rules and verified channel traits into measurable numeric targets (events/sec, transition durations, camera cadence, LUFS, contrast, safe margins). When a user drops local clips into `/reference`, `referenceComparator.ts` measures real scene cuts and cadence directly via FFmpeg.

## 3. Multilingual Support (French, English, Arabic RTL)
- **Decision**: Support `fr`, `en`, and `ar` across script ingestion, TTS/timestamps, Scene DSL, and kinetic subtitles.
- **Arabic RTL Rules**:
  - Use `Cairo` / `Tajawal` / `Segoe UI` / `Arial` font stack and Canvas `direction = 'rtl'` + Unicode-aware word grouping so Arabic words flow right-to-left without broken shaping or reversed word order.
  - Never send Arabic text into AI raster image generators (`no speech, no subtitles, no text` enforced on every Google Flow / image prompt).

## 4. Audio & TTS Strategy (Free First)
- **Decision**:
  - TTS & Word Timestamps: Support external `faster-whisper` / `Kokoro` when Python is configured, and provide zero-dependency Windows SAPI5 (`System.Speech`) synthesis with exact `SpeakProgress` millisecond word timestamps + French/English/Arabic heuristic/rate fallback so all 20 benchmark scripts run locally out of the box.
  - Sound Design & Ducking: Generate clean royalty-free procedural WAV SFX (`whoosh`, `impact`, `click`, `typing`, `riser`, `ding`, `confetti`, `laser`) and procedural music bed fallback in `pipeline/audioMixer.ts`, sidechain-ducked under voice and normalized to **-14 LUFS** via FFmpeg `loudnorm`.

## 5. Pluggable Media & Google Flow Integration
- **Decision**:
  - Every block exports a clean English Google Flow prompt (`"no speech, no subtitles, no text"`, entry/exit anchor, camera move, lighting, sound design cue).
  - `flow_inbox/` watcher/matcher maps dropped `blk-XX.*` or named clips/images onto matching blocks, re-times them to exact voice duration via FFmpeg, and composites them inside the continuous camera/anchor flow engine.

## 6. Browser UI Integration
- **Decision**: Keep the existing clean 7-step studio UI (`src/`) and upgrade it to edit, preview, and run the Scene DSL, Visual Languages A–D, RTL Arabic, Flow inbox/export, Quality Gates report, and `style-memory.json` learning loop via the Vite `/api/*` bridge.
