import React from "react";
import type { Palette } from "@vimo-kit/runtime/public";
import { Graphic } from "./Graphic";
import type { ShapeLayer, VectorShape } from "./types";

const START_ANGLE = -120; // degrees (0 = top center, clockwise positive)
const END_ANGLE = 120;

const polar = (r: number, deg: number): [number, number] => [
  100 + r * Math.sin((deg * Math.PI) / 180),
  100 - r * Math.cos((deg * Math.PI) / 180),
];

const arcPath = (r: number, a: number, b: number): string => {
  const [x1, y1] = polar(r, a);
  const [x2, y2] = polar(r, b);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

/**
 * Build a semicircular dial gauge VectorShape (200x170 viewBox, center at 100, 100).
 * @param value Normalized reading in 0..1
 * @param ticks Number of major dial divisions (default 10)
 */
export function gaugeShape(value: number, ticks = 10): VectorShape {
  const v = Math.max(0, Math.min(1, value));
  const needleAngle = START_ANGLE + (END_ANGLE - START_ANGLE) * v;
  const layers: ShapeLayer[] = [];

  const band = (r1: number, r2: number, a: number, b: number) => {
    const [x1, y1] = polar(r2, a);
    const [x2, y2] = polar(r2, b);
    const [x3, y3] = polar(r1, b);
    const [x4, y4] = polar(r1, a);
    const large = b - a > 180 ? 1 : 0;
    return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r2} ${r2} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}L${x3.toFixed(2)} ${y3.toFixed(2)}A${r1} ${r1} 0 ${large} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}Z`;
  };

  layers.push({ role: "fill", d: band(62, 86, START_ANGLE, END_ANGLE) });
  if (v > 0.002) layers.push({ role: "accent", d: band(62, 86, START_ANGLE, needleAngle) });
  layers.push(
    { role: "stroke", d: arcPath(86, START_ANGLE, END_ANGLE) },
    { role: "stroke", d: arcPath(62, START_ANGLE, END_ANGLE) },
  );

  for (let i = 0; i <= ticks * 2; i++) {
    const deg = START_ANGLE + ((END_ANGLE - START_ANGLE) * i) / (ticks * 2);
    const [x1, y1] = polar(i % 2 ? 54 : 48, deg);
    const [x2, y2] = polar(58, deg);
    layers.push({ role: "stroke", d: `M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}` });
  }

  // Needle triangle and pivot cap
  const [tx, ty] = polar(80, needleAngle);
  const [lx, ly] = polar(5, needleAngle - 90);
  const [rx, ry] = polar(5, needleAngle + 90);
  layers.push({
    role: "ink",
    d: `M${lx.toFixed(2)} ${ly.toFixed(2)}L${tx.toFixed(2)} ${ty.toFixed(2)}L${rx.toFixed(2)} ${ry.toFixed(2)}Z`,
  });
  layers.push(
    { role: "ink", d: "M89 100a11 11 0 1 0 22 0a11 11 0 1 0 -22 0" },
    { role: "light", d: "M96 100a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" },
  );

  return { viewBox: [0, 0, 200, 170], strokeWidth: 2.2, layers };
}

export interface GaugePartProps {
  /** Normalized reading in 0..1. */
  value: number;
  ticks?: number;
  width: number;
  palette: Palette;
  progress?: number;
  seed?: number;
  style?: React.CSSProperties;
}

/** Style-aware dial gauge part rendered through the active theme's `graphic` DrawSlot. */
export function GaugePart({
  value,
  ticks,
  width,
  palette,
  progress = 1,
  seed = 1,
  style,
}: GaugePartProps) {
  const height = (width * 170) / 200;
  return (
    <div style={{ position: "relative", width, height, ...style }}>
      <Graphic
        shape={gaugeShape(value, ticks)}
        width={width}
        height={height}
        progress={progress}
        palette={palette}
        seed={seed}
      />
    </div>
  );
}
