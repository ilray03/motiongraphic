# motion

> AI motion design and automated video editing studio in your browser.

**motion** lets you write a script, record or upload your voice/camera, auto-cut takes, describe motion graphics block by block, mix sound effects, and export up to 4K video or Premiere Pro XML—all locally in the browser.

## Features

- **Dark Studio Design**: Obsidian `#000` / `#0A0A0B` surfaces, `Geist` & `Geist Mono` typography, and color-coded timeline tracks (`Video`, `Voice`, `SFX`, `Music`).
- **7-Step Studio Workflow**:
  1. **Script**: Text editor + fullscreen scrollable **Teleprompter**.
  2. **Voice & Video**: Upload local video/audio or record webcam/mic directly in-browser (`MediaRecorder`), with `16:9`, `9:16`, or `1:1` formats.
  3. **Cut**: Web Audio waveform extraction, silence/duplicate take auto-cutting, keyboard shortcuts (`C` cut, `T` other take, `Backspace` drop/restore), and searchable `What's kept` sidebar.
  4. **Storyboard**: Block-by-block natural language prompts (`motion.storyboard/1` JSON import/export), `@asset` mentions, `"quoted word"` timing triggers, `Merge | Animated transition | Hard cut` connectors, and **Magic Auto-Storyboard** (built-in local generator or optional Ollama / OpenAI / Gemini / Anthropic BYOK).
  5. **Edit**: Real-time 60fps HTML5 Canvas motion graphics compiler & renderer (kinetic typography, animated app windows, timelines, rising bar charts, 3D wireframe globes, particle effects, `@asset` overlays, and frame-accurate **Revisions**).
  6. **Finishing**: 4-track mixer, built-in Web Audio **SFX synthesizer** (`whoosh`, `pop`, `click`, `impact`, `ding`, `laser`, `glitch`, `riser`), synth backing tracks, and word-highlighted subtitles.
  7. **Export**: Browser video rendering (`720p`, `1080p`, `4K` `.webm`), **Premiere Pro / DaVinci Resolve XML (`xmeml`)**, `motion.storyboard/1` JSON, and ready-to-run `ffmpeg` `.mp4` transcode commands.

## Quick Start

```bash
npm install
npm run dev
```

Run tests and production build:

```bash
npm test
npm run build
```

## Live Preview with GitHub Pages

This repo includes `.github/workflows/deploy.yml` and uses relative Vite asset paths (`base: './'`).

1. Open **Settings → Pages** in your repository: `https://github.com/ilray03/motiongraphic/settings/pages`
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Run the **Deploy to GitHub Pages** workflow (or push any commit to `main`).
4. Access the live app at `https://ilray03.github.io/motiongraphic/`.

## License

MIT
