# STYLE_BIBLE.md — Quantified MotionForge Visual & Rhythm Specification

> Reference targets derived from the MotionForge Style Bible and public technical analysis of `@v2f` (`MqX07QDwR_U`) and `@overfl-0-w` (*overfl0w — par V2F*). Direct YouTube frame scraping is blocked in the sandboxed environment; if local videos are placed in `/reference`, `referenceComparator.ts` updates empirical cadence measurements automatically.

## 1. Numeric Rhythm & Continuity Targets

| Metric | Target Range | Hard Gate Threshold |
| --- | --- | --- |
| **Visual events per second** | `0.75 – 1.25 events/s` (1 new event every `0.8 – 1.33 s`) | Within ±20% of `0.95 events/s` (`0.76 – 1.14 events/s`) |
| **Max static duration** | `0.00 s` (continuous drift/parallax/pulse) | Must NEVER exceed `0.50 s` without measurable pixel delta |
| **Block boundary overlap** | `0.45 – 0.70 s` (`13 – 21 frames` @ 30fps) | `>= 0.40 s` (`12 frames`) with shared `entryAnchor`/`exitAnchor` |
| **Hard cuts (`scene > 0.3`)** | `0` unintentional hard cuts | `<= 1 per 30 s` (only intentional `glass-shatter` or `impact-flash`) |
| **Word-to-hit timing offset** | `0 – 2 frames` (`0 – 66 ms` @ 30fps) | `<= 3 frames` (`<= 100 ms`) on marked `hitWords` |
| **Stagger between UI/text items** | `2 – 4 frames` (`66 – 133 ms` @ 30fps) | `60 – 140 ms` |
| **Motion blur threshold** | Active whenever camera delta `> 2.5%` / frame | `3-sample` temporal supersampling |
| **Audio integrated loudness** | `-14.0 LUFS` | `-16.0` to `-12.0 LUFS`, true peak `<= -1.0 dBTP` |
| **Music ducking under voice** | `-12 dB` to `-16 dB` attenuation during speech | FFmpeg `sidechaincompress` |

## 2. Safe Margins & Typography Numbers

| Format | Resolution | Horizontal Safe Margin | Vertical Safe Margin | Kinetic Title Size | Subtitle Size |
| --- | --- | --- | --- | --- | --- |
| **16:9 Landscape** | `1920 × 1080` | `120 px` (`6.25%` each side) | `84 px` (`7.8%` top/bottom) | `84 – 128 px` | `54 – 64 px` at `y = 86%` |
| **9:16 Vertical** | `1080 × 1920` | `96 px` (`8.9%` each side) | `220 px` (`11.5%` top, `15%` bottom for Reels/Shorts UI) | `72 – 104 px` | `50 – 58 px` at `y = 77%` |

- **Font Stacks**:
  - Latin (`en`, `fr`): `'Geist', 'Space Grotesk', 'Inter', 'Segoe UI', sans-serif` (weights `700–800`, letter-spacing `-0.03em`) + `'Geist Mono', 'JetBrains Mono', 'Consolas', monospace`.
  - Arabic (`ar`, RTL): `'Cairo', 'Tajawal', 'Segoe UI', 'Tahoma', sans-serif` (weights `700–800`, rendered with `ctx.direction = 'rtl'` and full connected word strings—never splitting Arabic ligatures into separate glyphs).

## 3. Four Visual Languages (`A` – `D`)

| Language | Palette (Hex) | Signature Elements | Camera & Lighting |
| --- | --- | --- | --- |
| **A: Neon HUD Explainer** | Bg `#060A18 → #0D1633`, Good `#38BDF8`, Bad `#F97316 / #EF4444`, Keyword `#FACC15`, Text `#F1F5F9` | Perspective grid, volumetric rays, glass panels with rim light, cute mascot with emotions, CPU/RAM copper traces, terminal with ONE yellow keyword, success confetti | Smooth `push-in` / `drift`, subtle HUD parallax, crisp `200 ms` spring overshoot |
| **B: Cinematic** | Bg `#070608 → #16110B`, Key Light `#F59E0B`, Rim `#FCD34D`, Accent `#F3B21B`, Text `#F8FAFC` | Warm golden key light, shallow-DOF bokeh discs, radial vignette, subtle film grain, stylized characters | Slow cinematic `push-in` / `pull-back`, gentle camera breathing |
| **C: Perspective Fake UI** | Bg `#090714 → #181330`, Card `#1E1B3A`, Accent `#818CF8`, Glow `#A855F7`, Highlight `#FACC15` | 2.5D tilted prompt box with blinking typing cursor, timeline with waveform, notification cards, progress bars | Angled perspective drift, `ui-dive` / `whip-pan` between cards |
| **D: Pop Inserts** | Bg `#0B0D14 → #191E2E`, Frame `#1F2937`, Outline `#38BDF8 / #FACC15`, Text `#FFFFFF` | Phone / handheld console / CRT monitor device frames, cutout characters/badges with glowing contour and bold label pills | `pull-back-reveal` from inside device frame, `zoom-through` screen transitions |

## 4. Anchored Transitions (`0.4 – 0.8 s` overlap)

1. `zoom-through`: Camera accelerates (`easeInOutCubic`) through an anchor object (screen, eye, chip, aperture) into the next block.
2. `pull-back-reveal`: Starts zoomed inside a device screen (`2.4x`) and pulls out (`1.0x`) to reveal the surrounding device/workspace.
3. `match-cut`: Outgoing anchor shape/circle/card morphs position & scale into the incoming block's primary anchor.
4. `whip-pan-blur`: Rapid horizontal/vertical camera sweep with directional 3-sample motion blur.
5. `object-sweep`: A foreground bar/panel wipes across the frame carrying the anchor color.
6. `glass-shatter`: Intentional impact transition — polygonal shards + brief luminance flash (`<= 120 ms`) synced to an `impact` SFX.
7. `ui-dive`: Tilted UI card flattens and expands to fill the viewport.
