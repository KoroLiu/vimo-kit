# Custom Shot Authoring Guide (`shots/Sxx.tsx`)

Write a custom `.tsx` shot when your visual metaphor goes beyond the 25 built-in motions. Custom shots are type-checked by `vimo check` (`tsc --noEmit` against `vimo-env.d.ts`) and executed inside an isolated headless Chrome sandbox during `vimo gate` and `vimo render`.

## 1. Component Contract

Export a default React component accepting `CustomShotProps`:

```tsx
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  getSafeArea,
  seededRandom,
  useContract,
  useDrawSlots,
  type CustomShotProps,
} from "vimo-kit/runtime";

export default function ShotS01({ palette, aspect, sentences, seconds }: CustomShotProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const contract = useContract();
  const slots = useDrawSlots();
  const safe = getSafeArea(aspect);

  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 140 } });
  const drift = interpolate(frame, [0, Math.max(1, Math.round(seconds * fps))], [0, -14], CLAMP);

  return (
    <AbsoluteFill
      style={{
        paddingTop: safe.top,
        paddingBottom: safe.bottom,
        paddingLeft: safe.left,
        paddingRight: safe.right,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        transform: `translateY(${drift}px)`,
      }}
    >
      <div style={{ transform: `scale(${0.92 + 0.08 * enter})` }}>
        {slots.headline({
          text: "Deterministic Visuals",
          fontSize: aspect === "9:16" ? 56 : 72,
          color: palette.ink,
          progress: enter,
          seed: Math.floor(seededRandom(42) * 1000),
        })}
      </div>
    </AbsoluteFill>
  );
}
```

## 2. Allowed Virtual Modules

Custom shots may **only** import from these allowlisted specifiers:
- `react`
- `remotion` (safe subset — audio/video/network loaders are blocked in sandbox)
- `roughjs`
- `p5.brush/standalone`
- `vimo-kit/runtime` — `useContract`, `useDrawSlots`, `getSafeArea`, `SubjectImage`, `Canvas2D`, `seededRandom`, `CLAMP`, `withAlpha`, `mixHex`, `contractSpring`, `contractFont`, `cardStyle`, etc.
- `vimo-kit/primitives` — `Stage`, `TitleCard`, `CountUp`, `Chip`, `VerdictStamp`, `CameraMove`, `MultiplaneStage`, `Flyline`, `Callout`, `Odometer`, etc.
- `vimo-kit/parts` — `Graphic`, `Character`, `PosedCharacter`, `Arrow`, `CrowdRow`, `GaugePart`, `WaveformPart`, etc.
- `vimo-kit/styles` — style-specific craft helpers (inspect via `vimo describe style <id>`).
- `vimo-kit/motions` — compose or wrap built-in motion components.
- `vimo-kit/effects` — visual effect helpers.

Never import from Node built-ins (`fs`, `path`, `child_process`, `http`), relative parent paths (`../`), or arbitrary npm packages.

## 3. Sandbox & Determinism Rules

`vimo check` statically blocks non-deterministic or unsafe constructs:
- **Blocked timing/randomness**: `Math.random()`, `Date`, `Date.now()`, `performance.now()`, `requestAnimationFrame`, `setTimeout`, `setInterval`.
- **Blocked network/DOM escape**: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `window.open`, `location`, `document.cookie`, `eval`, `Function`.
- **Use instead**:
  - `useCurrentFrame()` and `useVideoConfig()` for all motion.
  - `seededRandom(seed)` from `vimo-kit/runtime` for deterministic procedural variation.
  - `<SubjectImage assetKey="..." />` for imported project images (never external `https://` URLs).

## 4. Layout Hygiene

- Always respect `getSafeArea(aspect)` so text never touches frame edges (`edge_crowding`) or overlaps the subtitle band (`subtitle_overlap`).
- Keep body labels >= 24 px (16:9) / >= 26 px (9:16) to avoid `text_too_small`.
- Use `palette.ink` / `palette.accent` against `palette.bg` / `palette.surface` for reliable contrast.
- Mark purely decorative stage chrome with `data-vimo-stage-decor="true"` only if writing a stage wrapper; never leak raw debug text onto the canvas.
