// Local self-contained WebGL2 stained-glass luminescence & pot-metal glass craft engine.
// Adapted from Lemo-Opuscar styles/stained-glass (MIT) into pure TypeScript.

const LEAD_HEX = "#1D1F23";

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const rgbCache = new Map<string, [number, number, number]>();
function parseRgb(hex: string): [number, number, number] {
  const hit = rgbCache.get(hex);
  if (hit) return hit;
  const clean = hex.replace("#", "");
  const n = Number.parseInt(clean, 16);
  const res: [number, number, number] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbCache.set(hex, res);
  return res;
}

function varyGlassHex(hex: string, id: number, amt = 0.09): string {
  const [r, g, b] = parseRgb(hex);
  const v = 1 + (hash1(id * 3.17 + 0.5) - 0.5) * 2 * amt;
  const w = (hash1(id * 1.9 + 7) - 0.5) * amt * 0.6;
  const clamp255 = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
  return `rgb(${clamp255(r * v * (1 + w))},${clamp255(g * v)},${clamp255(b * v * (1 - w))})`;
}

// Procedural pot-metal glass streaks and grisaille stipple textures (lazy shared)
interface GlassTextures {
  streak: HTMLCanvasElement;
  stip: HTMLCanvasElement;
  pats: WeakMap<CanvasRenderingContext2D, { streak?: CanvasPattern | null; stip?: CanvasPattern | null }>;
}

let sharedGlassTex: GlassTextures | null = null;

function ensureGlassTextures(): GlassTextures {
  if (sharedGlassTex) return sharedGlassTex;
  const make = (w: number, h: number, fn: (i: number, j: number) => [number, number, number, number]) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d")!;
    const im = x.createImageData(w, h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const [r, g, b, a] = fn(i, j);
        const k = (i + j * w) * 4;
        im.data[k] = r;
        im.data[k + 1] = g;
        im.data[k + 2] = b;
        im.data[k + 3] = a;
      }
    }
    x.putImageData(im, 0, 0);
    return c;
  };
  const vn = (x: number, y: number, P: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const s = (t: number) => t * t * (3 - 2 * t);
    const h = (a: number, b: number) =>
      hash1((((a % P) + P) % P) * 71.3 + (((b % P) + P) % P) * 17.9);
    return (
      (h(i, j) * (1 - s(u)) + h(i + 1, j) * s(u)) * (1 - s(v)) +
      (h(i, j + 1) * (1 - s(u)) + h(i + 1, j + 1) * s(u)) * s(v)
    );
  };
  const streak = make(256, 256, (i, j) => {
    const y = j / 256;
    const n =
      vn((i / 256) * 2, y * 24, 24) * 0.55 +
      vn((i / 256) * 4, y * 64, 64) * 0.3 +
      vn((i / 256) * 8, y * 128, 128) * 0.15;
    const v = 255 * (0.72 + 0.28 * n);
    return [v, v, v * (0.97 + 0.03 * n), 255];
  });
  const stip = make(256, 256, (i, j) => {
    const n = vn(i / 8, j / 8, 32) * 0.5 + vn(i / 3, j / 3, 85) * 0.3 + hash1(i * 13.1 + j * 7.7) * 0.2;
    return [58, 34, 16, Math.round(255 * Math.max(0, Math.min(1, (n - 0.2) * 1.25)))];
  });
  sharedGlassTex = { streak, stip, pats: new WeakMap() };
  return sharedGlassTex;
}

function getPattern(g: CanvasRenderingContext2D, name: "streak" | "stip"): CanvasPattern | null {
  const tex = ensureGlassTextures();
  let map = tex.pats.get(g);
  if (!map) {
    map = {};
    tex.pats.set(g, map);
  }
  if (map[name] === undefined) {
    map[name] = g.createPattern(tex[name], "repeat");
  }
  return map[name] ?? null;
}

class GlassPass {
  g: CanvasRenderingContext2D;
  s: CanvasRenderingContext2D;
  cx: CanvasRenderingContext2D[];
  id = 0;

  constructor(g: CanvasRenderingContext2D, s: CanvasRenderingContext2D) {
    this.g = g;
    this.s = s;
    this.cx = [g, s];
  }
  save() {
    for (const c of this.cx) c.save();
  }
  restore() {
    for (const c of this.cx) c.restore();
  }
  translate(x: number, y: number) {
    for (const c of this.cx) c.translate(x, y);
  }
  scale(x: number, y = x) {
    for (const c of this.cx) c.scale(x, y);
  }

  piece(
    path: Path2D,
    color: string,
    o: { id?: number; lead?: number; edge?: number; matW?: number; wash?: number } = {},
  ) {
    const g = this.g;
    const id = o.id ?? this.id++;
    g.fillStyle = varyGlassHex(color, id, 0.09);
    g.fill(path);

    this.s.save();
    this.s.globalCompositeOperation = "destination-out";
    this.s.fillStyle = "#000";
    this.s.fill(path);
    this.s.restore();

    g.save();
    g.clip(path);
    const h1 = hash1(id * 5.31 + 2);
    const h2 = hash1(id * 2.77 + 9);
    const a = h1 * Math.PI * 2;
    const ca = Math.cos(a) * 60;
    const sa = Math.sin(a) * 60;
    g.globalCompositeOperation = "multiply";
    const sp = getPattern(g, "streak");
    if (sp) {
      sp.setTransform(new DOMMatrix().rotate(h2 * 360).scale(0.55 + h1 * 0.5, 0.7));
      g.fillStyle = sp;
      g.fill(path);
    }
    const gr = g.createLinearGradient(-ca, -sa, ca, sa);
    gr.addColorStop(0, h2 > 0.5 ? "rgb(255,238,214)" : "rgb(222,232,255)");
    gr.addColorStop(0.5, "rgb(255,255,255)");
    gr.addColorStop(1, `rgb(${(190 + h1 * 30) | 0},${(188 + h2 * 30) | 0},200)`);
    g.fillStyle = gr;
    g.fill(path);
    g.lineJoin = "round";
    const ew = o.edge ?? 9;
    g.strokeStyle = "rgb(206,204,200)";
    g.lineWidth = ew * 2.4;
    g.stroke(path);
    g.strokeStyle = "rgb(168,164,160)";
    g.lineWidth = ew;
    g.stroke(path);
    g.globalCompositeOperation = "source-over";

    const m = o.matW ?? 14;
    g.lineJoin = "round";
    g.strokeStyle = "rgba(52,30,14,0.14)";
    g.lineWidth = m * 2.6;
    g.stroke(path);
    g.strokeStyle = "rgba(52,30,14,0.16)";
    g.lineWidth = m * 1.3;
    g.stroke(path);
    g.strokeStyle = "rgba(52,30,14,0.22)";
    g.lineWidth = m * 0.5;
    g.stroke(path);

    if (o.wash) {
      const st = getPattern(g, "stip");
      if (st) {
        st.setTransform(new DOMMatrix().rotate(hash1(id) * 90).scale(0.5));
        g.globalAlpha = o.wash;
        g.fillStyle = st;
        g.fill(path);
        g.globalAlpha = 1;
      }
    }
    g.restore();

    if (o.lead !== 0) this.lead(path, o.lead ?? 6);
  }

  lead(path: Path2D, w = 6) {
    const s = this.s;
    s.lineJoin = "round";
    s.lineCap = "round";
    s.strokeStyle = LEAD_HEX;
    s.lineWidth = w;
    s.stroke(path);
    if (w >= 5) {
      s.strokeStyle = "rgba(120,128,138,0.22)";
      s.lineWidth = w * 0.22;
      s.stroke(path);
    }
  }
}

// ── WebGL2 Backlit Luminescence & Bloom Compositor ──

const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p*.5+.5; gl_Position = vec4(p,0,1); }`;

const MAIN_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D G, S;
uniform vec2 res;
uniform float sunU, bandW, bandSoft, sunI, skyI, haze, amb, time;
uniform vec3 sunCol, skyCol, ambCol;
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.0; for (int i=0;i<4;i++){ s += a*vn(p); p *= 2.03; a *= .5; } return s; }
float glassTex(vec2 w){
  float ang = fbm(w*.0021)*6.2832; vec2 d = vec2(cos(ang), sin(ang));
  vec2 r = vec2(dot(w,d), dot(w, vec2(-d.y,d.x)));
  float st = (vn(vec2(r.x*.012, r.y*.45)) - .5) + .5*(vn(vec2(r.x*.03, r.y*1.1)) - .5);
  float cl = fbm(w*.006) - .5;
  return 1.0 + st*.13 + cl*.12;
}
vec3 backlight(vec2 w){
  vec3 L = skyI*skyCol;
  float u = w.x + .3*w.y; float a = sunU - bandW*.5, b = sunU + bandW*.5;
  float lit = smoothstep(a-bandSoft, a, u) * (1.0 - smoothstep(b, b+bandSoft, u));
  L += lit * sunI * sunCol * (0.9 + .22*fbm(w*.006 + time*.05));
  return L;
}
void main(){
  vec2 px = vec2(uv.x, 1.0-uv.y) * res;
  vec2 w = px - res*.5;
  vec4 g = texture(G, uv), s = texture(S, uv);
  vec3 c = vec3(0.0);
  if (g.a > 0.0) {
    vec3 T = g.rgb / max(g.a, 1e-3);
    vec3 gl = T * backlight(w) * glassTex(w);
    vec3 hz = vec3(.52,.55,.58) * haze * (.55 + .9*fbm(w*.018)) * (amb*ambCol + .25*skyI*skyCol);
    c = mix(c, gl + hz, g.a);
  }
  if (s.a > 0.0) { vec3 A = s.rgb / max(s.a, 1e-3); c = mix(c, A * (amb*ambCol), s.a); }
  o = vec4(c, 1.0);
}`;

const TONE_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D src; uniform float expo;
void main(){ vec3 h = texture(src, uv).rgb*expo;
  vec3 pc = 1.0 - exp(-h);
  float l = dot(h, vec3(.2126,.7152,.0722)); vec3 hp = h * (1.0 - exp(-l)) / max(l, 1e-4);
  vec3 c = mix(min(hp, vec3(1.0)), pc, smoothstep(.55, 1.6, max(max(h.r,h.g),h.b)) * .8);
  o = vec4(c, 1.0); }`;

const DOWN_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D src; uniform vec2 px; uniform float thr;
vec3 t(vec2 q){ vec3 c = texture(src,q).rgb; float l = dot(c, vec3(.3,.55,.15)); return c * smoothstep(thr, thr+.25, l); }
void main(){ o = vec4(t(uv)*.25 + (t(uv+px*vec2(1,1)) + t(uv+px*vec2(-1,1)) + t(uv+px*vec2(1,-1)) + t(uv+px*vec2(-1,-1)))*.1875, 1); }`;

const BLUR_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D src; uniform vec2 dir;
void main(){ float w[5] = float[](.2270270270, .1945945946, .1216216216, .0540540541, .0162162162);
  vec3 c = texture(src,uv).rgb*w[0]; for(int i=1;i<5;i++){ c += (texture(src,uv+dir*float(i)*1.5).rgb + texture(src,uv-dir*float(i)*1.5).rgb)*w[i]; } o = vec4(c,1); }`;

const COMP_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D scene, b1, b2, b3; uniform float bloom, vign, sat, contrast;
void main(){
  vec3 c = texture(scene, uv).rgb;
  vec3 B = texture(b1,uv).rgb*.55 + texture(b2,uv).rgb*.75 + texture(b3,uv).rgb*.9;
  c = 1.0 - (1.0 - c) * (1.0 - clamp(B * bloom, 0.0, 1.0));
  c = clamp(c, 0.0, 1.0);
  float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, sat);
  c = mix(c, c*c*(3.0-2.0*c), contrast);
  vec2 d = uv - .5; float vv = vign * smoothstep(.2, .95, dot(d*vec2(1.2, 1.0), d*vec2(1.2, 1.0))*2.3); c *= 1.0 - vv;
  o = vec4(clamp(c, 0.0, 1.0), 1);
}`;

interface GlassComp {
  gl: WebGL2RenderingContext;
  render: (layers: GlassLayers, lightPos: number) => void;
}

function makeGlassCompositor(cv: HTMLCanvasElement): GlassComp {
  const gl = cv.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false })!;
  gl.getExtension("EXT_color_buffer_float");
  gl.getExtension("OES_texture_float_linear");
  const W = cv.width;
  const H = cv.height;
  const sh = (t: number, s: string) => {
    const x = gl.createShader(t)!;
    gl.shaderSource(x, s);
    gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? "");
    return x;
  };
  const prog = (fs: string) => {
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "p");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "");
    return p;
  };
  const P = { main: prog(MAIN_FS), tone: prog(TONE_FS), down: prog(DOWN_FS), blur: prog(BLUR_FS), comp: prog(COMP_FS) };
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const tex = (w?: number, h?: number, fl?: boolean) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (w && h) {
      if (fl) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return t;
  };
  const fbo = (w: number, h: number, fl?: boolean) => {
    const ww = Math.max(1, Math.floor(w));
    const hh = Math.max(1, Math.floor(h));
    const t = tex(ww, hh, fl);
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w: ww, h: hh };
  };
  const T = { G: tex(), S: tex() };
  const A = fbo(W, H, true);
  const Tn = fbo(W, H);
  const D = [fbo(W / 2, H / 2), fbo(W / 4, H / 4), fbo(W / 8, H / 8)];
  const Dt = [fbo(W / 2, H / 2), fbo(W / 4, H / 4), fbo(W / 8, H / 8)];

  const up = (t: WebGLTexture, c: HTMLCanvasElement) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  };
  const bindT = (p: WebGLProgram, name: string, t: WebGLTexture, unit: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(gl.getUniformLocation(p, name), unit);
  };
  const draw = (f: { f: WebGLFramebuffer; w: number; h: number } | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, f ? f.f : null);
    gl.viewport(0, 0, f ? f.w : W, f ? f.h : H);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  function render(L: GlassLayers, lightPos: number) {
    up(T.G, L.G);
    up(T.S, L.S);
    let p = P.main;
    gl.useProgram(p);
    bindT(p, "G", T.G, 0);
    bindT(p, "S", T.S, 1);
    gl.uniform2f(gl.getUniformLocation(p, "res"), 1920, 1080);
    gl.uniform1f(gl.getUniformLocation(p, "sunU"), (lightPos - 0.5) * 1920);
    gl.uniform1f(gl.getUniformLocation(p, "bandW"), 1080);
    gl.uniform1f(gl.getUniformLocation(p, "bandSoft"), 470);
    gl.uniform1f(gl.getUniformLocation(p, "sunI"), 2.5);
    gl.uniform1f(gl.getUniformLocation(p, "skyI"), 0.49);
    gl.uniform1f(gl.getUniformLocation(p, "haze"), 0.33);
    gl.uniform1f(gl.getUniformLocation(p, "amb"), 0.3);
    gl.uniform1f(gl.getUniformLocation(p, "time"), 0);
    gl.uniform3f(gl.getUniformLocation(p, "sunCol"), 1, 0.97, 0.87);
    gl.uniform3f(gl.getUniformLocation(p, "skyCol"), 0.75, 0.85, 1);
    gl.uniform3f(gl.getUniformLocation(p, "ambCol"), 0.9, 0.85, 0.8);
    draw(A);

    p = P.tone;
    gl.useProgram(p);
    bindT(p, "src", A.t, 0);
    gl.uniform1f(gl.getUniformLocation(p, "expo"), 1.18);
    draw(Tn);

    let src = Tn.t;
    for (let i = 0; i < 3; i++) {
      p = P.down;
      gl.useProgram(p);
      bindT(p, "src", src, 0);
      gl.uniform2f(gl.getUniformLocation(p, "px"), 1 / D[i].w, 1 / D[i].h);
      gl.uniform1f(gl.getUniformLocation(p, "thr"), i === 0 ? 0.53 : 0);
      draw(D[i]);
      p = P.blur;
      gl.useProgram(p);
      bindT(p, "src", D[i].t, 0);
      gl.uniform2f(gl.getUniformLocation(p, "dir"), 1 / D[i].w, 0);
      draw(Dt[i]);
      bindT(p, "src", Dt[i].t, 0);
      gl.uniform2f(gl.getUniformLocation(p, "dir"), 0, 1 / D[i].h);
      draw(D[i]);
      src = D[i].t;
    }

    p = P.comp;
    gl.useProgram(p);
    bindT(p, "scene", Tn.t, 0);
    bindT(p, "b1", D[0].t, 1);
    bindT(p, "b2", D[1].t, 2);
    bindT(p, "b3", D[2].t, 3);
    gl.uniform1f(gl.getUniformLocation(p, "bloom"), 0.33);
    gl.uniform1f(gl.getUniformLocation(p, "vign"), 0.12);
    gl.uniform1f(gl.getUniformLocation(p, "sat"), 1.14);
    gl.uniform1f(gl.getUniformLocation(p, "contrast"), 0.1);
    draw(null);
  }

  return { render, gl };
}

export interface GlassPiece {
  d: string;
  color: string;
  evenOdd?: boolean;
  transform?: [number, number, number, number, number, number];
  strokeOnly?: boolean;
  leadWidth?: number;
  edgeShade?: number;
}

export interface GlassLayers {
  G: HTMLCanvasElement;
  S: HTMLCanvasElement;
  mask: HTMLCanvasElement;
}

const makeCanvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

/** Cut and shade stained-glass facets into glass transmittance + lead came canvases. */
export function buildGlassLayers(
  viewBox: [number, number, number, number],
  pieces: GlassPiece[],
  w: number,
  h: number,
): GlassLayers {
  const [x, y, vw, vh] = viewBox;
  const scale = Math.min(w / vw, h / vh);
  const G = makeCanvas(w, h);
  const S = makeCanvas(w, h);
  const mask = makeCanvas(w, h);
  const pass = new GlassPass(G.getContext("2d")!, S.getContext("2d")!);
  pass.translate((w - scale * vw) / 2, (h - scale * vh) / 2);
  pass.scale(scale);
  pass.translate(-x, -y);
  for (const [id, piece] of pieces.entries()) {
    const path = new Path2D(piece.d);
    pass.save();
    if (piece.transform) {
      for (const c of pass.cx) c.transform(...piece.transform);
    }
    if (!piece.strokeOnly) {
      pass.save();
      for (const c of pass.cx) c.clip(path, piece.evenOdd ? "evenodd" : "nonzero");
      pass.piece(path, piece.color, {
        id,
        lead: 0,
        edge: piece.edgeShade ?? 1.8,
        matW: piece.edgeShade ?? 2,
        wash: 0.21,
      });
      pass.restore();
    }
    pass.lead(path, piece.leadWidth ?? 1.4);
    pass.restore();
  }
  const m = mask.getContext("2d")!;
  m.drawImage(G, 0, 0);
  m.drawImage(S, 0, 0);
  return { G, S, mask };
}

const compBuffers = new Map<string, { cv: HTMLCanvasElement; comp: GlassComp }>();

/** Illuminate cut stained-glass layers with WebGL2 backlight sweep and multi-level bloom. */
export function illuminateGlass(
  ctx: CanvasRenderingContext2D,
  layers: GlassLayers,
  lightPos: number,
) {
  const { width: w, height: h } = ctx.canvas;
  const key = `${w}x${h}`;
  let shared = compBuffers.get(key);
  if (!shared) {
    if (compBuffers.size >= 4) {
      const oldest = compBuffers.keys().next().value;
      if (oldest) {
        compBuffers.get(oldest)?.comp.gl.getExtension("WEBGL_lose_context")?.loseContext();
        compBuffers.delete(oldest);
      }
    }
    const cv = makeCanvas(w, h);
    shared = { cv, comp: makeGlassCompositor(cv) };
  } else {
    compBuffers.delete(key);
  }
  compBuffers.set(key, shared);
  shared.comp.render(layers, lightPos);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(shared.cv, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(layers.mask, 0, 0);
  ctx.globalCompositeOperation = "source-over";
}
