// Adapted from Lemo-Opuscar ukiyoe/demo print.js, nature.js, and wave.js (MIT).
import type { Palette } from "@vimo-kit/runtime/public";

type Point2D = [number, number];

const clamp = (x: number, a = 0, b = 1): number => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const seg = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));
const smoothstep = (t: number): number => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};

function mulberry(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const vnoise = (x: number): number => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
};

const TAU = Math.PI * 2;

const parseHex = (s: string): [number, number, number] => [
  Number.parseInt(s.slice(1, 3), 16),
  Number.parseInt(s.slice(3, 5), 16),
  Number.parseInt(s.slice(5, 7), 16),
];

const rgba = (s: string, a = 1): string => {
  const [r, g, b] = parseHex(s);
  return `rgba(${r},${g},${b},${a})`;
};

export function mix(s1: string, s2: string, t: number): string {
  const a = parseHex(s1);
  const b = parseHex(s2);
  return (
    "#" +
    a
      .map((v, i) => Math.round(lerp(v, b[i], t)).toString(16).padStart(2, "0"))
      .join("")
  );
}

function smooth(ctx: CanvasRenderingContext2D, p: readonly Point2D[], closed = false): void {
  const n = p.length;
  if (n < 2) return;
  if (!closed) {
    ctx.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < n - 1; i++) {
      ctx.quadraticCurveTo(
        p[i][0],
        p[i][1],
        (p[i][0] + p[i + 1][0]) / 2,
        (p[i][1] + p[i + 1][1]) / 2,
      );
    }
    ctx.lineTo(p[n - 1][0], p[n - 1][1]);
  } else {
    const mid = (i: number): Point2D => [
      (p[i % n][0] + p[(i + 1) % n][0]) / 2,
      (p[i % n][1] + p[(i + 1) % n][1]) / 2,
    ];
    const start = mid(n - 1);
    ctx.moveTo(start[0], start[1]);
    for (let i = 0; i < n; i++) {
      const end = mid(i);
      ctx.quadraticCurveTo(p[i][0], p[i][1], end[0], end[1]);
    }
    ctx.closePath();
  }
}

function poly(ctx: CanvasRenderingContext2D, p: readonly Point2D[]): void {
  ctx.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
  ctx.closePath();
}

// Catmull-Rom densification
function dense(p: readonly Point2D[], per = 8, closed = false): Point2D[] {
  const n = p.length;
  const out: Point2D[] = [];
  const count = closed ? n : n - 1;
  const at = (i: number): Point2D => (closed ? p[(i + n) % n] : p[clamp(i, 0, n - 1)]);
  for (let i = 0; i < count; i++) {
    const a = at(i - 1);
    const b = at(i);
    const c = at(i + 1);
    const d = at(i + 2);
    for (let s = 0; s < per; s++) {
      const t = s / per;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 *
          (2 * b[0] +
            (-a[0] + c[0]) * t +
            (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 +
            (-a[0] + 3 * b[0] - 3 * c[0] + d[0]) * t3),
        0.5 *
          (2 * b[1] +
            (-a[1] + c[1]) * t +
            (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 +
            (-a[1] + 3 * b[1] - 3 * c[1] + d[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push(p[n - 1]);
  return out;
}

export interface CarveOptions {
  taper?: [number, number];
  seed?: number;
  jit?: number;
  closed?: boolean;
  per?: number;
  col?: string;
}

/** Carved keyline: variable-width filled stroke tapered at both ends with low-frequency width jitter. */
export function carve(
  ctx: CanvasRenderingContext2D,
  points: readonly Point2D[],
  width: number,
  options: CarveOptions = {},
): void {
  const { taper = [0.25, 0.25], seed = 1, jit = 0.22, closed = false, per = 6, col } = options;
  const p = dense(points, per, closed);
  const n = p.length;
  if (n < 2) return;

  const lengths: number[] = [0];
  for (let i = 1; i < n; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  }
  const total = lengths[n - 1] || 1;
  const left: Point2D[] = [];
  const right: Point2D[] = [];

  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const u = lengths[i] / total;
    let prof = 1;
    if (!closed) {
      if (taper[0] > 0 && u < taper[0]) prof = Math.sin((u / taper[0]) * (Math.PI / 2));
      if (taper[1] > 0 && u > 1 - taper[1]) {
        prof = Math.min(prof, Math.sin(((1 - u) / taper[1]) * (Math.PI / 2)));
      }
    }
    const ww =
      width * 0.5 * (0.25 + 0.75 * prof) * (1 + jit * (vnoise(lengths[i] * 0.035 + seed * 13.1) - 0.5) * 2);
    left.push([p[i][0] - dy * ww, p[i][1] + dx * ww]);
    right.push([p[i][0] + dy * ww, p[i][1] - dx * ww]);
  }

  if (col) ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(left[i][0], left[i][1]);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
  ctx.closePath();
  ctx.fill();
}

// Slight hand-carved wobble (low-frequency displacement of the point list)
function wobble(pts: readonly Point2D[], amp = 2, seed = 1, f = 0.02): Point2D[] {
  return pts.map(([a, b]) => [
    a + (vnoise(a * f + b * f * 0.7 + seed * 7.3) - 0.5) * 2 * amp,
    b + (vnoise(b * f + a * f * 0.6 + seed * 3.1 + 50) - 0.5) * 2 * amp,
  ]);
}

interface MountainOptions {
  body?: string;
  grad?: Array<[number, string]>;
  shade?: string;
  snow?: string;
  glow?: string;
  frac?: number;
  seed?: number;
  lines?: boolean;
  lw?: number;
  lineCol?: string;
  snowLine?: string;
}

interface PineOptions {
  seed?: number;
  lean?: number;
  lw?: number;
  fills?: boolean;
  lines?: boolean;
  bark?: string;
  needle?: string;
  minI?: number;
  extra?: Array<[number, number, number]>;
}

interface RockOptions {
  lw?: number;
  fill?: string;
  face?: string;
  facets?: Point2D[][];
  lines?: boolean;
  seed?: number;
}

interface ClawOptions {
  fill?: string;
  ink?: string;
  lw?: number;
  sub?: number;
}

interface WaveGeometry {
  h: number;
  sx: number;
  curl: number;
  back: Point2D[];
  lip: Point2D[];
  cu: Point2D[];
  front: Point2D[];
  top: Point2D;
  tip: Point2D;
}

export function waveScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: Palette,
  progress: number,
): void {
  const pal = {
    prus: palette.accent,
    prusL: palette.accent2,
    prusD: mix(palette.ink, palette.accent, 0.34),
    sky: mix(palette.surface, palette.accent2, 0.35),
    white: palette.surface,
    sumi: palette.ink,
    pine: mix(palette.accent, palette.muted, 0.55),
    woodD: mix(palette.ink, palette.muted, 0.4),
  };

  function mtnPts(cx: number, by: number, w: number, h: number): Point2D[] {
    const p: Point2D[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      p.push([cx - w * 0.5 + w * 0.43 * s, by - h * Math.pow(s, 1.55) * 0.985]);
    }
    p.push([cx - w * 0.045, by - h * 1.0]);
    p.push([cx - w * 0.012, by - h * 0.955]);
    p.push([cx + w * 0.02, by - h * 0.968]);
    p.push([cx + w * 0.06, by - h * 0.992]);
    for (let i = 1; i <= steps; i++) {
      const s = 1 - i / steps;
      p.push([cx + w * 0.5 - w * 0.44 * s, by - h * Math.pow(s, 1.8) * 0.99]);
    }
    return p;
  }

  // Snow line: undulating lower edge with tapered snow fingers hanging down the gullies
  function snowPts(cx: number, by: number, w: number, h: number, frac = 0.32, seed = 3) {
    const all = mtnPts(cx, by, w, h);
    const yl = by - h * (1 - frac);
    const sl = Math.pow((by - yl) / (h * 0.985), 1 / 1.55);
    const sr = Math.pow((by - yl) / (h * 0.99), 1 / 1.8);
    const xl = cx - w * 0.5 + w * 0.43 * sl;
    const xr = cx + w * 0.5 - w * 0.44 * sr;
    const top: Point2D[] = [[xl, yl], ...all.filter((q) => q[1] < yl - 1), [xr, yl]];
    const rng = mulberry(seed);
    const edge: Point2D[] = [[xr, yl]];
    const nf = 12;
    const span = xr - xl;
    for (let f = nf - 1; f >= 0; f--) {
      const u = (f + 0.5 + (rng() - 0.5) * 0.5) / nf;
      const X = xl + span * u;
      const mid = 1 - Math.pow(Math.abs(u - 0.5) * 2, 2.2);
      const r = rng();
      const depth =
        h *
        (r < 0.3 ? 0.16 + rng() * 0.08 : r < 0.7 ? 0.07 + rng() * 0.05 : 0.03) *
        (0.35 + 0.65 * mid);
      const fw = span * (0.012 + rng() * 0.018);
      const lift = -h * (0.004 + rng() * 0.02) * mid;
      edge.push(
        [X + fw * 2.4, yl + lift * 0.5],
        [X + fw, yl + depth * 0.35],
        [X + fw * 0.15, yl + depth],
        [X - fw * 0.5, yl + depth * 0.4],
        [X - fw * 2.2, yl + lift],
      );
    }
    edge.push([xl, yl]);
    for (let i = 1; i < edge.length; i++) {
      if (edge[i][0] > edge[i - 1][0] - 2) edge[i][0] = edge[i - 1][0] - 2;
    }
    return { top, edge: edge.filter((q) => q[0] >= xl - 1) };
  }

  function snowEdge(cx: number, by: number, w: number, h: number, frac?: number, seed?: number) {
    const { top, edge: e } = snowPts(cx, by, w, h, frac, seed);
    const out: Point2D[] = [e[0]];
    for (let i = 1; i < e.length - 1; i++) {
      const a: Point2D =
        i === 1 ? e[0] : [(e[i - 1][0] + e[i][0]) / 2, (e[i - 1][1] + e[i][1]) / 2];
      const c = e[i];
      const b: Point2D = [(e[i][0] + e[i + 1][0]) / 2, (e[i][1] + e[i + 1][1]) / 2];
      for (let k = 1; k <= 5; k++) {
        const t = k / 5;
        const m = 1 - t;
        out.push([
          m * m * a[0] + 2 * m * t * c[0] + t * t * b[0],
          m * m * a[1] + 2 * m * t * c[1] + t * t * b[1],
        ]);
      }
    }
    out.push(e[e.length - 1]);
    return { top, edge: out };
  }

  function snowPath(
    c: CanvasRenderingContext2D,
    cx: number,
    by: number,
    w: number,
    h: number,
    frac?: number,
    seed?: number,
  ) {
    const { top, edge } = snowEdge(cx, by, w, h, frac, seed);
    c.moveTo(top[0][0], top[0][1]);
    for (const q of top.concat(edge)) c.lineTo(q[0], q[1]);
    c.closePath();
  }

  function mountain(
    c: CanvasRenderingContext2D,
    cx: number,
    by: number,
    w: number,
    h: number,
    o: MountainOptions = {},
  ): Point2D[] {
    const pts = mtnPts(cx, by, w, h);
    if (o.body || o.grad) {
      c.save();
      c.beginPath();
      poly(c, pts);
      c.clip();
      if (o.grad) {
        const g = c.createLinearGradient(0, by - h, 0, by);
        for (const [stop, col] of o.grad) g.addColorStop(stop, col);
        c.fillStyle = g;
      } else if (o.body) {
        c.fillStyle = o.body;
      }
      c.fillRect(cx - w, by - h - 10, w * 2, h + 20);
      if (o.shade) {
        c.fillStyle = o.shade;
        c.beginPath();
        c.moveTo(cx + w * 0.02, by - h * 0.97);
        for (let i = 0; i <= 10; i++) {
          const s = i / 10;
          c.lineTo(
            cx + w * (0.02 + 0.16 * s) + Math.sin(s * 9) * w * 0.01,
            by - h * (0.97 - 0.97 * s),
          );
        }
        c.lineTo(cx + w, by);
        c.lineTo(cx + w, by - h);
        c.closePath();
        c.fill();
      }
      c.restore();
    }
    if (o.snow) {
      c.fillStyle = o.snow;
      c.beginPath();
      snowPath(c, cx, by, w, h, o.frac, o.seed);
      c.fill();
    }
    if (o.glow) {
      c.save();
      c.beginPath();
      snowPath(c, cx, by, w, h, o.frac, o.seed);
      c.clip();
      const g = c.createLinearGradient(cx - w * 0.1, 0, cx + w * 0.25, 0);
      g.addColorStop(0, rgba(o.glow, 0));
      g.addColorStop(1, rgba(o.glow, 0.75));
      c.fillStyle = g;
      c.fillRect(cx - w, by - h - 10, w * 2, h);
      c.restore();
    }
    if (o.lines) {
      const lw = o.lw || 2.6;
      c.fillStyle = o.lineCol || pal.sumi;
      carve(c, wobble(pts.slice(0, 20), lw * 0.5, 2), lw * 1.3, { taper: [0.35, 0.02], seed: 4 });
      carve(c, wobble(pts.slice(19), lw * 0.5, 3), lw * 1.3, { taper: [0.02, 0.4], seed: 5 });
      if (o.snowLine) {
        const e = snowEdge(cx, by, w, h, o.frac, o.seed).edge;
        c.strokeStyle = o.snowLine;
        c.lineWidth = lw * 0.6;
        c.lineJoin = "round";
        c.beginPath();
        e.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
        c.stroke();
      }
    }
    return pts;
  }

  // Pine: bent trunk + flat-topped needle pads (fan-shaped needle tufts on upper edge)
  function pinePad(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    o: PineOptions,
    rng: () => number,
    lw: number,
  ): void {
    const n = Math.max(3, Math.round(r / 16));
    const top: Point2D[] = [];
    const wdt = r * 1.35;
    const ht = r * 0.42;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const X = cx - wdt + u * 2 * wdt;
      top.push([X, cy - ht * Math.pow(Math.sin(u * Math.PI), 0.7) * (0.8 + rng() * 0.3)]);
    }
    const bot: Point2D[] = [
      [cx + wdt, cy + ht * 0.12],
      [cx + wdt * 0.3, cy + ht * 0.22],
      [cx - wdt * 0.4, cy + ht * 0.18],
      [cx - wdt, cy + ht * 0.1],
    ];
    if (o.fills !== false) {
      c.fillStyle = o.needle || pal.pine;
      c.beginPath();
      c.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i <= n; i++) {
        const p0 = top[i - 1];
        const p1 = top[i];
        c.quadraticCurveTo(
          (p0[0] + p1[0]) / 2,
          Math.min(p0[1], p1[1]) - r * 0.16,
          p1[0],
          p1[1],
        );
      }
      for (const q of bot) c.lineTo(q[0], q[1]);
      c.closePath();
      c.fill();
    }
    if (o.lines !== false) {
      c.strokeStyle = pal.sumi;
      c.lineCap = "round";
      for (let i = 1; i <= n; i++) {
        const p0 = top[i - 1];
        const p1 = top[i];
        const mx = (p0[0] + p1[0]) / 2;
        const my = Math.min(p0[1], p1[1]) - r * 0.16;
        const base: Point2D = [mx, my + r * 0.34];
        c.lineWidth = lw * 0.5;
        for (let k = 0; k <= 8; k++) {
          const u = k / 8;
          const ex = lerp(p0[0], p1[0], u);
          const ey = lerp(p0[1], p1[1], u) - Math.sin(u * Math.PI) * r * 0.16;
          c.beginPath();
          c.moveTo(base[0], base[1]);
          c.lineTo(lerp(base[0], ex, 0.92), lerp(base[1], ey, 0.92));
          c.stroke();
        }
      }
      c.lineWidth = lw * 0.9;
      c.beginPath();
      c.moveTo(bot[3][0], bot[3][1]);
      for (const q of bot.slice().reverse()) c.lineTo(q[0], q[1]);
      c.stroke();
    }
  }

  function pine(
    c: CanvasRenderingContext2D,
    bx: number,
    by: number,
    sc: number,
    o: PineOptions = {},
  ): void {
    const rng = mulberry(o.seed || 7);
    const lean = o.lean ?? -0.3;
    const lw = o.lw || 2.4;
    const trunk: Point2D[] = [];
    for (let i = 0; i <= 7; i++) {
      const s = i / 7;
      trunk.push([
        bx + Math.sin(s * 3.1 + (o.seed || 0)) * 26 * sc + lean * s * 170 * sc,
        by - s * 270 * sc,
      ]);
    }
    const th = (i: number) => (15 - i * 1.5) * sc;
    const tl: Point2D[] = trunk.map(([a, b], i) => [a - th(i), b]);
    const tr: Point2D[] = trunk.map(([a, b], i) => [a + th(i), b]);
    if (o.fills !== false) {
      c.fillStyle = o.bark || pal.woodD;
      c.beginPath();
      poly(c, tl.concat(tr.slice().reverse()));
      c.fill();
    }
    const pads: Array<[number, number, number]> = [];
    trunk.forEach(([a, b], i) => {
      if (i < (o.minI || 2)) return;
      const side = (i + (o.seed || 0)) % 2 ? 1 : -1;
      const len = (60 + rng() * 70) * sc;
      const ex = a + side * len;
      const ey = b - (10 + rng() * 25) * sc;
      if (o.fills !== false) {
        c.strokeStyle = o.bark || pal.woodD;
        c.lineWidth = 7 * sc;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(a, b);
        c.quadraticCurveTo(a + side * len * 0.5, b + 8 * sc, ex, ey);
        c.stroke();
      }
      if (o.lines !== false) {
        c.strokeStyle = pal.sumi;
        c.lineWidth = lw * 0.7;
        c.beginPath();
        c.moveTo(a, b - 3 * sc);
        c.quadraticCurveTo(a + side * len * 0.5, b + 5 * sc, ex, ey - 3 * sc);
        c.stroke();
      }
      pads.push([ex, ey, (34 + rng() * 18) * sc]);
    });
    pads.push([trunk[7][0], trunk[7][1] - 6 * sc, 48 * sc]);
    if (o.extra) {
      for (const item of o.extra) pads.push([bx + item[0] * sc, by + item[1] * sc, item[2] * sc]);
    }
    pads.sort((p, q) => p[1] - q[1]).forEach(([cx, cy, r]) => pinePad(c, cx, cy, r, o, rng, lw));
    if (o.lines !== false) {
      c.fillStyle = pal.sumi;
      carve(c, tl, lw * 1.2, { taper: [0, 0.3], seed: 8 });
      carve(c, tr, lw * 1.2, { taper: [0, 0.3], seed: 9 });
      c.strokeStyle = pal.sumi;
      c.lineWidth = lw * 0.45;
      for (let i = 0; i < 7; i++) {
        for (let k = 0; k < 3; k++) {
          const a = trunk[i];
          const b = trunk[i + 1];
          const u = (k + 0.5) / 3;
          const px = lerp(a[0], b[0], u) + (rng() - 0.5) * th(i);
          const py = lerp(a[1], b[1], u);
          c.beginPath();
          c.arc(px, py, 4 * sc, Math.PI * 0.1, Math.PI * 0.9);
          c.stroke();
        }
      }
    }
  }

  // Rock: faceted planes + carved texture strokes
  function rock(c: CanvasRenderingContext2D, pts: Point2D[], o: RockOptions = {}): void {
    const lw = o.lw || 2.6;
    if (o.fill) {
      c.fillStyle = o.fill;
      c.beginPath();
      poly(c, pts);
      c.fill();
    }
    if (o.face && o.facets) {
      c.save();
      c.beginPath();
      poly(c, pts);
      c.clip();
      c.fillStyle = o.face;
      for (const f of o.facets) {
        c.beginPath();
        poly(c, f);
        c.fill();
      }
      c.restore();
    }
    if (o.lines) {
      c.fillStyle = pal.sumi;
      carve(c, wobble(pts, 2, o.seed || 1), lw * 1.2, { closed: true, jit: 0.35, seed: o.seed || 1 });
      if (o.facets) {
        o.facets.forEach((f, i) => carve(c, f.slice(0, 3), lw * 0.8, { taper: [0.2, 0.6], seed: i + 3 }));
      }
    }
  }

  function claw(
    c: CanvasRenderingContext2D,
    bx: number,
    by: number,
    ang: number,
    len: number,
    wid: number,
    curl: number,
    o: ClawOptions = {},
  ): Point2D {
    const n = 16;
    const sp: Point2D[] = [[bx, by]];
    let px = bx;
    let py = by;
    for (let i = 1; i <= n; i++) {
      const s = i / n;
      const a = ang + curl * Math.pow(s, 2.6) * 3.4;
      px += (Math.cos(a) * len) / n;
      py += (Math.sin(a) * len) / n;
      sp.push([px, py]);
    }
    const Lp: Point2D[] = [];
    const Rp: Point2D[] = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const q = sp[i];
      const q2 = sp[Math.min(n, i + 1)];
      const q1 = sp[Math.max(0, i - 1)];
      let dx = q2[0] - q1[0];
      let dy = q2[1] - q1[1];
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      const w = wid * 0.5 * (s < 0.22 ? 0.75 + s * 1.1 : Math.pow((1 - s) / 0.78, 0.85));
      Lp.push([q[0] - dy * w, q[1] + dx * w]);
      Rp.push([q[0] + dy * w, q[1] - dx * w]);
    }
    const outline = Lp.concat(Rp.slice().reverse());
    c.fillStyle = o.fill || pal.white;
    c.beginPath();
    poly(c, outline);
    c.fill();
    c.strokeStyle = o.ink || pal.prusD;
    c.lineWidth = o.lw || 2.2;
    c.lineJoin = "round";
    c.beginPath();
    poly(c, outline);
    c.stroke();

    if (o.sub && len > 40) {
      const tipI = Math.round(n * 0.62);
      const q = sp[tipI];
      const aT = ang + curl * Math.pow(0.62, 2.6) * 3.4;
      claw(c, q[0], q[1], aT - (curl > 0 ? 0.7 : -0.7), len * 0.3, wid * 0.42, curl * 1.5, {
        ...o,
        sub: 0,
      });
    }
    if (o.sub) {
      for (let k = 0; k < o.sub; k++) {
        const s = 0.35 + k * 0.22;
        const idx = Math.round(s * n);
        const q = Rp[Rp.length - 1 - idx] || Rp[0];
        const aa = ang + curl * Math.pow(s, 2.6) * 3.4 - (curl > 0 ? 1 : -1) * 0.95;
        claw(c, q[0], q[1], aa, len * 0.32 * (1 - s * 0.4), wid * 0.38, curl * 1.3, {
          ...o,
          sub: 0,
        });
      }
    }
    return sp[n];
  }

  const HZ = 612;

  // Swells arranged from far to near
  function sea(c: CanvasRenderingContext2D, tq: number, rise = 0, part: "all" | "far" | "near" = "all") {
    for (let r = 0; r < 11; r++) {
      const u = r / 10;
      const y = HZ + 12 + 440 * Math.pow(u, 1.55);
      const sc = 0.22 + u * 1.25;
      const wl = 230 * sc;
      const amp = 20 * sc;
      if (part === "far" && y >= 742) continue;
      if (part === "near" && y < 742) continue;
      const drift = (tq * 22 * sc + r * 71) % wl;
      const pts: Point2D[] = [];
      for (let X = -wl * 2 + drift; X < 1980 + wl; X += wl / 8) {
        const ph = ((X - drift) / wl) % 1;
        const p = (ph + 1) % 1;
        const yy =
          y -
          amp * Math.pow(Math.abs(Math.sin(p * Math.PI)), 3.2) +
          rise * 30 * Math.exp(-Math.pow((X - 800) / 500, 2)) * u;
        pts.push([X, yy]);
      }
      const body: Point2D[] = pts.concat([
        [2000, y + 180 * sc],
        [-300, y + 180 * sc],
      ]);
      const g = c.createLinearGradient(0, y - amp, 0, y + 120 * sc);
      g.addColorStop(0, mix(pal.prusL, pal.prus, u * 0.6));
      g.addColorStop(1, pal.prus);
      c.fillStyle = g;
      c.beginPath();
      poly(c, body);
      c.fill();

      c.strokeStyle = rgba(pal.sky, 0.55);
      c.lineWidth = 1.2 + sc * 1.4;
      for (let k = 1; k <= 2; k++) {
        c.beginPath();
        smooth(
          c,
          pts.map(([a, b]) => [a + k * 9 * sc, b + k * 11 * sc]),
        );
        c.stroke();
      }
      c.strokeStyle = pal.prusD;
      c.lineWidth = 1.4 + sc * 1.3;
      c.beginPath();
      smooth(c, pts);
      c.stroke();

      if (sc > 1.05) {
        for (let X = -wl * 2 + drift; X < 1980 + wl; X += wl) {
          const px = X + wl * 0.5;
          const py = y - amp;
          if (px < -50 || px > 1970) continue;
          for (let k = 0; k < 2; k++) {
            claw(c, px - 6 * sc + k * 10 * sc, py + 2, -1.7 + k * 0.5, 18 * sc, 8 * sc, 0.95, {
              lw: 1.4 + sc * 0.5,
            });
          }
        }
      }
    }
  }

  const B = 742;
  const XC = 860;
  const BACK: Point2D[] = [
    [-1.05, 0],
    [-0.66, 0.05],
    [-0.4, 0.18],
    [-0.21, 0.4],
    [-0.1, 0.64],
    [-0.02, 0.85],
    [0.1, 1.0],
  ];
  const LIP: Point2D[] = [
    [0.26, 1.06],
    [0.41, 1.03],
    [0.53, 0.93],
    [0.6, 0.8],
  ];
  const CURL: Point2D[] = [
    [0.565, 0.72],
    [0.48, 0.705],
    [0.415, 0.76],
  ];
  const FRONT: Point2D[] = [
    [0.37, 0.7],
    [0.31, 0.55],
    [0.305, 0.38],
    [0.36, 0.2],
    [0.48, 0.07],
    [0.66, 0],
  ];
  const FRONT0: Point2D[] = [
    [0.22, 0.88],
    [0.29, 0.62],
    [0.36, 0.38],
    [0.45, 0.19],
    [0.55, 0.07],
    [0.66, 0],
  ];

  function waveGeo(rise: number, crash = 0): WaveGeometry {
    const h = 820 * Math.pow(rise, 0.9);
    const sx = 820 * (0.45 + 0.55 * rise);
    const curl = smoothstep(seg(rise, 0.38, 1));
    const toPx = ([u, v]: Point2D): Point2D => [XC + u * sx, B - v * h];
    const crest = BACK[BACK.length - 1];
    const rot = crash * 1.05;
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const ext = 1 + crash * 0.45;
    const rotate = ([u, v]: Point2D): Point2D => {
      const du = (u - crest[0]) * curl * ext;
      const dv = (v - crest[1]) * curl * ext;
      return [
        crest[0] + du * cr + dv * sr * 0.9,
        crest[1] - (du * sr - dv * cr) - crash * 0.12,
      ];
    };
    const back = BACK.map(toPx);
    const lip = LIP.map((q) => toPx(rotate(q)));
    const cu = CURL.map((q) => toPx(rotate(q)));
    const front = FRONT.map((q, i) => {
      const a = FRONT0[i];
      return toPx([
        lerp(a[0], q[0], curl),
        lerp(a[1], q[1], curl) - (i < 2 ? crash * 0.1 : 0),
      ]);
    });
    return { h, sx, curl, back, lip, cu, front, top: back[back.length - 1], tip: lip[lip.length - 1] };
  }

  function offsetCurve(pts: readonly Point2D[], d: number): Point2D[] {
    return pts.map((p, i) => {
      const q = pts[Math.min(pts.length - 1, i + 1)];
      const o = pts[Math.max(0, i - 1)];
      const dx = q[0] - o[0];
      const dy = q[1] - o[1];
      const len = Math.hypot(dx, dy) || 1;
      return [p[0] - (dy / len) * d, p[1] + (dx / len) * d];
    });
  }

  const BL = pal.prusL;
  const BM = pal.prus;
  const BD = pal.prusD;

  // Wave body: three blue bands with hand-wiped bokashi gradation and grouped white flow lines
  function wave(c: CanvasRenderingContext2D, rise: number, crash = 0): WaveGeometry | null {
    if (rise <= 0.001) return null;
    const G = waveGeo(rise, crash);
    const { h, curl, back, lip, cu, front } = G;
    const outline = back.concat(curl > 0.03 ? lip.concat(cu) : [], front);
    c.save();
    c.beginPath();
    smooth(c, outline, false);
    c.closePath();
    c.clip();
    c.fillStyle = BD;
    c.fillRect(-500, B - h - 600, 3000, h + 800);
    const ridge = dense(back.concat(curl > 0.03 ? lip.slice(0, 2) : []), 7);
    const sc = 0.4 + 0.6 * rise;

    const bands: Array<[number, string]> = [
      [0, BL],
      [70, BL],
      [100, mix(BL, BM, 0.5)],
      [125, BM],
      [230, BM],
      [262, mix(BM, BD, 0.5)],
      [290, BD],
    ];
    for (let k = bands.length - 1; k >= 0; k--) {
      const [d, col] = bands[k];
      const d2 = k ? bands[k - 1][0] : 0;
      c.strokeStyle = col;
      c.lineWidth = Math.max(8, (d - d2 + 14) * sc) * 2;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      smooth(c, offsetCurve(ridge, ((d + d2) / 2) * sc));
      c.stroke();
    }
    for (let k = bands.length - 1; k >= 0; k--) {
      const [d, col] = bands[k];
      c.strokeStyle = col;
      c.lineWidth = 60 * sc;
      c.beginPath();
      smooth(c, offsetCurve(ridge, d * sc));
      c.stroke();
    }
    c.fillStyle = BL;
    c.beginPath();
    smooth(c, ridge.concat(offsetCurve(ridge, 40 * sc).reverse()), true);
    c.fill();

    const rng = mulberry(5);
    const ridgeB = dense(back, 7);
    for (let gI = 0; gI < 5; gI++) {
      const base = [34, 88, 150, 205, 300][gI] * sc;
      for (let j = 0; j < 3; j++) {
        const curve = offsetCurve(gI >= 2 ? ridgeB : ridge, base + j * 8 * sc);
        const lenTotal = curve.length;
        c.strokeStyle = rgba(pal.white, gI < 2 ? 0.9 : gI < 4 ? 0.7 : 0.45);
        c.lineWidth = (j === 1 ? 3 : 2) * (0.6 + 0.4 * sc);
        let i = Math.floor(rng() * 6) + j * 2;
        while (i < lenTotal - 3) {
          const segLen = 16 + Math.floor(rng() * 24);
          c.beginPath();
          smooth(c, curve.slice(i, Math.min(lenTotal, i + segLen)));
          c.stroke();
          i += segLen + 2 + Math.floor(rng() * 4);
        }
      }
    }

    if (curl > 0.05) {
      const cav = [G.top].concat(lip.slice(1), cu, front.slice(0, 3));
      c.fillStyle = rgba(pal.sumi, 0.7 * curl);
      c.beginPath();
      smooth(c, offsetCurve(cav, -6), true);
      c.fill();
      c.strokeStyle = rgba(BL, 0.5);
      c.lineWidth = 2;
      for (let k = 1; k < 4; k++) {
        c.beginPath();
        smooth(c, offsetCurve(cu.concat(front.slice(0, 4)), -k * 20));
        c.stroke();
      }
    }

    c.restore();
    c.fillStyle = BD;
    carve(c, back, 4.2, { taper: [0.08, 0.02], seed: 2 });
    carve(c, front, 3.6, { taper: [0.02, 0.2], seed: 3 });
    return G;
  }

  // Fractal wave claws branching midway with hooked tips
  function fclaw(
    c: CanvasRenderingContext2D,
    bx: number,
    by: number,
    ang: number,
    len: number,
    wid: number,
    curl: number,
    depth: number,
    st: { fill: string; ink: string; lw: number },
    rng: () => number,
  ): void {
    const n = 12;
    const split = depth > 0 ? 0.55 + rng() * 0.15 : 1;
    const sp: Point2D[] = [[bx, by]];
    let px = bx;
    let py = by;
    const cv = depth === 2 ? curl * 0.3 : depth === 1 ? curl * 0.75 : curl * 1.25;
    const angAt = (s: number) => ang + cv * Math.pow(s, 2.2) * 3.2;
    for (let i = 1; i <= n; i++) {
      const s = (i / n) * split;
      const a = angAt(s);
      px += (Math.cos(a) * len * split) / n;
      py += (Math.sin(a) * len * split) / n;
      sp.push([px, py]);
    }
    const Lp: Point2D[] = [];
    const Rp: Point2D[] = [];
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * split;
      const q = sp[i];
      const q2 = sp[Math.min(n, i + 1)];
      const q1 = sp[Math.max(0, i - 1)];
      let dx = q2[0] - q1[0];
      let dy = q2[1] - q1[1];
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      const w =
        wid *
        0.5 *
        (depth === 2
          ? s < 0.16
            ? 0.4 + (s / 0.16) * 0.6
            : 1 - (s - 0.16) * 0.6
          : depth > 0
            ? 1 - s * 0.55
            : s < 0.2
              ? 0.8 + s
              : Math.pow((1 - s) / 0.8, 0.9));
      Lp.push([q[0] - dy * w, q[1] + dx * w]);
      Rp.push([q[0] + dy * w, q[1] - dx * w]);
    }
    const ol = Lp.concat(Rp.slice().reverse());
    c.fillStyle = st.fill;
    c.beginPath();
    poly(c, ol);
    c.fill();
    c.strokeStyle = st.ink;
    c.lineWidth = st.lw * (depth > 0 ? 1 : 0.85);
    c.lineJoin = "round";
    c.beginPath();
    poly(c, ol);
    c.stroke();

    if (depth > 0) {
      const kids = depth === 2 ? 3 : 2 + (rng() < 0.5 ? 1 : 0);
      const aS = angAt(split);
      for (let k = 0; k < kids; k++) {
        const off = (k - (kids - 1) / 2) * 0.5 + 0.2 + (rng() - 0.5) * 0.15;
        fclaw(
          c,
          px,
          py,
          aS + off,
          len * (0.62 + rng() * 0.14),
          wid * 0.66,
          curl * (1.1 + rng() * 0.3),
          depth - 1,
          st,
          rng,
        );
      }
      c.fillStyle = st.fill;
      c.beginPath();
      c.arc(px, py, wid * 0.5 * 0.48, 0, TAU);
      c.fill();
    }
  }

  // Foam band + two layers of fractal claws + clustered airborne spray
  function foam(
    c: CanvasRenderingContext2D,
    G: WaveGeometry | null,
    t12: number,
    rise: number,
    crash = 0,
    st0: { open?: number; hold?: boolean } = {},
  ): void {
    if (!G || G.curl <= 0.03) return;
    const { h, curl, back, lip, cu } = G;
    const crest = [back[4], back[5], back[6]].concat(lip, cu);
    const cd = dense(crest, 7);
    const N = cd.length;
    const wBand = (i: number) =>
      (12 + 24 * Math.sin(clamp(i / (N - 1)) * Math.PI * 0.95) * curl) *
      (i < N * 0.15 ? i / (N * 0.15) : 1);
    const inner: Point2D[] = cd.map((p, i) => {
      const q = cd[Math.min(N - 1, i + 1)];
      const o = cd[Math.max(0, i - 1)];
      const dx = q[0] - o[0];
      const dy = q[1] - o[1];
      const len = Math.hypot(dx, dy) || 1;
      const w = wBand(i);
      return [p[0] - (dy / len) * w, p[1] + (dx / len) * w];
    });
    const grow = smoothstep(seg(rise, 0.45, 1)) * (st0.open || 1) * (1 + crash * 1.5);
    const hs = h / 820;
    const still = st0.hold ? 0.25 : 1;
    const roots: Array<[number, number, number, number]> = [];

    const layer = (isBack: boolean, seedN: number) => {
      const rng = mulberry(seedN);
      const count = isBack ? 12 : 15;
      const st = isBack
        ? { fill: mix(pal.white, pal.sky, 0.36), ink: pal.prusD, lw: 1.8 }
        : { fill: pal.white, ink: pal.prusD, lw: 2.2 };
      for (let i = 0; i < count; i++) {
        const s =
          (isBack ? 0.33 : 0.28) + ((i + (isBack ? 0.5 : 0)) / (count - 1)) * (isBack ? 0.62 : 0.7);
        if (s > 0.99) continue;
        const k = Math.round(s * (N - 1));
        const p = cd[k];
        const q = cd[Math.min(N - 1, k + 1)];
        const o = cd[Math.max(0, k - 1)];
        const tang = Math.atan2(q[1] - o[1], q[0] - o[0]);
        const outN = tang - Math.PI / 2;
        const jig = Math.sin(t12 * 6.5 + i * 1.7 + (isBack ? 2 : 0)) * 0.09 * still;
        const len =
          (isBack ? 100 : 82 + rng() * 50) *
          grow *
          (0.5 + 0.6 * Math.sin(Math.min(1, s * 1.1) * Math.PI)) *
          hs;
        const ang = outN + (isBack ? 0.15 : 0.42) + jig;
        if (!isBack) roots.push([p[0], p[1], outN, (15 + len * 0.12) * (0.6 + 0.4 * hs)]);
        if (len > 8) {
          fclaw(
            c,
            p[0] + (isBack ? -6 : 0),
            p[1] + (isBack ? -8 : 0),
            ang,
            len,
            (isBack ? 18 : 15 + rng() * 5) * (0.6 + 0.4 * hs),
            1.1 + rng() * 0.3,
            len > 45 ? 2 : 1,
            st,
            rng,
          );
        }
      }
    };

    layer(true, 71);
    c.fillStyle = pal.white;
    c.beginPath();
    poly(c, cd.concat(inner.slice().reverse()));
    c.fill();
    c.strokeStyle = pal.prusD;
    c.lineWidth = 2.6;
    c.lineJoin = "round";
    c.beginPath();
    smooth(c, inner);
    c.stroke();
    c.lineWidth = 3;
    c.beginPath();
    smooth(c, cd);
    c.stroke();
    layer(false, 77);

    const rb = mulberry(123);
    const blobs: Array<[number, number, number]> = [];
    for (const [px, py, n, r] of roots) {
      for (let k = 0; k < 6; k++) {
        const a = n + (rb() - 0.5) * 2.6;
        const d = r * (0.1 + rb() * 0.6);
        blobs.push([px + Math.cos(a) * d, py + Math.sin(a) * d, r * (0.22 + rb() * 0.4)]);
      }
    }
    c.strokeStyle = pal.prusD;
    c.lineWidth = 4;
    for (const [bx, by, r] of blobs) {
      c.beginPath();
      c.arc(bx, by, r, 0, TAU);
      c.stroke();
    }
    c.fillStyle = pal.white;
    for (const [bx, by, r] of blobs) {
      c.beginPath();
      c.arc(bx, by, r, 0, TAU);
      c.fill();
    }

    const r2 = mulberry(90 + (Math.floor(t12 * 12) % 3));
    const nc = Math.round(7 * curl);
    for (let idx = 0; idx < nc; idx++) {
      const k = Math.round((0.25 + (idx / Math.max(1, nc - 1)) * 0.55) * (N - 1));
      const p = cd[k];
      const d = (90 + r2() * 110) * grow * hs;
      const a = -Math.PI / 2 + (r2() - 0.15) * 1.3;
      const cx = p[0] + Math.cos(a) * d;
      const cy = p[1] + Math.sin(a) * d;
      const dots: Array<[number, number, number]> = [[0, 0, 7 + r2() * 4]];
      for (let i = 0; i < 4; i++) {
        dots.push([(r2() - 0.5) * 40, (r2() - 0.5) * 34, 3.5 + r2() * 2.5]);
      }
      for (let i = 0; i < 8; i++) {
        dots.push([(r2() - 0.5) * 70, (r2() - 0.5) * 60, 1.4 + r2() * 1.6]);
      }
      for (const [dx, dy, r] of dots) {
        c.fillStyle = pal.white;
        c.beginPath();
        c.arc(cx + dx, cy + dy, r * (0.6 + 0.4 * hs), 0, TAU);
        c.fill();
        c.strokeStyle = pal.prusD;
        c.lineWidth = r > 3 ? 1.6 : 1;
        c.stroke();
      }
    }
  }

  const narrow = width < height;
  const sx = narrow ? width / 1250 : width / 1920;
  const horizon = height * (narrow ? 0.7 : 0.66);
  const top = horizon - 612 * sx;
  const offset = narrow ? -width * 0.21 : 0;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, mix(palette.accent2, palette.surface, 0.22));
  sky.addColorStop(0.43, mix(palette.surface, palette.bg, 0.55));
  sky.addColorStop(1, mix(palette.surface, palette.accent3, 0.19));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(offset, top);
  ctx.scale(sx, sx);

  const mountainX = narrow ? 465 : 420;
  mountain(ctx, mountainX, 641, narrow ? 225 : 310, narrow ? 150 : 205, {
    body: pal.prusL,
    snow: pal.white,
    glow: palette.accent3,
    frac: 0.34,
    seed: 9,
    lines: true,
    lw: 2.8,
  });

  const rise = 0.53 + 0.44 * progress;
  const time = Math.floor(progress * 43) / 12;
  sea(ctx, time, rise, "far");

  ctx.save();
  const waveBase = (height * (narrow ? 0.83 : 0.88) - top) / sx;
  ctx.translate(860, waveBase);
  ctx.scale(narrow ? 0.96 : 1.08, (height * 0.79) / (920 * sx));
  ctx.translate(-860, -742);
  const geometry = wave(ctx, rise, 0.09 * progress);
  foam(ctx, geometry, time, rise, 0.09 * progress);
  ctx.restore();

  sea(ctx, time, rise, "near");

  const edge = (width - offset) / sx;
  const foot = (height - top) / sx;
  const ledge = Math.min(foot - 30, 812);
  const cliff: Point2D[] = [
    [edge - 330, foot + 24],
    [edge - 257, ledge + 72],
    [edge - 212, ledge + 44],
    [edge - 146, ledge + 38],
    [edge - 74, ledge - 4],
    [edge + 8, ledge - 26],
    [edge + 10, foot + 24],
  ];
  rock(ctx, cliff, {
    fill: palette.muted,
    face: mix(palette.muted, palette.ink, 0.32),
    lines: true,
    facets: [
      [cliff[2], cliff[3], [edge - 192, foot + 24]],
      [cliff[4], cliff[5], [edge - 52, foot + 24]],
    ],
    seed: 4,
  });
  pine(ctx, edge - 58, ledge - 5, narrow ? 0.48 : 0.66, {
    seed: 11,
    lean: -0.86,
    bark: mix(palette.ink, palette.muted, 0.4),
    needle: mix(palette.accent, palette.muted, 0.55),
    lw: 2.2,
  });
  ctx.restore();
}
