# Reverse Engineering Notes (`hum.studio`)

This project was designed by analyzing publicly served artifacts of `https://hum.studio/en/`, `https://hum.studio/api/openapi.json`, and the public frontend bundle of `https://app.hum.studio/` following the static web/JS inspection methodology of [morluto/rea](https://github.com/morluto/rea).

## Findings from Public Artifacts

1. **Design Tokens (`style.css` & `app.hum.studio` CSS)**:
   - Canvas palette: `--base: #000000`, `--bg: #0A0A0B`, `--s0: #101012`, `--s1: #141417`, `--s2: #1A1A1E`.
   - Saffron primary CTA gradient: `#FFC84A` -> `#F28C2E` (`--accent: #F3B21B`).
   - Timeline track semantic colors: Video `#7FA0E0`, Voice `#5CC79A`, SFX `#FFB547`, Music `#F472B6`.
   - Typography: `Geist` + `Geist Mono`.

2. **7-Step Application Architecture (Hash Routes & OpenAPI)**:
   - Pipeline steps observed: `1 Script` -> `2 Voice & video` -> `3 Cut` -> `4 Storyboard` -> `5 Edit` -> `6 Finishing` -> `7 Export`.
   - Secondary views: `#/styles`, `#/bibliotheque` (Asset Library for `@mention` references).
   - Open storyboard format (`hum.storyboard/1`): sequential blocks with `until_s`, `type` (`animated` | `camera` | `mixed`), `idea`, `assets`, `transition` (`animated` | `cut`), and `transition_idea`.
   - Revision model: frame-level annotations (`at_s` + `text`) that patch individual blocks without re-rendering unaffected blocks.

3. **Open-Source / Free Replacements in `hum-open`**:
| Proprietary / Paid (`hum.studio`) | Open-Source / Free (`hum-open`) |
| --- | --- |
| €19–€99/mo SaaS + required Claude Pro/Max | Free MIT-licensed local app + procedural compiler |
| Server-side Whisper + silence cutting | Browser Web Audio API waveform analysis & segment splitter |
| Paid Claude agent animation generation | Local 60fps HTML5 Canvas SceneGraph compiler + optional Ollama/BYOK LLM |
| Server-side Freesound/music mixing | Built-in Web Audio procedural SFX & backing music synthesizer |
| Cloud render + paid 4K gate | Client-side `MediaRecorder` Canvas+Audio render (720p/1080p/4K) + Premiere `xmeml` XML |
