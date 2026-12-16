// Adapted from LemoLab whiteboard/demo/engine/wb.js (MIT): Stroke, ribbon, noiseTile, and marker body.
import { random } from "remotion";
import { mixHex, withAlpha, type Palette } from "@vimo-kit/runtime/public";

type Point2D = readonly [number, number];

export interface MarkerStroke {
  points: readonly (readonly number[])[];
  color: string;
  width?: number;
  start?: number;
  duration?: number;
  opacity?: number;
  holdPen?: boolean;
  seed?: number;
}

const clamp01 = (n: number) => Math.max(0, Math.min(n, 1));

function resamplePoints(points: MarkerStroke["points"], step: number): Point2D[] {
  if (!points.length) return [];
  const out: Point2D[] = [[points[0][0], points[0][1]]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    const d = Math.hypot(dx, dy);
    if (!d) continue;
    let s = step - carry;
    for (; s <= d; s += step) {
      out.push([ax + (dx * s) / d, ay + (dy * s) / d]);
    }
    carry = d - (s - step);
  }
  const [x, y] = points[points.length - 1];
  const last = out[out.length - 1];
  if (Math.hypot(x - last[0], y - last[1]) > 0.01) {
    out.push([x, y]);
  }
  return out;
}

function drawRibbon(
  ctx: CanvasRenderingContext2D,
  line: MarkerStroke,
  u: number,
  seed: number,
): Point2D | undefined {
  const w = line.width ?? 4;
  const points = resamplePoints(line.points, Math.max(3, w * 0.6));
  if (!points.length || u <= 0) return;

  const phase = random(seed) * Math.PI * 2;
  const centres: Point2D[] = [];
  const dist: number[] = [];
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    if (i) s += Math.hypot(x - a[0], y - a[1]);
    const offset =
      Math.min(1.3, w * 0.25) * (Math.sin(s / 36 + phase) + 0.42 * Math.sin(s / 11 + phase * 2));
    const c: Point2D = [x - (dy / d) * offset, y + (dx / d) * offset];
    const prev = centres[i - 1];
    dist.push(prev ? dist[i - 1] + Math.hypot(c[0] - prev[0], c[1] - prev[1]) : 0);
    centres.push(c);
  }

  const len = dist[dist.length - 1];
  const target = len * (u - (0.8 * Math.sin(2 * Math.PI * u)) / (2 * Math.PI));
  const end = dist.findIndex((v) => v >= target);
  const last = end < 0 ? dist.length - 1 : end;
  const visible = centres.slice(0, last + 1);
  if (last > 0 && target < dist[last]) {
    const a = centres[last - 1];
    const b = centres[last];
    const f = (target - dist[last - 1]) / (dist[last] - dist[last - 1]);
    visible[last] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  const left: Point2D[] = [];
  const right: Point2D[] = [];
  let tipRadius = w / 2;
  for (let i = 0; i < visible.length; i++) {
    const a = visible[Math.max(0, i - 1)];
    const b = visible[Math.min(last, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    const pos = Math.min(dist[i], target);
    const pressure =
      Math.min(1, 0.72 + pos / (w * 2.2)) * (1 - 0.12 * clamp01((pos - len + 2 * w) / (2 * w)));
    const r = w * 0.5 * (0.8 + 0.2 * Math.abs(Math.sin(Math.atan2(dy, dx) - 2.35))) * pressure;
    const [x, y] = visible[i];
    left.push([x - (dy / d) * r, y + (dx / d) * r]);
    right.push([x + (dy / d) * r, y - (dx / d) * r]);
    tipRadius = r;
  }

  ctx.fillStyle = line.color;
  ctx.globalAlpha = line.opacity ?? 0.95;
  ctx.beginPath();
  ctx.moveTo(left[0][0], left[0][1]);
  for (const v of left) ctx.lineTo(v[0], v[1]);
  for (const v of right.reverse()) ctx.lineTo(v[0], v[1]);
  ctx.closePath();
  ctx.fill();

  const tip = visible[last];
  ctx.beginPath();
  ctx.arc(tip[0], tip[1], tipRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  return tip;
}

let dryTile: HTMLCanvasElement | undefined;

function applyDryInkTexture(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  if (typeof document === "undefined") return;
  if (!dryTile) {
    dryTile = document.createElement("canvas");
    dryTile.width = 256;
    dryTile.height = 256;
    const t = dryTile.getContext("2d");
    if (t) {
      for (let i = 0; i < 850; i++) {
        const x = random(i + 3) * 256;
        const y = random(i + 997) * 256;
        t.globalAlpha = 0.07 + random(i + 211) * 0.28;
        t.beginPath();
        t.arc(x, y, 0.27 + random(i + 17) * 1.05, 0, Math.PI * 2);
        t.fill();
        if (i % 10 === 0) {
          t.lineWidth = 0.5 + random(i + 21);
          t.beginPath();
          t.moveTo(x, y);
          t.lineTo(x + 8 + random(i + 83) * 38, y + random(i + 56) * 5);
          t.stroke();
        }
      }
    }
  }
  const pattern = ctx.createPattern(dryTile, "repeat");
  if (!pattern) return;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawMarkerBody(
  ctx: CanvasRenderingContext2D,
  tip: Point2D,
  palette: Palette,
  color: string,
  scale: number,
  lift: number,
): void {
  ctx.save();
  ctx.translate(tip[0], tip[1]);
  ctx.scale(scale, scale);

  ctx.save();
  ctx.translate(10 + lift * 12, 13 + lift * 18);
  ctx.rotate(-0.71);
  ctx.fillStyle = withAlpha(palette.ink, 0.15);
  ctx.shadowColor = withAlpha(palette.ink, 0.39);
  ctx.shadowBlur = 9 + lift * 8;
  ctx.beginPath();
  ctx.roundRect(7, -7, 123, 14, 7);
  ctx.fill();
  ctx.restore();

  ctx.translate(0, -lift * 14);
  ctx.rotate(-0.96 - lift * 0.07);

  const paintGradient = (a: string, b: string, c: string) => {
    const grad = ctx.createLinearGradient(0, -9, 0, 9);
    grad.addColorStop(0, a);
    grad.addColorStop(0.32, b);
    grad.addColorStop(1, c);
    return grad;
  };

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-1, -1.8);
  ctx.lineTo(8, -4);
  ctx.lineTo(8, 4);
  ctx.lineTo(-1, 1.8);
  ctx.fill();

  ctx.fillStyle = paintGradient(
    palette.muted,
    palette.surface,
    mixHex(palette.muted, palette.surface, 0.4),
  );
  ctx.beginPath();
  ctx.moveTo(7, -3);
  ctx.lineTo(19, -8);
  ctx.lineTo(19, 8);
  ctx.lineTo(7, 3);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(18, -8.5, 91, 17, 3);
  ctx.fill();

  ctx.fillStyle = paintGradient(
    mixHex(color, palette.muted, 0.2),
    mixHex(color, palette.surface, 0.32),
    mixHex(color, palette.ink, 0.39),
  );
  ctx.fillRect(51, -8.5, 34, 17);
  ctx.beginPath();
  ctx.roundRect(103, -9, 27, 18, 4);
  ctx.fill();

  ctx.fillStyle = withAlpha(palette.surface, 0.68);
  ctx.fillRect(56, -2, 22, 1.5);
  ctx.fillRect(56, 1.5, 13, 1);
  ctx.fillRect(108, -6, 17, 1.2);
  ctx.restore();
}

export function paintBoardStrokes(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokes: readonly MarkerStroke[],
  progress: number,
  palette: Palette,
): void {
  ctx.clearRect(0, 0, width, height);
  const pens = new Map<string, { tip: Point2D; start: number; end: number }>();
  const next = new Map<string, { tip: readonly number[]; start: number }>();

  for (const [i, line] of strokes.entries()) {
    const start = line.start ?? 0;
    const duration = line.duration ?? 0;
    const u = duration > 0 ? clamp01((progress - start) / duration) : Number(progress >= start);
    if (
      line.holdPen &&
      start > progress &&
      line.points.length &&
      start < (next.get(line.color)?.start ?? Infinity)
    ) {
      next.set(line.color, { tip: line.points[0], start });
    }
    const tip = drawRibbon(ctx, line, u, line.seed ?? 13 + i);
    const prev = pens.get(line.color);
    if (tip && line.holdPen && (!prev || start >= prev.start)) {
      pens.set(line.color, { tip, start, end: start + duration });
    }
  }

  applyDryInkTexture(ctx, width, height);

  for (const [color, pen] of pens) {
    let tip = pen.tip;
    let lift = 0;
    const upcoming = next.get(color);
    if (upcoming && upcoming.start > pen.end && progress > pen.end) {
      const t = clamp01((progress - pen.end) / (upcoming.start - pen.end));
      const a = t * t * (3 - 2 * t);
      tip = [tip[0] + (upcoming.tip[0] - tip[0]) * a, tip[1] + (upcoming.tip[1] - tip[1]) * a];
      lift = Math.sin(Math.PI * t);
    }
    drawMarkerBody(ctx, tip, palette, color, Math.min(width, height) / 485, lift);
  }
}
