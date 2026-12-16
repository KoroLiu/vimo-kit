# Antigravity Plugin Adapter (`hosts/antigravity`)

Native Antigravity plugin bundle for `vimo-kit` following the Antigravity plugin layout (`plugin.json`, `mcp_config.json`, `rules/AGENTS.md`, `skills/vimo-director/SKILL.md`).

## Installation

Copy this directory into your workspace or global Antigravity plugins folder:

```bash
# Workspace install
cp -r hosts/antigravity .agents/plugins/vimo-kit
```

Or install directly via the Antigravity CLI when published:

```bash
agy plugin install ./hosts/antigravity
```

## Skill Sync Note

`hosts/antigravity/skills/vimo-director/SKILL.md` is kept in sync with the canonical skill at `hosts/skill/vimo-director/SKILL.md`. Update the canonical skill first and copy it here whenever the workflow changes.
