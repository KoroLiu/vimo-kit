import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  glowStrength,
  strokeWidth,
  useContract,
  withAlpha,
  type Palette,
} from "@vimo-kit/runtime/public";

const GROW_FRAMES = 22;
const SURGE_UP = 5;
const SURGE_DOWN = 15;

export type Point2D = [number, number];

function sampleArc(a: Point2D, b: Point2D, bend: number, steps = 48): Point2D[] {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const ctrl: Point2D = [mx - dy * bend, my + dx * bend];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    return [
      u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1],
    ] as Point2D;
  });
}

const SingleArc: React.FC<{
  from: Point2D;
  to: Point2D;
  bend: number;
  startFrame: number;
  color: string;
  coreColor: string;
  dissipate: boolean;
}> = ({ from, to, bend, startFrame, color, coreColor, dissipate }) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = fps / 30;
  const p = interpolate(frame, [startFrame, startFrame + GROW_FRAMES * k], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.55, 0, 0.25, 1),
  });
  if (p <= 0) return null;

  const pts = sampleArc(from, to, bend);
  const n = Math.max(1, Math.round(p * (pts.length - 1)));
  const traveled = pts.slice(0, n + 1);
  const head = traveled[traveled.length - 1];
  const width = Math.max(2, strokeWidth(contract, 3));
  const glow = Math.min(1, glowStrength(contract, 1));
  const afterArrival = (frame - startFrame - GROW_FRAMES * k) / k;
  const fade = dissipate
    ? interpolate(afterArrival, [4, 18], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;
  const ring = interpolate(afterArrival, [0, 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const d = traveled
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join("");

  const segments: React.ReactNode[] = [];
  for (let i = 1; i < traveled.length; i++) {
    const a = traveled[i - 1];
    const b = traveled[i];
    const w = Math.pow(i / traveled.length, 1.6);
    segments.push(
      <line
        key={i}
        x1={a[0]}
        y1={a[1]}
        x2={b[0]}
        y2={b[1]}
        stroke={coreColor}
        strokeOpacity={(0.25 + 0.75 * w) * (1 - fade)}
        strokeWidth={width}
        strokeLinecap="round"
      />,
    );
  }

  return (
    <g>
      {glow > 0 ? (
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeOpacity={0.35 * glow * (1 - fade)}
          strokeWidth={width * 4}
          strokeLinecap="round"
          style={{ filter: `blur(${6 * glow}px)` }}
        />
      ) : null}
      {segments}
      {fade > 0 ? (
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeOpacity={0.6 * fade}
          strokeWidth={width * 0.7}
          strokeDasharray={`${width} ${width * 4}`}
        />
      ) : null}
      <circle cx={from[0]} cy={from[1]} r={width * 2.2} fill={color} />
      {p < 1 ? (
        <circle
          cx={head[0]}
          cy={head[1]}
          r={width * 2.6}
          fill={coreColor}
          style={glow > 0 ? { filter: `drop-shadow(0 0 ${10 * glow}px ${color})` } : undefined}
        />
      ) : (
        <circle cx={to[0]} cy={to[1]} r={width * 2.6} fill={color} />
      )}
      {afterArrival >= 0 && ring < 1 ? (
        <circle
          cx={to[0]}
          cy={to[1]}
          r={width * 3 + 60 * ring}
          fill="none"
          stroke={color}
          strokeOpacity={1 - ring}
          strokeWidth={Math.max(1.5, strokeWidth(contract, 2))}
        />
      ) : null}
    </g>
  );
};

export interface FlylineProps {
  from: Point2D;
  to: Point2D;
  /** Launch time in seconds. */
  start: number;
  /** Arc curvature as a fraction of endpoint distance (positive curves left, negative right). */
  bend?: number;
  color?: string;
  palette: Palette;
}

/** Animated Bezier flyline arc with glowing comet head and arrival shockwave ring. */
export const Flyline: React.FC<FlylineProps> = ({
  from,
  to,
  start,
  bend = 0.25,
  color,
  palette,
}) => {
  const { width, height, fps } = useVideoConfig();
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <SingleArc
        from={from}
        to={to}
        bend={bend}
        startFrame={start * fps}
        color={color ?? palette.accent}
        coreColor={palette.ink}
        dissipate={false}
      />
    </svg>
  );
};

export interface LightRelayProps {
  /** Sequence of node centers in canvas coordinates. */
  points: Point2D[];
  /** Arrival times in seconds for each hop (length = points.length - 1). */
  times: number[];
  palette: Palette;
  orbSize?: number;
}

/** Multi-hop flyline relay where each node's backdrop orb surges on arrival. */
export const LightRelay: React.FC<LightRelayProps> = ({
  points,
  times,
  palette,
  orbSize = 760,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const k = fps / 30;
  const glow = Math.min(1, glowStrength(contract, 1));
  const colors = [palette.accent, palette.accent2, palette.accent3];

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {glow > 0
        ? points.map(([x, y], i) => {
            const arriveFrame = i === 0 ? 0 : times[i - 1] * fps;
            const t = (frame - arriveFrame) / k;
            const surge =
              t < 0
                ? 0
                : t < SURGE_UP
                  ? t / SURGE_UP
                  : Math.max(0, 1 - (t - SURGE_UP) / SURGE_DOWN);
            const base = i === 0 || frame >= arriveFrame ? 1 : 0.45;
            const d = orbSize * (height / 1080) * (1 + 0.12 * surge);
            const driftX = Math.sin((frame / fps) * 0.5 + i) * 18;
            const driftY = Math.cos((frame / fps) * 0.4 + i * 2) * 14;
            const col = colors[i % 3];
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: x - d / 2 + driftX,
                  top: y - d / 2 + driftY,
                  width: d,
                  height: d,
                  borderRadius: "50%",
                  mixBlendMode: "screen",
                  background: `radial-gradient(circle, ${withAlpha(col, 0.3 * glow * base * (1 + 1.6 * surge))} 0%, ${withAlpha(col, 0)} 65%)`,
                }}
              />
            );
          })
        : null}
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {times.slice(0, Math.max(0, points.length - 1)).map((s, i) => (
          <SingleArc
            key={i}
            from={points[i]}
            to={points[i + 1]}
            bend={i % 2 ? 0.22 : -0.22}
            startFrame={s * fps - GROW_FRAMES * k}
            color={colors[(i + 1) % 3]}
            coreColor={palette.ink}
            dissipate
          />
        ))}
      </svg>
    </div>
  );
};
