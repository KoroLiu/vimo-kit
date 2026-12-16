# AGENTS.md — Universal Agent Instructions for `vimo-kit`

This file applies to all coding and creative agents (Antigravity, Claude Code, Gemini CLI, Codex, OpenCode, Cline, Roo Code, and others) working in or with `vimo-kit`.

## When Directing / Rendering Videos with `vimo-kit`

1. Follow the canonical skill at `hosts/skill/vimo-director/SKILL.md`.
2. **Always use L0 -> L3 progressive disclosure**:
   - `vimo catalog` (L0) -> `vimo describe <kind> <id>` (L1) -> author `project.json` or `shots/Sxx.tsx` (L2) -> `vimo check` -> `vimo gate` -> `vimo render` -> `vimo assemble` (L3).
3. **Never read `packages/library/src/` raw TSX source files** when authoring videos—use `vimo catalog` and `vimo describe` instead to keep context small and accurate.
4. Both multimodal vision agents and text-only agents (e.g., DeepSeek) can close the repair loop using `vimo gate`: always inspect `defects[]` and `textSummary` (plus `contactSheetPath` when vision is available).

## When Contributing to `vimo-kit` Source Code

1. **Architecture & hard package boundaries**:
   - `packages/schema/`: Zod single source of truth + JSON Schema exports.
   - `packages/runtime/`: Browser-only React/Remotion runtime. ZERO Node.js APIs and ZERO imports from `@vimo-kit/library`.
   - `packages/library/`: 100% English TSX visual library (35 styles, 25 launch motions, primitives, parts, effects, MIT synthetic SFX). May import only `@vimo-kit/runtime/public` (and `react`, `remotion`, `roughjs`, `p5.brush/standalone`). ZERO Node.js APIs, ZERO `three`/`d3-geo`.
   - `packages/engine/`: Pure Node.js >= 22 engine. Never imports `.tsx` from `runtime` or `library`.
   - `packages/cli/` & `packages/mcp/`: Thin adapters over `engine` and `schema`.
2. **Never hand-edit generated registries**:
   - After adding/modifying assets in `packages/library/src/`, run `npm run gen` to regenerate `registry.ts`, `catalog-l0.json`, `bundle-entry.tsx`, and `packages/runtime/generated/vimo-env.d.ts`.
3. **Run the unified quality gate before committing**:
   ```bash
   node tools/check-all.mjs
   ```
   This verifies registry freshness, dependency boundaries, TypeScript compilation, unit/security tests, sanitization (no secrets, private paths, external brand leaks, or unintended CJK in source), license compliance, and `npm pack --dry-run`.
