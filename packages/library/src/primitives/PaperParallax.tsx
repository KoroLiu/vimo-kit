import type { ReactNode } from "react";
import type { Palette } from "@vimo-kit/runtime/public";

export interface PaperParallaxProps {
  w: number;
  h: number;
  palette?: Palette;
  /** Normalized pan offset in [-1, 1]. */
  offset?: number;
  children: ReactNode;
  /** Depth multiplier controlling relative parallax displacement. */
  depth?: number;
}

/**
 * Applies a depth-proportional translation to a content layer so stacked planes create paper-cut parallax.
 */
export function PaperParallax({
  w,
  h,
  offset: raw = 0,
  children,
  depth = 1,
}: PaperParallaxProps) {
  const offset = Math.max(-1, Math.min(1, Number.isFinite(raw) ? raw : 0));
  return (
    <div style={{ width: w, height: h, position: "relative", overflow: "hidden" }}>
      <div
        style={{
          width: "100%",
          height: "100%",
          transform: `translate(${offset * depth * w * 0.12}px, ${offset * depth * h * -0.04}px)`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
