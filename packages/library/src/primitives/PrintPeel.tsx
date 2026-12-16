import type { ReactNode } from "react";
import type { Palette } from "@vimo-kit/runtime/public";

export interface PrintPeelProps {
  w: number;
  h: number;
  palette: Palette;
  /** Paper peel reveal progress in [0, 1]. */
  peel?: number;
  children: ReactNode;
}

/**
 * Reveals child artwork progressively as a printed sheet peels away, with a dynamic curled paper fold along the edge.
 */
export function PrintPeel({
  w,
  h,
  palette,
  peel: raw = 0.5,
  children,
}: PrintPeelProps) {
  const peel = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const edge = peel * 100;

  return (
    <div style={{ width: w, height: h, position: "relative", overflow: "hidden" }}>
      <div style={{ height: "100%", clipPath: `inset(0 ${100 - edge}% 0 0)` }}>{children}</div>
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: `${edge}%`,
          width: w * 0.07 * Math.sin(peel * Math.PI),
          background: `linear-gradient(90deg,${palette.muted},${palette.surface})`,
        }}
      />
    </div>
  );
}
