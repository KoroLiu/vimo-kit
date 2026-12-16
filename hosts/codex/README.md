# Codex Integration Guide (`hosts/codex`)

Connects `vimo-kit` to OpenAI Codex CLI via `config.toml` and `AGENTS.md`.

## Setup

1. Append the `[mcp_servers.vimo-kit]` block from `hosts/codex/config.toml` into `~/.codex/config.toml` (or `.codex/config.toml`).
2. Copy `hosts/skill/vimo-director/` into `.agents/skills/vimo-director/` (or `~/.codex/skills/vimo-director/`).
3. Ensure your workspace `AGENTS.md` (or the root `AGENTS.md` in this repo) is visible to Codex so it enforces L0 -> L3 progressive disclosure and never reads `packages/library/src/` raw source files.

## CLI-Only Alternative

Codex can drive the entire pipeline via shell commands (`npx vimo-kit catalog`, `describe`, `timeline`, `check`, `gate`, `render`, `assemble`) without enabling MCP.
