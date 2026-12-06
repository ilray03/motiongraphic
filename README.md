# hum-open

> Free, open-source AI motion design & automated video editing studio inspired by [hum.studio](https://hum.studio/en/).

**hum-open** reproduces the clean obsidian-and-saffron aesthetic and full 7-step editing workflow of `hum.studio`—running **100% locally in your browser** for **$0**, with zero mandatory SaaS subscriptions or paid Claude accounts.

## Features

- **Same Dark/Saffron Design System**: Neutral `#000` / `#0A0A0B` surfaces, `Geist` & `Geist Mono` typography, and semantic timeline track colors (`Video`, `Voice`, `SFX`, `Music`).
- **7-Step Studio Workflow**:
  1. **Script**: Markdown/text editor + fullscreen scrollable **Teleprompter**.
  2. **Voice & Video**: Upload local video/audio or record webcam/mic directly in-browser (`MediaRecorder`), choose `16:9`, `9:16`, or `1:1`.
  3. **Cut**: Web Audio waveform extraction, silence/duplicate take auto-cutting, keyboard shortcuts (`C` cut, `T` other take, `Backspace` drop/restore), and `What's kept` searchable transcript sidebar.
  4. **Storyboard**: Block-by-block natural language prompts (`hum.storyboard/1` JSON import/export), `@asset` mentions, `"quoted word"` timing triggers, `Merge | Animated transition | Hard cut` connectors, and **Magic Auto-Storyboard** (offline local rules or optional Ollama / OpenAI / Gemini / Anthropic BYOK).
  5. **Edit**: Real-time 60fps HTML5 Canvas motion graphics compiler & renderer (kinetic typography, animated app windows, timelines, rising bar charts, 3D wireframe globes, particle effects, `@asset` overlays, and frame-accurate **Revisions**).
  6. **Finishing**: 4-track color-coded mixer, built-in zero-copyright Web Audio **SFX synthesizer** (`whoosh`, `pop`, `click`, `impact`, `ding`, `laser`, `glitch`, `riser`), procedural synth backing tracks, and word-highlighted subtitles.
  7. **Export**: Real browser video rendering (`720p`, `1080p`, `4K` `.webm`), **Premiere Pro / DaVinci Resolve XML (`xmeml`)**, `hum.storyboard/1` JSON, and ready-to-run `ffmpeg` `.mp4` transcode commands.

## Quick Start

```bash
npm install
npm run dev
```

## Test Online with GitHub Pages

This repo includes `.github/workflows/deploy.yml` and uses relative Vite asset paths (`base: './'`).

1. Open your repository on GitHub: `https://github.com/ilray03/motiongraphic/settings/pages`
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Run the **Deploy to GitHub Pages** workflow (or push any commit to `main`).
4. Your live app will be available at: `https://ilray03.github.io/motiongraphic/`

Run tests and production build:

```bash
npm test
npm run build
```

## Reverse Engineering Notes

See [REVERSE_ENGINEERING.md](./REVERSE_ENGINEERING.md) for the breakdown of the public `hum.studio` site, `openapi.json` schema, and `app.hum.studio` frontend architecture analyzed using the [morluto/rea](https://github.com/morluto/rea) methodology.

## License

MIT
