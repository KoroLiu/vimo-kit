import { createElement, useLayoutEffect, useRef, type CSSProperties } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

export const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Current playback time in seconds, optionally quantized for stepped stop-motion styles. */
export function useTimeSeconds(stepsPerSecond?: number): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  return stepsPerSecond ? Math.floor(t * stepsPerSecond) / stepsPerSecond : t;
}

/** Normalized 0..1 progress from `start` over `duration` seconds with configurable easing. */
export function phaseProgress(
  t: number,
  start: number,
  duration: number,
  easing: (x: number) => number = Easing.out(Easing.cubic),
): number {
  if (duration <= 0) return t >= start ? 1 : 0;
  return interpolate(t, [start, start + duration], [0, 1], { ...CLAMP, easing });
}

/** Deterministic FNV-1a seeded PRNG returning [0, 1). Identical seed always produces identical output. */
export function seededRandom(seed: number | string): number {
  let h = 2166136261;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h += h << 13;
  h ^= h >>> 7;
  h += h << 3;
  h ^= h >>> 17;
  h += h << 5;
  return ((h >>> 0) % 100000) / 100000;
}

/** Convert "#RRGGBB" + alpha into an rgba() CSS string. */
export function withAlpha(hex: string, alpha: number): string {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Tint "#RRGGBB" toward white (`alpha` = weight of original color, opaque output for multiply blends). */
export function tintTowardWhite(hex: string, alpha: number): string {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  const blend = (v: number) => Math.round(255 - (255 - v) * alpha);
  return `rgb(${blend((n >> 16) & 255)},${blend((n >> 8) & 255)},${blend(n & 255)})`;
}

/** Linearly blend two "#RRGGBB" colors (`ratio=0` => hexA, `ratio=1` => hexB). */
export function mixHex(hexA: string, hexB: string, ratio: number): string {
  const na = Number.parseInt(hexA.startsWith("#") ? hexA.slice(1) : hexA, 16);
  const nb = Number.parseInt(hexB.startsWith("#") ? hexB.slice(1) : hexB, 16);
  const lerp = (va: number, vb: number) => Math.round(va + (vb - va) * ratio);
  return `rgb(${lerp((na >> 16) & 255, (nb >> 16) & 255)},${lerp((na >> 8) & 255, (nb >> 8) & 255)},${lerp(na & 255, nb & 255)})`;
}

export interface Canvas2DProps {
  x?: number;
  y?: number;
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, seconds: number, width: number, height: number) => void;
  /** Resolution scale factor (0 < resolution <= 1). Soft/blurry textures can use 0.5 for faster renders. */
  resolution?: number;
  style?: CSSProperties;
}

/**
 * Deterministic frame-driven Canvas 2D surface.
 * Clears and redraws from scratch on every frame so output depends strictly on frame number.
 */
export function Canvas2D({
  x = 0,
  y = 0,
  width,
  height,
  draw,
  resolution = 1,
  style,
}: Canvas2DProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const w = Math.max(1, Math.round(width * resolution));
  const h = Math.max(1, Math.round(height * resolution));
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
    drawRef.current(ctx, frame / fps, width, height);
  }, [frame, fps, w, h, width, height, resolution]);

  return createElement("canvas", {
    ref,
    width: w,
    height: h,
    style: { position: "absolute", left: x, top: y, width, height, ...style },
  });
}

export interface CrackLine {
  points: Array<[number, number]>;
  width: number;
  start: number;
  end: number;
}

export interface CrackOptions {
  branches?: number;
  jitter?: number;
  segmentLength?: number;
  width?: number;
}

/** Generate deterministic branching crack geometry from (x, y) along `angleRad`. */
export function generateCracks(
  seed: number | string,
  x: number,
  y: number,
  angleRad: number,
  length: number,
  options: CrackOptions = {},
): CrackLine[] {
  const { branches = 4, jitter = 0.45, segmentLength = 12, width = 3 } = options;
  const out: CrackLine[] = [];

  const grow = (
    sx: number,
    sy: number,
    angle: number,
    remaining: number,
    start: number,
    strokeW: number,
    depth: number,
    tag: string,
  ) => {
    const points: Array<[number, number]> = [[sx, sy]];
    let cx = sx;
    let cy = sy;
    let a = angle;
    const n = Math.max(2, Math.round(remaining / segmentLength));
    for (let i = 1; i <= n; i++) {
      a += (seededRandom(`${seed}${tag}a${i}`) - 0.5) * jitter;
      cx += Math.cos(a) * segmentLength;
      cy += Math.sin(a) * segmentLength;
      points.push([cx, cy]);
      if (depth < branches && i > 2 && i < n - 1 && seededRandom(`${seed}${tag}b${i}`) < 0.12) {
        const offset =
          (seededRandom(`${seed}${tag}d${i}`) > 0.5 ? 1 : -1) *
          (0.5 + seededRandom(`${seed}${tag}m${i}`) * 0.6);
        grow(
          cx,
          cy,
          a + offset,
          (n - i) * segmentLength * (0.35 + seededRandom(`${seed}${tag}l${i}`) * 0.4),
          start + ((1 - start) * i) / n,
          strokeW * 0.6,
          depth + 1,
          `${tag}-${i}`,
        );
      }
    }
    out.push({ points, width: strokeW, start, end: Math.min(1, start + (1 - start) * 0.9) });
  };

  grow(x, y, angleRad, length, 0, width, 0, "main");
  return out;
}

/** Slice a crack line up to overall growth progress `p` (0..1). */
export function crackPrefix(line: CrackLine, p: number): Array<[number, number]> {
  if (p <= line.start) return [];
  const k = Math.min(1, (p - line.start) / Math.max(0.001, line.end - line.start));
  const n = line.points.length;
  const pos = k * (n - 1);
  const idx = Math.floor(pos);
  const pts = line.points.slice(0, idx + 1);
  if (idx < n - 1) {
    const frac = pos - idx;
    const [ax, ay] = line.points[idx];
    const [bx, by] = line.points[idx + 1];
    pts.push([ax + (bx - ax) * frac, ay + (by - ay) * frac]);
  }
  return pts;
}

/** Convert polyline points into an SVG path string. */
export function polylinePath(points: Array<[number, number]>): string {
  return points.length
    ? `M${points.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join("L")}`
    : "";
}

/** Sample a Catmull-Rom spline passing through `points`. */
export function smoothCurve(
  points: Array<[number, number]>,
  stepsPerSegment = 24,
): Array<[number, number]> {
  if (points.length < 2) return points;
  const out: Array<[number, number]> = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let k = 1; k <= stepsPerSegment; k++) {
      const t = k / stepsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const evalAxis = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      out.push([evalAxis(p0[0], p1[0], p2[0], p3[0]), evalAxis(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

/** Sample a polyline at normalized arc-length `progress` (0..1), returning traversed points, tip, and unit tangent. */
export function sampleCurveAt(
  points: Array<[number, number]>,
  progress: number,
): { traversed: Array<[number, number]>; tip: [number, number]; tangent: [number, number] } {
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(
      cumulative[i - 1] +
        Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]),
    );
  }
  const target = Math.max(0, Math.min(1, progress)) * (cumulative[cumulative.length - 1] || 0);
  const traversed: Array<[number, number]> = [];
  let tip: [number, number] = points[0] ?? [0, 0];
  let tangent: [number, number] = [1, 0];
  for (let i = 0; i < points.length; i++) {
    if (cumulative[i] <= target) {
      traversed.push(points[i]);
      tip = points[i];
      if (i > 0) {
        const dx = points[i][0] - points[i - 1][0];
        const dy = points[i][1] - points[i - 1][1];
        const len = Math.hypot(dx, dy);
        if (len > 0) tangent = [dx / len, dy / len];
      }
    } else {
      const a = points[i - 1];
      const b = points[i];
      const frac = (target - cumulative[i - 1]) / Math.max(1e-6, cumulative[i] - cumulative[i - 1]);
      tip = [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
      traversed.push(tip);
      break;
    }
  }
  return { traversed, tip, tangent };
}

/** Smooth 2D value noise returning [0, 1]. */
export function valueNoise(x: number, y: number, seed = 0): number {
  const hash = (i: number, j: number) => {
    let n = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractional Brownian motion (layered value noise) returning [0, 1]. */
export function fbmNoise(x: number, y: number, seed = 0, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 17) * amp;
    total += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / total;
}
