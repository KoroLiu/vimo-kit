# Quickstart Bilingual Explainer (`examples/quickstart-explainer`)

A complete, ready-to-render 4-shot bilingual (EN + ZH) explainer project that requires **zero API keys**.

## What It Demonstrates

- **3 launch visual styles**: `briefing-board`, `swiss-editorial`, `terminal`
- **4 launch motions**: `title-card`, `big-number`, `bullet-points`, `verdict-stamp`
- **Bilingual EN / ZH subtitles** with keyword highlighting
- **MIT synthetic SFX cues**: `rise`, `scan`, `slide`, `check`, `stamp`
- **Silent TTS mode** (`provider: "silent"`) for deterministic offline timeline building

## Run End-to-End

From the `vimo-kit` repository root:

```bash
npx vimo timeline examples/quickstart-explainer/project.json
npx vimo check    examples/quickstart-explainer/project.json
npx vimo gate     examples/quickstart-explainer/project.json --shot S01
npx vimo render   examples/quickstart-explainer/project.json
npx vimo assemble examples/quickstart-explainer/project.json
```
