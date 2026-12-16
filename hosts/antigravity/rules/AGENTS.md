# vimo-kit Antigravity Rules

When authoring or rendering videos with `vimo-kit`:

1. Use the `vimo-director` skill and follow L0 -> L3 progressive disclosure (`vimo catalog` -> `vimo describe` -> author -> `vimo check` -> `vimo gate` -> `vimo render` -> `vimo assemble`).
2. Never read `packages/library/src/` raw TSX source files to discover styles or motions; always use `vimo catalog` and `vimo describe` (or MCP tools `catalog_list` / `catalog_describe`).
3. When generating illustrations or diagrams with Antigravity's native image tools, save them to disk and register them via `vimo image import <file> --key <key> --project project.json`.
4. Never skip `vimo check` or `vimo gate` before final rendering.
