# Director Workflow Guide

A practical, tool-agnostic guide for structuring programmatic explainer videos in `vimo-kit`.

## 1. Story Structure & Shot Pacing

Keep every shot focused on **one visual idea**:
- **Hook (2.5–4.5 s)**: State the question, claim, or contrast immediately (`title-card`, `marker-headline`, `crystal-title`, `spotlight-reveal`).
- **Evidence / Metric (3.0–6.0 s)**: Anchor the claim with one real number or chart (`big-number`, `gauge`, `break-the-cap`, `dial-metric`, `chart-grow`, `live-curve`, `odds-grid`).
- **Explanation / Flow (4.0–8.0 s)**: Break down causes, steps, or architecture (`bullet-points`, `timeline-travel`, `structure-tree`, `layer-explode`, `hub-spoke`, `converge`).
- **Turn / Comparison (3.0–6.0 s)**: Contrast expectations vs reality (`before-after`, `pivot`, `pick-one`, `flip-reveal`, `type-and-correct`).
- **Verdict / Takeaway (2.5–5.0 s)**: Close with a crisp takeaway (`verdict-stamp`, `quote-explain`, or a closing `title-card`).

Avoid holding a completely static screen for more than 2 seconds. Built-in motions include gentle drift/push motion; custom `.tsx` shots should animate continuously using `useCurrentFrame()` and `interpolate()` / `spring()`.

## 2. Bilingual (EN / ZH) Rhythm & Subtitles

`vimo-kit` natively supports both English (`"language": "en"`) and Chinese (`"language": "zh"`), including bilingual projects where individual shots set `language`.

- **Speech rate defaults**:
  - English: ~2.6 words/sec (`secondsPerWordEn: 0.38`), short subtitle chunks of 6–12 words.
  - Chinese: ~4.5 chars/sec (`secondsPerCharZh: 0.22`), short subtitle chunks of 10–18 characters.
- **Keyword highlighting**:
  - Pass `highlight: ["exact term"]` on a `SentenceCue`.
  - English highlighting uses word-boundary matching (so highlighting `"art"` will not highlight `"start"`).
  - Chinese highlighting matches contiguous phrases cleanly.
- **Text density limits**:
  - Respect each motion's `textLimits` (`maxCharsEn`, `maxCharsZh`, `maxWordsEn`) from `vimo describe motion <id>`.
  - Headlines should fit on 1–2 lines without shrinking below readable size.

## 3. Aspect Ratios: 16:9 vs 9:16

- **16:9 (`1920x1080`)**: Best for wide diagrams, side-by-side comparisons, timelines, and multi-column layouts. Subtitles sit in the lower bottom band.
- **9:16 (`1080x1920`)**: Best for vertical feeds and mobile explainers. Stack elements vertically, keep bullet points short, and leave the bottom safe zone clear for subtitles (`getSafeArea("9:16")`).
- Always run `vimo gate` in the exact target `aspect`—a layout that passes in 16:9 can crowd edges or collide with subtitles in 9:16.

## 4. Style Coherence & Palette Discipline

- Pick **one** primary `styleId` per video (or intentionally pair a light editorial style with a dark accent style for a narrative turn).
- Use `vimo describe style <id>` to inspect the style's built-in `palette`, `hasStage` (physical stage wrapper for v2 craft styles), and `transitionPostFx` recommendations.
- Keep `palette` high-contrast between `bg`/`surface` and `ink`/`accent` so `low_contrast` defects never fire.

## 5. Audio, Transitions & Synthetic SFX

- **Synthetic SFX presets** (zero external downloads, MIT synthesized WAVs):
  - `rise` — upward reveal or number roll-up
  - `scan` — technical sweep, chart draw, or callout lock
  - `slide` — card or bullet point entrance
  - `check` — confirmation tick or step completion
  - `riser` — tension build before a pivot or reveal
  - `shatter` — myth-bust or cap-breaking moment
  - `stamp` — heavy verdict impact (`verdict-stamp`)
- Limit SFX to 1–2 accents per shot at subtle volumes (`0.35`–`0.65`) so they punctuate narration instead of competing with it.
- Set `useTransition: true` on shots joined by `xfade` transitions (`fade`, `slideleft`, `smoothleft`, `circleopen`, etc.) so internal fades do not double-darken the cut.
