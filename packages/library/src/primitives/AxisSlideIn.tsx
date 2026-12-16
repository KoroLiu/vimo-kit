import type { ReactNode } from "react";
import type { Palette } from "@vimo-kit/runtime/public";

export interface AxisSlideInProps {
  w: number;
  h: number;
  children: ReactNode;
  palette?: Palette;
  /** Insertion progress in [0, 1]. */
  progress?: number;
  /** Unit/vector direction of travel [dx, dy]. */
  direction?: readonly [number, number];
  /** Optional socket/hole coordinates [x, y] enabling SVG axial insertion mode with dashed guide line. */
  socket?: readonly [number, number];
  /** Travel distance in axial mode (defaults to w * 0.25). */
  travel?: number;
}

/**
 * Slides a component into position along a directional axis, with either a two-stage settle (HTML mode)
 * or a cubic-eased axial socket insertion with a dashed alignment guide (SVG mode).
 */
export function AxisSlideIn({
  w,
  h,
  children,
  palette,
  progress: raw = 0.5,
  direction = [-1, 0],
  socket,
  travel,
}: AxisSlideInProps) {
  const t = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));

  if (!socket) {
    const offset = t < 0.72 ? 1 - (0.91 * t) / 0.72 : t < 0.82 ? 0.09 : 0.09 * (1 - (t - 0.82) / 0.18);
    return (
      <div style={{ width: w, height: h, position: "relative", overflow: "hidden" }}>
        <div
          style={{
            height: "100%",
            transform: `translate(${offset * direction[0] * w * 0.35}px,${offset * direction[1] * h * 0.35}px)`,
          }}
        >
          {children}
        </div>
      </div>
    );
  }

  // Axial mode: local x=0 is the socket opening with +x pointing outward; pass SVG part geometry with pin base at origin.
  // Cubic insertion easing adapted from Lemomo (LemoLab) Step Ten, film.js, MIT, f9e2042.
  const ease = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const distance = (1 - ease) * Math.max(0, travel ?? w * 0.25);
  const angle = (Math.atan2(direction[1], direction[0]) * 180) / Math.PI;
  const span = Math.hypot(w, h) * 2;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="100%">
      <g transform={`translate(${socket[0]} ${socket[1]}) rotate(${angle})`}>
        {distance > 0 && (
          <path
            d={`M0 0H${distance}`}
            fill="none"
            stroke={palette?.muted ?? "currentColor"}
            strokeDasharray="3 5"
          />
        )}
        <svg x={0} y={-span} width={span} height={2 * span} viewBox={`0 ${-span} ${span} ${2 * span}`} overflow="hidden">
          <g transform={`translate(${distance} 0)`}>{children}</g>
        </svg>
      </g>
    </svg>
  );
}
