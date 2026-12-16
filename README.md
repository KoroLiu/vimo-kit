# vimo-kit

**Agent-native programmatic video toolkit** — turn any coding agent (Antigravity, Claude Code, Gemini CLI, Codex, or DeepSeek-powered OpenCode / Cline / Roo Code) into a deterministic bilingual (EN/ZH) video director and renderer.

[中文新手教程](./README.zh-CN.md) · [Beta Tester Acceptance Guide (ZH)](./docs/BETA_TEST_GUIDE.zh-CN.md) · [Agent Skill](./hosts/skill/vimo-director/SKILL.md) · [Third-Party Notices](./THIRD_PARTY_NOTICES.md)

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

## How `vimo-kit` Works

`vimo-kit` has **zero backend LLM orchestration and zero Python dependencies**. Your coding agent is the director; `vimo-kit` provides 35 visual styles, 25 bilingual motion templates, a CSP-isolated headless Chrome render sandbox, layout/contrast quality gates, and audio/video assembly in one Node.js >= 22 npm package.

Two ways to use it:
1. **Agent-First Mode (Recommended)**: Connect `vimo-kit` MCP + `SKILL.md` to your coding agent, then ask in plain language (e.g., *"Create a 25-second 16:9 explainer video on how HTTP/3 works using the `blueprint` style"*). The agent browses the compact catalog, writes `project.json` or custom TSX shots, runs `shot_gate` to fix layout issues, and assembles the final MP4.
2. **Direct CLI Mode**: Run `vimo` commands manually or in scripts for deterministic video pipelines.

---

## 3-Minute Beginner Quickstart (Zero API Keys)

### Prerequisites
- **Node.js >= 22** (`node -v`).
- **No Python required.** **No system `ffmpeg` install required** (`vimo-kit` automatically falls back to Remotion's bundled `ffmpeg`/`ffprobe`). **No API keys required** for the quickstart.

### 1. Install & Build (from source)

```bash
git clone https://github.com/KoroLiu/vimo-kit.git
cd vimo-kit
npm install
npm run build
```

### 2. Verify Your Environment

```bash
npx vimo doctor
# Optional: download SIL OFL Noto Sans / Noto Sans SC bilingual fonts into user cache
npx vimo fonts install
```

### 3. Render Your First Bilingual MP4

```bash
# 1. Generate zero-key silent placeholder voice tracks & integer-frame timeline
npx vimo voice    examples/quickstart-explainer/project.json
npx vimo timeline examples/quickstart-explainer/project.json

# 2. Run security/type checks and the dual-mode quality gate (6x6 PNG + plain-text report)
npx vimo check    examples/quickstart-explainer/project.json
npx vimo gate     examples/quickstart-explainer/project.json --shot S01

# 3. Render all shots and assemble final MP4 (H.264 + AAC, -16 LUFS, EN/ZH subtitles, SFX)
npx vimo render   examples/quickstart-explainer/project.json
npx vimo assemble examples/quickstart-explainer/project.json
```

Open **`examples/quickstart-explainer/out/final.mp4`** to watch the ~31-second 1080p bilingual explainer video, and inspect `examples/quickstart-explainer/out/gate/S01/contact-sheet.png` to see the 6×6 visual gate sheet.

---

## Connect to Your Coding Agent

> **Pre-npm Local Testing Note**: Before `vimo-kit` is published to the public npm registry, point your host MCP config to the built local CLI instead of `npx -y vimo-kit mcp`:
> ```json
> {
>   "command": "node",
>   "args": ["<path-to-vimo-kit>/packages/cli/dist/index.js", "mcp"]
> }
> ```

| Host Agent | Adapter Folder | Key Files | Setup |
|---|---|---|---|
| **Antigravity** | [`hosts/antigravity/`](./hosts/antigravity/) | `plugin.json`, `mcp_config.json`, `rules/AGENTS.md`, `skills/vimo-director/` | Copy to `.agents/plugins/vimo-kit` |
| **Claude Code** | [`hosts/claude-code/`](./hosts/claude-code/) | `.claude-plugin/plugin.json`, `.mcp.json`, `skills/vimo-director/` | Self-contained plugin bundle; load directly or merge `.mcp.json` |
| **Gemini CLI** | [`hosts/gemini-cli/`](./hosts/gemini-cli/) | `gemini-extension.json` | `gemini extensions install ./hosts/gemini-cli` |
| **Codex** | [`hosts/codex/`](./hosts/codex/) | `config.toml`, `README.md` | Merge MCP block into `~/.codex/config.toml` + root `AGENTS.md` |
| **DeepSeek Agents** (OpenCode / Cline / Roo Code) | [`hosts/deepseek-agents/`](./hosts/deepseek-agents/) | `opencode.json`, `cline_mcp_settings.json`, `roo_mcp_settings.json` | Pre-configured with `VIMO_MCP_INCLUDE_IMAGE=false` for text-only closed-loop repair |

### Starter Prompts (Copy & Paste into Your Agent)
- **Make a new video**: *"Using `vimo-kit`, initialize a `9:16` vertical explainer in `./demo-video` explaining why airplanes take off into the wind (3–4 shots, ~25s). Pick a clean technical style from `catalog_list`, run `shot_check` and `shot_gate` until every shot passes, then render and assemble `out/final.mp4`."*
- **Restyle an existing project**: *"Switch `./demo-video/project.json` to `ukiyo-woodblock`, re-run `shot_gate` to verify text fits cleanly, and assemble the new MP4."*

---

## CLI & MCP Command Reference

| CLI Command | MCP Tool (14 total) | Description |
|---|---|---|
| `vimo init [dir]` | `project_init` | Scaffold a new `project.json` workspace |
| `vimo doctor` | `doctor` | Verify Node >= 22, ffmpeg, headless Chrome, and font cache |
| `vimo fonts [status\|install]` | — | Check or download SIL OFL bilingual fonts to user cache |
| `vimo catalog [kind]` | `catalog_list` | L0 compact catalog (styles, motions, primitives, parts, effects, sfx) |
| `vimo describe <kind> <id>` | `catalog_describe` | L1 manifest, `dataSchema`, `textLimits`, `palette`, bilingual examples |
| `vimo image import <file> <key>` | `image_import` | Normalize & register an agent-generated or local image asset |
| `vimo voice [project.json]` | `voice_synthesize` | Synthesize/normalize shot narration into mono PCM WAV |
| `vimo timeline [project.json]` | `timeline_build` | Convert audio to `pcm_s16le` mono WAV, detect energy valleys, emit integer-frame timeline |
| `vimo check <project.json\|shot.tsx>` | `shot_check` | Static sandbox blacklist + real `tsc --noEmit` against `vimo-env.d.ts` |
| `vimo measure <project.json\|shot.json>` | `shot_measure` | Measure bilingual DOM/SVG layout telemetry |
| `vimo gate <project.json> [--shot S01]` | `shot_gate` | Render in CSP sandbox; emit 6×6 contact sheet + structured `defects[]` + `textSummary` |
| `vimo frame <project.json> --shot S01 --at 2.5` | `shot_frame` | Render a single timestamp PNG frame |
| `vimo render <project.json> [--shot S01]` | `shot_render` | Render one shot or all shots to H.264 MP4 |
| `vimo assemble [project.json]` | `video_assemble` | Join shots with `xfade`, mix voice + SFX + ducked BGM, write `out/final.mp4` |
| `vimo status [project.json\|dir]` | `project_status` | Inspect shot check/gate/render completion state |
| `vimo mcp` | *(server)* | Start the stdio MCP server |

---

## Visual Library Overview

- **35 Official Visual Styles**:
  - *7 v2 Physical-Stage Craft*: `briefing-board`, `keynote-stage`, `teardown-callout`, `paper-shadowbox`, `magnetic-whiteboard`, `ukiyo-woodblock`, `isometric-papercraft`
  - *5 Engineering & Technical*: `terminal`, `blueprint`, `technical-cutaway`, `diagram-journal`, `holo-reticle`
  - *12 Editorial, UI, Geometry & Science*: `swiss-editorial`, `minimal-ui`, `editorial-collage`, `science-glow`, `math-proof`, `vivid-flat`, `wayfinding-signage`, `geometric-titles`, `scheme-palette`, `low-poly`, `pixel-window`, `pixel-art`
  - *11 Printmaking, Tactile & Traditional*: `screenprint-block`, `brick-mosaic`, `etched-celluloid`, `stitched-patchwork`, `duotone-risograph`, `ink-wash`, `colored-pencil-atlas`, `paper-cutout`, `crayon-storybook`, `stained-glass`, `noir-manga`
- **25 Verified Launch Motions**: `title-card`, `marker-headline`, `crystal-title`, `spotlight-reveal`, `big-number`, `gauge`, `break-the-cap`, `dial-metric`, `chart-grow`, `live-curve`, `chart-overflow`, `odds-grid`, `before-after`, `pivot`, `pick-one`, `flip-reveal`, `type-and-correct`, `bullet-points`, `timeline-travel`, `structure-tree`, `layer-explode`, `hub-spoke`, `converge`, `verdict-stamp`, `quote-explain`.
- **Plus**: 45 primitives, 11 vector part families, 20 ffmpeg transitions/post-FX recipes, and 7 MIT synthetic SFX presets (`rise`, `scan`, `slide`, `check`, `riser`, `shatter`, `stamp`).

---

## TTS & Image Providers

- **TTS (`project.json` -> `ttsProvider`)**: `silent` (zero API key), `byo` (bring your own WAV/MP3 with automatic energy-valley alignment), `openai` / `bailian` / `fish` (env-var API keys only), or `local-http` (loopback-only generic HTTP template with `examples/tts/{gpt-sovits,indextts,qwen-tts}.json`).
- **Images (`project.json` -> `imageProvider`)**: `import` *(recommended — use your host agent's native image generator then `vimo image import`)* or `openai-compatible` (with strict SSRF & host-allowlist validation).

---

## Development & Verification

```bash
npm run gen              # Regenerate registries, L0 catalog, and vimo-env.d.ts
npm run build            # Compile all workspaces and rewrite portable dist imports
node tools/check-all.mjs # Unified 7-gate CI check (gen:check, boundaries, tsc, 78 tests, sanitization, licenses, npm pack)
```

## License

- `vimo-kit` source code: **MIT License** ([LICENSE](./LICENSE)).
- Third-party dependencies and attributions (including **Remotion Free/Company License**, Apache-2.0, MIT upstreams, and SIL OFL 1.1 fonts): see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
