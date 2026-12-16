# DeepSeek & Text-Only Agent Adapters (`hosts/deepseek-agents`)

Ready-to-use MCP configurations for **OpenCode**, **Cline**, and **Roo Code**—specifically designed to work seamlessly with **text-only models such as DeepSeek** (DeepSeek-V3 / DeepSeek-R1) that do not support image inputs.

## Included Configs

- `opencode.json` — Merge into your project `opencode.json` or `~/.config/opencode/opencode.json`.
- `cline_mcp_settings.json` — Merge into Cline's MCP settings JSON.
- `roo_mcp_settings.json` — Merge into Roo Code's MCP settings JSON.

Also copy `hosts/skill/vimo-director/` into your agent's skill/rules directory so the model follows L0 -> L3 progressive disclosure.

## Why Text-Only DeepSeek Works End-to-End

Many video tools rely exclusively on multimodal screenshots, leaving text-only models blind when a shot has clipped text, low contrast, or subtitle collisions.

`vimo-kit` solves this natively in `vimo gate` (and MCP tool `shot_gate`):
- Every gate run emits **both** a 6x6 visual contact sheet (`contactSheetPath`) **and** a self-contained structured plain-text diagnostic report (`defects[]` + `textSummary`).
- Each defect reports:
  - `code` (e.g. `subtitle_overlap`, `out_of_bounds`, `low_contrast`, `occluded`, `text_too_small`, `static_video`)
  - `severity` (`fatal` | `error` | `warning`)
  - `gridCell` (`A1`–`F6` spatial coordinates on the 6x6 grid)
  - `timeSec` (exact timestamp)
  - `textQuote` (exact rendered string on screen)
  - `suggestedFix` (actionable repair hint)

### Text-Only Closed-Loop Repair Flow

1. `vimo catalog` -> `vimo describe` to author `project.json` (or `shots/Sxx.tsx`).
2. `vimo check project.json` to catch syntax, TypeScript (`vimo-env.d.ts`), and sandbox issues before rendering.
3. `vimo gate project.json --shot S01` -> read `defects[]` and `textSummary` (no image viewer required).
4. Apply the targeted fix from `hosts/skill/vimo-director/references/gate-repair-loop.md`, then re-run `vimo check` -> `vimo gate` until `pass: true`.
5. Run `vimo render project.json` -> `vimo assemble project.json` to output the final MP4.
