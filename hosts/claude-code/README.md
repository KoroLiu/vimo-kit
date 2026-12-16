# Claude Code Plugin Adapter (`hosts/claude-code`)

Connects `vimo-kit` to Claude Code via `.claude-plugin/plugin.json` and `.mcp.json`.

## Setup

### Option A: Project MCP + Skill
1. Copy `hosts/claude-code/.mcp.json` to your project root (or merge the `vimo-kit` entry into your existing `.mcp.json`).
2. Copy `hosts/skill/vimo-director/` into `.claude/skills/vimo-director/`.

### Option B: CLI-Only Mode
If you prefer shell commands without MCP, install `vimo-kit` globally or invoke via `npx vimo-kit <command>` and point Claude Code at `hosts/skill/vimo-director/SKILL.md`.

## Verification

Run in Claude Code:
```text
Check my vimo-kit environment using doctor (or `vimo doctor`), then list available styles with `vimo catalog --kind style`.
```
