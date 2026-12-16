// Screenprint Block style: multi-pass silkscreen poster printmaking with registration offset,
// serrated squeegee reveal fronts, coarse halftone dots, fibrous paper stock, and ticket-stub cards.
import type React from "react";
import { Easing, useCurrentFrame, useVideoConfig } from "remotion";
import {
  Canvas2D,
  FONT_STACKS,
  mixHex,
  tintTowardWhite,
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
  type RoleColors,
  type ShapeRole,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const clamp = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash1(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function registrationOffset(seed: number, amp: number): [number, number] {
  return [
    (hash1(seed * 3.1 + 1.0) - 0.5) * 2 * amp,
    (hash1(seed * 7.7 + 1.3) - 0.5) * 2 * amp,
  ];
}

// Local self-contained SVG shape helpers
function renderShapeLayers({
  shape,
  colors,
  drawTo = 1,
  strokeScale = 1,
  only,
}: {
  shape: VectorShape;
  colors: Partial<RoleColors>;
  drawTo?: number;
  strokeScale?: number;
  only?: ShapeRole[];
}): React.ReactNode {
  const sw = (shape.strokeWidth ?? 2) * strokeScale;
  const solidOpacity = clamp((drawTo - 0.35) / 0.5);
  return shape.layers.map((layer, i) => {
    const c = colors[layer.role];
    if (!c || c === "none" || (only && !only.includes(layer.role))) return null;
    const common = {
      key: i,
      d: layer.d,
      transform: layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined,
      fillRule: layer.evenOdd ? ("evenodd" as const) : undefined,
    };
    if (layer.role === "stroke") {
      return (
        <path
          {...common}
          fill="none"
          stroke={c}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - Math.min(1, drawTo * 1.3)}
        />
      );
    }
    return <path {...common} fill={c} opacity={solidOpacity} />;
  });
}

// Cached paper & ink procedural textures (generated once per palette)
type SilkTextures = {
  paper: HTMLCanvasElement;
  mottle: HTMLCanvasElement;
  speck: HTMLCanvasElement;
  size: number;
};

const textureCache = new Map<string, SilkTextures>();

function noiseField(n: number, seed: number, cell: number): Float32Array {
  const r = mulberry32(seed);
  const gw = Math.ceil(n / cell);
  const grid = new Float32Array(gw * gw);
  for (let i = 0; i < grid.length; i++) grid[i] = r();
  const at = (x: number, y: number) =>
    grid[(((y % gw) + gw) % gw) * gw + (((x % gw) + gw) % gw)];
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const fx = x / cell;
      const fy = y / cell;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const ux = fx - ix;
      const uy = fy - iy;
      const sx = ux * ux * (3 - 2 * ux);
      const sy = uy * uy * (3 - 2 * uy);
      out[y * n + x] = lerp(
        lerp(at(ix, iy), at(ix + 1, iy), sx),
        lerp(at(ix, iy + 1), at(ix + 1, iy + 1), sx),
        sy,
      );
    }
  }
  return out;
}

function makeTile(
  n: number,
  fn: (g: CanvasRenderingContext2D, size: number) => void,
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = n;
  c.height = n;
  const g = c.getContext("2d");
  if (g) fn(g, n);
  return c;
}

function getSilkTextures(palette: Palette, seed = 7): SilkTextures {
  const key = `${palette.bg}|${palette.surface}|${palette.ink}|${seed}`;
  const hit = textureCache.get(key);
  if (hit) return hit;
  if (textureCache.size > 16) textureCache.clear();

  const N = 256;
  const base = parseHexRgb(palette.bg);
  const n1 = noiseField(N, seed, 32);
  const n2 = noiseField(N, seed + 1, 8);
  const n3 = noiseField(N, seed + 2, 3);
  const ns = noiseField(N, seed + 5, 16);

  const paper = makeTile(N, (g) => {
    const im = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const v = (n1[i] - 0.5) * 11 + (n2[i] - 0.5) * 6 + (n3[i] - 0.5) * 6;
      im.data[i * 4] = clamp(base[0] + v, 0, 255);
      im.data[i * 4 + 1] = clamp(base[1] + v, 0, 255);
      im.data[i * 4 + 2] = clamp(base[2] + v * 1.08, 0, 255);
      im.data[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const r = mulberry32(seed + 9);
    const lightFiber = tintTowardWhite(palette.bg, 0.2);
    const darkFiber = withAlpha(palette.muted, 0.14);
    for (let k = 0; k < 340; k++) {
      const x = r() * N;
      const y = r() * N;
      const a = r() * Math.PI;
      const l = 3 + r() * 8;
      g.strokeStyle = r() < 0.48 ? lightFiber : darkFiber;
      g.lineWidth = 0.55 + r() * 0.45;
      for (const ox of [0, -N, N]) {
        for (const oy of [0, -N, N]) {
          g.beginPath();
          g.moveTo(x + ox, y + oy);
          g.quadraticCurveTo(
            x + ox + Math.cos(a) * l * 0.5 + (r() - 0.5) * 2,
            y + oy + Math.sin(a) * l * 0.5,
            x + ox + Math.cos(a) * l,
            y + oy + Math.sin(a) * l,
          );
          g.stroke();
        }
      }
    }
  });

  const mottle = makeTile(N, (g) => {
    const im = g.createImageData(N, N);
    const colStreak = new Float32Array(N);
    const r = mulberry32(seed + 11);
    for (let x = 0; x < N; x++) colStreak[x] = r() < 0.08 ? r() : 0;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        const v = clamp(
          255 -
            (n1[i] * 11 + ns[i] * 9 + n3[i] * 6) -
            colStreak[x] * 12 * (0.5 + 0.5 * n2[((y * 3) % N) * N + x]),
          200,
          255,
        );
        im.data[i * 4] = v;
        im.data[i * 4 + 1] = v;
        im.data[i * 4 + 2] = v;
        im.data[i * 4 + 3] = 255;
      }
    }
    g.putImageData(im, 0, 0);
  });

  const speck = makeTile(N, (g) => {
    const r = mulberry32(seed + 21);
    g.fillStyle = palette.bg;
    for (let k = 0; k < 240; k++) {
      const x = r() * N;
      const y = r() * N;
      const s = r() < 0.88 ? 0.45 + r() * 0.85 : 1.2 + r() * 1.3;
      g.globalAlpha = 0.3 + r() * 0.48;
      g.beginPath();
      g.ellipse(x, y, s, s * (0.6 + r() * 0.5), r() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 0.14;
    g.strokeStyle = palette.bg;
    for (let k = 0; k < 20; k++) {
      const x = r() * N;
      const y = r() * N;
      const l = 16 + r() * 60;
      g.lineWidth = 0.4 + r() * 0.55;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 1.8, y + l);
      g.stroke();
    }
    g.globalAlpha = 1;
  });

  const tex = { paper, mottle, speck, size: N };
  textureCache.set(key, tex);
  return tex;
}

function tileFill(
  ctx: CanvasRenderingContext2D,
  tex: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
  unit = 0.75,
  op: GlobalCompositeOperation = "source-over",
  alpha = 1,
  off: [number, number] = [0, 0],
) {
  const pat = ctx.createPattern(tex, "repeat");
  if (!pat) return;
  pat.setTransform(new DOMMatrix([unit, 0, 0, unit, off[0], off[1]]));
  ctx.save();
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pat;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

export type WipeDirection = "down" | "up" | "right" | "left";

function squeegeePath(
  box: [number, number, number, number],
  dir: WipeDirection,
  p: number,
  seed = 1,
  tail = 24,
  step = 6,
): Path2D {
  const [x, y, w, h] = box;
  const path = new Path2D();
  if (p >= 1) {
    path.rect(x - 2000, y - 2000, w + 4000, h + 4000);
    return path;
  }
  if (p <= 0) return path;
  const along = dir === "down" || dir === "up" ? h : w;
  const across = dir === "down" || dir === "up" ? w : h;
  const front = -tail + p * (along + tail * 2);
  const pts: [number, number][] = [];
  for (let s = -8; s <= across + 8; s += step) {
    const n1 = hash1(Math.floor(s / step) * 7.13 + seed * 31.7);
    const n2 = hash1(Math.floor(s / step / 3) * 3.7 + seed);
    pts.push([s, front - tail * (n1 * 0.65 + n2 * 0.35)]);
  }
  const toXY = (a: number, b: number): [number, number] => {
    if (dir === "down") return [x + a, y + b];
    if (dir === "up") return [x + a, y + h - b];
    if (dir === "right") return [x + b, y + a];
    return [x + w - b, y + a];
  };
  const far = -2000;
  let q = toXY(-8, far);
  path.moveTo(q[0], q[1]);
  for (const [a, b] of pts) {
    q = toXY(a, b);
    path.lineTo(q[0], q[1]);
  }
  q = toXY(across + 8, far);
  path.lineTo(q[0], q[1]);
  path.closePath();
  return path;
}

function squeegeeSvgPoints(
  w: number,
  h: number,
  dir: "right" | "down",
  p: number,
  seed: number,
  tail: number,
): string {
  const along = dir === "down" ? h : w;
  const across = dir === "down" ? w : h;
  const front = -tail + clamp(p) * (along + tail * 2);
  const step = Math.max(4, across / 28);
  const pts: string[] = [];
  if (dir === "right") {
    pts.push("-12,-12");
    for (let s = -12; s <= across + 12; s += step) {
      const n1 = hash1(Math.floor(s / step) * 7.13 + seed * 31.7);
      const n2 = hash1(Math.floor(s / step / 3) * 3.7 + seed);
      const x = front - tail * (n1 * 0.65 + n2 * 0.35);
      pts.push(`${x.toFixed(1)},${s.toFixed(1)}`);
    }
    pts.push(`-12,${(across + 12).toFixed(1)}`);
  } else {
    pts.push("-12,-12");
    for (let s = -12; s <= across + 12; s += step) {
      const n1 = hash1(Math.floor(s / step) * 7.13 + seed * 31.7);
      const n2 = hash1(Math.floor(s / step / 3) * 3.7 + seed);
      const y = front - tail * (n1 * 0.65 + n2 * 0.35);
      pts.push(`${s.toFixed(1)},${y.toFixed(1)}`);
    }
    pts.push(`${(across + 12).toFixed(1)},-12`);
  }
  return pts.join(" ");
}

function drawHalftoneDots(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  gap: number,
  angleDeg: number,
  radiusFn: (nx: number, ny: number) => number,
  alpha = 0.72,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const diag = Math.hypot(w, h) * 0.56;
  for (let gy = -diag; gy <= diag; gy += gap) {
    for (let gx = -diag; gx <= diag; gx += gap) {
      const px = cx + gx * cos - gy * sin;
      const py = cy + gx * sin + gy * cos;
      if (px < x - gap || px > x + w + gap || py < y - gap || py > y + h + gap) continue;
      const r = radiusFn((px - x) / Math.max(1, w), (py - y) / Math.max(1, h));
      if (r > 0.45) {
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawRegistrationMark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  accent: string,
) {
  ctx.save();
  ctx.strokeStyle = withAlpha(accent, 0.48);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx + 1.5, cy - 1.1, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = withAlpha(color, 0.72);
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx, cy + r);
  ctx.stroke();
  ctx.restore();
}

export interface ScreenprintCanvasContext {
  ctx: CanvasRenderingContext2D;
  palette: Palette;
  width: number;
  height: number;
  seconds: number;
  printLayer: (
    path: Path2D,
    opts: {
      color: string;
      reg?: [number, number];
      clip?: Path2D | null;
      trap?: boolean;
      sheen?: boolean;
      alpha?: number;
      knock?: Path2D | null;
    },
  ) => void;
  squeegeeFront: (
    box: [number, number, number, number],
    dir: WipeDirection,
    p: number,
    seed?: number,
    tail?: number,
  ) => Path2D | null;
  drawSqueegee: (
    a: [number, number],
    b: [number, number],
    lead: [number, number],
    inkColor: string,
    roll?: number,
  ) => void;
  steppedBands: (
    x: number,
    w: number,
    y0: number,
    y1: number,
    n?: number,
    curve?: number,
  ) => Path2D;
  ticketStubPath: (
    x: number,
    y: number,
    w: number,
    h: number,
    notchY?: number,
  ) => { path: Path2D; knock: Path2D };
  drawHalftone: (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    gap: number,
    angleDeg: number,
    radiusFn: (nx: number, ny: number) => number,
    alpha?: number,
  ) => void;
}

/** Full Canvas 2D silkscreen printmaking stage with paper stock, spot ink plates, squeegee, and pinholes. */
export function ScreenprintCanvas({
  width,
  height,
  palette,
  draw,
  seed = 7,
}: {
  width: number;
  height: number;
  palette: Palette;
  draw: (s: ScreenprintCanvasContext) => void;
  seed?: number;
}) {
  return (
    <Canvas2D
      width={width}
      height={height}
      draw={(ctx, seconds, w, h) => {
        const T = getSilkTextures(palette, seed);
        tileFill(ctx, T.paper, 0, 0, w, h, 0.72);

        const printLayer: ScreenprintCanvasContext["printLayer"] = (path, opts) => {
          const alpha = opts.alpha ?? 1;
          if (alpha <= 0) return;
          ctx.save();
          if (opts.clip) ctx.clip(opts.clip);
          const [dx, dy] = opts.reg ?? [0, 0];
          ctx.translate(dx, dy);
          ctx.globalAlpha = alpha;
          let full = path;
          const rule: CanvasFillRule = opts.knock ? "evenodd" : "nonzero";
          if (opts.knock) {
            full = new Path2D();
            full.addPath(path);
            full.addPath(opts.knock);
          }
          if (opts.trap !== false) {
            ctx.save();
            ctx.translate(2.1, -1.5);
            ctx.globalCompositeOperation = "multiply";
            ctx.globalAlpha = alpha * 0.36;
            ctx.fillStyle = opts.color;
            ctx.fill(full, rule);
            ctx.restore();
          }
          ctx.fillStyle = opts.color;
          ctx.fill(full, rule);
          if (opts.sheen !== false) {
            const lw = 1.6;
            ctx.save();
            ctx.clip(full, rule);
            ctx.globalAlpha = alpha * 0.22;
            ctx.fillStyle = tintTowardWhite(palette.bg, 0.12);
            ctx.fill(full, rule);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = opts.color;
            ctx.translate(lw, lw);
            ctx.fill(full, rule);
            ctx.restore();

            ctx.save();
            ctx.clip(full, rule);
            ctx.translate(-lw * 0.85, -lw * 0.85);
            const inv = new Path2D();
            inv.rect(-1e4, -1e4, 2e4, 2e4);
            inv.addPath(full);
            ctx.globalAlpha = alpha * 0.14;
            ctx.fillStyle = palette.ink;
            ctx.fill(inv, "evenodd");
            ctx.restore();
          }
          ctx.restore();
        };

        const squeegeeFront: ScreenprintCanvasContext["squeegeeFront"] = (
          box,
          dir,
          p,
          sd = 1,
          tail = 24,
        ) => {
          if (p >= 1) return null;
          return squeegeePath(box, dir, p, sd, tail, 6);
        };

        const drawSqueegee: ScreenprintCanvasContext["drawSqueegee"] = (
          a,
          b,
          lead,
          inkColor,
          roll = 0,
        ) => {
          const ux = b[0] - a[0];
          const uy = b[1] - a[1];
          const L = Math.hypot(ux, uy) || 1;
          const tx = ux / L;
          const ty = uy / L;
          const nx = lead[0];
          const ny = lead[1];
          const pt = (t: number, d: number): [number, number] => [
            a[0] + tx * L * t + nx * d,
            a[1] + ty * L * t + ny * d,
          ];
          const poly = (list: [number, number][], fill: string) => {
            ctx.beginPath();
            list.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
          };
          const ext = 14 / L;
          ctx.save();
          ctx.globalAlpha = 0.2;
          ctx.translate(-nx * 5 + 6, -ny * 5 + 8);
          poly([pt(-ext, -28), pt(1 + ext, -28), pt(1 + ext, 6), pt(-ext, 6)], palette.ink);
          ctx.restore();

          const n = 22;
          const wAt = (t: number) =>
            18 * (0.84 + 0.16 * Math.sin(t * 9 + roll) + 0.06 * Math.sin(t * 27));
          ctx.beginPath();
          for (let i = 0; i <= n; i++) {
            const t = i / n;
            const p = pt(t, 3);
            if (i === 0) ctx.moveTo(p[0], p[1]);
            else ctx.lineTo(p[0], p[1]);
          }
          for (let i = n; i >= 0; i--) {
            const t = i / n;
            const p = pt(t, 3 + wAt(t));
            ctx.lineTo(p[0], p[1]);
          }
          ctx.closePath();
          ctx.fillStyle = inkColor;
          ctx.fill();

          ctx.strokeStyle = withAlpha(tintTowardWhite(palette.bg, 0.1), 0.55);
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          for (let i = 0; i <= n; i++) {
            const t = i / n;
            const p = pt(t, 3 + wAt(t) * 0.34);
            if (i === 0) ctx.moveTo(p[0], p[1]);
            else ctx.lineTo(p[0], p[1]);
          }
          ctx.stroke();

          poly(
            [pt(-ext * 0.6, -2), pt(1 + ext * 0.6, -2), pt(1 + ext * 0.6, 4), pt(-ext * 0.6, 4)],
            palette.ink,
          );
          poly(
            [pt(-ext, -26), pt(1 + ext, -26), pt(1 + ext, -2), pt(-ext, -2)],
            mixHex(palette.surface, palette.accent, 0.25),
          );
          poly(
            [pt(-ext, -26), pt(1 + ext, -26), pt(1 + ext, -21), pt(-ext, -21)],
            mixHex(palette.bg, palette.surface, 0.5),
          );
        };

        const steppedBands: ScreenprintCanvasContext["steppedBands"] = (
          x,
          bw,
          y0,
          y1,
          n = 5,
          curve = 0,
        ) => {
          const p = new Path2D();
          const H = y1 - y0;
          for (let i = 0; i < n; i++) {
            const cell = H / n;
            const th = cell * (1 - (i + 0.5) / n) * 0.92 + 1.4;
            const top = y0 + cell * i;
            const bot = top + th;
            p.moveTo(x, top);
            for (let k = 0; k <= 20; k++) {
              const xx = x + (bw * k) / 20;
              p.lineTo(xx, top + curve * Math.sin((k / 20) * Math.PI));
            }
            for (let k = 20; k >= 0; k--) {
              const xx = x + (bw * k) / 20;
              p.lineTo(xx, bot + curve * Math.sin((k / 20) * Math.PI));
            }
            p.closePath();
          }
          return p;
        };

        const ticketStubPath: ScreenprintCanvasContext["ticketStubPath"] = (
          x,
          y,
          tw,
          th,
          notchY = y + th * 0.28,
        ) => {
          const path = new Path2D();
          path.rect(x, y, tw, th);
          const knock = new Path2D();
          const nr = Math.min(16, tw * 0.055);
          knock.arc(x, notchY, nr, -Math.PI / 2, Math.PI / 2);
          knock.closePath();
          knock.moveTo(x + tw, notchY - nr);
          knock.arc(x + tw, notchY, nr, -Math.PI / 2, Math.PI / 2, true);
          knock.closePath();
          const step = Math.max(16, tw / 16);
          for (let xx = x + nr * 2; xx < x + tw - nr * 1.6; xx += step) {
            knock.moveTo(xx + 3.5, notchY);
            knock.arc(xx, notchY, 3.5, 0, Math.PI * 2);
          }
          return { path, knock };
        };

        draw({
          ctx,
          palette,
          width: w,
          height: h,
          seconds,
          printLayer,
          squeegeeFront,
          drawSqueegee,
          steppedBands,
          ticketStubPath,
          drawHalftone: (x, y, hw, hh, color, gap, angleDeg, rFn, alpha) =>
            drawHalftoneDots(ctx, x, y, hw, hh, color, gap, angleDeg, rFn, alpha),
        });

        tileFill(ctx, T.mottle, 0, 0, w, h, 0.95, "multiply", 0.5, [11, 7]);
        tileFill(ctx, T.speck, 0, 0, w, h, 0.72, "source-over", 0.68, [5, 13]);
      }}
    />
  );
}

/** Silkscreen poster backdrop: fibrous paper stock, halftone corner fade, registration crosshairs, and ink swatches. */
export function ScreenprintBackdrop({ width, height, palette }: BackdropSlotProps) {
  return (
    <Canvas2D
      width={width}
      height={height}
      draw={(ctx, seconds, w, h) => {
        const T = getSilkTextures(palette, 7);
        const u = Math.min(w, h);
        const pad = Math.round(u * 0.044);

        tileFill(ctx, T.paper, 0, 0, w, h, 0.72);

        const gap = Math.max(11, Math.round(u * 0.015));
        drawHalftoneDots(
          ctx,
          w - u * 0.42,
          0,
          u * 0.42,
          u * 0.32,
          palette.accent2,
          gap,
          28,
          (nx, ny) => {
            const d = nx * 0.72 + (1 - ny) * 0.68 - 0.52;
            return d > 0 ? Math.min(gap * 0.34, d * gap * 0.46) : 0;
          },
          0.22,
        );

        const ix = pad;
        const iy = pad;
        const iw = w - pad * 2;
        const ih = h - pad * 2;
        ctx.save();
        ctx.strokeStyle = withAlpha(palette.accent, 0.34);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ix + 2.4, iy - 1.8, iw, ih);
        ctx.strokeStyle = withAlpha(palette.ink, 0.48);
        ctx.lineWidth = 2;
        ctx.strokeRect(ix, iy, iw, ih);
        ctx.restore();

        const bandH = Math.max(6, Math.round(u * 0.008));
        ctx.save();
        ctx.fillStyle = withAlpha(palette.surface, 0.75);
        ctx.fillRect(ix + 2, iy + 2, iw - 4, bandH);
        const sw = Math.max(14, Math.round(u * 0.022));
        const plateColors = [palette.surface, palette.accent2, palette.accent, palette.ink];
        const drift = Math.sin(seconds * 1.4) * 0.6;
        plateColors.forEach((c, idx) => {
          ctx.fillStyle = c;
          ctx.fillRect(
            ix + iw - (plateColors.length - idx) * (sw + 5) - 10 + drift * (idx % 2 ? 1 : -1),
            iy + bandH + 8,
            sw,
            Math.max(5, bandH * 0.85),
          );
        });
        ctx.restore();

        const cr = Math.max(9, Math.round(u * 0.013));
        drawRegistrationMark(ctx, ix + cr + 6, iy + cr + 14, cr * 0.75, palette.ink, palette.accent);
        drawRegistrationMark(
          ctx,
          ix + iw - cr - 6,
          iy + ih - cr - 6,
          cr * 0.75,
          palette.ink,
          palette.accent2,
        );

        tileFill(ctx, T.mottle, 0, 0, w, h, 1.0, "multiply", 0.34, [9, 5]);
        tileFill(ctx, T.speck, 0, 0, w, h, 0.72, "source-over", 0.42, [3, 11]);
      }}
    />
  );
}

/** Silkscreen poster headline with serrated squeegee wipe and subtle dual-plate misregistration. */
export function ScreenprintHeadline({
  text,
  fontSize,
  color,
  progress,
  palette,
  seed = 1,
}: HeadlineSlotProps) {
  const k = Easing.out(Easing.cubic)(clamp(progress));
  if (k <= 0) return null;
  const [dx, dy] = registrationOffset(seed + 44, Math.max(1.8, fontSize * 0.036));
  const settle = 1 - k * 0.32;
  const estW = Math.max(fontSize * 2, text.length * fontSize * 1.08 + 24);
  const estH = fontSize * 1.38;
  const clipId = `silk-title-${seed}-${Math.round(fontSize)}`;
  const pts = squeegeeSvgPoints(estW, estH, "right", k, seed + 13, Math.max(14, fontSize * 0.28));

  return (
    <span style={{ position: "relative", display: "inline-block", lineHeight: 1.12 }}>
      <svg width={0} height={0} style={{ position: "absolute" }}>
        <defs>
          <clipPath id={clipId}>
            <polygon points={pts} />
          </clipPath>
        </defs>
      </svg>
      <span
        aria-hidden
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          fontFamily: FONT_STACKS.sans,
          fontSize,
          fontWeight: 900,
          letterSpacing: "-0.02em",
          color: palette.accent === color ? palette.accent2 : palette.accent,
          opacity: 0.32 * k,
          transform: `translate(${(dx * settle).toFixed(2)}px, ${(dy * settle).toFixed(2)}px)`,
          mixBlendMode: "multiply",
          clipPath: k < 0.99 ? `url(#${clipId})` : undefined,
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        {text}
      </span>
      <span
        style={{
          position: "relative",
          display: "inline-block",
          fontFamily: FONT_STACKS.sans,
          fontSize,
          fontWeight: 900,
          letterSpacing: "-0.02em",
          color,
          clipPath: k < 0.99 ? `url(#${clipId})` : undefined,
        }}
      >
        {text}
      </span>
    </span>
  );
}

/** Multi-pass silkscreen graphic renderer with staggered plate wipes, registration offset, and halftone overlay. */
export function ScreenprintGraphic({
  shape,
  width,
  height,
  progress,
  palette,
  seed = 1,
}: GraphicSlotProps) {
  const k = clamp(progress);
  if (k <= 0) return null;
  const [vx, vy, vw, vh] = shape.viewBox;
  const unit = Math.min(vw, vh) || 100;
  const regScale = unit * 0.015;
  const uid = `silk-shp-${seed}-${Math.round(width)}-${Math.round(height)}`;

  const pass = (start: number, span: number) =>
    Easing.out(Easing.cubic)(clamp((k - start) / span));
  const pFace = pass(0, 0.56);
  const pAccent = pass(0.18, 0.54);
  const pInk = pass(0.36, 0.52);
  const pLine = pass(0.52, 0.48);

  const [dxF, dyF] = registrationOffset(seed + 3, regScale);
  const [dxA, dyA] = registrationOffset(seed + 11, regScale * 1.15);
  const [dxI, dyI] = registrationOffset(seed + 19, regScale * 0.65);

  const clipPoly = (prog: number, sd: number) => {
    const tail = vh * 0.14;
    const front = -tail + prog * (vh + tail * 2);
    const step = vw / 20;
    const pts: string[] = [`${vx - 6},${vy - 6}`];
    for (let s = 0; s <= vw + step * 0.5; s += step) {
      const n =
        hash1(Math.floor(s / step) * 7.13 + sd * 31.7) * 0.65 +
        hash1(Math.floor(s / step / 3) * 3.7 + sd) * 0.35;
      pts.push(`${(vx + s).toFixed(2)},${(vy + front - tail * n).toFixed(2)}`);
    }
    pts.push(`${vx + vw + 6},${vy - 6}`);
    return pts.join(" ");
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
    >
      <defs>
        <pattern
          id={`${uid}-dots`}
          width={unit * 0.055}
          height={unit * 0.055}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(28)"
        >
          <circle cx={unit * 0.027} cy={unit * 0.027} r={unit * 0.013} fill={palette.ink} opacity={0.14} />
        </pattern>
        <clipPath id={`${uid}-cf`}>
          <polygon points={clipPoly(pFace, seed + 1)} />
        </clipPath>
        <clipPath id={`${uid}-ca`}>
          <polygon points={clipPoly(pAccent, seed + 5)} />
        </clipPath>
        <clipPath id={`${uid}-ci`}>
          <polygon points={clipPoly(pInk, seed + 9)} />
        </clipPath>
      </defs>
      {pFace > 0 ? (
        <g
          clipPath={pFace < 0.99 ? `url(#${uid}-cf)` : undefined}
          transform={`translate(${dxF.toFixed(2)} ${dyF.toFixed(2)})`}
        >
          {renderShapeLayers({
            shape,
            colors: { fill: palette.accent2, light: palette.bg },
            only: ["fill", "light"],
            drawTo: 1,
          })}
          <g style={{ mixBlendMode: "multiply" }}>
            {renderShapeLayers({
              shape,
              colors: { fill: `url(#${uid}-dots)` },
              only: ["fill"],
              drawTo: 1,
            })}
          </g>
        </g>
      ) : null}
      {pAccent > 0 ? (
        <g
          clipPath={pAccent < 0.99 ? `url(#${uid}-ca)` : undefined}
          transform={`translate(${dxA.toFixed(2)} ${dyA.toFixed(2)})`}
          style={{ mixBlendMode: "multiply" }}
        >
          {renderShapeLayers({
            shape,
            colors: { accent: palette.accent },
            only: ["accent"],
            drawTo: 1,
          })}
        </g>
      ) : null}
      {pInk > 0 ? (
        <g
          clipPath={pInk < 0.99 ? `url(#${uid}-ci)` : undefined}
          transform={`translate(${dxI.toFixed(2)} ${dyI.toFixed(2)})`}
        >
          {renderShapeLayers({
            shape,
            colors: { ink: palette.ink },
            only: ["ink"],
            drawTo: 1,
          })}
        </g>
      ) : null}
      {pLine > 0 ? (
        <g>
          {renderShapeLayers({
            shape,
            colors: { stroke: palette.ink },
            only: ["stroke"],
            drawTo: pLine,
            strokeScale: 1.15,
          })}
        </g>
      ) : null}
    </svg>
  );
}

/** Silkscreen emphasis bar: hard-edged ink pull with misregistered companion stripe and trailing halftone dots. */
export function ScreenprintEmphasis({
  width,
  height,
  color,
  progress,
  palette,
  seed = 1,
}: EmphasisSlotProps) {
  const k = Easing.out(Easing.cubic)(clamp(progress));
  if (k <= 0) return null;
  const barH = Math.max(7, Math.round(height * 0.17));
  const y0 = height + Math.max(2, barH * 0.35);
  const subColor = color === palette.accent ? palette.accent2 : palette.accent;
  const dotCount = Math.max(4, Math.floor((width * 0.36) / 11));
  const shownW = width * k;
  const clipId = `silk-emp-${seed}-${Math.round(width)}`;
  const pts = squeegeeSvgPoints(width + 16, barH + 22, "right", k, seed + 29, 14);

  return (
    <svg
      width={width + 16}
      height={y0 + barH + 16}
      style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <defs>
        <clipPath id={clipId}>
          <polygon points={pts} transform={`translate(0 ${y0 - 6})`} />
        </clipPath>
      </defs>
      <g clipPath={k < 0.99 ? `url(#${clipId})` : undefined}>
        <rect
          x={3.2}
          y={y0 + 2.6}
          width={width}
          height={barH}
          fill={subColor}
          opacity={0.42}
          style={{ mixBlendMode: "multiply" }}
        />
        <rect x={0} y={y0} width={width} height={barH} fill={color} />
        {Array.from({ length: dotCount }, (_, i) => {
          const t = i / dotCount;
          const cx = width * 0.64 + t * (width * 0.36);
          if (cx > shownW) return null;
          return (
            <circle
              key={i}
              cx={cx}
              cy={y0 + barH + 5.5}
              r={Math.max(1.2, (1 - t) * 2.8)}
              fill={palette.ink}
              opacity={0.45}
            />
          );
        })}
      </g>
    </svg>
  );
}

/** Perforated ticket-stub card with side notches, punch line, and misregistered shadow plate. */
export function ScreenprintCard({
  width,
  height,
  progress,
  palette,
  seed = 1,
}: CardSlotProps) {
  const k = Easing.out(Easing.cubic)(clamp(progress));
  if (k <= 0) return null;
  const [dx, dy] = registrationOffset(seed + 51, 3.2);
  const notchY = Math.round(height * 0.28);
  const nr = Math.min(12, Math.max(7, width * 0.032));
  const id = `silk-card-${seed}-${Math.round(width)}-${Math.round(height)}`;
  const clipPts = squeegeeSvgPoints(width + 20, height + 20, "down", k, seed + 9, 24);
  const holes = Math.max(5, Math.floor((width - nr * 4) / 18));

  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <defs>
        <clipPath id={`${id}-wipe`}>
          <polygon points={clipPts} />
        </clipPath>
      </defs>
      <g clipPath={k < 0.99 ? `url(#${id}-wipe)` : undefined}>
        <rect
          x={dx + 4}
          y={dy + 4}
          width={width}
          height={height}
          fill={palette.accent2}
          opacity={0.34}
          style={{ mixBlendMode: "multiply" }}
        />
        <rect x={0} y={0} width={width} height={height} fill={palette.surface} stroke={palette.ink} strokeWidth={2} />
        <rect x={0} y={0} width={width} height={6} fill={palette.accent} />
        <circle cx={0} cy={notchY} r={nr} fill={palette.bg} stroke={palette.ink} strokeWidth={1.6} />
        <circle cx={width} cy={notchY} r={nr} fill={palette.bg} stroke={palette.ink} strokeWidth={1.6} />
        {Array.from({ length: holes }, (_, i) => {
          const cx = nr * 2 + ((width - nr * 4) * i) / Math.max(1, holes - 1);
          return (
            <circle
              key={i}
              cx={cx}
              cy={notchY}
              r={2.3}
              fill={palette.bg}
              stroke={withAlpha(palette.ink, 0.35)}
              strokeWidth={0.8}
            />
          );
        })}
      </g>
    </svg>
  );
}

function ScreenprintCaption({ text, fontSize, color, progress, palette }: CaptionSlotProps) {
  const k = Easing.out(Easing.cubic)(clamp(progress));
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS.sans,
        fontSize,
        fontWeight: 600,
        letterSpacing: "0.03em",
        color,
        opacity: k,
        transform: `translateX(${((1 - k) * -10).toFixed(2)}px)`,
        lineHeight: 1.38,
        borderLeft: k > 0.2 ? `3px solid ${palette.accent}` : undefined,
        paddingLeft: k > 0.2 ? Math.max(6, fontSize * 0.28) : 0,
      }}
    >
      {text}
    </span>
  );
}

function ScreenprintAxis(p: AxisSlotProps) {
  const k = clamp(p.progress);
  const vertical = Math.abs(p.y2 - p.y1) > Math.abs(p.x2 - p.x1);
  const gap = Math.max(9, p.fontSize * 0.5);
  return (
    <g opacity={k}>
      <line
        x1={p.x1 + 1.5}
        y1={p.y1 - 1.2}
        x2={p.x2 + 1.5}
        y2={p.y2 - 1.2}
        stroke={p.palette.accent2}
        strokeWidth={2}
        opacity={0.45}
      />
      <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={p.color} strokeWidth={2.2} />
      {p.ticks.map((t, i) => {
        const x = p.x1 + (p.x2 - p.x1) * t.at;
        const y = p.y1 + (p.y2 - p.y1) * t.at;
        return (
          <g key={i}>
            <line
              x1={vertical ? x - 5 : x}
              y1={vertical ? y : y - 5}
              x2={vertical ? x + 5 : x}
              y2={vertical ? y : y + 5}
              stroke={p.color}
              strokeWidth={2}
            />
            {t.label ? (
              <text
                x={vertical ? x - gap : x}
                y={vertical ? y : y + p.fontSize * 1.5}
                dominantBaseline={vertical ? "central" : "auto"}
                textAnchor={vertical ? "end" : "middle"}
                fill={p.color}
                fontFamily={FONT_STACKS.sans}
                fontWeight={700}
                fontSize={p.fontSize}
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

function ScreenprintPoint(p: PointSlotProps) {
  const k = clamp(p.progress);
  if (k <= 0) return null;
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pulse = p.active ? 1 + Math.sin((f / fps) * 4) * 0.08 : 1;
  return (
    <g opacity={k}>
      <circle
        cx={p.x + 2}
        cy={p.y - 1.5}
        r={p.r * 1.55 * pulse}
        fill="none"
        stroke={p.palette.accent2}
        strokeWidth={1.6}
        opacity={0.65}
      />
      {p.active ? (
        <circle cx={p.x} cy={p.y} r={p.r * 2.2 * pulse} fill={p.color} opacity={0.18} />
      ) : null}
      <circle cx={p.x} cy={p.y} r={p.r} fill={p.color} stroke={p.palette.ink} strokeWidth={1.4} />
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <ScreenprintBackdrop {...p} />,
  headline: (p) => <ScreenprintHeadline {...p} />,
  caption: (p) => <ScreenprintCaption {...p} />,
  emphasis: (p) => <ScreenprintEmphasis {...p} />,
  card: (p) => <ScreenprintCard {...p} />,
  axis: (p) => <ScreenprintAxis {...p} />,
  point: (p) => <ScreenprintPoint {...p} />,
  graphic: (p) => <ScreenprintGraphic {...p} />,
};
