# AUDIT.md — Forensic Audit of MotionForge (Iteration 3 Reset)

> **User Problem Statement**: "The studio does not generate videos. A default/demo video is shown or exported and it does not change when the script changes. Measured on an export: same bar chart reused for unrelated sentences, 0.20 visual events/s, flat background. The benchmark scores (93/100) do not reflect reality."

---

## 1. End-to-End Trace: "User Edits Script" -> "Pixels in Exported File"

### Path A — Browser Studio UI (What the user actually sees and exports)
1. **App Initialization (`src/App.tsx:36-38`)**:
   - Calls `readStorage('motion_studio_project_v1', createDemoProject())`.
   - `createDemoProject()` (`src/data/presets.ts:146-320`) pre-populates `title: 'Launch video (Open Demo)'`, `activeStep: 'storyboard'`, `media: { name: 'demo-voiceover.wav', kind: 'demo', durationS: 33.9 }`, `MAGIC_WAVEFORM`, 8 hardcoded demo `segments`, and 7 pre-compiled `blocks` (`After Effects`, `unicorn`, `newspaper`, `fake mustache`, `robot`, `bar chart + globe`, `Premiere XML`).
2. **User Edits Script (`src/components/steps/ScriptStep.tsx:86-91, 73-82`)**:
   - Updates `project.script` in React state and `localStorage`.
   - Clicking `Next: Voice & video` calls `syncScriptToSegments()` (`src/components/StudioShell.tsx:81-89`), which calls `buildSegmentsFromScriptAndWaveform(project.script, project.media.durationS, project.media.waveform, true)` (`src/engine/audioEngine.ts:57-114`).
   - **Bug**: `project.media.durationS` and `waveform` are still the demo's `33.9s` / `MAGIC_WAVEFORM` if no audio was uploaded, and `project.blocks` are **NOT cleared or rebuilt** yet!
3. **User Builds Storyboard (`src/components/steps/CutStep.tsx:239` -> `StudioShell.tsx:91-129`)**:
   - Calls `buildStoryboardFromCut(project.segments)`:
   - **CRITICAL BUG (`src/components/StudioShell.tsx:102-103`)**:
     ```ts
     const existing = project.blocks[idx];
     const idea = existing?.idea || generateLocalMagicIdea(seg.text, idx);
     ```
     **It copies `existing?.idea` from the old demo block at index `idx`!** So if the user rewrites the script, block 0..6 keep the old demo `idea`s (`After Effects`, `unicorn`, `newspaper`, `bar chart`, etc.)!
   - Even when `existing?.idea` is empty, `generateLocalMagicIdea()` (`src/engine/motionCompiler.ts:371-393`) uses 5 crude regexes (`percent|number|second|hour|year|fast|grow` -> `"Clean animated bar chart rising smoothly..."`), causing unrelated sentences to all get the bar chart!
4. **Storyboard & Edit Preview (`StoryboardStep.tsx`, `EditStep.tsx`, `MotionPreviewCanvas.tsx`)**:
   - `MotionPreviewCanvas.tsx` uses **Renderer #1 (Browser Canvas Procedural Renderer)**:
     - If `activeBlock.generatedDrawBody` exists (only populated if user clicked `Magic Auto-Storyboard` or `Recompile all` while the Vite `/api/pipeline/*` middleware was running), it runs `generatedDrawBody` via `window.MotionLib`.
     - Otherwise it calls `compileBlockProcedural(activeBlock, stylePreset)` (`src/engine/motionCompiler.ts:48-365`) -> `renderMotionFrame(...)` (`src/engine/motionRenderer.ts`).
5. **Browser Export (`src/components/steps/ExportStep.tsx:36` -> `src/engine/exportEngine.ts:139-282`)**:
   - Calls `renderProjectToVideoBlob(...)` (`src/engine/exportEngine.ts`).
   - **CRITICAL BUG (`src/engine/exportEngine.ts:158-161, 255`)**:
     - `exportEngine.ts` **NEVER calls `/api/pipeline/*`**, **NEVER uses `generatedDrawBody`**, **NEVER uses `pipeline/dslRenderer.ts`**, and **NEVER runs Playwright + FFmpeg**!
     - It unconditionally executes `compileBlockProcedural(b, style)` -> `renderMotionFrame(...)` -> `canvas.captureStream(30)` -> browser `MediaRecorder` `.webm` (variable framerate, no real voice TTS if none uploaded, no `-14 LUFS`, no sidechain ducking).

### Path B — Benchmark & CLI (`pipeline/runBenchmark.ts` & `pipeline/cli.ts`)
1. Reads `benchmark/cases.json` (or `--script` CLI arg).
2. Calls `synthesizeSpeechWithTimestamps` (`pipeline/transcriber.ts`) -> Windows SAPI5 or FFmpeg sine-wave fallback.
3. Calls `generateValidatedSceneDsl` (`pipeline/sceneDsl.ts:654-696`), which uses **Renderer #2 (Playwright + FFmpeg DSL Renderer)**:
   - `dslRenderer.ts` -> `library/motion-runtime.js` -> `renderer.ts` (headless Chromium screenshots) -> `audioMixer.ts` -> FFmpeg MP4.
4. **Critical divergence**: **The UI exports via Renderer #1 (`exportEngine.ts` / `motionCompiler.ts` / `motionRenderer.ts`), while the benchmark evaluates Renderer #2 (`dslRenderer.ts` / `motion-runtime.js`)!**

---

## 2. Every Place Where Default/Demo/Seed Content, Templates, or Silent Fallbacks Replace Real Generation

| # | Location | What Happens | Impact |
| --- | --- | --- | --- |
| 1 | `src/data/presets.ts:146-320` (`createDemoProject`) & `src/App.tsx:37` | App initializes with 7 hardcoded demo blocks, `demo-voiceover.wav`, `MAGIC_WAVEFORM`, and `@brand_logo`. | User sees and exports demo content instead of starting empty. |
| 2 | `src/components/StudioShell.tsx:102-103` (`buildStoryboardFromCut`) | `const existing = project.blocks[idx]; const idea = existing?.idea \|\| ...` reuses old block `idea`s by index when building storyboard from new script/segments. | Editing the script keeps the demo video's old scenes! |
| 3 | `src/engine/exportEngine.ts:139-282` (`renderProjectToVideoBlob`) | Always runs legacy `compileBlockProcedural` + `renderMotionFrame` + `MediaRecorder` `.webm`; ignores `pipeline/` DSL, Playwright, and FFmpeg MP4 completely. | UI export produces flat procedural canvas scenes (`~0.20 events/s`), never the DSL/Playwright/FFmpeg pipeline. |
| 4 | `src/engine/motionCompiler.ts:48-393` (`compileBlockProcedural` & `generateLocalMagicIdea`) | Regex keyword matching (`percent\|number\|second\|hour\|year\|fast\|grow` -> bar chart; fallback -> `spotlight` + `kineticText`). `generateIdeaWithAi` silently catches errors and returns `generateLocalMagicIdea`. | Unrelated sentences get the same bar chart or a nearly empty flat background. |
| 5 | `pipeline/sceneDsl.ts:654-696` (`generateValidatedSceneDsl`) | `catch { /* Fall back to deterministic DSL */ }` silently swallows Gemini failures (`429`, missing key, invalid JSON) and returns `buildDeterministicSceneDsl` without warning the UI/user. | Missing/exhausted LLM silently generates regex-template DSL scenes presented as generated output. |
| 6 | `pipeline/critic.ts:98-137` (`critiqueRenderedBlock`) | `catch { /* Fall back to deterministic visual critic */ }` silently swallows Gemini `429` quota errors and returns `local-visual-critic` (`90–93/100`), which only checks PNG byte size > 35KB, diff across 3 keyframes, and regex string overlap. | Benchmark reports `93/100` even when Gemini never saw a single frame and regardless of actual visual fidelity! |
| 7 | `pipeline/sceneGenerator.ts:271-340` (`generateSceneForBlock`) | Legacy code-gen path silently catches Gemini failures and returns `buildLocalSceneBody` regex templates. | Masks LLM errors with canned templates. |
| 8 | `pipeline/bridgeServer.ts:107-127, 152-240` (`generateMagicIdea`, `runGenerateBlock`) | Silently swallows Gemini errors (`catch { // Fallback }`) and falls back to `buildSmartMagicIdea` / `forceLocal` without surfacing a visible error/warning banner to the UI. | User thinks AI planned/generated the video when it only ran local heuristics. |
| 9 | `pipeline/transcriber.ts:52-155` & `pipeline/runBenchmark.ts:89-99` | Benchmark caches `.timestamps.json` keyed only by `item.id` + `cached.text === item.spoken` (missing style/language/duration); `synthesizeSpeechWithTimestamps` silently falls back to a 210Hz sine wave when SAPI fails. | Cached timestamps or sine-wave audio can masquerade as voice synthesis without clear warning. |
| 10 | `pipeline/gemini.ts:84-92` (`callGemini`) | Disk cache (`pipeline/.cache`) hashes `{ model, parts }` for raw Gemini calls, but `pipeline/bridgeServer.ts` and `runBenchmark.ts` have no unified block cache key combining `(spokenText, idea, style, language, format, durationMs)` — and `StudioShell.tsx` / `localStorage` caches stale `project` objects across script changes. | Stale cached blocks/scenes can survive across edits. |
| 11 | `reference/` directory | Empty (`reference/README.md` only). `SCORECARD.md` prints `"Aucune vidéo déposée dans /reference"`. | No real `/reference` video baseline was measured to calibrate rhythm, cuts, or motion density. |

---

## 3. Ranked Root Causes

1. **Rank 1 — Split-brain architecture (UI vs Pipeline)**: The browser UI (`exportEngine.ts`, `motionCompiler.ts`, `motionRenderer.ts`, `MotionPreviewCanvas.tsx`) runs a completely separate, simplified Canvas/MediaRecorder engine instead of calling the `pipeline/` Scene DSL + Playwright + FFmpeg MP4 path.
2. **Rank 2 — State & Demo Contamination (`createDemoProject` + `existing?.idea` reuse)**: Starting every session with a pre-baked 7-block demo project and preserving `project.blocks[idx].idea` across script rebuilds causes user edits to display and export the old demo scenes.
3. **Rank 3 — Silent Fallbacks Masking Broken AI (`try/catch` everywhere)**: Gemini quota/network errors (`429`, offline) and missing API keys are silently swallowed in `sceneDsl.ts`, `critic.ts`, `motionCompiler.ts`, and `bridgeServer.ts`, replacing AI planning & multimodal critique with regex templates and self-grading heuristics (`93/100` fake scores).
4. **Rank 4 — Over-broad Keyword Templates (`generateLocalMagicIdea` / `compileBlockProcedural`)**: Naive regexes map common words (`second`, `year`, `fast`, `number`) to the exact same `animated-bar-chart` and leave unmatched blocks with a flat `spotlight` backdrop (`~0.20 events/s`).
5. **Rank 5 — No Proof Tests or Real-File Verification**: Tests never checked whether 3 distinct scripts produce distinct video frames, whether editing 1 sentence changes *only* that block's frames, whether nouns/verbs actually appear in rendered frames, or whether a real `/reference` MP4 matches exported metrics.
