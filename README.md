# vimo-kit

**Agent-native programmatic video toolkit** — turn any coding agent (Antigravity, Claude Code, Gemini CLI, Codex, or DeepSeek-powered OpenCode / Cline / Roo Code) into a deterministic bilingual (EN/ZH) video director and renderer.

[中文文档](./README.zh-CN.md) · [Agent Skill](./hosts/skill/vimo-director/SKILL.md) · [Third-Party Notices](./THIRD_PARTY_NOTICES.md)

---

> **IMPORTANT — Remotion License Notice**
>
> `vimo-kit`'s own source code is released under the **MIT License** ([LICENSE](./LICENSE)).
> However, `vimo-kit` depends on **Remotion** (`remotion`, `@remotion/*`, installed as standard npm dependencies and never pre-bundled or resold).
> Remotion uses a dual **Free License / Company License** model:
> - **Free** for individuals, non-profits, evaluation, and for-profit organizations with **up to 3 employees**.
> - **Company License required** for for-profit organizations with **more than 3 employees** ([remotion.pro/license](https://www.remotion.pro/license)).
>
> See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) and [LICENSES/REMOTION-LICENSE.md](./LICENSES/REMOTION-LICENSE.md) for full details on Remotion, Apache-2.0 (`video-shotcraft`), MIT upstreams, and SIL OFL 1.1 on-demand fonts.

---

## Why `vimo-kit`?

- **Pure Agent-Native (Zero Backend SaaS / Zero Python)**: Your host coding agent is the brain. `vimo-kit` is a single Node.js >= 22 + TypeScript npm package providing a unified CLI (`vimo`), an optional stdio MCP server (`vimo mcp`), and an open-standard `SKILL.md`.
- **L0 -> L3 Progressive Disclosure**: Agents browse a compact catalog (`vimo catalog`), inspect only the schemas they need (`vimo describe`), and never waste context reading raw TSX library internals.
- **Deterministic Quality Gates for Both Vision & Text-Only Agents**: `vimo gate` renders inside an isolated headless Chrome CSP sandbox and outputs **both** a 6x6 contact sheet (`contactSheetPath`) **and** structured plain-text diagnostics (`defects[]` + `textSummary` with `A1`–`F6` grid coordinates, timestamps, and text quotes) so text-only models like **DeepSeek** can repair layout/contrast/subtitle issues in a closed loop.
- **Bilingual EN / ZH First-Class Support**: Language-aware timing, word-boundary English keyword highlighting, CJK + Latin font stacks (`vimo fonts install`), and bilingual layout measurement in both `16:9` and `9:16`.
- **35 Official Visual Styles + 25 Verified Motions + Synthetic SFX**: Lightweight CPU-deterministic rendering (zero `three.js` / `d3-geo` bloat), 7 physical-stage v2 craft styles, and MIT synthesized SFX presets.

---

## 60-Second Quickstart (Zero API Key)

Prerequisites: **Node.js >= 22** and **ffmpeg** on your `PATH`.

```bash
# 1. Install dependencies and build (when running from source)
npm install
npm run build

# 2. Check environment and optionally install Noto bilingual fonts
npx vimo doctor
npx vimo fonts install

# 3. Run the zero-API-key bilingual explainer example end-to-end
npx vimo timeline examples/quickstart-explainer/project.json
npx vimo check    examples/quickstart-explainer/project.json
npx vimo gate     examples/quickstart-explainer/project.json --shot S01
npx vimo render   examples/quickstart-explainer/project.json
npx vimo assemble examples/quickstart-explainer/project.json
```

The assembled MP4 is written inside `examples/quickstart-explainer/output/` with bilingual EN/ZH subtitles, transitions, and synthesized SFX—no LLM, TTS, or image API keys required.

---

## CLI & MCP Command Reference

| Command | MCP Tool | Description |
|---|---|---|
| `vimo init [dir]` | `project_init` | Scaffold a new `project.json` workspace |
| `vimo doctor` | `doctor` | Verify Node >= 22, ffmpeg, headless Chrome, and font cache |
| `vimo fonts install` | — | Download SIL OFL Noto / JetBrains Mono / Fusion Pixel fonts to user cache |
| `vimo catalog [--kind <k>]` | `catalog_list` | L0 compact catalog of styles, motions, primitives, parts, effects, SFX |
| `vimo describe <kind> <id>` | `catalog_describe` | L1 full manifest, `dataSchema`, `textLimits`, `palette`, `promptGuide` |
| `vimo image import <file> --key <k>` | `image_import` | Normalize & register an agent-generated or local image asset |
| `vimo voice <project.json>` | `voice_synthesize` | Synthesize narration using configured `ttsProvider` |
| `vimo timeline <project.json>` | `timeline_build` | Normalize audio to `pcm_s16le` mono WAV, detect energy valleys, emit integer-frame timeline |
| `vimo check <project\|shot.tsx>` | `shot_check` | Static sandbox blacklist check + `tsc --noEmit` against `vimo-env.d.ts` |
| `vimo measure <project\|shot.json>` | `shot_measure` | Measure bilingual DOM/SVG layout telemetry |
| `vimo gate <project.json> --shot <id>` | `shot_gate` | Render in CSP sandbox; emit 6x6 contact sheet + structured `defects[]` + `textSummary` |
| `vimo frame <project.json> --shot <id> --at <s>` | `shot_frame` | Render a single timestamp PNG frame |
| `vimo render <project.json>` | `shot_render` | Render all (or selected) shots to MP4 |
| `vimo assemble <project.json>` | `video_assemble` | Join shots with ffmpeg `xfade`, mix voice + SFX + ducked BGM, write final MP4 |
| `vimo status <project.json>` | `project_status` | Inspect shot check/gate/render completion state |
| `vimo mcp` | *(server)* | Start the stdio MCP server (14 tools) |

---

## Visual Library Overview

### 35 Official Visual Styles
- **7 v2 Physical-Stage Craft Styles**: `briefing-board`, `keynote-stage`, `teardown-callout`, `paper-shadowbox`, `magnetic-whiteboard`, `ukiyo-woodblock`, `isometric-papercraft`
- **Engineering & Technical (5)**: `terminal`, `blueprint`, `technical-cutaway`, `diagram-journal`, `holo-reticle`
- **Editorial, UI, Geometry & Science (12)**: `swiss-editorial`, `minimal-ui`, `editorial-collage`, `science-glow`, `math-proof`, `vivid-flat`, `wayfinding-signage`, `geometric-titles`, `scheme-palette`, `low-poly`, `pixel-window`, `pixel-art`
- **Printmaking, Tactile & Traditional Craft (11)**: `screenprint-block`, `brick-mosaic`, `etched-celluloid`, `stitched-patchwork`, `duotone-risograph`, `ink-wash`, `colored-pencil-atlas`, `paper-cutout`, `crayon-storybook`, `stained-glass`, `noir-manga`

### 25 Verified Launch Motions
- **Title & Hook (4)**: `title-card`, `marker-headline`, `crystal-title`, `spotlight-reveal`
- **Metrics (4)**: `big-number`, `gauge`, `break-the-cap`, `dial-metric`
- **Charts (4)**: `chart-grow`, `live-curve`, `chart-overflow`, `odds-grid`
- **Compare & Turn (5)**: `before-after`, `pivot`, `pick-one`, `flip-reveal`, `type-and-correct`
- **Structure & Flow (6)**: `bullet-points`, `timeline-travel`, `structure-tree`, `layer-explode`, `hub-spoke`, `converge`
- **Evidence & Outro (2)**: `verdict-stamp`, `quote-explain`

Plus reusable **primitives**, **vector parts**, **ffmpeg transitions & post-FX**, and **7 MIT synthetic SFX presets** (`rise`, `scan`, `slide`, `check`, `riser`, `shatter`, `stamp`).

---

## Host Agent Setup

| Host Agent | Adapter Folder | Key Files | Notes |
|---|---|---|---|
| **Antigravity** | [`hosts/antigravity/`](./hosts/antigravity/) | `plugin.json`, `mcp_config.json`, `rules/AGENTS.md`, `skills/vimo-director/` | Native plugin bundle; copy to `.agents/plugins/vimo-kit` |
| **Claude Code** | [`hosts/claude-code/`](./hosts/claude-code/) | `.claude-plugin/plugin.json`, `.mcp.json` | Copy `.mcp.json` + `hosts/skill/vimo-director/` |
| **Gemini CLI** | [`hosts/gemini-cli/`](./hosts/gemini-cli/) | `gemini-extension.json` | `gemini extensions install ./hosts/gemini-cli` |
| **Codex** | [`hosts/codex/`](./hosts/codex/) | `config.toml`, `README.md` | Merge MCP block into `~/.codex/config.toml` + `AGENTS.md` |
| **DeepSeek Agents** (OpenCode / Cline / Roo Code) | [`hosts/deepseek-agents/`](./hosts/deepseek-agents/) | `opencode.json`, `cline_mcp_settings.json`, `roo_mcp_settings.json` | Full text-only closed-loop repair via `vimo gate` `defects[]` + `textSummary` |

---

## TTS & Image Provider Configuration

### TTS Providers (`project.json` -> `ttsProvider`)
- `silent` — Zero API key; estimates timing from language-aware speech rates (`wordsPerSecondEn`, `charsPerSecondZh`).
- `byo` — Bring your own `.wav`/`.mp3` files per shot (`audioDir` or `files` map); aligned automatically via energy valleys.
- `openai` / `bailian` / `fish` — Cloud TTS adapters reading API keys strictly from environment variables (`OPENAI_API_KEY`, `DASHSCOPE_API_KEY`, `FISH_AUDIO_API_KEY`).
- `local-http` — Generic configurable HTTP template adapter for self-hosted TTS engines (see `examples/tts/` for `gpt-sovits.json`, `indextts.json`, `qwen-tts.json`).

### Image Providers (`project.json` -> `imageProvider`)
- `import` *(recommended)* — Generate images with your host agent's native image tool (or supply local PNG/WebP/JPEG), then run `vimo image import <file> --key <key> --project project.json`.
- `openai-compatible` — Call an external OpenAI-compatible image endpoint with SSRF host validation (`allowedHosts`) and env-var API key lookup.

---

## Development & Verification

```bash
npm run gen              # Regenerate registries, L0 catalog, and vimo-env.d.ts
node tools/check-all.mjs # Unified CI gate: gen:check, dep boundaries, typecheck, tests, sanitization, licenses, npm pack
```

## License

- `vimo-kit` source code: **MIT License** ([LICENSE](./LICENSE)).
- Third-party dependencies and attributions (including **Remotion Free/Company License**, Apache-2.0, MIT upstreams, and SIL OFL 1.1 fonts): see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
