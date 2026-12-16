// Adapted from Lemo-Opuscar by Lemomo (LemoLab), upstream scratch-film/demo/js/base.js (MIT).
// Renders a frame-driven multi-bristle dyed brush underline SVG overlay.
import { random, useCurrentFrame, useVideoConfig } from "remotion";
import type { Palette } from "@vimo-kit/runtime/public";

export interface BrushHighlightProps {
  palette: Palette;
  startFrame?: number;
  durationSec?: number;
  seed?: string;
}

export function BrushHighlight({
  palette,
  startFrame = 0,
  durationSec = 0.8,
  seed = "brush-highlight",
}: BrushHighlightProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = Math.max(0, Math.min(1, (frame - startFrame) / Math.max(1, durationSec * fps)));

  // Individual bristle strands fan out in the middle and taper at both ends; progress drives the leading edge.
  const marks = Array.from({ length: 9 }, (_, k) => {
    const start = random(`${seed}start${k}`) * 0.08;
    const end = Math.min(progress, 1 - random(`${seed}end${k}`) * 0.1);
    if (end <= start) return null;
    const offset = (k / 8 - 0.5) * 5 + (random(`${seed}offset${k}`) - 0.5) * 0.8;
    const points = Array.from({ length: 41 }, (_, i) => {
      const u = start + ((end - start) * i) / 40;
      const y = 11 - 2 * Math.sin(Math.PI * u) + offset * (0.4 + 0.6 * Math.sin(Math.PI * u));
      return `${6 + 88 * u},${y}`;
    }).join(" ");
    return (
      <polyline
        key={k}
        points={points}
        strokeWidth={0.65 + random(`${seed}w${k}`) * 0.55}
        opacity={0.35 + random(`${seed}a${k}`) * 0.5}
      />
    );
  });

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 20"
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      fill="none"
      stroke={palette.accent}
      strokeLinecap="round"
    >
      {marks}
    </svg>
  );
}
