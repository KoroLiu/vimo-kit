import React from "react";
import { random } from "remotion";
import type { Palette } from "@vimo-kit/runtime/public";
import { Graphic } from "./Graphic";
import type { VectorShape } from "./types";

const WING_ANGLE = 0.72; // radians
const TIP_OVERSHOOT = 0.16;

export interface ArrowPoint {
  x: number;
  y: number;
}

export interface ArrowShapeOptions {
  /** Shaft curve bow as a fraction of the distance between start and end (default 0.25). */
  curve?: number;
  /** Arrowhead wing length in pixels (auto-scaled if 0 or omitted). */
  wingLength?: number;
  /** Deterministic jitter seed. */
  seed?: string;
  /** Stroke width in pixels (default 8). */
  strokeWidth?: number;
}

/** Build a hand-drawn curved arrow VectorShape in canvas pixel coordinates from `from` to `to`. */
export function arrowShape(
  from: ArrowPoint,
  to: ArrowPoint,
  { curve = 0.25, wingLength = 0, seed = "arrow", strokeWidth = 8 }: ArrowShapeOptions = {},
): VectorShape {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / len, dx / len];
  const jitter = len * 0.06;

  const ctrl = (t: number, k: string): ArrowPoint => ({
    x: from.x + dx * t + nx * curve * len + (random(`${seed}-${k}-x`) * 2 - 1) * jitter,
    y: from.y + dy * t + ny * curve * len + (random(`${seed}-${k}-y`) * 2 - 1) * jitter,
  });

  const [c1, c2] = [ctrl(0.3, "1"), ctrl(0.7, "2")];
  const wing = wingLength || Math.max(len * 0.12, strokeWidth * 2.6);
  const backLen = Math.hypot(c2.x - to.x, c2.y - to.y) || 1;
  const [bx, by] = [(c2.x - to.x) / backLen, (c2.y - to.y) / backLen];

  const wingTip = (angle: number): ArrowPoint => ({
    x: to.x + wing * (bx * Math.cos(angle) - by * Math.sin(angle)),
    y: to.y + wing * (bx * Math.sin(angle) + by * Math.cos(angle)),
  });
  const tip: ArrowPoint = {
    x: to.x - bx * wing * TIP_OVERSHOOT,
    y: to.y - by * wing * TIP_OVERSHOOT,
  };
  const [leftWing, rightWing] = [wingTip(WING_ANGLE), wingTip(-WING_ANGLE)];

  const fmt = (p: ArrowPoint) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  const xs = [from.x, to.x, c1.x, c2.x, leftWing.x, rightWing.x];
  const ys = [from.y, to.y, c1.y, c2.y, leftWing.y, rightWing.y];
  const pad = strokeWidth * 2;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;

  return {
    viewBox: [x0, y0, Math.max(...xs) + pad - x0, Math.max(...ys) + pad - y0],
    strokeWidth,
    layers: [
      { role: "stroke", d: `M${fmt(from)}C${fmt(c1)} ${fmt(c2)} ${fmt(to)}` },
      { role: "stroke", d: `M${fmt(leftWing)}L${fmt(tip)}L${fmt(rightWing)}` },
    ],
  };
}

export interface ArrowProps {
  from: ArrowPoint;
  to: ArrowPoint;
  palette: Palette;
  progress?: number;
  curve?: number;
  strokeWidth?: number;
  seed?: string;
  width?: number;
  height?: number;
}

/** Style-aware curved pointer arrow positioned in canvas coordinates from `from` to `to`. */
export function Arrow({
  from,
  to,
  palette,
  progress = 1,
  curve,
  strokeWidth,
  seed,
  width = 1920,
  height = 1080,
}: ArrowProps) {
  const shape = arrowShape(from, to, { curve, strokeWidth, seed });
  const [x0, y0, w, h] = shape.viewBox;
  return (
    <Graphic
      shape={shape}
      width={w}
      height={h}
      palette={palette}
      progress={progress}
      style={{ position: "absolute", left: x0, top: y0, maxWidth: width, maxHeight: height }}
    />
  );
}
