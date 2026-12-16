// Etched Celluloid style: hand-scratched 35mm black-emulsion film strip with 12fps boil,
// multi-pass needle scratches, aniline dye washes, dense cross-hatching, and luminous tip sparks.
import { useId, type CSSProperties } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  Canvas2D,
  FONT_STACKS,
  mixHex,
  seededRandom,
  withAlpha,
  type AxisSlotProps,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type PointSlotProps,
  type StyleDrawSlots,
} from "@vimo-kit/runtime/public";

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));
const FILL_STYLE: CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function useBoilStep(rate = 12): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return Math.floor((frame / fps) * rate);
}

function refineSpline(pts: [number, number][], step = 5): [number, number][] {
  if (pts.length < 2) return pts.slice();
  if (pts.length === 2) {
    const d = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    const n = Math.max(1, Math.min(160, Math.ceil(d / step)));
    const out: [number, number][] = [];
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      out.push([
        pts[0][0] + (pts[1][0] - pts[0][0]) * u,
        pts[0][1] + (pts[1][1] - pts[0][1]) * u,
      ]);
    }
    return out;
  }
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(1, Math.min(120, Math.ceil(d / step)));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export interface EtchedBrushContext {
  ctx: CanvasRenderingContext2D;
  palette: Palette;
  stepIndex: number;
  width: number;
  height: number;
  scratch: (
    points: [number, number][],
    opts?: {
      width?: number;
      color?: string;
      alpha?: number;
      passes?: number;
      jitter?: number;
      solid?: boolean;
      tail?: boolean;
      seed?: number;
    },
  ) => void;
  dye: (
    points: [number, number][],
    opts?: { width?: number; color?: string; strands?: number; alpha?: number; seed?: number },
  ) => void;
  hatch: (
    polygon: [number, number][],
    color: string,
    opts?: {
      angle?: number;
      gap?: number;
      alpha?: number;
      passes?: number;
      overshoot?: number;
      seed?: number;
    },
  ) => void;
  tipSpark: (x: number, y: number, radius?: number, color?: string) => void;
  glow: (x: number, y: number, radius: number, color: string, alpha?: number) => void;
}

function createEtchedBrush(
  ctx: CanvasRenderingContext2D,
  palette: Palette,
  stepIndex: number,
  width: number,
  height: number,
): EtchedBrushContext {
  const glow = (x: number, y: number, radius: number, color: string, alpha = 0.7) => {
    if (radius <= 0 || alpha <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, withAlpha(color, alpha));
    g.addColorStop(0.45, withAlpha(color, alpha * 0.35));
    g.addColorStop(1, withAlpha(color, 0));
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  };

  const scratch: EtchedBrushContext["scratch"] = (points, opts = {}) => {
    if (points.length < 2) return;
    const R = mulberry32((opts.seed ?? 101) + stepIndex * 37);
    const rr = (a: number, b: number) => a + (b - a) * R();
    let w = opts.width ?? 3;
    let A = opts.alpha ?? 1;
    if (w < 0.7) {
      A *= w / 0.7;
      w = 0.7;
    }
    const passes = opts.passes ?? (w > 1.6 ? 3 : 2);
    const col = opts.color ?? palette.ink;
    const jit = opts.jitter ?? Math.max(0.25, Math.min(5, w * 0.7));
    const pts = refineSpline(points, Math.max(3, Math.min(7, w * 1.6)));
    ctx.save();
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineCap = "round";
    for (let ps = 0; ps < passes; ps++) {
      const off = (ps === 0 ? 0 : rr(-1, 1)) * jit;
      const drift = rr(-1, 1) * jit * 0.6;
      const ph = R() * 100;
      let skip = 0;
      ctx.globalAlpha = A * (ps === 0 ? 0.95 : 0.48 + R() * 0.4);
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        const nx = -dy / l;
        const ny = dx / l;
        const u = i / pts.length;
        const oo = off + drift * Math.sin(u * 6 + ph) + (R() - 0.5) * jit * 0.35;
        if (skip > 0) {
          skip--;
          continue;
        }
        if (!opts.solid && R() < 0.015) {
          skip = 1 + Math.floor(R() * 3);
          continue;
        }
        const ww =
          w *
          (ps === 0 ? 1 : 0.45) *
          (0.58 + R() * 0.72) *
          (0.65 + 0.35 * Math.sin(u * Math.PI));
        ctx.lineWidth = Math.max(0.6, ww);
        ctx.beginPath();
        ctx.moveTo(a[0] + nx * oo, a[1] + ny * oo);
        ctx.lineTo(b[0] + nx * oo, b[1] + ny * oo);
        ctx.stroke();
        if (w > 2.4 && R() < 0.025) {
          const s = rr(0.5, 1.1) * Math.min(w, 6.5);
          const sd = R() < 0.5 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(b[0] + nx * oo, b[1] + ny * oo);
          ctx.lineTo(
            b[0] + nx * (oo + sd * s * 1.3) + (dx / l) * s,
            b[1] + ny * (oo + sd * s * 1.3) + (dy / l) * s,
          );
          ctx.lineTo(b[0] + (dx / l) * s * 2, b[1] + (dy / l) * s * 2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    if (opts.tail !== false && R() < 0.6 && pts.length > 5) {
      const e = pts[pts.length - 1];
      const d = pts[pts.length - 5];
      const dx = e[0] - d[0];
      const dy = e[1] - d[1];
      const l = Math.hypot(dx, dy) || 1;
      const k = rr(5, 14) * Math.min(3.5, w);
      ctx.globalAlpha = 0.7 * A;
      ctx.lineWidth = Math.max(0.6, w * 0.32);
      ctx.beginPath();
      ctx.moveTo(e[0], e[1]);
      ctx.lineTo(e[0] + (dx / l) * k + rr(-2, 2), e[1] + (dy / l) * k + rr(-2, 2));
      ctx.stroke();
    }
    ctx.restore();
  };

  const dye: EtchedBrushContext["dye"] = (points, opts = {}) => {
    if (points.length < 2) return;
    const R = mulberry32((opts.seed ?? 211) + stepIndex * 29);
    const rr = (a: number, b: number) => a + (b - a) * R();
    const w = opts.width ?? 16;
    const col = opts.color ?? palette.accent;
    const n = opts.strands ?? 7;
    const a0 = opts.alpha ?? 0.52;
    const lw0 = Math.max(1, (w / n) * 1.3);
    const pts = refineSpline(points, 4);
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let k = 0; k < n; k++) {
      const off = (n > 1 ? k / (n - 1) - 0.5 : 0) * w + rr(-1, 1) * w * 0.12;
      ctx.lineWidth = lw0 * rr(0.6, 1.4);
      ctx.globalAlpha = a0 * rr(0.42, 1);
      const start = R() * 0.08;
      const end = 1 - R() * 0.1;
      ctx.beginPath();
      let first = true;
      for (let i = 1; i < pts.length; i++) {
        const u = i / pts.length;
        if (u < start || u > end) continue;
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        const taper = Math.sin(Math.PI * clamp01((u - start) / Math.max(0.01, end - start)));
        const oo = off * (0.4 + 0.6 * taper);
        const x = b[0] - (dy / l) * oo;
        const y = b[1] + (dx / l) * oo;
        if (first) {
          ctx.moveTo(x, y);
          first = false;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  const hatch: EtchedBrushContext["hatch"] = (polygon, color, opts = {}) => {
    if (polygon.length < 3) return;
    const R = mulberry32((opts.seed ?? 307) + stepIndex * 41);
    const rr = (a: number, b: number) => a + (b - a) * R();
    const ang = opts.angle ?? rr(-0.6, 0.6);
    const gap = Math.max(3, opts.gap ?? 8);
    const a = opts.alpha ?? 0.62;
    let cx = 0;
    let cy = 0;
    for (const q of polygon) {
      cx += q[0];
      cy += q[1];
    }
    cx /= polygon.length;
    cy /= polygon.length;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const proj = polygon.map((q) => {
      const x = q[0] - cx;
      const y = q[1] - cy;
      return [x * ca + y * sa, -x * sa + y * ca] as [number, number];
    });
    let dmin = 1e9;
    let dmax = -1e9;
    for (const q of proj) {
      if (q[1] < dmin) dmin = q[1];
      if (q[1] > dmax) dmax = q[1];
    }
    if (dmax - dmin > 4000) return;
    const span = (d: number): [number, number] | null => {
      let lo = 1e9;
      let hi = -1e9;
      let c = 0;
      for (let i = 0; i < proj.length; i++) {
        const A = proj[i];
        const B = proj[(i + 1) % proj.length];
        if ((A[1] - d) * (B[1] - d) <= 0 && A[1] !== B[1]) {
          const x = A[0] + ((d - A[1]) / (B[1] - A[1])) * (B[0] - A[0]);
          if (x < lo) lo = x;
          if (x > hi) hi = x;
          c++;
        }
      }
      return c < 2 ? null : [lo, hi];
    };
    const toXY = (t: number, d: number): [number, number] => [
      cx + t * ca - d * sa,
      cy + t * sa + d * ca,
    ];
    const ov = opts.overshoot ?? Math.min(12, gap * 1.5);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (let pass = 0; pass < (opts.passes ?? 2); pass++) {
      const zz: [number, number][] = [];
      let flip = pass % 2;
      for (let d = dmin + gap * R(); d < dmax; d += gap * rr(0.65, 1.35)) {
        const s = span(d);
        if (!s) continue;
        const t0 = s[0] - rr(0, ov);
        const t1 = s[1] + rr(0, ov);
        if (flip) {
          zz.push(toXY(t1, d + rr(-1, 1)), toXY(t0, d + rr(-1, 1)));
        } else {
          zz.push(toXY(t0, d + rr(-1, 1)), toXY(t1, d + rr(-1, 1)));
        }
        flip ^= 1;
      }
      if (zz.length < 2) continue;
      for (let b = 0; b < 2; b++) {
        const oo = rr(-1.8, 1.8);
        ctx.lineWidth = rr(1.1, 2.8);
        ctx.globalAlpha = a * rr(0.45, 0.9);
        ctx.beginPath();
        zz.forEach((q, idx) =>
          idx ? ctx.lineTo(q[0] + oo, q[1] - oo) : ctx.moveTo(q[0] + oo, q[1] - oo),
        );
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  const tipSpark: EtchedBrushContext["tipSpark"] = (x, y, radius = 38, color) => {
    const c = color ?? palette.ink;
    glow(x, y, radius * 2, color ?? palette.accent, 0.65);
    ctx.save();
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.5, radius * 0.13), 0, Math.PI * 2);
    ctx.fill();
    const R = mulberry32(stepIndex * 19 + Math.round(x + y));
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI * R() - 0.25;
      const dist = radius * (0.28 + R() * 1.45);
      const sz = 2 + R() * radius * 0.12;
      const px = x + Math.cos(ang) * dist;
      const py = y + Math.sin(ang) * dist * 0.85;
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = R() < 0.72 ? c : palette.accent;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + sz, py + sz * 0.35);
      ctx.lineTo(px + sz * 0.2, py + sz);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  return { ctx, palette, stepIndex, width, height, scratch, dye, hatch, tipSpark, glow };
}

/** Canvas 2D direct-on-film scratching layer stepped at 12fps. */
export function EtchedCanvasLayer({
  width,
  height,
  palette,
  draw,
  resolution = 1,
}: {
  width: number;
  height: number;
  palette: Palette;
  draw: (brush: EtchedBrushContext, seconds: number) => void;
  resolution?: number;
}) {
  const stepIndex = useBoilStep(12);
  return (
    <Canvas2D
      width={width}
      height={height}
      resolution={resolution}
      style={{ pointerEvents: "none" }}
      draw={(ctx, seconds, w, h) => {
        const brush = createEtchedBrush(ctx, palette, stepIndex, w, h);
        draw(brush, seconds);
      }}
    />
  );
}

/** 35mm black-emulsion backdrop with running sprocket holes, edge codes, and 12fps boil scratches. */
export function EtchedBackdrop({ width, height, palette }: BackdropSlotProps) {
  const dn = useBoilStep(12);
  return (
    <Canvas2D
      width={width}
      height={height}
      style={{ pointerEvents: "none" }}
      draw={(ctx, _seconds, w, h) => {
        const u = Math.min(w, h);
        const portrait = h > w;
        const railW = Math.round(u * (portrait ? 0.068 : 0.056));
        const rBase = mulberry32(701 + (dn % 24) * 13);

        ctx.fillStyle = palette.bg;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 22; i++) {
          const rx = rBase() * w;
          const ry = rBase() * h;
          const rad = u * (0.14 + rBase() * 0.28);
          const col = i % 3 === 0 ? palette.accent2 : i % 3 === 1 ? palette.surface : palette.accent;
          const g = ctx.createRadialGradient(rx, ry, 0, rx, ry, rad);
          g.addColorStop(0, withAlpha(col, i % 3 === 1 ? 0.22 : 0.055));
          g.addColorStop(1, withAlpha(col, 0));
          ctx.fillStyle = g;
          ctx.fillRect(rx - rad, ry - rad, rad * 2, rad * 2);
        }

        const pitch = Math.round(u * 0.095);
        const holeW = Math.round(railW * 0.48);
        const holeH = Math.round(pitch * 0.54);
        const holeR = Math.max(3, Math.round(holeW * 0.22));
        const shift = (dn * Math.round(pitch * 0.22)) % pitch;

        ctx.fillStyle = withAlpha(palette.surface, 0.55);
        ctx.fillRect(0, 0, railW, h);
        ctx.fillRect(w - railW, 0, railW, h);
        ctx.strokeStyle = withAlpha(palette.muted, 0.22);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(railW + 0.5, 0);
        ctx.lineTo(railW + 0.5, h);
        ctx.moveTo(w - railW - 0.5, 0);
        ctx.lineTo(w - railW - 0.5, h);
        ctx.stroke();

        const drawSprocket = (x: number, y: number) => {
          ctx.beginPath();
          ctx.roundRect(x, y, holeW, holeH, holeR);
          ctx.fillStyle = withAlpha(palette.ink, 0.14);
          ctx.fill();
          ctx.strokeStyle = withAlpha(palette.muted, 0.42);
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.strokeStyle = withAlpha(palette.accent, 0.22);
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.roundRect(x + 1.5, y + 1.5, holeW - 3, holeH - 3, Math.max(1, holeR - 1));
          ctx.stroke();
        };

        for (let y = -pitch + shift; y < h + pitch; y += pitch) {
          drawSprocket((railW - holeW) / 2, y);
          drawSprocket(w - railW + (railW - holeW) / 2, y);
        }

        ctx.save();
        ctx.font = `600 ${Math.max(11, Math.round(u * 0.013))}px ${FONT_STACKS.mono}`;
        ctx.fillStyle = withAlpha(palette.accent, 0.62);
        ctx.textAlign = "center";
        const frameCode = String(12 + dn).padStart(3, "0");
        const markers = [
          { y: h * 0.16, text: `35MM - ${frameCode}A` },
          { y: h * 0.5, text: "SCRATCH - 12FPS" },
          { y: h * 0.82, text: `EMULSION #${frameCode}` },
        ];
        for (const m of markers) {
          ctx.save();
          ctx.translate(railW + Math.max(12, u * 0.016), m.y);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(m.text, 0, 0);
          ctx.restore();
          ctx.save();
          ctx.translate(w - railW - Math.max(12, u * 0.016), m.y);
          ctx.rotate(Math.PI / 2);
          ctx.fillText(m.text, 0, 0);
          ctx.restore();
        }
        ctx.restore();

        const rDust = mulberry32(919 + dn * 53);
        const vertCount = 2 + Math.floor(rDust() * 2);
        for (let i = 0; i < vertCount; i++) {
          const sx = railW + rDust() * (w - railW * 2);
          const sy = rDust() * h * 0.35;
          const sl = h * (0.25 + rDust() * 0.55);
          ctx.strokeStyle = withAlpha(i % 2 === 0 ? palette.ink : palette.accent, 0.09 + rDust() * 0.14);
          ctx.lineWidth = 0.6 + rDust() * 0.9;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          for (let yy = sy; yy < sy + sl; yy += 42) {
            ctx.lineTo(sx + Math.sin(yy * 0.012 + dn + i) * 3.5, yy);
          }
          ctx.stroke();
        }

        for (let i = 0; i < 26; i++) {
          const x = railW + 16 + rDust() * (w - railW * 2 - 32);
          const y = 20 + rDust() * (h - 40);
          const ang = -0.75 + rDust() * 1.5;
          const len = 10 + rDust() * (u * 0.042);
          const pick = rDust();
          const col = pick < 0.58 ? palette.ink : pick < 0.8 ? palette.accent : palette.accent2;
          ctx.strokeStyle = withAlpha(col, 0.16 + rDust() * 0.32);
          ctx.lineWidth = 0.7 + rDust() * 1.3;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(
            x + Math.cos(ang + 0.25) * len * 0.5,
            y + Math.sin(ang + 0.25) * len * 0.5,
            x + Math.cos(ang) * len,
            y + Math.sin(ang) * len,
          );
          ctx.stroke();
        }

        for (let i = 0; i < 110; i++) {
          const x = railW + rDust() * (w - railW * 2);
          const y = rDust() * h;
          const sz = rDust() < 0.85 ? 1.1 + rDust() * 1.2 : 2.3 + rDust() * 1.6;
          const pick = rDust();
          const col = pick < 0.72 ? palette.ink : pick < 0.88 ? palette.accent : palette.accent2;
          ctx.fillStyle = withAlpha(col, 0.15 + rDust() * 0.45);
          ctx.fillRect(x, y, sz, sz);
        }

        const vg = ctx.createRadialGradient(
          w / 2,
          h / 2,
          u * 0.25,
          w / 2,
          h / 2,
          Math.max(w, h) * 0.72,
        );
        vg.addColorStop(0, withAlpha(palette.bg, 0));
        vg.addColorStop(1, withAlpha(palette.bg, 0.52));
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
      }}
    />
  );
}

/** Etched display headline with 12fps boil jitter, scratch-line grain, and glowing cutting spark. */
export function EtchedHeadline(p: HeadlineSlotProps) {
  const dn = useBoilStep(12);
  const prog = clamp01(p.progress);
  const seed = p.seed ?? p.text.length * 17;
  if (prog <= 0) return null;
  const jx = (hash1(dn * 1.3 + seed) - 0.5) * 1.4;
  const jy = (hash1(dn * 2.1 + seed * 3) - 0.5) * 1.4;
  const done = prog >= 0.995;
  const glowCol = mixHex(p.color, p.palette.accent, 0.35);
  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        fontWeight: 700,
        lineHeight: 1.18,
        letterSpacing: "0.06em",
        color: p.color,
        fontVariantNumeric: "tabular-nums",
        transform: `translate(${jx.toFixed(2)}px, ${jy.toFixed(2)}px)`,
        textShadow: `0 0 ${Math.max(4, p.fontSize * 0.14)}px ${withAlpha(glowCol, 0.48)}, 0 0 ${Math.max(10, p.fontSize * 0.32)}px ${withAlpha(p.palette.accent2, 0.24)}`,
      }}
    >
      <span
        style={{
          display: "inline-block",
          clipPath: `inset(-14% ${((1 - prog) * 100).toFixed(2)}% -14% 0)`,
        }}
      >
        {p.text}
      </span>
      <span
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          clipPath: `inset(0 ${((1 - prog) * 100).toFixed(2)}% 0 0)`,
          backgroundImage: `repeating-linear-gradient(-18deg, transparent 0px, transparent ${Math.max(5, p.fontSize * 0.14)}px, ${withAlpha(p.palette.bg, 0.32)} ${Math.max(5, p.fontSize * 0.14)}px, ${withAlpha(p.palette.bg, 0.32)} ${Math.max(6.2, p.fontSize * 0.165)}px)`,
        }}
      />
      {!done ? (
        <span
          aria-hidden
          style={{
            position: "absolute",
            left: `${(prog * 100).toFixed(2)}%`,
            top: "52%",
            width: Math.max(10, p.fontSize * 0.22),
            height: Math.max(10, p.fontSize * 0.22),
            borderRadius: "50%",
            transform: "translate(-50%, -50%)",
            background: p.palette.ink,
            boxShadow: `0 0 ${Math.max(10, p.fontSize * 0.35)}px ${p.palette.accent}, 0 0 ${Math.max(20, p.fontSize * 0.6)}px ${withAlpha(p.palette.accent, 0.8)}`,
            pointerEvents: "none",
          }}
        />
      ) : null}
    </span>
  );
}

function EtchedCaption(p: CaptionSlotProps) {
  const dn = useBoilStep(12);
  const prog = clamp01(p.progress);
  if (prog <= 0) return null;
  const seed = p.seed ?? p.text.length * 23;
  const jx = (hash1(dn * 1.7 + seed) - 0.5) * 0.9;
  const jy = (hash1(dn * 2.3 + seed) - 0.5) * 0.9;
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS.sans,
        fontSize: p.fontSize,
        fontWeight: 500,
        lineHeight: 1.4,
        color: p.color,
        letterSpacing: "0.04em",
        transform: `translate(${jx.toFixed(2)}px, ${jy.toFixed(2)}px)`,
        clipPath: `inset(-10% ${((1 - prog) * 100).toFixed(2)}% -10% 0)`,
        textShadow: `0 0 ${Math.max(3, p.fontSize * 0.18)}px ${withAlpha(p.color, 0.35)}`,
      }}
    >
      {p.text}
    </span>
  );
}

/** Etched graphic renderer with dual-pass jittered needle strokes and diagonal hatched emulsion fills. */
export function EtchedGraphic({
  shape,
  width,
  height,
  progress: progRaw,
  palette,
  seed = 1,
}: GraphicSlotProps) {
  const id = useId();
  const dn = useBoilStep(12);
  const prog = clamp01(progRaw);
  if (prog <= 0) return null;
  const [, , vw, vh] = shape.viewBox;
  const unit = Math.min(vw, vh) / 100;
  const sw = (shape.strokeWidth ?? unit * 1.6) * 0.95;
  const R = mulberry32(dn * 43 + seed * 131);
  const ox1 = (R() - 0.5) * unit * 1.3;
  const oy1 = (R() - 0.5) * unit * 1.3;
  const ox2 = (R() - 0.5) * unit * 1.8;
  const oy2 = (R() - 0.5) * unit * 1.8;
  const hatchGap = Math.max(unit * 3.8, 2.2);
  const lineProg = Math.min(1, prog * 1.25);
  const fillProg = clamp01((prog - 0.28) / 0.65);

  const roleColors = {
    ink: palette.ink,
    stroke: palette.ink,
    fill: palette.accent2,
    accent: palette.accent,
    light: palette.ink,
  };

  return (
    <div style={{ position: "relative", width, height }}>
      <svg
        width={width}
        height={height}
        viewBox={shape.viewBox.join(" ")}
        preserveAspectRatio="xMidYMid meet"
        style={{ position: "absolute", inset: 0, overflow: "visible" }}
      >
        <defs>
          <pattern
            id={`${id}-h1`}
            patternUnits="userSpaceOnUse"
            width={hatchGap * 2}
            height={hatchGap * 2}
            patternTransform={`rotate(${-26 + (R() - 0.5) * 4}) translate(${(R() - 0.5) * 2}, ${(R() - 0.5) * 2})`}
          >
            <path
              d={`M0 ${hatchGap * 0.5}L${hatchGap * 2} ${hatchGap * 0.5 + 0.6}M0 ${hatchGap * 1.5}L${hatchGap * 2} ${hatchGap * 1.45 - 0.5}`}
              stroke={palette.accent2}
              strokeWidth={Math.max(0.7, unit * 1.15)}
              strokeLinecap="round"
              opacity={0.86}
            />
            <path
              d={`M${hatchGap * 0.2} ${hatchGap}L${hatchGap * 1.8} ${hatchGap * 0.92}`}
              stroke={palette.ink}
              strokeWidth={Math.max(0.45, unit * 0.55)}
              strokeLinecap="round"
              opacity={0.48}
            />
          </pattern>
          <pattern
            id={`${id}-h2`}
            patternUnits="userSpaceOnUse"
            width={hatchGap * 1.8}
            height={hatchGap * 1.8}
            patternTransform={`rotate(${34 + (R() - 0.5) * 5})`}
          >
            <path
              d={`M0 ${hatchGap * 0.45}L${hatchGap * 1.8} ${hatchGap * 0.45}M0 ${hatchGap * 1.35}L${hatchGap * 1.8} ${hatchGap * 1.3}`}
              stroke={palette.accent}
              strokeWidth={Math.max(0.85, unit * 1.35)}
              strokeLinecap="round"
              opacity={0.92}
            />
            <path
              d={`M${hatchGap * 0.9} 0L${hatchGap * 0.85} ${hatchGap * 1.8}`}
              stroke={palette.ink}
              strokeWidth={Math.max(0.45, unit * 0.55)}
              strokeLinecap="round"
              opacity={0.55}
            />
          </pattern>
        </defs>
        {shape.layers.map((l, i) => {
          const c = roleColors[l.role];
          const tf = l.transform ? `matrix(${l.transform.join(" ")})` : undefined;
          const fr = l.evenOdd ? ("evenodd" as const) : undefined;
          if (l.role === "stroke") {
            return (
              <g key={i} transform={tf} strokeLinecap="round" strokeLinejoin="round">
                <path
                  d={l.d}
                  fill="none"
                  stroke={palette.accent2}
                  strokeWidth={sw * 3.4}
                  opacity={0.22 * lineProg}
                  pathLength={1}
                  strokeDasharray="1 1"
                  strokeDashoffset={1 - lineProg}
                />
                <path
                  d={l.d}
                  fill="none"
                  stroke={c}
                  strokeWidth={sw * 1.1}
                  opacity={0.95}
                  pathLength={1}
                  strokeDasharray="1 1"
                  strokeDashoffset={1 - lineProg}
                />
                <path
                  d={l.d}
                  transform={`translate(${ox1.toFixed(2)}, ${oy1.toFixed(2)})`}
                  fill="none"
                  stroke={palette.ink}
                  strokeWidth={sw * 0.52}
                  opacity={0.58}
                  pathLength={1}
                  strokeDasharray="1 1"
                  strokeDashoffset={1 - lineProg}
                />
              </g>
            );
          }

          const isAccent = l.role === "accent";
          const isLight = l.role === "light";
          return (
            <g key={i} transform={tf} strokeLinecap="round" strokeLinejoin="round">
              <path
                d={l.d}
                fillRule={fr}
                fill={isLight ? palette.ink : withAlpha(c, isAccent ? 0.34 : 0.22)}
                opacity={isLight ? 0.95 * fillProg : fillProg}
              />
              {!isLight ? (
                <path
                  d={l.d}
                  fillRule={fr}
                  fill={`url(#${id}-${isAccent ? "h2" : "h1"})`}
                  opacity={0.92 * fillProg}
                />
              ) : (
                <path
                  d={l.d}
                  fillRule={fr}
                  fill="none"
                  stroke={palette.accent}
                  strokeWidth={sw * 2.4}
                  opacity={0.32 * fillProg}
                />
              )}
              <path
                d={l.d}
                fill="none"
                stroke={isAccent ? palette.accent : palette.accent2}
                strokeWidth={sw * 3.0}
                opacity={0.18 * lineProg}
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - lineProg}
              />
              <path
                d={l.d}
                fill="none"
                stroke={palette.ink}
                strokeWidth={sw * 1.15}
                opacity={0.96}
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - lineProg}
              />
              <path
                d={l.d}
                transform={`translate(${ox2.toFixed(2)}, ${oy2.toFixed(2)})`}
                fill="none"
                stroke={isAccent ? palette.accent : palette.ink}
                strokeWidth={sw * 0.55}
                opacity={0.62}
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - lineProg}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Multi-pass 12fps scratched underline with aniline dye halo and tip spark. */
export function EtchedEmphasis({
  width,
  height,
  color,
  progress: progRaw,
  palette,
  seed = 7,
}: EmphasisSlotProps) {
  const dn = useBoilStep(12);
  const p = clamp01(progRaw);
  if (p <= 0) return null;
  const R = mulberry32(dn * 31 + seed * 97);
  const y = height + Math.max(4, height * 0.08);
  const xEnd = width * p;
  const segs = 12;
  const buildPolyline = (offY: number, amp: number) => {
    const pts: string[] = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const x = xEnd * u;
      const dy = offY + Math.sin(u * 5.2 + dn * 0.9) * amp + (R() - 0.5) * amp * 1.1;
      pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${(y + dy).toFixed(1)}`);
    }
    return pts.join(" ");
  };
  const d1 = buildPolyline(0, 1.8);
  const d2 = buildPolyline(2.4, 2.4);
  const d3 = buildPolyline(-1.6, 1.5);
  return (
    <svg width={width} height={height + 24} style={{ ...FILL_STYLE, overflow: "visible" }}>
      <path d={d1} fill="none" stroke={color} strokeWidth={Math.max(8, height * 0.16)} opacity={0.22} strokeLinecap="round" />
      <path d={d2} fill="none" stroke={color} strokeWidth={Math.max(4, height * 0.08)} opacity={0.45} strokeLinecap="round" />
      <path d={d1} fill="none" stroke={palette.ink} strokeWidth={2.4} opacity={0.95} strokeLinecap="round" />
      <path d={d3} fill="none" stroke={color} strokeWidth={1.35} opacity={0.85} strokeLinecap="round" />
      {p > 0.85 ? (
        <line
          x1={xEnd}
          y1={y}
          x2={xEnd + 10 + R() * 8}
          y2={y - 3 + (R() - 0.5) * 6}
          stroke={palette.ink}
          strokeWidth={1.1}
          opacity={0.75}
          strokeLinecap="round"
        />
      ) : null}
      {p < 0.99 ? (
        <g>
          <circle cx={xEnd} cy={y} r={9} fill={withAlpha(color, 0.35)} />
          <circle cx={xEnd} cy={y} r={2.8} fill={palette.ink} />
        </g>
      ) : null}
    </svg>
  );
}

function EtchedCard({ width, height, progress: progRaw, palette, seed = 3 }: CardSlotProps) {
  const dn = useBoilStep(12);
  const p = clamp01(progRaw);
  if (p <= 0) return null;
  const R = mulberry32(dn * 23 + seed * 71);
  const j = () => (R() - 0.5) * 2.2;
  const rect1 = `M${j()},${j()} L${width + j()},${j()} L${width + j()},${height + j()} L${j()},${height + j()} Z`;
  const rect2 = `M${2 + j()},${2 + j()} L${width - 2 + j()},${2 + j()} L${width - 2 + j()},${height - 2 + j()} L${2 + j()},${height - 2 + j()} Z`;
  return (
    <svg width={width} height={height} style={{ ...FILL_STYLE, overflow: "visible", opacity: p }}>
      <rect x={0} y={0} width={width} height={height} fill={withAlpha(palette.surface, 0.86)} />
      <path d={rect1} fill="none" stroke={palette.accent2} strokeWidth={4} opacity={0.18} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} />
      <path d={rect1} fill="none" stroke={palette.ink} strokeWidth={1.8} opacity={0.9} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} />
      <path d={rect2} fill="none" stroke={palette.accent} strokeWidth={0.9} opacity={0.62} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} />
    </svg>
  );
}

function EtchedAxis(p: AxisSlotProps) {
  const dn = useBoilStep(12);
  const k = clamp01(p.progress);
  if (k <= 0) return null;
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const j = (s: number) => (hash1(dn * 2.7 + s) - 0.5) * 1.6;
  const ex = p.x1 + dx * k;
  const ey = p.y1 + dy * k;
  return (
    <g strokeLinecap="round">
      <line x1={p.x1 + j(1)} y1={p.y1 + j(2)} x2={ex + j(3)} y2={ey + j(4)} stroke={p.color} strokeWidth={2.2} opacity={0.92} />
      <line x1={p.x1 + j(5)} y1={p.y1 + j(6)} x2={ex + j(7)} y2={ey + j(8)} stroke={p.palette.accent} strokeWidth={0.9} opacity={0.55} />
      {p.ticks
        .filter((t) => t.at <= k)
        .map((t, i) => {
          const x = p.x1 + dx * t.at;
          const y = p.y1 + dy * t.at;
          const major = i % 2 === 0;
          const tickLen = major ? 12 : 6;
          return (
            <g key={i}>
              <line
                x1={x}
                y1={y}
                x2={vertical ? x + tickLen + j(i + 10) : x}
                y2={vertical ? y + j(i + 20) : y + tickLen + j(i + 10)}
                stroke={p.color}
                strokeWidth={major ? 2 : 1.3}
                opacity={0.85}
              />
              {t.label ? (
                <text
                  x={vertical ? x + tickLen + 10 : x}
                  y={vertical ? y + p.fontSize * 0.34 : y + tickLen + p.fontSize * 1.15}
                  fill={p.palette.ink}
                  fontFamily={FONT_STACKS.mono}
                  fontSize={p.fontSize}
                  textAnchor={vertical ? "start" : "middle"}
                >
                  {t.label}
                </text>
              ) : null}
            </g>
          );
        })}
    </g>
  );
}

function EtchedPoint(p: PointSlotProps) {
  const dn = useBoilStep(12);
  const k = clamp01(p.progress);
  if (k <= 0) return null;
  const r = p.r * k;
  const flicker = 0.78 + 0.22 * Math.sin(dn * 0.9 + seededRandom(p.x + p.y) * 6.28);
  const ray = r * 2.8;
  return (
    <g opacity={flicker}>
      <circle cx={p.x} cy={p.y} r={r * 3.6} fill={p.color} opacity={p.active ? 0.24 : 0.12} />
      <circle cx={p.x} cy={p.y} r={r * 1.8} fill={p.color} opacity={p.active ? 0.45 : 0.22} />
      <circle cx={p.x} cy={p.y} r={r} fill={p.color} />
      <circle cx={p.x} cy={p.y} r={r * 0.42} fill={p.palette.ink} />
      {p.active ? (
        <g stroke={p.palette.ink} strokeWidth={1.2} strokeLinecap="round" opacity={0.85}>
          <line x1={p.x - ray} y1={p.y} x2={p.x + ray} y2={p.y} />
          <line x1={p.x} y1={p.y - ray} x2={p.x} y2={p.y + ray} />
        </g>
      ) : null}
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <EtchedBackdrop {...p} />,
  headline: (p) => <EtchedHeadline {...p} />,
  caption: (p) => <EtchedCaption {...p} />,
  emphasis: (p) => <EtchedEmphasis {...p} />,
  card: (p) => <EtchedCard {...p} />,
  axis: (p) => <EtchedAxis {...p} />,
  point: (p) => <EtchedPoint {...p} />,
  graphic: (p) => <EtchedGraphic {...p} />,
};
