# Gemini CLI Extension Adapter (`hosts/gemini-cli`)

Connects `vimo-kit` to Gemini CLI using `gemini-extension.json`.

## Setup

Install as a local extension from this repository:

```bash
gemini extensions install ./hosts/gemini-cli
```

Or copy `hosts/skill/vimo-director/` into your Gemini CLI skills folder and merge the `mcpServers.vimo-kit` block from `gemini-extension.json` into `~/.gemini/settings.json`.

## Multimodal Advantage

Gemini CLI can directly inspect the 6x6 `contactSheetPath` PNG returned by `vimo gate` alongside the structured `defects[]` list for fast visual and layout refinement.
