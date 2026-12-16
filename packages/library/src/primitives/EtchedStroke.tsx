// Adapted from Lemo-Opuscar by Lemomo (LemoLab), upstream scratch-film/demo/js/base.js (MIT).
// Renders a frame-driven multi-pass scratched ink underline SVG overlay.
import type { ReactNode } from "react";
import { random, useCurrentFrame, useVideoConfig } from "remotion";
import type { Palette } from "@vimo-kit/runtime/public";

export interface EtchedStrokeProps {
  palette: Palette;
  startFrame?: number;
  durationSec?: number;
  seed?: string;
}

export function EtchedStroke({
  palette,
  startFrame = 0,
  durationSec = 0.8,
  seed = "etched-stroke",
}: EtchedStrokeProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = Math.max(0, Math.min(1, (frame - startFrame) / Math.max(1, durationSec * fps)));

  // Three offset passes with occasional needle skips; deterministic per seed so strokes stay stable as they reveal.
  const marks: ReactNode[] = [];
  for (let pass = 0; pass < 3; pass++) {
    const phase = random(seed + pass) * Math.PI * 2;
    for (let i = 0; i < 80 * progress; i++) {
      const t = i / 80;
      const id = `${seed}-${pass}-${i}`;
      if (random(id) < 0.035) continue;
      const x = 6 + t * 88;
      const y = 10 - 2 * Math.sin(Math.PI * t) + Math.sin(t * 6 + phase) * 0.5 + random(`${id}j`) * 0.45;
      marks.push(
        <path
          key={id}
          d={`M${x} ${y} l1.25 -0.1`}
          strokeWidth={(pass ? 0.52 : 1.1) * (0.8 + random(`${id}w`))}
          opacity={pass ? 0.65 : 0.95}
        />,
      );
    }
  }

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
