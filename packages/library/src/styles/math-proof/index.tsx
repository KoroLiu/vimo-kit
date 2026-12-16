import React, { type ReactNode } from "react";
import type { Palette, StyleDrawSlots } from "@vimo-kit/runtime/public";

export type NotationRole = "text" | "event" | "scope" | "muted";

const ROLE_KEY: Record<NotationRole, keyof Palette> = {
  text: "ink",
  event: "accent",
  scope: "accent2",
  muted: "muted",
};

const MATH_FONT = '"Cambria Math", "Georgia", "Noto Serif", serif';

/** Clean dark-slate SVG background rectangle. */
export function SlateBackdrop({
  width,
  height,
  palette,
}: {
  width: number;
  height: number;
  palette: Palette;
}) {
  return <rect width={width} height={height} fill={palette.bg} />;
}

/** Color-coded mathematical symbol or label rendered in mathematical serif typography. */
export function MathSymbol({
  x,
  y,
  size,
  palette,
  role = "text",
  anchor = "start",
  children,
}: {
  x: number;
  y: number;
  size: number;
  palette: Palette;
  role?: NotationRole;
  anchor?: "start" | "middle" | "end";
  children: ReactNode;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fill={palette[ROLE_KEY[role]]}
      fontSize={size}
      fontFamily={MATH_FONT}
    >
      {children}
    </text>
  );
}

/** Sample-space point distinguishing marked events by both amber fill and an inner diamond. */
export function SamplePoint({
  x,
  y,
  r,
  marked,
  opacity = 1,
  palette,
}: {
  x: number;
  y: number;
  r: number;
  marked: boolean;
  opacity?: number;
  palette: Palette;
}) {
  return (
    <g transform={`translate(${x} ${y})`} opacity={opacity}>
      <circle
        r={r}
        fill={marked ? palette.accent : palette.surface}
        stroke={marked ? palette.accent : palette.muted}
        strokeWidth={1.8}
      />
      {marked ? (
        <path
          d={`M 0 ${-r * 0.44} l ${r * 0.38} ${r * 0.45} l ${-r * 0.38} ${r * 0.45} l ${-r * 0.38} ${-r * 0.45} Z`}
          fill={palette.bg}
        />
      ) : null}
    </g>
  );
}

/** Animated cyan scope frame traced cleanly around an active subset or expression. */
export function ScopeFrame({
  x,
  y,
  width,
  height,
  palette,
  progress = 1,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  palette: Palette;
  progress?: number;
}) {
  return (
    <g opacity={progress}>
      <rect x={x} y={y} width={width} height={height} rx={6} fill={palette.accent2} fillOpacity={0.07} />
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={6}
        fill="none"
        stroke={palette.accent2}
        strokeWidth={2}
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset={1 - progress}
      />
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: ({ width, height, palette }) => (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      <SlateBackdrop width={width} height={height} palette={palette} />
    </svg>
  ),
  headline: ({ text, fontSize, color, progress }) => (
    <span style={{ fontFamily: MATH_FONT, fontSize, color, opacity: progress }}>{text}</span>
  ),
  point: ({ x, y, r, active, palette, progress }) => (
    <SamplePoint x={x} y={y} r={r} palette={palette} marked={Boolean(active)} opacity={progress} />
  ),
  emphasis: ({ width, height, palette, progress }) => (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      <ScopeFrame
        x={1}
        y={1}
        width={Math.max(0, width - 2)}
        height={Math.max(0, height - 2)}
        palette={palette}
        progress={progress}
      />
    </svg>
  ),
};
