# MEMORY.md — MotionForge Persistent Engineering Memory

## Next Action
- **Iteration 2**: Run `npm run benchmark` (without `--local`) using live Gemini multimodal keyframe critique (`pipeline/critic.ts`) on the 20 EN/FR/AR cases, inspect `mf10` & `mf16` (lowest at `90/100`) to add dedicated character/notification critique motifs, and wire real `flow_inbox/` sample clip stitching into `dslRenderer.ts` video compositing.

## Current Verified Status
- **Tests (`npm test`)**: 11/11 passing (`src/engine/__tests__/engine.test.ts` 5 tests + `pipeline/__tests__/pipeline.test.ts` 6 tests).
- **Production Build (`npm run build`)**: `tsc -b && vite build` clean (`0` errors).
- **20-Case Multilingual Benchmark (`npm run benchmark -- --local`)**:
  - Overall average: **93/100** (`mf01–mf20`, Levels 1–5 all `>= 90/100`, lowest: `mf10` & `mf16` at `90/100`).
  - Quality Gates: **20/20 PASS** (`offset=0f`, continuous camera motion, safe margins verified for `1920x1080` and `1080x1920`).
  - Audio Mastering (`mf01`, `mf04`, `mf13`, `mf19`, `mf20`): **-14 LUFS** integrated loudness via FFmpeg `sidechaincompress` ducking + `loudnorm`.

## Architecture Implemented
- **Validated Scene DSL (`pipeline/sceneDsl.ts` + `pipeline/dslRenderer.ts`)**: LLM outputs strict JSON (`motionforge.dsl/1`) validated & auto-repaired against `SCENE_DSL_JSON_SCHEMA`; rendered deterministically via `library/motion-runtime.js` with 2.5D parallax (`zDepth`), temporal supersampling motion blur, and `0.4–0.8 s` anchored transitions.
- **Visual Languages A–D & RTL Arabic**: Full support for Neon HUD (`A`), Cinematic Gold (`B`), Perspective Fake UI (`C`), Pop Device Inserts (`D`), plus `dir="rtl"` Arabic kinetic subtitles (`Cairo`/`Tajawal` stack).
- **Audio & Flow (`pipeline/audioMixer.ts`, `pipeline/flowInbox.ts`)**: Procedural free SFX + music bed fallback, FFmpeg sidechain ducking + `-14 LUFS`, `flow_inbox/` clip re-timing, and ASCII English Google Flow prompt export (`"no speech, no subtitles, no text"`).
- **Studio UI Bridge (`vite.config.ts`, `pipeline/bridgeServer.ts`, `src/`)**: Browser UI calls `/api/pipeline/*` and `/api/style-memory` for live block generation, frame revisions (`style-memory.json` learning), Magic Mode SFX, and Flow prompt export.

## Reference Study & Constraints
- Verified `@v2f` (`MqX07QDwR_U`) and `@overfl-0-w` (*overfl0w — par V2F*, motion design by Elsa Fabre) via web search.
- Sandbox has no outbound network for `yt-dlp` / headless YouTube capture, and `python.exe` is the Windows Store stub (`yt-dlp` not installed). Per project instructions, `STYLE_BIBLE.md` quantifies the baseline measurements until local clips are placed in `/reference`.

## Techniques Learned
1. **Visual inspection catches layout collisions invisible to structural metrics**: Inspecting rendered PNGs (`mf04`, `mf08`, `mf10`, `mf16`) revealed that adding a fallback `hud-glass-panel` when `layers.length < 3` stacked a glass box directly over `chip-macro`, `newspaper-panic`, and `fake-ui-notifications`. Restricting fallback HUD insertion to `layers.length < 2` eliminated all center collisions.
2. **Kinetic word pop spacing**: Scaling the active spoken word by `1.1x` around its center without reserving `rawW * 1.12` in layout spacing caused highlighted words to touch neighbors; reserving `1.12x` width + `26px` gap fixed Latin & Arabic RTL subtitle readability.
3. **Word-boundary truncation + RTL detection**: Truncating card subtitles at word boundaries (`replace(/\s+\S*$/, '')`) and setting `ctx.direction = 'rtl'` on Arabic strings prevents mid-word clipping.
