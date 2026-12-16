// Local self-contained craft engine for Ink Wash style:
// 1) Multi-bristle wet/dry brush engine (Canvas 2D)
// 2) WebGL2 Xuan paper & ink diffusion compositor
// 3) Procedural landscape motifs (mountains, crags, pines, reeds, ripples, vermilion seal)
// 4) SVG path sampler for converting vector contours into calligraphic strokes
import type { Palette } from "@vimo-kit/runtime/public";

// ── Math & deterministic noise utilities ──

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
export const easeInOutCubic = (t: number) => {
  const k = clamp(t);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};

export function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hash1 = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export const noise1 = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash1(i), hash1(i + 1), u);
};

const fbm1 = (x: number) =>
  noise1(x) * 0.55 + noise1(x * 2.1 + 17) * 0.28 + noise1(x * 4.7 + 41) * 0.17;

const hash2 = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export function noise2(x: number, y: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = x - i;
  const g = y - j;
  const u = f * f * (3 - 2 * f);
  const v = g * g * (3 - 2 * g);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v);
}

const fbm2 = (x: number, y: number) =>
  noise2(x, y) * 0.5 +
  noise2(x * 2.07 + 5.1, y * 2.07 + 1.3) * 0.3 +
  noise2(x * 4.3 + 9, y * 4.3 + 3) * 0.2;

/** Five traditional sumi ink tones: charred, thick, heavy, light, pale. */
export const INK_TONES = {
  charred: 0.96,
  thick: 0.82,
  heavy: 0.6,
  light: 0.34,
  pale: 0.16,
} as const;

export type StrokePoint = [number, number] | [number, number, number];
type Point3 = [number, number, number];

export interface InkLayers {
  wet: CanvasRenderingContext2D;
  dry: CanvasRenderingContext2D;
  color: CanvasRenderingContext2D;
}

// ── Brush engine ──

function densify(pts: StrokePoint[], per = 8): Point3[] {
  const press = (p: StrokePoint) => p[2] ?? 1;
  if (pts.length < 3) {
    const out: Point3[] = [];
    const a = pts[0];
    const b = pts[pts.length - 1];
    for (let i = 0; i <= per; i++) {
      const t = i / per;
      out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(press(a), press(b), t)]);
    }
    return out;
  }
  const out: Point3[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      out.push([
        f(p0[0], p1[0], p2[0], p3[0]),
        f(p0[1], p1[1], p2[1], p3[1]),
        lerp(press(p1), press(p2), t),
      ]);
    }
  }
  const l = pts[pts.length - 1];
  out.push([l[0], l[1], press(l)]);
  return out;
}

function resample(pts: Point3[], ds: number) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) {
    acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const L = acc[acc.length - 1] || 1e-6;
  const n = Math.max(2, Math.min(600, Math.ceil(L / ds) + 1));
  const out: Point3[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = (L * i) / (n - 1);
    while (j < pts.length - 2 && acc[j + 1] < s) j++;
    const u = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1e-6));
    out.push([
      lerp(pts[j][0], pts[j + 1][0], u),
      lerp(pts[j][1], pts[j + 1][1], u),
      lerp(pts[j][2], pts[j + 1][2], u),
    ]);
  }
  return { pts: out, len: L };
}

export const BRUSH_PROFILES = {
  taper: (s: number) => Math.min(1, 0.45 + (s / 0.1) * 0.55) * Math.pow(1 - s * 0.9, 0.45),
  even: (s: number) =>
    Math.min(1, 0.55 + (s / 0.05) * 0.45) * Math.min(1, 0.5 + ((1 - s) / 0.06) * 0.5),
  spindle: (s: number) => Math.pow(Math.sin(Math.PI * clamp(s * 0.96 + 0.02)), 0.6),
  leaf: (s: number) => Math.pow(Math.sin(Math.PI * clamp(s)), 0.75),
  nail: (s: number) => Math.pow(1 - s, 0.7) * Math.min(1, 0.7 + s * 6),
  sweep: (s: number) =>
    (0.25 + 0.75 * Math.pow(clamp(s / 0.82), 1.4)) *
    (s > 0.82 ? Math.pow(1 - (s - 0.82) / 0.18, 0.6) : 1),
  press: (s: number) =>
    Math.min(1, 0.3 + (s / 0.15) * 0.7) * Math.min(1, ((1 - s) / 0.12) * 0.8 + 0.2),
  fan: (s: number) =>
    (0.4 + 0.6 * Math.pow(s, 0.8)) *
    Math.min(1, ((1 - s) / 0.06) * 0.6 + 0.4) *
    Math.min(1, (s / 0.05) * 0.5 + 0.5),
  robe: (s: number) =>
    (0.75 + 0.25 * s) *
    Math.min(1, (s / 0.05) * 0.5 + 0.5) *
    Math.min(1, ((1 - s) / 0.08) * 0.7 + 0.3),
  rise: (s: number) =>
    Math.min(1, 0.12 + (s / 0.14) * 0.88) * Math.min(1, ((1 - s) / 0.08) * 0.7 + 0.3),
  cone: (s: number) => Math.pow(1 - s, 0.55) * Math.min(1, (s / 0.04) * 0.6 + 0.4),
  dot: (s: number) => Math.pow(Math.sin(Math.PI * clamp(s * 0.9 + 0.05)), 0.45),
};

export type BrushProfileName = keyof typeof BRUSH_PROFILES;

export interface BrushOptions {
  width?: number;
  tone?: number;
  dry?: number;
  wet?: number;
  profile?: BrushProfileName | ((s: number) => number);
  rough?: number;
  bristles?: number;
  seed?: number;
  step?: number;
  fade?: number;
  bodyWeight?: number;
  bristleWeight?: number;
  color?: [number, number, number] | null;
  side?: number;
  shadeDir?: [number, number];
  wetBristles?: boolean;
  solid?: boolean;
  density?: number;
}

type Bristle = {
  off: number;
  bw: number;
  a: number;
  ph: number;
  load: number;
  gs: number;
  end: number;
};

export interface PreparedStroke {
  P: Point3[];
  n: number;
  len: number;
  ws: number[];
  nx: number[];
  ny: number[];
  w: number;
  tone: number;
  dry: number;
  wet: number;
  br: Bristle[];
  seed: number;
  fade: number;
  bodyK: number;
  brK: number;
  color: [number, number, number] | null;
  side: number;
  brWet: boolean;
  solid: boolean;
}

let autoSeed = 1;

export function buildStroke(pts: StrokePoint[], o: BrushOptions = {}): PreparedStroke {
  const w = o.width ?? 4;
  const seed = o.seed ?? (autoSeed = (autoSeed * 16807) % 2147483647);
  const ds = o.step ?? Math.max(0.25, w * 0.18);
  const { pts: P, len } = resample(densify(pts, o.density ?? 10), ds);
  const n = P.length;
  const prof = typeof o.profile === "function" ? o.profile : BRUSH_PROFILES[o.profile ?? "taper"];
  const rough = o.rough ?? 0.12;
  const ws: number[] = [];
  const nx: number[] = [];
  const ny: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    ws.push(
      Math.max(
        w * 0.04,
        w *
          prof(s) *
          P[i][2] *
          (1 + rough * (noise1(seed * 0.013 + (s * len) / (w * 1.3 + 1)) * 2 - 1)),
      ),
    );
    const a = P[Math.max(0, i - 1)];
    const b = P[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const L = Math.hypot(dx, dy) || 1;
    nx.push(-dy / L);
    ny.push(dx / L);
  }
  const dry = o.dry ?? 0.25;
  let side = o.side ?? 0;
  if (o.shadeDir) {
    let ax = 0;
    let ay = 0;
    for (let i = 0; i < n; i++) {
      ax += nx[i];
      ay += ny[i];
    }
    side = Math.abs(o.side || 1) * Math.sign(ax * o.shadeDir[0] + ay * o.shadeDir[1] || 1);
  }
  const nb = o.bristles ?? Math.round(clamp(w * 1.1, 4, 56));
  const R = mulberry32(seed);
  const br: Bristle[] = [];
  for (let j = 0; j < nb; j++) {
    const off = (j + 0.5) / nb - 0.5 + ((R() - 0.5) * 0.6) / nb;
    const edge = Math.abs(off) * 2;
    br.push({
      off,
      bw: (w / nb) * (1.0 + R() * 1.1),
      a: 0.55 + R() * 0.45,
      ph: R() * 1000,
      load: 1 - dry * (0.15 + 0.85 * edge) * (0.5 + R() * 0.7),
      gs: 0.5 + R() * 1.6,
      end: 1 - R() * dry * 0.35,
    });
  }
  return {
    P,
    n,
    len,
    ws,
    nx,
    ny,
    w,
    tone: o.tone ?? INK_TONES.thick,
    dry,
    wet: o.wet ?? 0,
    br,
    seed,
    fade: o.fade ?? dry * 0.55,
    bodyK: o.bodyWeight ?? 1,
    brK: o.bristleWeight ?? 1,
    color: o.color ?? null,
    side,
    brWet: Boolean(o.wetBristles),
    solid: Boolean(o.solid),
  };
}

export function drawStroke(L: Partial<InkLayers>, s: PreparedStroke, p = 1, alphaMul = 1) {
  if (p <= 0 || alphaMul <= 0) return;
  const clampedP = clamp(p);
  const { P, n, ws, nx, ny } = s;
  const m = (n - 1) * clampedP;
  const k = Math.floor(m);
  const f = m - k;
  const cnt = f > 0.001 && k < n - 1 ? k + 2 : k + 1;
  const X = (i: number) => (i <= k ? P[i][0] : lerp(P[k][0], P[k + 1][0], f));
  const Y = (i: number) => (i <= k ? P[i][1] : lerp(P[k][1], P[k + 1][1], f));
  const CC = s.color ? s.color.join(",") : "0,0,0";
  const WW = (i: number) => ws[Math.min(i, n - 1)] * (clampedP < 1 && i >= cnt - 2 ? 0.75 : 1);

  const bodyA = s.tone * Math.pow(1 - s.dry, 1.6) * s.bodyK * alphaMul;
  if (bodyA > 0.004) {
    const path = new Path2D();
    for (let i = 0; i < cnt; i++) {
      const j = Math.min(i, n - 1);
      const hw = WW(i) / 2;
      const x = X(i) + nx[j] * hw;
      const y = Y(i) + ny[j] * hw;
      if (i) path.lineTo(x, y);
      else path.moveTo(x, y);
    }
    for (let i = cnt - 1; i >= 0; i--) {
      const j = Math.min(i, n - 1);
      const hw = WW(i) / 2;
      path.lineTo(X(i) - nx[j] * hw, Y(i) - ny[j] * hw);
    }
    path.closePath();
    const fillGrad = (c: CanvasRenderingContext2D | undefined, a: number) => {
      if (!c || a <= 0.003) return;
      const gr = c.createLinearGradient(P[0][0], P[0][1], P[n - 1][0], P[n - 1][1]);
      gr.addColorStop(0, `rgba(${CC},${clamp(a)})`);
      gr.addColorStop(1, `rgba(${CC},${clamp(a * (1 - s.fade))})`);
      c.fillStyle = gr;
      c.fill(path);
    };
    if (s.color) fillGrad(L.color, bodyA);
    else if (s.solid) {
      fillGrad(L.dry, bodyA * 0.92);
      if (s.wet > 0) fillGrad(L.wet, bodyA * s.wet);
    } else {
      if (s.wet > 0) fillGrad(L.wet, bodyA * s.wet);
      if (s.wet < 1) fillGrad(L.dry, bodyA * (1 - s.wet) * 0.8);
    }
  }

  const c = s.color ? L.color : s.brWet ? L.wet : L.dry;
  if (!c || s.brK <= 0) return;
  const brA = s.tone * alphaMul * s.brK * (s.brWet ? 1 : s.wet > 0.6 ? 0.12 : 1);
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = `rgb(${CC})`;
  const dsl = s.len / (n - 1);
  for (const b of s.br) {
    const e = Math.min(m, (n - 1) * b.end);
    const kk = Math.floor(e);
    if (kk < 1) continue;
    const lat = s.side ? lerp(1 - Math.abs(s.side), 1, clamp(b.off * Math.sign(s.side) * 1.6 + 0.5)) : 1;
    c.globalAlpha = clamp(brA * b.a * lat);
    c.lineWidth = b.bw;
    c.beginPath();
    let on = false;
    const gsc = Math.max(6, s.w * 1.4) * b.gs;
    for (let i = 0; i <= kk; i++) {
      const u = i / (n - 1);
      const sl = i * dsl;
      const ink = b.load - s.dry * (0.08 + 1.15 * Math.pow(u, 1.25));
      const v =
        ink +
        (noise1(b.ph + sl / gsc) - 0.5) * 0.9 * s.dry +
        (noise1(b.ph * 1.7 + sl / (gsc * 0.18)) - 0.5) * 0.25 * s.dry;
      if (v > 0.42 * s.dry + 0.02) {
        const hw = ws[i] * (b.off + (noise1(b.ph * 3 + sl / (gsc * 2)) - 0.5) * 0.07);
        const x = P[i][0] + nx[i] * hw;
        const y = P[i][1] + ny[i] * hw;
        if (on) c.lineTo(x, y);
        else c.moveTo(x, y);
        on = true;
      } else {
        on = false;
      }
    }
    c.stroke();
  }
  c.globalAlpha = 1;
}

export function drawStrokeSequence(
  L: Partial<InkLayers>,
  strokes: PreparedStroke[],
  p = 1,
  alphaMul = 1,
  overlap = 0.15,
) {
  if (!strokes.length) return;
  if (p >= 1) {
    for (const s of strokes) drawStroke(L, s, 1, alphaMul);
    return;
  }
  const tot = strokes.reduce((a, s) => a + s.len + 20, 0);
  let acc = 0;
  for (const s of strokes) {
    const t0 = acc / tot;
    const t1 = (acc + s.len + 20) / tot;
    acc += s.len + 20;
    drawStroke(L, s, (p - t0) / ((t1 - t0) * (1 + overlap)), alphaMul);
  }
}

export function rawInkDot(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  a: number,
  rot = 0,
  sq = 1,
  seed = 0,
) {
  if (a <= 0.003 || r <= 0.05) return;
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(1, sq);
  c.globalAlpha = clamp(a);
  c.fillStyle = "rgb(0,0,0)";
  c.beginPath();
  const N = 18;
  const ph = seed * 7.13 + x * 0.01;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const rr = r * (0.78 + 0.44 * noise1(ph + i * 0.9) + 0.12 * Math.sin(t * 3 + ph));
    if (i) c.lineTo(Math.cos(t) * rr, Math.sin(t) * rr);
    else c.moveTo(Math.cos(t) * rr, Math.sin(t) * rr);
  }
  c.fill();
  c.restore();
  c.globalAlpha = 1;
}

export function rawInkWash(
  c: CanvasRenderingContext2D,
  poly: [number, number][],
  a: number,
  jit = 0,
  seed = 0,
  grad: [number, number, number, number, number, number] | null = null,
) {
  if (a <= 0.003) return;
  const pts: [number, number][] = [];
  const N = poly.length;
  for (let i = 0; i < N; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % N];
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const k = jit ? Math.max(1, Math.min(24, Math.round(L / Math.max(2, jit * 2.5)))) : 1;
    const nx = -(q[1] - p[1]) / (L || 1);
    const ny = (q[0] - p[0]) / (L || 1);
    for (let j = 0; j < k; j++) {
      const u = j / k;
      const d = jit ? (noise1(seed * 3.1 + i * 5.3 + u * k * 0.8) - 0.5) * jit * 2 : 0;
      pts.push([lerp(p[0], q[0], u) + nx * d, lerp(p[1], q[1], u) + ny * d]);
    }
  }
  c.globalAlpha = 1;
  if (grad) {
    const gr = c.createLinearGradient(grad[0], grad[1], grad[2], grad[3]);
    gr.addColorStop(0, `rgba(0,0,0,${clamp(a * grad[4])})`);
    gr.addColorStop(1, `rgba(0,0,0,${clamp(a * grad[5])})`);
    c.fillStyle = gr;
  } else {
    c.fillStyle = `rgba(0,0,0,${clamp(a)})`;
  }
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
  c.closePath();
  c.fill();
}

// ── WebGL2 Xuan Paper & Ink Diffusion Compositor ──

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p,0,1); }`;

const SHARED_GLSL = `
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0., w = .5; for(int i=0;i<5;i++){ a += w*vn(p); p = p*2.03 + 17.1; w *= .5; } return a; }
float fiber(vec2 p, float ang){ float c = cos(ang), s = sin(ang); vec2 q = vec2(c*p.x + s*p.y, -s*p.x + c*p.y);
  float n = vn(vec2(q.x*.018, q.y*.9)); return smoothstep(.78, .95, n); }
vec3 paperK(vec2 p, float zoom){
  float fine = clamp(zoom*1.2, 0., 1.);
  float cloud = fbm(p*.0028) - .5, cloud2 = fbm(p*.011 + 3.) - .5;
  float fb = fiber(p, .35) + fiber(p + 91., 2.1) * .8 + fiber(p*1.7 + 13., 1.2) * .6;
  float grain = vn(p*.9) - .5;
  vec3 c = vec3(1. + cloud*.07 + cloud2*.03*fine + grain*.035*fine);
  c += vec3(.019,.017,.014) * fb * fine;
  c -= vec3(.013,.015,.02) * smoothstep(.65,.9, vn(p*.05 + 7.)) * fine;
  return c;
}
void noises(vec2 p, out vec4 n1, out vec4 n2){
  n1 = vec4(fbm(p*.012), fbm(p*.012 + 31.), vn(p*.21), vn(p*.21 + 7.));
  n2 = vec4(vn(p*.35), fbm(p*.06), vn(p*.7), vn(p*.7 + 5.));
}`;

const FS_BAKE = `#version 300 es
precision highp float;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
uniform vec2 res;
${SHARED_GLSL}
void main(){
  vec2 fc = gl_FragCoord.xy; fc.y = res.y - fc.y;
  vec3 k = paperK(fc, 1.);
  float tooth = smoothstep(.62, .9, vn(fc*.55 + 3.));
  float sp = smoothstep(.2, .45, vn(fc*.8 + 11.));
  o0 = vec4((k - .8) * 2.5, tooth);
  vec4 n1, n2; noises(fc, n1, n2);
  o1 = n1;
  o2 = vec4(n2.x, n2.y, n2.z, sp);
  o3 = vec4(fbm(fc*.004 + 5.)*.55 + fbm(fc*.02)*.25, 0., 0., 1.);
}`;

const FS_DOWN = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D wA, dA, cA;
uniform ivec2 fullSize;
void main(){
  ivec2 base = ivec2(gl_FragCoord.xy) * 4;
  ivec2 lim = fullSize - 1;
  float mw = 0., md = 0., mc = 0.;
  for (int dy = 0; dy < 4; dy++) {
    int y = min(base.y + dy, lim.y);
    for (int dx = 0; dx < 4; dx++) {
      ivec2 p = ivec2(min(base.x + dx, lim.x), y);
      mw = max(mw, texelFetch(wA, p, 0).a);
      md = max(md, texelFetch(dA, p, 0).a);
      mc = max(mc, texelFetch(cA, p, 0).a);
    }
  }
  o = vec4(mw, md, mc, 1.);
}`;

const FS_DILATE = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D qT;
uniform ivec2 qSize;
uniform int padW;
void main(){
  ivec2 base = ivec2(gl_FragCoord.xy) * 4;
  ivec2 lim = qSize - 1;
  float mw = 0., md = 0., mc = 0.;
  for (int dy = -padW; dy <= 3 + padW; dy++) {
    int y = clamp(base.y + dy, 0, lim.y);
    bool inDCY = dy >= -1 && dy <= 4;
    for (int dx = -padW; dx <= 3 + padW; dx++) {
      vec3 v = texelFetch(qT, ivec2(clamp(base.x + dx, 0, lim.x), y), 0).rgb;
      mw = max(mw, v.r);
      if (inDCY && dx >= -1 && dx <= 4) {
        md = max(md, v.g);
        mc = max(mc, v.b);
      }
    }
  }
  o = vec4(mw, md, mc, 1.);
}`;

const FS_MAIN = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D wA, dA, cA, pT, nT1, nT2, nT3, occT;
uniform vec2 res;
uniform ivec2 occSize;
uniform vec3 paperX;
uniform float bleed, rim;
uniform vec4 rev;
uniform float vig, warm, withPaper, useTex, useOcc;
uniform vec3 paperCol, inkDark, inkPale;
${SHARED_GLSL}
const vec2 PD[12] = vec2[](vec2(-.326,-.406), vec2(-.840,-.074), vec2(-.696,.457), vec2(-.203,.621), vec2(.962,-.195), vec2(.473,-.480),
  vec2(.519,.767), vec2(.185,-.893), vec2(.507,.064), vec2(.896,.412), vec2(-.322,-.933), vec2(-.792,-.598));
float revealM(vec2 fc){
  if (rev.w < .5) return 1.;
  float d = length(fc - rev.xy); float n = useTex > .5 ? texture(nT3, fc / res).r : fbm(fc*.004 + 5.)*.55 + fbm(fc*.02)*.25;
  return 1. - smoothstep(rev.z*.92, rev.z, d * (.7 + n));
}
vec4 N1(vec2 fc, vec2 p){ if (useTex > .5) return texture(nT1, fc / res); vec4 a, b; noises(p, a, b); return a; }
vec4 N2(vec2 fc, vec2 p){ if (useTex > .5) return texture(nT2, fc / res); vec4 a, b; noises(p, a, b); return vec4(b.x, b.y, b.z, smoothstep(.2, .45, vn(p*.8 + 11.))); }
float jy(vec2 fc, vec2 p){ if (useTex > .5) return texture(nT2, (fc + vec2(37., 11.)) / res).z; return vn(p*.7 + 5.); }
float toothAt(vec2 fc, vec2 p){ if (useTex > .5) return texture(pT, fc / res).a; return smoothstep(.62, .9, vn(p*.55 + 3.)); }
vec3 paperAt(vec2 fc, vec2 p){ if (useTex > .5) return texture(pT, fc / res).rgb * .4 + .8; return paperK(p, paperX.z); }
float inkD(vec2 fc, vec2 p, int rvMode, bool hasWet, bool hasDry){
  bool rv = rvMode == 1;
  float wet = 0.;
  vec4 n2 = (hasWet || hasDry) ? N2(fc, p) : vec4(0.);
  if (hasWet) {
    vec4 n1 = N1(fc, p);
    vec2 disp = n1.xy - .5, feather = n1.zw - .5;
    float R = bleed;
    vec2 q = fc + disp * R * 1.1 + feather * R * .35;
    float a = 0., b = 0.;
    if (rv) {
      for (int i = 0; i < 12; i++) {
        vec2 o1 = q + PD[i] * R * .5, o2 = q + PD[i] * R * 1.35;
        a += texture(wA, o1 / res).a * revealM(o1);
        b += texture(wA, o2 / res).a * revealM(o2);
      }
    } else {
      for (int i = 0; i < 12; i++) {
        a += texture(wA, (q + PD[i] * R * .5) / res).a;
        b += texture(wA, (q + PD[i] * R * 1.35) / res).a;
      }
    }
    a *= (1. / 12.); b *= (1. / 12.);
    float s0 = texture(wA, q / res).a * (rv ? revealM(q) : 1.);
    float edge = max(0., a - b);
    wet = mix(s0, a, .72) * (.86 + .22*n2.y) + edge * rim * (.8 + .5*n2.x) + b * .10;
  }
  float dry = 0.;
  if (hasDry) {
    vec2 j = vec2(n2.z, jy(fc, p)) - .5;
    dry = texture(dA, (fc + j * 1.6) / res).a;
    if (rv) dry *= revealM(fc);
    float tooth = toothAt(fc, p) * .45;
    dry *= 1. - tooth * (1. - dry*.5);
  }
  return clamp(1. - (1. - clamp(wet,0.,1.)) * (1. - clamp(dry,0.,1.)), 0., 1.);
}
vec3 inkCol(float D){ return mix(inkPale, inkDark, smoothstep(.0, .85, D)); }
void main(){
  vec2 fc = gl_FragCoord.xy; fc.y = res.y - fc.y;
  vec2 p = (fc + paperX.xy) / paperX.z;
  int rvMode = 0;
  if (rev.w > .5) {
    float dRev = length(fc - rev.xy);
    float rPad = bleed * 2.1 + 2.;
    if ((dRev - rPad) * .68 >= rev.z) rvMode = 2;
    else if ((dRev + rPad) * 1.56 > rev.z * .92) rvMode = 1;
  }
  bool hasWet = true, hasDry = true, hasCol = true;
  if (rvMode == 2) {
    hasWet = false; hasDry = false; hasCol = false;
  } else if (useOcc > .5) {
    ivec2 tc = clamp(ivec2(fc) >> 4, ivec2(0), occSize - 1);
    vec3 occ = texelFetch(occT, tc, 0).rgb;
    hasWet = occ.r > 0.;
    hasDry = occ.g > 0.;
    hasCol = occ.b > 0.;
  }
  if (!hasWet && !hasDry && !hasCol) {
    if (withPaper > .5) {
      vec3 c = paperCol * paperAt(fc, p);
      vec2 uv = gl_FragCoord.xy / res - .5;
      c *= 1. - vig * dot(uv*vec2(1.,.9), uv*vec2(1.,.9)) * 1.2;
      c = mix(c, c * vec3(1.02, .99, .94), warm);
      o = vec4(clamp(c, 0., 1.), 1.);
    } else {
      o = vec4(0.);
    }
    return;
  }
  float D = (hasWet || hasDry) ? inkD(fc, p, rvMode, hasWet, hasDry) : 0.;
  vec4 C = hasCol ? texture(cA, fc / res) : vec4(0.);
  if (hasCol && rvMode == 1) C.a *= revealM(fc);
  float sp = hasCol ? ((useTex > .5 ? texture(nT2, fc / res).w : smoothstep(.2, .45, vn(p*.8 + 11.))) * .25 + .75) : 1.;
  vec3 pk = paperAt(fc, p);
  if (withPaper > .5) {
    vec3 pc = paperCol * pk;
    vec3 c = pc * mix(vec3(1.), inkCol(D), clamp(D*1.05, 0., 1.));
    if (C.a > 0.) c = mix(c, C.rgb * pk, C.a * sp);
    vec2 uv = gl_FragCoord.xy / res - .5;
    c *= 1. - vig * dot(uv*vec2(1.,.9), uv*vec2(1.,.9)) * 1.2;
    c = mix(c, c * vec3(1.02, .99, .94), warm);
    o = vec4(clamp(c, 0., 1.), 1.);
  } else {
    float a = clamp(D*1.05, 0., 1.);
    vec3 ic = inkCol(D) * mix(vec3(1.), pk, .6);
    float ca = C.a * sp;
    vec3 cc = C.rgb * mix(vec3(1.), pk, .6);
    o = vec4(cc * ca + ic * a * (1. - ca), ca + a * (1. - ca));
  }
}`;

type OccupancyBuffer = {
  qTex: WebGLTexture;
  qFb: WebGLFramebuffer;
  qW: number;
  qH: number;
  oTex: WebGLTexture;
  oFb: WebGLFramebuffer;
  oW: number;
  oH: number;
};

type CompositorState = {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  pr: WebGLProgram;
  U: (n: string) => WebGLUniformLocation | null;
  tex: WebGLTexture[];
  bake: WebGLProgram;
  down: WebGLProgram;
  dilate: WebGLProgram;
  bakedTex: Map<string, { p: WebGLTexture; n1: WebGLTexture; n2: WebGLTexture; n3: WebGLTexture }>;
  occ: Map<string, OccupancyBuffer>;
  W: number;
  H: number;
};

let sharedCompositor: CompositorState | null = null;

function createTexture(gl: WebGL2RenderingContext, w = 1, h = 1, nearest = false) {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  const f = nearest ? gl.NEAREST : gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return t;
}

function getCompositor(): CompositorState {
  if (sharedCompositor) return sharedCompositor;
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;
  const gl = canvas.getContext("webgl2", {
    preserveDrawingBuffer: true,
    antialias: false,
    premultipliedAlpha: true,
  });
  if (!gl) throw new Error("InkWash requires WebGL2");
  const sh = (t: number, s: string) => {
    const x = gl.createShader(t)!;
    gl.shaderSource(x, s);
    gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(x) ?? "Shader compile failed");
    }
    return x;
  };
  const makeProg = (fs: string) => {
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(pr, 0, "p");
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(pr) ?? "Shader link failed");
    }
    return pr;
  };
  const pr = makeProg(FS_MAIN);
  const bake = makeProg(FS_BAKE);
  const down = makeProg(FS_DOWN);
  const dilate = makeProg(FS_DILATE);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.useProgram(down);
  ["wA", "dA", "cA"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(down, n), i));
  gl.useProgram(dilate);
  gl.uniform1i(gl.getUniformLocation(dilate, "qT"), 7);

  gl.useProgram(pr);
  const tex = ["wA", "dA", "cA"].map((n, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    const t = createTexture(gl);
    gl.uniform1i(gl.getUniformLocation(pr, n), i);
    return t;
  });
  ["pT", "nT1", "nT2", "nT3"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(pr, n), 3 + i));
  gl.uniform1i(gl.getUniformLocation(pr, "occT"), 7);

  const locs = new Map<string, WebGLUniformLocation | null>();
  const U = (n: string) => {
    if (!locs.has(n)) locs.set(n, gl.getUniformLocation(pr, n));
    return locs.get(n)!;
  };
  sharedCompositor = {
    gl,
    canvas,
    pr,
    U,
    tex,
    bake,
    down,
    dilate,
    bakedTex: new Map(),
    occ: new Map(),
    W: 2,
    H: 2,
  };
  return sharedCompositor;
}

function getBakedTextures(g: CompositorState, w: number, h: number) {
  const key = `${w}x${h}`;
  const hit = g.bakedTex.get(key);
  if (hit) return hit;
  const gl = g.gl;
  gl.activeTexture(gl.TEXTURE7);
  const p = createTexture(gl, w, h);
  const n1 = createTexture(gl, w, h);
  const n2 = createTexture(gl, w, h);
  const n3 = createTexture(gl, w, h);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  [p, n1, n2, n3].forEach((t, i) =>
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0),
  );
  gl.drawBuffers([
    gl.COLOR_ATTACHMENT0,
    gl.COLOR_ATTACHMENT1,
    gl.COLOR_ATTACHMENT2,
    gl.COLOR_ATTACHMENT3,
  ]);
  gl.useProgram(g.bake);
  gl.uniform2f(gl.getUniformLocation(g.bake, "res"), w, h);
  gl.viewport(0, 0, w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.useProgram(g.pr);
  const baked = { p, n1, n2, n3 };
  g.bakedTex.set(key, baked);
  return baked;
}

function computeOccupancy(g: CompositorState, w: number, h: number, bleed: number): OccupancyBuffer {
  const key = `${w}x${h}`;
  let b = g.occ.get(key);
  const gl = g.gl;
  if (!b) {
    gl.activeTexture(gl.TEXTURE7);
    const qW = Math.max(1, Math.ceil(w / 4));
    const qH = Math.max(1, Math.ceil(h / 4));
    const oW = Math.max(1, Math.ceil(w / 16));
    const oH = Math.max(1, Math.ceil(h / 16));
    const qTex = createTexture(gl, qW, qH, true);
    const qFb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, qFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, qTex, 0);
    const oTex = createTexture(gl, oW, oH, true);
    const oFb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, oFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, oTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    b = { qTex, qFb, qW, qH, oTex, oFb, oW, oH };
    g.occ.set(key, b);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, b.qFb);
  gl.viewport(0, 0, b.qW, b.qH);
  gl.useProgram(g.down);
  gl.uniform2i(gl.getUniformLocation(g.down, "fullSize"), w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.bindFramebuffer(gl.FRAMEBUFFER, b.oFb);
  gl.viewport(0, 0, b.oW, b.oH);
  gl.useProgram(g.dilate);
  gl.activeTexture(gl.TEXTURE7);
  gl.bindTexture(gl.TEXTURE_2D, b.qTex);
  gl.uniform2i(gl.getUniformLocation(g.dilate, "qSize"), b.qW, b.qH);
  gl.uniform1i(gl.getUniformLocation(g.dilate, "padW"), Math.max(1, Math.ceil((bleed * 2.1 + 2) * 0.25)));
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(g.pr);
  return b;
}

export interface InkCanvasSet {
  wet: HTMLCanvasElement;
  dry: HTMLCanvasElement;
  color: HTMLCanvasElement;
  layers: InkLayers;
  w: number;
  h: number;
  clear: () => void;
}

export function createInkCanvasSet(w: number, h: number): InkCanvasSet {
  const mk = () => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  };
  const wet = mk();
  const dry = mk();
  const color = mk();
  const layers: InkLayers = {
    wet: wet.getContext("2d")!,
    dry: dry.getContext("2d")!,
    color: color.getContext("2d")!,
  };
  const clear = () => {
    for (const c of [layers.wet, layers.dry, layers.color]) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
      c.clearRect(0, 0, w, h);
    }
  };
  return { wet, dry, color, layers, w, h, clear };
}

const canvasPool = new Map<string, InkCanvasSet[]>();
export function borrowInkCanvasSet(w: number, h: number, slot: number): InkCanvasSet {
  const key = `${w}x${h}`;
  const list = canvasPool.get(key) ?? [];
  while (list.length <= slot) list.push(createInkCanvasSet(w, h));
  canvasPool.set(key, list);
  return list[slot];
}

export interface CompositeOptions {
  palette: Palette;
  withPaper: boolean;
  bleed?: number;
  rim?: number;
  paperOffset?: [number, number, number];
  reveal?: [number, number, number] | null;
  vignette?: number;
  warmth?: number;
  inkColor?: string;
}

const hexToUnitRgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export function compositeInk(target: CanvasRenderingContext2D, set: InkCanvasSet, o: CompositeOptions) {
  const g = getCompositor();
  const { gl } = g;
  const { w, h } = set;
  if (g.W < w || g.H < h) {
    g.W = Math.max(g.W, w);
    g.H = Math.max(g.H, h);
    g.canvas.width = g.W;
    g.canvas.height = g.H;
  }
  gl.useProgram(g.pr);
  gl.viewport(0, 0, w, h);
  [set.wet, set.dry, set.color].forEach((cv, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, g.tex[i]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  });
  const off = o.paperOffset ?? [0, 0, 1];
  const bleed = o.bleed ?? 6;
  const fullScreen = off[0] === 0 && off[1] === 0 && off[2] === 1 && w * h > 400000;
  const U = g.U;
  if (fullScreen) {
    const t = getBakedTextures(g, w, h);
    const occ = computeOccupancy(g, w, h, bleed);
    [t.p, t.n1, t.n2, t.n3].forEach((x, i) => {
      gl.activeTexture(gl.TEXTURE3 + i);
      gl.bindTexture(gl.TEXTURE_2D, x);
    });
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, occ.oTex);
    gl.uniform2i(U("occSize"), occ.oW, occ.oH);
    gl.viewport(0, 0, w, h);
  }
  gl.uniform1f(U("useTex"), fullScreen ? 1 : 0);
  gl.uniform1f(U("useOcc"), fullScreen ? 1 : 0);
  gl.uniform2f(U("res"), w, h);
  gl.uniform3f(U("paperX"), off[0], off[1], off[2]);
  gl.uniform1f(U("bleed"), bleed);
  gl.uniform1f(U("rim"), o.rim ?? 0.8);
  const rv = o.reveal;
  gl.uniform4f(U("rev"), rv ? rv[0] : 0, rv ? rv[1] : 0, rv ? rv[2] : 0, rv ? 1 : 0);
  gl.uniform1f(U("vig"), o.vignette ?? 0.22);
  gl.uniform1f(U("warm"), o.warmth ?? 0.5);
  gl.uniform1f(U("withPaper"), o.withPaper ? 1 : 0);
  const paperRgb = hexToUnitRgb(o.palette.bg);
  const darkRgb = hexToUnitRgb(o.inkColor ?? o.palette.ink);
  const paleRgb =
    o.inkColor && o.inkColor !== o.palette.ink
      ? darkRgb.map((v, i) => v * 0.55 + paperRgb[i] * 0.45)
      : hexToUnitRgb(o.palette.muted);
  gl.uniform3f(U("paperCol"), paperRgb[0], paperRgb[1], paperRgb[2]);
  gl.uniform3f(U("inkDark"), darkRgb[0], darkRgb[1], darkRgb[2]);
  gl.uniform3f(U("inkPale"), paleRgb[0], paleRgb[1], paleRgb[2]);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  target.drawImage(g.canvas, 0, g.H - h, w, h, 0, 0, w, h);
}

// ── Landscape & Seal Primitives ──

export function ridgeCurve(peaks: [number, number, number][], baseY: number, seed = 1, rough = 18) {
  return (x: number) => {
    let y = 0;
    for (const [px, h, w] of peaks) {
      const d = Math.abs(x - px) / w;
      y = Math.max(y, h * Math.exp(-Math.pow(d, 1.7)) * (1 - 0.12 * Math.exp(-d * d * 30)));
    }
    const n =
      (fbm1(x * 0.004 + seed) - 0.5) * rough +
      (noise1(x * 0.018 + seed * 3) - 0.5) * rough * 0.45 +
      (noise1(x * 0.07 + seed * 5) - 0.5) * rough * 0.12;
    return baseY - y * (1 + (noise1(x * 0.01 + seed) - 0.5) * 0.25) - n;
  };
}

const mountainCache = new Map<string, HTMLCanvasElement>();

export function buildMountainBody(
  o: {
    W: number;
    H: number;
    ridge: (x: number) => number;
    depth: number;
    tone: number;
    rim?: number;
    rimWidth?: number;
    mist?: number;
    seed?: number;
    mask?: (x: number) => number;
  },
  cacheKey?: string,
): HTMLCanvasElement {
  const key = cacheKey ? `${cacheKey}|${o.W}x${o.H}` : null;
  if (key && mountainCache.has(key)) return mountainCache.get(key)!;
  const { W, H } = o;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const c = cv.getContext("2d")!;
  const img = c.createImageData(W, H);
  const D = img.data;
  const sd = o.seed ?? 1;
  const depth = o.depth;
  const rimW = o.rimWidth ?? 16;
  for (let x = 0; x < W; x++) {
    const r = o.ridge(x);
    const y0 = Math.max(0, Math.floor(r));
    const colK = 0.8 + 0.4 * noise2(x * 0.012 + sd, 3.3);
    const xm = o.mask ? o.mask(x) : 1;
    if (xm <= 0) continue;
    for (let y = y0; y < Math.min(H, r + depth); y++) {
      const d = y - r;
      if (d < -1) continue;
      const cover = d < 0 ? 1 + d : 1;
      const f = Math.pow(1 - d / depth, 1.6);
      const tex = 0.7 + 0.6 * fbm2(x * 0.018 + sd, y * 0.03);
      const mist = o.mist
        ? clamp(1 - o.mist * Math.max(0, fbm2(x * 0.0025 + sd * 2, y * 0.012) - 0.38) * 3.2)
        : 1;
      const a = o.tone * (f * 0.6 * tex + Math.exp(-d / rimW) * (o.rim ?? 0.7) * colK) * mist * cover * xm;
      D[(y * W + x) * 4 + 3] = Math.min(255, a * 255);
    }
  }
  c.putImageData(img, 0, 0);
  if (key) {
    if (mountainCache.size > 24) mountainCache.clear();
    mountainCache.set(key, cv);
  }
  return cv;
}

export function drawMountainCun(
  L: InkLayers,
  o: { x0: number; x1: number; ridge: (x: number) => number; tone: number; seed?: number },
) {
  const R = mulberry32(o.seed ?? 1);
  const nC = Math.round(((o.x1 - o.x0) / 100) * 1.2);
  for (let i = 0; i < nC; i++) {
    const x = lerp(o.x0 + 20, o.x1 - 20, R());
    const y = o.ridge(x) + 4 + R() * 30;
    const sl = (o.ridge(x + 8) - o.ridge(x - 8)) / 16;
    const len = 25 + R() * 60;
    const dx = clamp(sl * len * 0.8, -len * 0.7, len * 0.7);
    const pts: [number, number][] = [
      [x, y],
      [x + dx * 0.45 + (R() - 0.5) * 6, y + len * 0.5],
      [x + dx * 0.8, y + len],
    ];
    drawStroke(
      L,
      buildStroke(pts, {
        width: 7 + R() * 9,
        tone: o.tone * (1.3 + R() * 0.8),
        shadeDir: [-1, 0],
        side: 0.7,
        wetBristles: true,
        bodyWeight: 0.25,
        dry: 0.6 + R() * 0.2,
        wet: 0.8,
        profile: "spindle",
        seed: (o.seed ?? 1) * 1000 + i,
      }),
      1,
      0.75,
    );
  }
  const nM = Math.round(((o.x1 - o.x0) / 100) * 1.5);
  for (let i = 0; i < nM; i++) {
    const x = lerp(o.x0 + 10, o.x1 - 10, R());
    const y = o.ridge(x) + R() * 8;
    for (let k = 0; k < 3; k++) {
      rawInkDot(
        L.wet,
        x + (R() - 0.5) * 14,
        y + R() * 5,
        1.2 + R() * 2.2,
        clamp(o.tone * 3),
        R() * 3,
        0.6 + R() * 0.3,
        (o.seed ?? 1) + i * 3 + k,
      );
    }
  }
}

export function drawRipple(
  L: InkLayers,
  x: number,
  y: number,
  r: number,
  alpha: number,
  seed = 1,
  squash = 0.2,
  width = 3,
) {
  if (alpha <= 0.01 || r < 1) return;
  const n = 28;
  const ph = (seed * 1.7) % 6.28;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = ph + (i / n) * Math.PI * 1.86;
    pts.push([x + Math.cos(t) * r, y + Math.sin(t) * r * squash]);
  }
  drawStroke(
    L,
    buildStroke(pts, { width, tone: 0.75, dry: 0.55, wet: 0.45, profile: "taper", seed: seed * 7 }),
    1,
    alpha,
  );
}

export function drawVermilionSeal(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rgb: [number, number, number],
  alpha = 1,
  seed = 3,
  glyphs?: string,
) {
  if (alpha <= 0) return;
  c.save();
  c.translate(x, y);
  const S = size;
  const jit = S * 0.018;
  c.beginPath();
  const N = 28;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * 4;
    const side = Math.floor(t);
    const u = t - side;
    let px: number;
    let py: number;
    if (side === 0) {
      px = u * S;
      py = 0;
    } else if (side === 1) {
      px = S;
      py = u * S;
    } else if (side === 2) {
      px = S - u * S;
      py = S;
    } else {
      px = 0;
      py = S - u * S;
    }
    px += (noise1(seed + i * 1.3) - 0.5) * jit * 2;
    py += (noise1(seed + 40 + i * 1.3) - 0.5) * jit * 2;
    if (i) c.lineTo(px, py);
    else c.moveTo(px, py);
  }
  c.closePath();
  c.fillStyle = `rgba(${rgb.join(",")},${clamp(alpha)})`;
  c.fill();
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "rgb(0,0,0)";
  c.strokeStyle = "rgb(0,0,0)";
  c.lineCap = "round";
  c.lineJoin = "round";
  if (glyphs) {
    const chars = [...glyphs].slice(0, 4);
    const cols = chars.length > 2 ? 2 : 1;
    const rows = chars.length === 1 ? 1 : 2;
    const cw = (S * 0.8) / cols;
    const ch = (S * 0.8) / rows;
    c.font = `900 ${Math.min(cw, ch * 1.15) * 0.92}px "Noto Serif", Georgia, serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    chars.forEach((chStr, i) => {
      const col = cols - 1 - Math.floor(i / rows);
      const row = i % rows;
      c.save();
      c.translate(S * 0.1 + cw * (col + 0.5), S * 0.1 + ch * (row + 0.5));
      if (rows === 2 && cols === 1) c.scale(1.6, 1);
      c.fillText(chStr, 0, 0);
      c.restore();
    });
  } else {
    c.lineWidth = S * 0.085;
    const drawMotif = (pts: number[][]) => {
      c.beginPath();
      pts.forEach(([a, b], i) => {
        const X = a * S + (noise1(seed + i * 2.1 + a * 9) - 0.5) * jit;
        const Y = b * S + (noise1(seed + 7 + i * 2.1 + b * 9) - 0.5) * jit;
        if (i) c.lineTo(X, Y);
        else c.moveTo(X, Y);
      });
      c.stroke();
    };
    drawMotif([[0.5, 0.12], [0.5, 0.3], [0.42, 0.4], [0.5, 0.5], [0.58, 0.6], [0.5, 0.7], [0.5, 0.88]]);
    drawMotif([[0.3, 0.16], [0.3, 0.3], [0.2, 0.38], [0.2, 0.46]]);
    drawMotif([[0.17, 0.58], [0.28, 0.64], [0.28, 0.8], [0.34, 0.86]]);
    drawMotif([[0.7, 0.16], [0.7, 0.3], [0.8, 0.38], [0.8, 0.46]]);
    drawMotif([[0.83, 0.58], [0.72, 0.64], [0.72, 0.8], [0.66, 0.86]]);
  }
  for (let i = 0; i < 70; i++) {
    const a = noise1(seed + i * 3.7);
    const b = noise1(seed + 91 + i * 2.9);
    c.globalAlpha = 0.5 + 0.5 * noise1(i * 1.1);
    c.beginPath();
    c.arc(a * S, b * S, S * (0.004 + 0.012 * noise1(i * 5.3)), 0, 7);
    c.fill();
  }
  c.restore();
}

// ── SVG Path Sampler ──

export interface PolylineSegment {
  points: [number, number][];
  closed: boolean;
}

const NUM_RE = /-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

export function sampleSvgPath(d: string, precision = 1): PolylineSegment[] {
  const segs: PolylineSegment[] = [];
  let cur: [number, number][] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cx = 0;
  let cy = 0;
  let qx = 0;
  let qy = 0;
  let prevCmd = "";

  const flush = (closed = false) => {
    if (cur.length > 1) segs.push({ points: cur, closed });
    cur = [];
  };
  const moveTo = (nx: number, ny: number) => {
    if (!cur.length) cur.push([x, y]);
    cur.push([nx, ny]);
    x = nx;
    y = ny;
  };
  const stepsFor = (len: number) => Math.max(2, Math.min(40, Math.ceil(len / (6 * precision))));

  const cubic = (x1: number, y1: number, x2: number, y2: number, ex: number, ey: number) => {
    const n = stepsFor(
      Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(ex - x2, ey - y2),
    );
    const x0 = x;
    const y0 = y;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      moveTo(
        u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * ex,
        u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ey,
      );
    }
    cx = x2;
    cy = y2;
  };

  const quad = (x1: number, y1: number, ex: number, ey: number) => {
    const n = stepsFor(Math.hypot(x1 - x, y1 - y) + Math.hypot(ex - x1, ey - y1));
    const x0 = x;
    const y0 = y;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      moveTo(u * u * x0 + 2 * u * t * x1 + t * t * ex, u * u * y0 + 2 * u * t * y1 + t * t * ey);
    }
    qx = x1;
    qy = y1;
  };

  const arc = (
    rxIn: number,
    ryIn: number,
    rotDeg: number,
    large: number,
    sweep: number,
    ex: number,
    ey: number,
  ) => {
    if (!rxIn || !ryIn) {
      moveTo(ex, ey);
      return;
    }
    let rx = Math.abs(rxIn);
    let ry = Math.abs(ryIn);
    const phi = (rotDeg * Math.PI) / 180;
    const cphi = Math.cos(phi);
    const sphi = Math.sin(phi);
    const dx = (x - ex) / 2;
    const dy = (y - ey) / 2;
    const x1 = cphi * dx + sphi * dy;
    const y1 = -sphi * dx + cphi * dy;
    const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
    if (lam > 1) {
      rx *= Math.sqrt(lam);
      ry *= Math.sqrt(lam);
    }
    const sign = large === sweep ? -1 : 1;
    const k =
      sign *
      Math.sqrt(
        Math.max(
          0,
          (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) /
            (rx * rx * y1 * y1 + ry * ry * x1 * x1),
        ),
      );
    const ccx = (k * rx * y1) / ry;
    const ccy = (-k * ry * x1) / rx;
    const midX = cphi * ccx - sphi * ccy + (x + ex) / 2;
    const midY = sphi * ccx + cphi * ccy + (y + ey) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) =>
      Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t1 = ang(1, 0, (x1 - ccx) / rx, (y1 - ccy) / ry);
    let dt = ang((x1 - ccx) / rx, (y1 - ccy) / ry, (-x1 - ccx) / rx, (-y1 - ccy) / ry);
    if (!sweep && dt > 0) dt -= 2 * Math.PI;
    else if (sweep && dt < 0) dt += 2 * Math.PI;
    const n = stepsFor(Math.abs(dt) * Math.max(rx, ry));
    for (let i = 1; i <= n; i++) {
      const th = t1 + (dt * i) / n;
      moveTo(
        midX + rx * Math.cos(th) * cphi - ry * Math.sin(th) * sphi,
        midY + rx * Math.cos(th) * sphi + ry * Math.sin(th) * cphi,
      );
    }
    x = ex;
    y = ey;
  };

  for (const m of d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
    const cmd = m[1];
    const nums = (m[2].match(NUM_RE) ?? []).map(Number);
    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();
    const ox = () => (rel ? x : 0);
    const oy = () => (rel ? y : 0);
    if (upper === "Z") {
      if (cur.length) {
        moveTo(sx, sy);
        flush(true);
      }
      x = sx;
      y = sy;
      prevCmd = "Z";
      continue;
    }
    let i = 0;
    const take = (n: number) => {
      const r = nums.slice(i, i + n);
      i += n;
      return r.length === n ? r : null;
    };
    let first = true;
    while (i < nums.length) {
      if (upper === "M") {
        const r = take(2);
        if (!r) break;
        if (first) {
          flush();
          x = r[0] + ox();
          y = r[1] + oy();
          sx = x;
          sy = y;
          cur = [];
        } else {
          moveTo(r[0] + ox(), r[1] + oy());
        }
      } else if (upper === "L") {
        const r = take(2);
        if (!r) break;
        moveTo(r[0] + ox(), r[1] + oy());
      } else if (upper === "H") {
        const r = take(1);
        if (!r) break;
        moveTo(r[0] + ox(), y);
      } else if (upper === "V") {
        const r = take(1);
        if (!r) break;
        moveTo(x, r[0] + oy());
      } else if (upper === "C") {
        const r = take(6);
        if (!r) break;
        const a = ox();
        const b = oy();
        cubic(r[0] + a, r[1] + b, r[2] + a, r[3] + b, r[4] + a, r[5] + b);
      } else if (upper === "S") {
        const r = take(4);
        if (!r) break;
        const a = ox();
        const b = oy();
        const cont = /[CS]/.test(prevCmd);
        cubic(cont ? 2 * x - cx : x, cont ? 2 * y - cy : y, r[0] + a, r[1] + b, r[2] + a, r[3] + b);
      } else if (upper === "Q") {
        const r = take(4);
        if (!r) break;
        const a = ox();
        const b = oy();
        quad(r[0] + a, r[1] + b, r[2] + a, r[3] + b);
      } else if (upper === "T") {
        const r = take(2);
        if (!r) break;
        const cont = /[QT]/.test(prevCmd);
        quad(cont ? 2 * x - qx : x, cont ? 2 * y - qy : y, r[0] + ox(), r[1] + oy());
      } else if (upper === "A") {
        const r = take(7);
        if (!r) break;
        arc(r[0], r[1], r[2], r[3], r[4], r[5] + ox(), r[6] + oy());
      }
      prevCmd = upper;
      first = false;
    }
    if (upper === "M") prevCmd = "M";
  }
  flush();
  return segs;
}
