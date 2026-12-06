# MEMORY.md — MotionForge Persistent Engineering Memory

## Next Action
- **Iteration 4**: Drop a real reference `.mp4` into `/reference/` to replace the `STYLE_BIBLE.md` baseline comparison with empirical reference measurements, provide a Gemini/Ollama key with active quota to re-run `npm run proof` with live LLM DSL planning & multimodal noun/verb verification (`fallbackUsed: false`), and then widen the verified vertical slice from Visual Language `A` to `B`, `C`, `D`.

## Current Verified Status (Iteration 3 Reset)
- **Single End-to-End Path**: Browser UI preview (`MotionPreviewCanvas.tsx`) and export (`ExportStep.tsx` -> `POST /api/pipeline/export-mp4`) now use the exact same Scene DSL (`pipeline/sceneDsl.ts`) + Playwright (`30 fps` CFR) + FFmpeg (`-14 LUFS` sidechain-ducked) MP4 pipeline as CLI & proof tests. Legacy Canvas/MediaRecorder files were quarantined to `src/engine/_legacy/` and removed from the bundle.
- **No Demo Seed & No Silent Fallbacks**: App starts empty (`createEmptyProject()` in `src/data/presets.ts`). Missing/quota-limited LLM (`Gemini HTTP 429`) and voice fallbacks surface explicit `fallbackUsed: true` warnings in UI banners, CLI output, and `SCORECARD.md`.
- **Proof Suite (`npm run proof`)**:
  - Dependence Test (`SSIM < 0.85`): `cpu-robot=0.8181`, `cpu-finance=0.7302`, `robot-finance=0.7739` -> **PASS**.
  - Edit Isolation Test: Block 1 `SSIM=1.0000` (unchanged via `computeBlockCacheKey`), Block 2 `SSIM=0.8482` -> **PASS**.
  - Fidelity & Anti-Repeat: **PASS** (zero consecutive repeated hero components).
  - Real-File MP4 Gates: `30 fps` constant, `maxStaticSpanS=0s`, `hardCuts=0`, `-14 LUFS`, `1.49–1.60 events/s` -> **PASS**.
  - Artifacts for review saved in `benchmark/review/` (`*.mp4` + `*_contact_sheet.png`).
- **Tests & Build**: `npm test` (11/11 passing), `npm run build` (`tsc -b && vite build` clean).

## Audit Reference
- Full root-cause trace documented in `AUDIT.md`.

## Techniques Learned
1. **Center-stage ROI SSIM vs Full-frame SSIM**: On dark `#060A18` backdrops, 70%+ of pixels are dark background, masking hero differences under global SSIM (`~0.90`). Measuring center-stage ROI SSIM (`crop=960:620:480:140`) AND scaling Style A hero components (`1.32x–1.38x`) exposes real content differences (`0.73–0.82`) while visibly improving composition.
2. **FFmpeg `ssim` prints to `stderr`**: Reading `execFileSync` `stdout` returned empty string; using `spawnSync` and parsing `stderr` captures real FFmpeg SSIM values and fails loudly if FFmpeg does not emit `All:`.
3. **Word-boundary motif regexes**: Unbounded `\b`-less regexes like `cat` matched substrings inside `"notifications"` and `"catching"`; enforcing `\b...\b` boundaries and `previousHeroComponent` anti-repetition keeps block diversity clean.
