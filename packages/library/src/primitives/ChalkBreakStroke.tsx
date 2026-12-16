import { useId } from "react";
import type { Palette } from "@vimo-kit/runtime/public";

export interface ChalkBreakStrokeProps {
  w: number;
  h: number;
  palette: Palette;
  /** Stroke draw-on progress in [0, 1]. */
  progress?: number;
  /** SVG path string in 200x120 coordinates. */
  path?: string;
}

/**
 * Progressively draws a broken, dry-chalk multi-strand stroke along a caller-provided SVG path.
 */
export function ChalkBreakStroke({
  w,
  h,
  palette,
  progress: raw = 0.5,
  path = "M12 81Q45 22 78 61T147 46L185 32",
}: ChalkBreakStrokeProps) {
  const progress = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const mask = useId();

  return (
    <svg width={w} height={h} viewBox="0 0 200 120" fill="none">
      <defs>
        <mask
          id={mask}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="200"
          height="120"
          style={{ maskType: "alpha" }}
        >
          <path
            d={path}
            pathLength={1}
            stroke={palette.ink}
            strokeWidth={8}
            strokeDasharray="1 1"
            strokeDashoffset={1 - progress}
          />
        </mask>
      </defs>
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          transform={`translate(0 ${i * 0.55})`}
          stroke={i === 1 ? palette.accent : palette.ink}
          opacity={1 - i * 0.19}
        >
          <path
            d={path}
            pathLength={1}
            strokeDasharray={i === 0 ? ".018 .012" : ".008 .017"}
            strokeWidth={i === 1 ? 2.6 : 1.3}
            mask={`url(#${mask})`}
          />
        </g>
      ))}
    </svg>
  );
}
