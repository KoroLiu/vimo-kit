# Third-Party Notices & License Attributions

`vimo-kit`'s own source code is licensed under the **MIT License** (see [LICENSE](./LICENSE)).
However, `vimo-kit` depends on, adapts code from, or downloads on demand several third-party works that carry their own licenses. Please review every section below before commercial or organizational use.

---

## 1. Remotion License (IMPORTANT — Not MIT)

`vimo-kit` depends on `remotion`, `@remotion/bundler`, `@remotion/cli`, `@remotion/effects`, `@remotion/fonts`, `@remotion/motion-blur`, and `@remotion/renderer` (installed as standard npm dependencies, never pre-bundled or resold).

Remotion is dual-licensed under the **Remotion Free License** and **Remotion Company License** (Copyright © 2026 Remotion, https://www.remotion.dev):
- **Free License**: Available to individuals, non-profits, evaluating users, and for-profit organizations with up to 3 employees.
- **Company License**: Required for for-profit organizations with more than 3 employees (see https://www.remotion.pro/license).
- **Disallowed use**: Copying or modifying Remotion itself to sell, rent, license, relicense, or sublicense a derivative of Remotion is prohibited.

Full reference text: [LICENSES/REMOTION-LICENSE.md](./LICENSES/REMOTION-LICENSE.md).

---

## 2. Apache License 2.0 Attributions

### video-shotcraft
- **Copyright**: Copyright 2026 Wei Yihao
- **License**: Apache License, Version 2.0 ([LICENSES/APACHE-2.0-video-shotcraft.txt](./LICENSES/APACHE-2.0-video-shotcraft.txt))
- **Scope & Modifications**: Selected motion-design reference concepts and timing structures studied and re-implemented in TypeScript for `vimo-kit`'s bilingual runtime and motion templates, with English prop schemas, style-contract integration, and deterministic layout measurement added.

---

## 3. MIT-Licensed Upstream Projects & Dependencies

### Lemo-Opuscar (Code Only — Rule 4 MIT)
- **Repository**: https://github.com/lemomo-ai/lemo-opuscar
- **Copyright**: Copyright (c) 2026 Lemomo (LemoLab)
- **License**: MIT License for code ([LICENSES/MIT-lemo-opuscar.txt](./LICENSES/MIT-lemo-opuscar.txt))
- **Scope & Modifications**: Procedural canvas/SVG craft code from selected style demos (`ink-wash`, `briefing-board`, `paper-shadowbox`, `keynote-stage`, `teardown-callout`, `magnetic-whiteboard`, `ukiyo-woodblock`, `isometric-papercraft`) was rewritten in TypeScript for CPU-deterministic rendering and palette/contract injection. No CC BY-NC Markdown documentation, prompts, fonts, music, voice tracks, demo films, or third-party trademarks/characters were copied.

### Remocn
- **Copyright**: Copyright (c) 2026 Remocn
- **License**: MIT License ([LICENSES/MIT-remocn.txt](./LICENSES/MIT-remocn.txt))
- **Scope**: Chart and motion pattern inspiration adapted into `vimo-kit` English TypeScript components.

### Tabler Icons
- **Copyright**: Copyright (c) 2020-2026 Pawel Kuna
- **License**: MIT License ([LICENSES/MIT-tabler-icons.txt](./LICENSES/MIT-tabler-icons.txt))
- **Scope**: Vector icon path data in `packages/library/src/parts/`.

### Open Peeps / react-peeps
- **Design**: Open Peeps by Pablo Stanley (CC0 1.0 Public Domain)
- **Code**: Copyright (c) 2024 Florian Korner / Copyright (c) 2020-present Emre Cakir — MIT License ([LICENSES/MIT-open-peeps.txt](./LICENSES/MIT-open-peeps.txt))
- **Scope**: Vector character and avatar part shapes in `packages/library/src/parts/`.

### Core Runtime & Build Dependencies (MIT)
- **React & React DOM** — MIT License (Meta Platforms, Inc.)
- **roughjs** — MIT License (Preet Shihn)
- **p5.brush** — MIT License (Alejandro Campos Uribe)
- **@modelcontextprotocol/sdk** — MIT License (Anthropic, PBC / MCP contributors)
- **zod** — MIT License (Colin McDonnell)
- **TypeScript** — Apache License 2.0 (Microsoft Corporation)

---

## 4. SIL Open Font License 1.1 (On-Demand Fonts)

`vimo-kit` does **not** bundle multi-megabyte font binaries inside the npm package. Running `vimo fonts install` downloads open-source fonts on demand into the user cache directory with checksum verification:
- **Noto Sans / Noto Sans SC** (Google / Adobe, SIL Open Font License 1.1)
- **JetBrains Mono** (JetBrains s.r.o., SIL Open Font License 1.1)
- **Fusion Pixel** (TakWolf, SIL Open Font License 1.1)

Full license text: [LICENSES/OFL-1.1.txt](./LICENSES/OFL-1.1.txt).

---

## 5. Study References & Clean-Room Re-Implementations

Abstract motion-design techniques (timing curves, staging patterns, reveal choreography) are studied as craft concepts and re-implemented from scratch using neutral placeholder copy, original code, and zero copyrighted footage, screenshots, audio, or brand assets. If any rights holder believes an implementation infringes their protected expression, please open an issue for immediate review and removal.
