import React from "react";
import { Easing, random } from "remotion";

export interface IgniteResult {
  /** Normalized luminous intensity (0 to ~1.35 during flare). */
  on: number;
  /** Radius multiplier from 0 to 1. */
  k: number;
}

/**
 * Ignition curve: flares brightly at `t0`, settles into a subtle flickering steady state,
 * and optionally extinguishes starting at `off`.
 */
export const ignite = (
  t: number,
  t0: number,
  dur = 0.8,
  off?: number,
  offDur = 0.6,
): IgniteResult => {
  const u = Math.max(0, Math.min(1, (t - t0) / dur));
  if (u <= 0) return { on: 0, k: 0 };
  const grow = Easing.out(Easing.cubic)(u);
  const flare = Math.sin(Math.min(1, u * 1.6) * Math.PI) * 0.35;
  const flicker = 0.04 * Math.sin(t * 13 + t0) + 0.03 * Math.sin(t * 7.3);
  const fade = off === undefined ? 1 : 1 - Math.max(0, Math.min(1, (t - off) / offDur));
  return {
    on: Math.max(0, (Math.min(1, grow * 1.2) + flare + flicker) * fade),
    k: (0.35 + 0.65 * grow) * fade,
  };
};

export interface FlowAlongProps {
  /** Polyline vertices in SVG pixel coordinates. */
  points: [number, number][];
  /** Current time in seconds. */
  t: number;
  /** Fraction of path currently unlocked (0 to 1). */
  reach?: number;
  /** Number of concurrent glowing particles. */
  count?: number;
  /** Travel speed in pixels per second. */
  speed?: number;
  size?: number;
  /** RGB triplet string, e.g. "255,208,138". */
  color?: string;
  opacity?: number;
  seed?: string;
}

/** Luminous particles with short comet tails flowing along an SVG polyline. */
export const FlowAlong: React.FC<FlowAlongProps> = ({
  points,
  t,
  reach = 1,
  count = 6,
  speed = 260,
  size = 4,
  color = "255,208,138",
  opacity = 1,
  seed = "flow",
}) => {
  if (points.length < 2 || opacity <= 0 || reach <= 0) return null;
  const segs = points.slice(1).map((p, i) => {
    const a = points[i];
    return { a, b: p, len: Math.hypot(p[0] - a[0], p[1] - a[1]) };
  });
  const total = segs.reduce((s, x) => s + x.len, 0);
  const at = (d: number): [number, number] => {
    let rest = Math.max(0, Math.min(total, d));
    for (const s of segs) {
      if (rest <= s.len) {
        const k = s.len ? rest / s.len : 0;
        return [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k];
      }
      rest -= s.len;
    }
    return points[points.length - 1];
  };
  const limit = total * reach;
  const gap = total / count;
  const id = `flow-${seed}`;

  return (
    <g opacity={opacity}>
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor={`rgb(${color})`} stopOpacity={1} />
          <stop offset="0.35" stopColor={`rgb(${color})`} stopOpacity={0.55} />
          <stop offset="1" stopColor={`rgb(${color})`} stopOpacity={0} />
        </radialGradient>
      </defs>
      {new Array(count).fill(0).map((_, i) => {
        const jitter = random(`${seed}-${i}`) * gap * 0.5;
        const d = (t * speed + i * gap + jitter) % total;
        if (d > limit) return null;
        const edge = Math.min(1, d / 60, (limit - d) / 60);
        const head = at(d);
        const tail = at(d - size * 7);
        return (
          <g key={i} opacity={Math.max(0, edge)}>
            <line
              x1={tail[0]}
              y1={tail[1]}
              x2={head[0]}
              y2={head[1]}
              stroke={`rgba(${color},0.55)`}
              strokeWidth={size * 0.7}
              strokeLinecap="round"
            />
            <circle cx={head[0]} cy={head[1]} r={size * 3.2} fill={`url(#${id})`} />
          </g>
        );
      })}
    </g>
  );
};
