# LICENSES.md — MotionForge Dependency & Candidate Audit

All default runtime and build dependencies in MotionForge are free and open-source with commercial use permitted. Any candidate with commercial, copyleft, or terms-of-service restrictions is explicitly flagged below and excluded from the default core.

## 1. Active Runtime & Build Dependencies

| Package / Tool | Version / Role | License | Commercial Use | Notes |
| --- | --- | --- | --- | --- |
| `react`, `react-dom` | UI framework (`^19.0.0`) | MIT | Allowed | Core studio UI |
| `lucide-react` | Vector UI icons (`^0.475.0`) | ISC | Allowed | Permissive MIT-equivalent |
| `dotenv` | Env config loader (`^18.0.10`) | BSD-2-Clause | Allowed | Permissive |
| `playwright-core` | Headless Chromium driver (`^1.65.2`) | Apache-2.0 | Allowed | Drives local Chrome for deterministic frame capture |
| `tsx` | TypeScript runner (`^4.23.15`) | MIT | Allowed | CLI & pipeline execution |
| `vite`, `@vitejs/plugin-react` | Dev server & bundler | MIT | Allowed | Local dev & static build |
| `typescript` | Type checker (`^5.7.3`) | Apache-2.0 | Allowed | Build-time only |
| `vitest` | Test runner (`^3.0.5`) | MIT | Allowed | Automated verification |
| `FFmpeg` / `ffprobe` | External CLI video/audio mux & filters | LGPL-2.1+ / GPL-2.0+ (build-dependent) | Allowed (CLI boundary) | **Flag**: Some Windows prebuilt FFmpeg binaries include GPL codecs (`libx264`). Invoked strictly as an external CLI process. |
| Google Chrome (local) | Headless renderer host | Google Chrome Terms (Freeware) | Allowed for local rendering | Can be swapped for open-source Chromium binary at any time |
| Windows SAPI5 (`System.Speech`) | Local fallback TTS + word timestamps | Windows OS Component | Allowed locally | Used when `kokoro` / `piper` / Python ASR are absent |
| Procedural Web Audio / FFmpeg Synth SFX | Sound effects (`whoosh`, `impact`, `click`, `riser`, `ding`, `laser`, `glitch`) | MIT (original code in repo) | Allowed | Zero third-party copyrighted audio |

## 2. Evaluated Open-Source Candidates (Verify Before Adding)

| Candidate | Repo | License | Commercial Use | Decision & Flags |
| --- | --- | --- | --- | --- |
| **Revideo** | `redotvideo/revideo` | MIT | Allowed | Good TS programmatic architecture; MotionForge uses a lighter JSON DSL + Playwright frame runner to avoid Webpack/bundle overhead per critique loop. |
| **Motion Canvas** | `motion-canvas/motion-canvas` | MIT | Allowed | Clean procedural animation patterns; useful reference for easing/signal timelines. |
| **Remotion** | `remotion-dev/remotion` | Remotion License (Source-Available) | **Restricted** | **FLAG**: Free only for individuals, non-profits, and companies with <= 3 employees; paid Company License required at larger scale. Excluded. |
| **GSAP** | `greensock/GSAP` | GreenSock Standard "No Charge" | **Restricted** | **FLAG**: Prohibits use in competing visual animation/editing tools without a paid Club license. Excluded; replaced with original MIT spring/easing math. |
| **Three.js** | `mrdoob/three.js` | MIT | Allowed | Safe to add if true WebGL 3D scenes are needed beyond 2.5D Canvas. |
| **tsParticles** | `tsparticles/tsparticles` | MIT | Allowed | Safe candidate; currently using deterministic Canvas PRNG particles for exact frame reproducibility. |
| **Matter.js** | `liabru/matter-js` | MIT | Allowed | Safe candidate for rigid-body physics components. |
| **Lottie-web** | `airbnb/lottie-web` | MIT | Allowed | Safe candidate if importing Lottie JSON rigs. |
| **Rive** (`@rive-app/canvas`) | `rive-app/rive-wasm` | MIT (runtime) | Allowed | Safe runtime if `.riv` assets are used. |
| **faster-whisper** | `SYSTRAN/faster-whisper` | MIT | Allowed | Supported as optional local CLI transcriber when Python is installed. |
| **WhisperX** | `m-bain/whisperX` | BSD-2-Clause | **Conditional** | **FLAG**: Core is BSD-2-Clause, but optional `pyannote-audio` diarization weights carry `CC-BY-NC-4.0`. |
| **Kokoro** | `hexgrad/kokoro` | Apache-2.0 | Allowed | Best open-weight TTS candidate when Python runtime is present. |
| **Piper** | `rhasspy/piper` | GPL-3.0 | **Copyleft / Model-dependent** | **FLAG**: GPL-3.0 core (use via CLI subprocess only); individual voice models have varying CC-BY / NC terms. |
| **edge-tts** | `rany2/edge-tts` | LGPL-3.0 | **ToS Risk** | **FLAG**: Wraps Microsoft Edge online TTS endpoint; subject to Microsoft service terms. Not enabled by default. |
| **auto-editor** | `WyattBlue/auto-editor` | Unlicense (Public Domain) | Allowed | Great reference for loudness-based take/silence trimming (`audioEngine` + `aligner`). |
| **MoneyPrinterTurbo / ShortGPT / OpenCut** | GitHub MIT repos | MIT | Allowed | Studied for pipeline & timeline ideas (`short-video-maker` uses Remotion so excluded). |
