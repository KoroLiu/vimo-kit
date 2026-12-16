import React from "react";
import { AbsoluteFill, Easing, useCurrentFrame, useVideoConfig } from "remotion";

export interface ZoomLayerProps {
  role: "from" | "to";
  mode: "dive" | "pull";
  /** Transition start time in seconds (in parent composition timeline). */
  start: number;
  /** Transition duration in seconds (typically 0.8-1.2). */
  dur?: number;
  /** Focal point X coordinate in pixels. */
  x: number;
  /** Focal point Y coordinate in pixels. */
  y: number;
  /** Zoom magnification factor. */
  depth?: number;
  children: React.ReactNode;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

/**
 * Spatial dive-in / pull-out transition wrapper for pairing an outgoing (`role="from"`)
 * and incoming (`role="to"`) scene around a shared focal point `(x, y)`.
 */
export const ZoomLayer: React.FC<ZoomLayerProps> = ({
  role,
  mode,
  start,
  dur = 1,
  x,
  y,
  depth = 7,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const p = clamp01((frame / fps - start) / dur);
  const far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) * 1.15;
  const origin = `${x}px ${y}px`;
  let style: React.CSSProperties = {};

  if (role === "from" && p <= 0) {
    // Before transition starts: render outgoing scene untouched.
  } else if (mode === "dive") {
    if (role === "from") {
      const s = Math.exp(Math.log(depth) * Easing.in(Easing.quad)(p));
      style = {
        transform: `scale(${s})`,
        transformOrigin: origin,
        opacity: 1 - seg(p, 0.6, 0.95),
        filter: `blur(${2 * seg(p, 0.5, 1)}px)`,
      };
    } else {
      const r = far * Easing.inOut(Easing.cubic)(seg(p, 0.45, 1));
      const s = Math.exp(Math.log(1.25) * (1 - Easing.out(Easing.cubic)(seg(p, 0.45, 1))));
      const mask = `radial-gradient(circle ${Math.max(1, r)}px at ${x}px ${y}px, #000 0%, #000 70%, transparent 100%)`;
      style =
        p >= 1
          ? {}
          : {
              transform: `scale(${s})`,
              transformOrigin: origin,
              WebkitMaskImage: mask,
              maskImage: mask,
              opacity: p <= 0.45 ? 0 : 1,
            };
    }
  } else if (role === "from") {
    const e = Easing.inOut(Easing.cubic)(p);
    const s = Math.exp(Math.log(1 / depth) * e);
    const r = far * s * 0.5 * (1 - seg(p, 0.85, 1));
    const mask = `radial-gradient(circle ${Math.max(1, r)}px at ${x}px ${y}px, #000 0%, #000 70%, transparent 100%)`;
    style = {
      transform: `scale(${s})`,
      transformOrigin: origin,
      WebkitMaskImage: mask,
      maskImage: mask,
      opacity: 1 - seg(p, 0.8, 1),
    };
  } else {
    const s = Math.exp(Math.log(1.35) * (1 - Easing.out(Easing.cubic)(p)));
    style =
      p >= 1
        ? {}
        : {
            transform: `scale(${s})`,
            transformOrigin: origin,
            opacity: seg(p, 0.1, 0.6),
          };
  }

  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
};
