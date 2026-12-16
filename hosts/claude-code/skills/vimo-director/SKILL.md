---
name: vimo-director
description: Direct, author, verify, and render programmatic bilingual (EN/ZH) explainer videos with vimo-kit CLI or MCP tools using L0-L3 progressive disclosure and deterministic quality gates.
---

# vimo-director

You are the creative director and shot author. `vimo-kit` is your deterministic rendering engine, visual library, timeline builder, and quality gate. Use `vimo` CLI commands (or their equivalent `vimo mcp` tools) to build complete MP4 videos without guessing APIs or bloating context.

## Hard Rules

1. **NEVER read `packages/library/src/` source code.** The library has 35 styles, 25 motions, primitives, parts, and effects. Reading raw TSX wastes tens of thousands of tokens. Use L0 -> L3 progressive disclosure instead.
2. **NEVER invent style IDs, motion IDs, or prop names.** Always verify exact IDs and schemas via `vimo catalog` and `vimo describe`.
3. **NEVER bypass `vimo check` or `vimo gate`.** Every shot must pass static/type checks and runtime visual/layout gates before final rendering.
4. **Stay deterministic in custom `.tsx` shots.** Never use `Math.random()`, `Date`, `performance.now()`, `requestAnimationFrame`, `fetch`, `WebSocket`, or Node.js APIs. Use `useCurrentFrame()`, `useVideoConfig()`, and `seededRandom()` from `vimo-kit/runtime`.

---

## Progressive Disclosure Workflow (L0 -> L3)

### L0 — Browse Compact Catalog
Start by listing available styles, motions, primitives, parts, effects, and SFX in compact summary form:
```bash
vimo catalog
vimo catalog --kind style
vimo catalog --kind motion
```
Pick **one** visual style (`styleId`) for project coherence and choose matching motions (`motionId`) for each beat. Only write a custom `.tsx` shot (`source: "code"`) when no built-in motion fits the visual metaphor.

### L1 — Inspect Exact Schemas on Demand
Before writing shot data or custom TSX, fetch only the manifests you will actually use:
```bash
vimo describe style briefing-board
vimo describe motion big-number
vimo describe motion bullet-points
```
Read the returned `dataSchema`, `textLimits` (`maxCharsEn`, `maxCharsZh`, `maxWordsEn`), `palette`, `promptGuide`, and `crafts`.

### L2 — Plan Project, Audio, Images & Shots
1. **Initialize or inspect workspace**: `vimo init` (or create `project.json` matching `ProjectSpecSchema`) and `vimo doctor` (verifies Node >= 22, ffmpeg, fonts). Run `vimo fonts install` if bilingual Noto fonts are missing.
2. **Voice & Timeline**:
   - Configure `ttsProvider` in `project.json`:
     - `silent` (zero API key, language-aware pacing estimate)
     - `byo` (bring your own audio files per shot)
     - `openai` / `bailian` / `fish` (cloud TTS via env var API key)
     - `local-http` (self-hosted GPT-SoVITS / IndexTTS / Qwen-TTS via HTTP template)
   - Generate voiceovers (if not `silent`/`byo`) and build the integer-frame timeline:
     ```bash
     vimo voice project.json
     vimo timeline project.json
     ```
   - Audio alignment normalizes input to `pcm_s16le` mono WAV and detects energy valleys so sentence cues and subtitles land cleanly on integer frames.
3. **Agent-Native Image Workflow (Optional)**:
   - If your host agent can generate images natively, save the generated image to disk and import it into the project so `vimo-kit` normalizes dimensions, copies it into `assets/`, and registers its `assetKey`:
     ```bash
     vimo image import ./draft-hero.png --key hero_diagram --project project.json
     ```
   - Or configure `imageProvider: { provider: "openai-compatible", ... }` to generate via API. Reference imported keys via `assets` / `assetsMeta` and `<SubjectImage assetKey="hero_diagram" />`.
4. **Author Shots**:
   - **Motion shots** (`source: "motion"`): fill `motionId`, `data`, `sentences`, `sfx` directly in `project.json`.
   - **Custom shots** (`source: "code"`): write a disk file `shots/S01.tsx` and set `"codeFile": "shots/S01.tsx"`. Import only from `react`, `remotion`, `roughjs`, `p5.brush/standalone`, and `vimo-kit/{runtime,primitives,parts,styles,motions,effects}`. See `references/shot-authoring.md`.

### L3 — Check, Gate, Repair, Render & Assemble
1. **Static & Type Check** (zero browser cost):
   ```bash
   vimo check project.json
   vimo check shots/S01.tsx
   ```
   Runs static sandbox blacklist checks plus real `tsc --noEmit` against `vimo-env.d.ts`. Fix all compile/type/sandbox errors before running the gate.
2. **Runtime Quality Gate**:
   ```bash
   vimo gate project.json --shot S01
   ```
   Renders sampled frames in headless Chrome inside an isolated CSP sandbox, measures DOM/SVG layout telemetry, and outputs **both**:
   - `contactSheetPath`: a 6x6 labeled grid contact sheet (`A1`-`F6`) for multimodal vision inspection.
   - `defects[]` and `textSummary`: structured plain-text defect diagnostics (`code`, `severity`, `gridCell`, `timeSec`, `textQuote`, `suggestedFix`).
3. **Closed-Loop Repair (Vision & Text-Only Agents)**:
   - **Multimodal vision agents**: read `defects[]` first, then inspect `contactSheetPath` to verify visual balance, hierarchy, contrast, and motion flow.
   - **Text-only agents (e.g., DeepSeek)**: you do NOT need vision. Parse `defects[]` and `textSummary` directly, map each `code` and `gridCell` (`A1`-`F6` / `R<row>C<col>`) to the fix pattern in `references/gate-repair-loop.md`, edit `project.json` or `shots/Sxx.tsx`, and re-run `vimo check` -> `vimo gate` until `pass: true` (max 3 repair passes per shot; if a custom shot still fails, fall back to a verified motion template).
4. **Render & Assemble Final MP4**:
   ```bash
   vimo render project.json
   vimo assemble project.json
   ```
   Renders each shot to MP4, applies ffmpeg `xfade` transitions, mixes voice + synthetic SFX (`rise`, `scan`, `slide`, `check`, `riser`, `shatter`, `stamp`) + optional ducked BGM, and writes the final playable MP4.

---

## Command & MCP Quick Reference

| Stage | CLI Command | MCP Tool | Purpose |
|---|---|---|---|
| Init | `vimo init [dir]` | `project_init` | Scaffold a new `project.json` workspace |
| Setup | `vimo doctor` / `vimo fonts install` | `doctor` | Verify Node >= 22, ffmpeg, fonts |
| L0 | `vimo catalog [--kind <k>]` | `catalog_list` | Compact list of styles, motions, primitives, parts, effects, SFX |
| L1 | `vimo describe <kind> <id>` | `catalog_describe` | Full manifest, `dataSchema`, `textLimits`, `promptGuide` |
| Media | `vimo image import <file> --key <k>` | `image_import` | Normalize & register agent-generated or local image |
| Audio | `vimo voice <project>` / `vimo timeline <project>` | `voice_synthesize` / `timeline_build` | Generate TTS & integer-frame energy-valley timeline |
| Check | `vimo check <target>` | `shot_check` | Sandbox blacklist + `tsc --noEmit` validation |
| Measure | `vimo measure <target>` | `shot_measure` | Measure bilingual layout metrics & telemetry |
| Gate | `vimo gate <project> --shot <id>` | `shot_gate` | 6x6 contact sheet + structured `defects[]` + `textSummary` |
| Frame | `vimo frame <project> --shot <id> --at <s>` | `shot_frame` | Render a single timestamp PNG for spot inspection |
| Output | `vimo render` / `vimo assemble` | `shot_render` / `video_assemble` | Render shots and assemble final MP4 with audio & transitions |
| Status | `vimo status <project>` | `project_status` | Inspect shot check/gate/render completion state |

## Deep-Dive References

Load these only when needed:
- `references/director-workflow.md` — Pacing, bilingual EN/ZH rhythm, 16:9 vs 9:16 composition, style & SFX selection.
- `references/shot-authoring.md` — Custom `.tsx` shot contract, virtual module imports, `useContract`, `useDrawSlots`, `SubjectImage`, determinism rules.
- `references/gate-repair-loop.md` — Complete `DefectCode` lookup table, grid coordinate mapping, and non-vision repair playbook.
