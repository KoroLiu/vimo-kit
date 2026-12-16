import type { CSSProperties, ReactNode } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  FONT_STACKS,
  mixHex,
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
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const TAU = Math.PI * 2;
const clampRange = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const easeOutCubic = (v: number) => 1 - Math.pow(1 - clampRange(v), 3);
const hash01 = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const DIGIT_POOL = "0123456789";
const GLYPH_POOL = "ABCDEFGHJKLMNPRSTUVWXYZ#%/<>=";

// Local self-contained vector-shape SVG helpers
function ShapeSvg({
  shape,
  width,
  height,
  children,
  style,
}: {
  shape: VectorShape;
  width: number;
  height: number;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible", ...style }}
    >
      <g>{children}</g>
    </svg>
  );
}

function renderShapeLayers({
  shape,
  colors,
  progress = 1,
  strokeScale = 1,
  fillStrokeWidth,
}: {
  shape: VectorShape;
  colors: Partial<RoleColors>;
  progress?: number;
  strokeScale?: number;
  fillStrokeWidth?: number;
}): ReactNode {
  const sw = (shape.strokeWidth ?? 2) * strokeScale;
  const solidOpacity = Math.max(0, Math.min(1, (progress - 0.35) / 0.5));
  return shape.layers.map((layer, i) => {
    const c = colors[layer.role];
    if (!c || c === "none") return null;
    const common = {
      d: layer.d,
      transform: layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined,
      fillRule: layer.evenOdd ? ("evenodd" as const) : undefined,
    };
    if (layer.role === "stroke" || (fillStrokeWidth && layer.role === "fill")) {
      const w = layer.role === "stroke" ? sw : fillStrokeWidth!;
      return (
        <path
          key={i}
          {...common}
          fill="none"
          stroke={c}
          strokeWidth={w}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - Math.min(1, progress * 1.3)}
        />
      );
    }
    return <path key={i} {...common} fill={c} opacity={solidOpacity} />;
  });
}

/** Deterministic scramble-decode text helper: locks real characters from right to left. */
export function scrambleDecodeText(text: string, progress: number, frame: number, seed = 0): string {
  const k = clampRange(progress);
  if (k >= 1) return text;
  const chars = [...text];
  const n = chars.length;
  let out = "";
  for (let i = 0; i < n; i++) {
    const ch = chars[i];
    const order = (n - 1 - i) / Math.max(1, n);
    const lockAt = 0.22 + order * 0.72;
    if (k >= lockAt || ch === " " || ch === "." || ch === "," || ch === "·" || ch === ":" || ch === "/") {
      out += ch;
      continue;
    }
    if (k <= 0) {
      out += " ";
      continue;
    }
    const pool = /\d/.test(ch) ? DIGIT_POOL : GLYPH_POOL;
    out += pool[Math.floor(hash01(frame * 13.7 + i * 7.1 + seed) * pool.length)];
  }
  return out;
}

function cornerBracketsPath(x0: number, y0: number, x1: number, y1: number, len: number): string {
  return [
    `M${x0},${y0 + len}L${x0},${y0}L${x0 + len},${y0}`,
    `M${x1 - len},${y0}L${x1},${y0}L${x1},${y0 + len}`,
    `M${x1},${y1 - len}L${x1},${y1}L${x1 - len},${y1}`,
    `M${x0 + len},${y1}L${x0},${y1}L${x0},${y1 - len}`,
  ].join(" ");
}

/** 3D perspective camera projection helper. */
function makePerspectiveCamera(
  cam: { target: [number, number, number]; yaw: number; pitch: number; dist: number; fov?: number; cx: number; cy: number },
  viewportH: number,
) {
  const { target: T, yaw, pitch, dist, cx, cy } = cam;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cyw = Math.cos(yaw);
  const syw = Math.sin(yaw);
  const eye = [T[0] + dist * syw * cp, T[1] + dist * sp, T[2] + dist * cyw * cp];
  let fx = T[0] - eye[0];
  let fy = T[1] - eye[1];
  let fz = T[2] - eye[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  const foc = viewportH / 2 / Math.tan((cam.fov ?? 0.62) / 2);

  return (x: number, y: number, z: number): [number, number, number] => {
    const dx = x - eye[0];
    const dy = y - eye[1];
    const dz = z - eye[2];
    const zc = dx * fx + dy * fy + dz * fz;
    const xc = dx * rx + dy * ry + dz * rz;
    const yc = dx * ux + dy * uy + dz * uz;
    const k = foc / Math.max(zc, 0.05);
    return [cx + xc * k, cy - yc * k, zc];
  };
}

export type WireframeMesh3D = {
  vertices: [number, number, number][];
  edges: [number, number][];
  yRange: [number, number];
};

/** Procedural 3D holographic wireframe mesh: "core" (dual-ring turbine core) or "sphere" (lat-lon globe with dipole loops). */
export function createHoloMesh(kind: "core" | "sphere" = "core"): WireframeMesh3D {
  const vertices: [number, number, number][] = [];
  const edges: [number, number][] = [];
  if (kind === "sphere") {
    const latCount = 7;
    const lonCount = 16;
    const R = 0.62;
    const yOffset = 0.72;
    for (let j = 1; j < latCount; j++) {
      const phi = (j / latCount) * Math.PI;
      const r = Math.sin(phi) * R;
      const y = yOffset + Math.cos(phi) * R;
      const base = vertices.length;
      for (let i = 0; i < lonCount; i++) {
        const th = (i / lonCount) * TAU;
        vertices.push([Math.cos(th) * r, y, Math.sin(th) * r]);
        edges.push([base + i, base + ((i + 1) % lonCount)]);
        if (j > 1) edges.push([base + i, base - lonCount + i]);
      }
    }
    const northPole = vertices.length;
    vertices.push([0, yOffset + R, 0]);
    const southPole = vertices.length;
    vertices.push([0, yOffset - R, 0]);
    for (let i = 0; i < lonCount; i++) {
      edges.push([northPole, i]);
      edges.push([southPole, (latCount - 2) * lonCount + i]);
    }
    for (let k = 0; k < 4; k++) {
      const az = (k / 4) * Math.PI;
      const base = vertices.length;
      const segs = 16;
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI;
        const rr = R * 1.65 * Math.sin(th) * Math.sin(th);
        const y = yOffset + R * 1.15 * Math.cos(th);
        vertices.push([Math.cos(az) * rr, y, Math.sin(az) * rr]);
        if (i > 0) edges.push([base + i - 1, base + i]);
      }
    }
    return { vertices, edges, yRange: [0.05, 1.42] };
  }

  const rings: [number, number, number][] = [
    [0.14, 0.42, 12],
    [0.34, 0.78, 12],
    [0.64, 0.86, 12],
    [0.94, 0.72, 12],
    [1.18, 0.36, 12],
  ];
  rings.forEach(([y, r, n], li) => {
    const base = vertices.length;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * TAU;
      vertices.push([Math.cos(th) * r, y, Math.sin(th) * r]);
      edges.push([base + i, base + ((i + 1) % n)]);
      if (li > 0) {
        edges.push([base + i, base - n + i]);
        if (i % 2 === 0 && (li === 2 || li === 3)) edges.push([base + i, base - n + ((i + 1) % n)]);
      }
    }
  });
  const coreStart = vertices.length;
  vertices.push([0, 0.96, 0], [0, 0.34, 0], [0.3, 0.65, 0], [0, 0.65, 0.3], [-0.3, 0.65, 0], [0, 0.65, -0.3]);
  for (let i = 2; i < 6; i++) {
    edges.push([coreStart, coreStart + i], [coreStart + 1, coreStart + i], [coreStart + i, coreStart + 2 + ((i - 1) % 4)]);
  }
  return { vertices, edges, yRange: [0.1, 1.24] };
}

/** Dark-field HUD backdrop: radial glow, perspective dot field, corner L-brackets, and scrolling side micro-rulers. */
export function HoloBackdrop({ width, height, palette }: BackdropSlotProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const u = Math.min(width, height);
  const m = Math.round(u * 0.036);
  const bracketLen = Math.round(u * 0.042);
  const step = Math.max(40, Math.round(u * 0.046));
  const scrollY = (t * 16) % 22;
  const rulerStart = Math.round(height * 0.14);
  const rulerEnd = Math.round(height * 0.86);
  const rulerPaths: string[] = [];
  for (let y = rulerStart + scrollY; y < rulerEnd; y += 22) {
    const major = Math.round((y - scrollY) / 22) % 5 === 0;
    const tickW = major ? 14 : 7;
    rulerPaths.push(`M${m + 8},${y.toFixed(1)}h${tickW}M${width - m - 8},${y.toFixed(1)}h-${tickW}`);
  }
  const cx = width * 0.5;
  const cy = height * 0.46;
  const dots: [number, number, number][] = [];
  for (let y = step; y < height; y += step * 2) {
    for (let x = step; x < width; x += step * 2) {
      const d = Math.hypot(x - cx, y - cy) / (Math.max(width, height) * 0.58);
      if (d < 0.96) dots.push([x, y, (1 - d) * 1.5 + 0.4]);
    }
  }
  const deepBg = mixHex(palette.bg, palette.surface, 0.12);

  return (
    <div style={{ position: "absolute", inset: 0, background: palette.bg, overflow: "hidden", pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: [
            `radial-gradient(ellipse at 50% 44%, ${withAlpha(palette.surface, 0.78)} 0%, ${withAlpha(deepBg, 0.35)} 48%, transparent 74%)`,
            `radial-gradient(ellipse at 50% 62%, ${withAlpha(palette.accent, 0.12)} 0%, transparent 56%)`,
          ].join(", "),
        }}
      />
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        <g fill={palette.accent2} opacity={0.22}>
          {dots.map(([x, y, s], i) => (
            <rect key={i} x={x - s / 2} y={y - s / 2} width={s} height={s} />
          ))}
        </g>
        <path d={cornerBracketsPath(m, m, width - m, height - m, bracketLen)} fill="none" stroke={palette.accent} strokeWidth={1.6} opacity={0.62} />
        <path d={rulerPaths.join(" ")} fill="none" stroke={palette.accent2} strokeWidth={1} opacity={0.48} />
        <text x={m + 18} y={m + 22} fill={palette.accent} opacity={0.78} fontFamily={FONT_STACKS.mono} fontSize={Math.max(13, Math.round(u * 0.015))}>
          HOLO-HUD // SYS.ACTIVE
        </text>
        <text
          x={width - m - 18}
          y={m + 22}
          textAnchor="end"
          fill={palette.accent2}
          opacity={0.78}
          fontFamily={FONT_STACKS.mono}
          fontSize={Math.max(13, Math.round(u * 0.015))}
        >
          AZ {((t * 28) % 360).toFixed(1).padStart(5, "0")}° · F{String(frame).padStart(3, "0")}
        </text>
      </svg>
    </div>
  );
}

/** Scramble-decoding holographic headline with restrained glow. */
export function HoloHeadline({ text, fontSize, color, progress, palette, seed = 0 }: HeadlineSlotProps) {
  const frame = useCurrentFrame();
  const p = clampRange(progress);
  const decoded = scrambleDecodeText(text, p, frame, seed + 3);
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS.sans,
        fontSize,
        fontWeight: 600,
        letterSpacing: "0.06em",
        lineHeight: 1.22,
        color,
        opacity: clampRange(p * 2.4),
        fontVariantNumeric: "tabular-nums",
        textShadow: `0 0 ${Math.round(fontSize * 0.18)}px ${withAlpha(palette.accent, 0.36)}`,
      }}
    >
      {decoded}
    </span>
  );
}

/** Floating dual-pass holographic wireframe graphic with elliptical projection pad and upward scan beam. */
export function HoloGraphic({ shape, width, height, progress, palette }: GraphicSlotProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const p = clampRange(progress);
  if (p <= 0) return null;
  const sweep = easeOutCubic(p);
  const scanY = (1 - sweep) * height;

  return (
    <div style={{ position: "relative", width, height, overflow: "visible" }}>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}>
        <ellipse cx={width / 2} cy={height * 0.92} rx={width * 0.42} ry={height * 0.08} fill={withAlpha(palette.accent, 0.06)} stroke={withAlpha(palette.accent, 0.42)} strokeWidth={1.2} />
        <ellipse
          cx={width / 2}
          cy={height * 0.92}
          rx={width * 0.48}
          ry={height * 0.1}
          fill="none"
          stroke={withAlpha(palette.accent2, 0.35)}
          strokeWidth={1}
          strokeDasharray="6 8"
          strokeDashoffset={-t * 24}
        />
        <path d={cornerBracketsPath(4, 4, width - 4, height - 4, Math.min(width, height) * 0.09)} fill="none" stroke={withAlpha(palette.accent, 0.35)} strokeWidth={1.2} />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          clipPath: `inset(${(100 - sweep * 100).toFixed(2)}% 0 0 0)`,
          opacity: 0.32,
          filter: `drop-shadow(0 0 8px ${withAlpha(palette.accent, 0.7)})`,
        }}
      >
        <ShapeSvg shape={shape} width={width} height={height}>
          {renderShapeLayers({
            shape,
            colors: {
              ink: palette.accent,
              stroke: palette.accent,
              fill: palette.accent2,
              light: palette.ink,
              accent: palette.ink,
            },
            progress: sweep,
            strokeScale: 2.2,
            fillStrokeWidth: 1.5,
          })}
        </ShapeSvg>
      </div>
      <div style={{ position: "absolute", inset: 0, clipPath: `inset(${(100 - sweep * 100).toFixed(2)}% 0 0 0)` }}>
        <ShapeSvg shape={shape} width={width} height={height}>
          {renderShapeLayers({
            shape,
            colors: {
              ink: palette.ink,
              stroke: palette.accent,
              fill: withAlpha(palette.surface, 0.55),
              light: palette.ink,
              accent: palette.accent,
            },
            progress: sweep,
            strokeScale: 0.95,
            fillStrokeWidth: 0.9,
          })}
        </ShapeSvg>
      </div>
      {sweep > 0.02 && sweep < 0.98 ? (
        <div
          style={{
            position: "absolute",
            left: -8,
            right: -8,
            top: scanY - 1,
            height: 2,
            background: `linear-gradient(90deg, transparent, ${palette.ink}, ${palette.accent}, ${palette.ink}, transparent)`,
            boxShadow: `0 0 18px 4px ${withAlpha(palette.accent, 0.45)}`,
          }}
        />
      ) : null}
    </div>
  );
}

/** Rotating lock-on targeting reticle brackets that snap into alignment with a flash and LOCKED badge. */
export function HoloEmphasis({ width, height, color, progress, palette }: EmphasisSlotProps) {
  const p = clampRange(progress);
  if (p <= 0) return null;
  const e = easeOutCubic(p);
  const scale = 1.48 - 0.48 * e;
  const rot = (1 - e) * 32;
  const flash = p > 0.78 && p < 0.94;
  const pad = 12;
  const boxW = width + pad * 2;
  const boxH = height + pad * 2;
  const corner = Math.max(10, Math.min(boxW, boxH) * 0.28);
  const lineCol = flash ? palette.ink : color;

  return (
    <svg
      width={boxW}
      height={boxH}
      style={{
        position: "absolute",
        left: -pad,
        top: -pad,
        overflow: "visible",
        pointerEvents: "none",
        opacity: clampRange(p * 3.5),
        transform: `scale(${scale.toFixed(4)}) rotate(${rot.toFixed(2)}deg)`,
        transformOrigin: "50% 50%",
      }}
    >
      <path d={cornerBracketsPath(0, 0, boxW, boxH, corner)} fill="none" stroke={lineCol} strokeWidth={flash ? 2.8 : 1.8} />
      <path d={cornerBracketsPath(0, 0, boxW, boxH, corner)} fill="none" stroke={withAlpha(palette.accent, 0.28)} strokeWidth={5.5} />
      <g stroke={withAlpha(lineCol, 0.65)} strokeWidth={1.2}>
        <line x1={boxW / 2} y1={-4} x2={boxW / 2} y2={6} />
        <line x1={boxW / 2} y1={boxH - 6} x2={boxW / 2} y2={boxH + 4} />
        <line x1={-4} y1={boxH / 2} x2={6} y2={boxH / 2} />
        <line x1={boxW - 6} y1={boxH / 2} x2={boxW + 4} y2={boxH / 2} />
      </g>
      {e > 0.78 ? (
        <g opacity={clampRange((e - 0.78) * 5)}>
          <rect x={0} y={-20} width={58} height={16} fill={lineCol} />
          <text x={6} y={-8} fill={palette.bg} fontFamily={FONT_STACKS.mono} fontSize={10} fontWeight={700}>
            LOCKED
          </text>
        </g>
      ) : null}
    </svg>
  );
}

/** 2D counter-rotating segmented reticle rings with 72 micro-ticks and four-way crosshair ticks. */
export function ReticleRing({
  cx,
  cy,
  radius,
  progress = 1,
  palette,
}: {
  cx: number;
  cy: number;
  radius: number;
  progress?: number;
  palette: Palette;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const p = easeOutCubic(clampRange(progress));
  if (p <= 0.01) return null;
  const r = radius * (0.85 + 0.15 * p);
  const ticks: string[] = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const major = i % 6 === 0;
    const r0 = r * 0.9;
    const r1 = r * (major ? 1.02 : 0.95);
    ticks.push(
      `M${(Math.cos(a) * r0).toFixed(1)},${(Math.sin(a) * r0).toFixed(1)}L${(Math.cos(a) * r1).toFixed(1)},${(Math.sin(a) * r1).toFixed(1)}`,
    );
  }
  const circ = TAU * r;

  return (
    <g transform={`translate(${cx} ${cy})`} opacity={p}>
      <circle
        r={r * 1.07}
        fill="none"
        stroke={palette.accent}
        strokeWidth={1.6}
        opacity={0.7}
        strokeDasharray={`${(circ * 0.18).toFixed(1)} ${(circ * 0.07).toFixed(1)} ${(circ * 0.09).toFixed(1)} ${(circ * 0.16).toFixed(1)}`}
        transform={`rotate(${(t * 18).toFixed(2)})`}
      />
      <path d={ticks.join(" ")} fill="none" stroke={palette.accent2} strokeWidth={1.1} opacity={0.62} transform={`rotate(${(-t * 10).toFixed(2)})`} />
      <circle
        r={r * 0.76}
        fill="none"
        stroke={palette.ink}
        strokeWidth={1.1}
        opacity={0.45}
        strokeDasharray={`${(circ * 0.11).toFixed(1)} ${(circ * 0.14).toFixed(1)}`}
        transform={`rotate(${(t * 26).toFixed(2)})`}
      />
      <g stroke={withAlpha(palette.accent, 0.5)} strokeWidth={1}>
        <line x1={-r * 1.16} y1={0} x2={-r * 0.96} y2={0} />
        <line x1={r * 0.96} y1={0} x2={r * 1.16} y2={0} />
        <line x1={0} y1={-r * 1.16} x2={0} y2={-r * 0.96} />
        <line x1={0} y1={r * 0.96} x2={0} y2={r * 1.16} />
      </g>
    </g>
  );
}

/** 3D perspective holographic wireframe projector with base graduation rings and upward scan plane. */
export function HoloWireframe({
  width,
  height,
  cx,
  cy,
  mesh,
  scanProgress = 1,
  pitch = 0.34,
  distance = 3.1,
  spinSpeed = 0.55,
  palette,
}: {
  width: number;
  height: number;
  cx?: number;
  cy?: number;
  mesh?: WireframeMesh3D;
  scanProgress?: number;
  pitch?: number;
  distance?: number;
  spinSpeed?: number;
  palette: Palette;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const activeMesh = mesh ?? createHoloMesh("core");
  const project = makePerspectiveCamera(
    { target: [0, 0.62, 0], yaw: 0.25, pitch, dist: distance, fov: 0.62, cx: cx ?? width * 0.5, cy: cy ?? height * 0.52 },
    Math.min(width, height),
  );
  const spin = t * spinSpeed;
  const cs = Math.cos(spin);
  const sn = Math.sin(spin);
  const projectSpin = (x: number, y: number, z: number) => project(x * cs + z * sn, y, -x * sn + z * cs);

  const scan = clampRange(scanProgress);
  const [yMin, yMax] = activeMesh.yRange;
  const sy = yMin + (yMax - yMin + 0.08) * scan;
  const scanDone = scan >= 0.99;

  const ringPath = (R: number, y: number, segs = 72) => {
    const pts: string[] = [];
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * TAU;
      const [sx, py] = project(Math.cos(th) * R, y, Math.sin(th) * R);
      pts.push(`${i ? "L" : "M"}${sx.toFixed(1)},${py.toFixed(1)}`);
    }
    return pts.join("");
  };
  const baseTicks: string[] = [];
  for (let i = 0; i < 72; i++) {
    const th = (i / 72) * TAU + t * 0.22;
    const major = i % 6 === 0;
    const r0 = 0.96;
    const r1 = major ? 1.11 : 1.03;
    const [x0, y0] = project(Math.cos(th) * r0, 0, Math.sin(th) * r0);
    const [x1, y1] = project(Math.cos(th) * r1, 0, Math.sin(th) * r1);
    baseTicks.push(`M${x0.toFixed(1)},${y0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}`);
  }

  const projected = activeMesh.vertices.map(([x, y, z]) => ({ s: projectSpin(x, y, z), y }));
  const farSegs: string[] = [];
  const nearSegs: string[] = [];
  const hotSegs: string[] = [];
  const cutDots: [number, number][] = [];

  for (const [a, b] of activeMesh.edges) {
    let ya = projected[a].y;
    let yb = projected[b].y;
    let [x0, y0, z0] = projected[a].s;
    let [x1, y1, z1] = projected[b].s;
    if (!scanDone) {
      if (ya > sy && yb > sy) continue;
      if (ya > sy || yb > sy) {
        const tc = (sy - ya) / (yb - ya);
        const xi = x0 + (x1 - x0) * tc;
        const yi = y0 + (y1 - y0) * tc;
        if (ya > sy) {
          x0 = xi;
          y0 = yi;
          ya = sy;
        } else {
          x1 = xi;
          y1 = yi;
          yb = sy;
        }
        cutDots.push([xi, yi]);
      }
    }
    const seg = `M${x0.toFixed(1)},${y0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}`;
    const zm = (z0 + z1) / 2;
    const hot = !scanDone && Math.max(ya, yb) > sy - 0.1;
    if (hot) hotSegs.push(seg);
    else if (zm < distance) nearSegs.push(seg);
    else farSegs.push(seg);
  }
  const scanCenter = project(0, sy, 0);

  return (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <path d={ringPath(0.96, 0)} fill={withAlpha(palette.accent, 0.04)} stroke={palette.accent} strokeWidth={1.4} opacity={0.58} />
      <path d={ringPath(1.18, 0)} fill="none" stroke={palette.accent2} strokeWidth={1} strokeDasharray="6 10" opacity={0.34} />
      <path d={ringPath(0.58, 0)} fill="none" stroke={palette.accent2} strokeWidth={1} opacity={0.26} />
      <path d={baseTicks.join(" ")} fill="none" stroke={palette.accent} strokeWidth={1} opacity={0.52} />

      <path d={farSegs.join(" ")} fill="none" stroke={palette.accent2} strokeWidth={3.6} opacity={0.14} strokeLinecap="round" />
      <path d={farSegs.join(" ")} fill="none" stroke={palette.accent2} strokeWidth={1.15} opacity={0.56} strokeLinecap="round" />
      <path d={nearSegs.join(" ")} fill="none" stroke={palette.accent} strokeWidth={4.5} opacity={0.2} strokeLinecap="round" />
      <path d={nearSegs.join(" ")} fill="none" stroke={palette.accent} strokeWidth={1.55} opacity={0.94} strokeLinecap="round" />
      {hotSegs.length > 0 ? (
        <>
          <path d={hotSegs.join(" ")} fill="none" stroke={palette.ink} strokeWidth={5.2} opacity={0.28} strokeLinecap="round" />
          <path d={hotSegs.join(" ")} fill="none" stroke={palette.ink} strokeWidth={1.9} opacity={0.98} strokeLinecap="round" />
        </>
      ) : null}

      {!scanDone && scan > 0.02 ? (
        <g>
          <path d={ringPath(0.92, sy)} fill={withAlpha(palette.accent, 0.08)} stroke={palette.ink} strokeWidth={1.5} opacity={0.8} />
          <line x1={width * 0.08} y1={scanCenter[1]} x2={width * 0.92} y2={scanCenter[1]} stroke={palette.accent} strokeWidth={1.2} opacity={0.45} />
          {cutDots.map(([x, y], i) => (
            <rect key={i} x={x - 2} y={y - 2} width={4} height={4} fill={palette.ink} />
          ))}
        </g>
      ) : null}
    </svg>
  );
}

/** Translucent dark telemetry panel with expanding frame, scramble-decoding metric value, and lock bar. */
export function TelemetryCard({
  x,
  y,
  width = 340,
  code = "01",
  label,
  value,
  unit = "",
  note,
  progress = 1,
  rollProgress = 1,
  palette,
}: {
  x: number;
  y: number;
  width?: number;
  code?: string;
  label: string;
  value: string;
  unit?: string;
  note?: string;
  progress?: number;
  rollProgress?: number;
  palette: Palette;
}) {
  const frame = useCurrentFrame();
  const r = easeOutCubic(clampRange(progress));
  if (r <= 0.01) return null;
  const locked = rollProgress >= 1;
  const displayVal = scrambleDecodeText(value, rollProgress, frame, 11);
  const displayLabel = scrambleDecodeText(label, clampRange(progress * 1.5 - 0.15), frame, 3);
  const panelW = Math.round(width * r);

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: panelW,
        padding: "14px 18px 16px",
        background: withAlpha(palette.bg, 0.78),
        border: `1px solid ${withAlpha(palette.accent, 0.32)}`,
        boxShadow: `inset 0 0 24px ${withAlpha(palette.surface, 0.45)}`,
        overflow: "hidden",
        opacity: clampRange(progress * 2.2),
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ width: 22, height: 4, background: palette.accent, display: "inline-block" }} />
        <span style={{ fontFamily: FONT_STACKS.mono, fontSize: 13, color: palette.accent2 }}>{code}</span>
        <span style={{ fontFamily: FONT_STACKS.sans, fontSize: 16, fontWeight: 600, letterSpacing: "0.1em", color: palette.ink, whiteSpace: "nowrap" }}>
          {displayLabel}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, fontVariantNumeric: "tabular-nums" }}>
        <span
          style={{
            fontFamily: FONT_STACKS.mono,
            fontSize: 44,
            fontWeight: 600,
            lineHeight: 1.05,
            color: locked ? palette.accent : palette.ink,
            textShadow: `0 0 14px ${withAlpha(palette.accent, 0.4)}`,
          }}
        >
          {displayVal}
        </span>
        {unit ? <span style={{ fontFamily: FONT_STACKS.mono, fontSize: 17, color: palette.accent2 }}>{unit}</span> : null}
      </div>
      <div style={{ height: 2, background: withAlpha(palette.accent2, 0.25), marginTop: 10, marginBottom: note ? 8 : 0 }}>
        <div style={{ height: "100%", width: `${(clampRange(rollProgress) * 100).toFixed(1)}%`, background: locked ? palette.accent : palette.ink }} />
      </div>
      {note ? <div style={{ fontFamily: FONT_STACKS.sans, fontSize: 14, color: palette.muted, lineHeight: 1.4 }}>{note}</div> : null}
    </div>
  );
}

// ── DrawSlots implementation ──

function HoloCaption({ text, fontSize, color, progress, seed = 0 }: CaptionSlotProps) {
  const frame = useCurrentFrame();
  const p = clampRange(progress);
  return (
    <span style={{ fontFamily: FONT_STACKS.mono, fontSize, color, opacity: clampRange(p * 2.2), lineHeight: 1.45, fontVariantNumeric: "tabular-nums" }}>
      {scrambleDecodeText(text, p, frame, seed + 7)}
    </span>
  );
}

function HoloCard({ width, height, progress, palette }: CardSlotProps) {
  const p = clampRange(progress);
  if (p <= 0) return null;
  const r = easeOutCubic(p);
  const corner = Math.max(8, Math.min(width, height) * 0.12);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: `linear-gradient(150deg, ${withAlpha(palette.surface, 0.52)}, ${withAlpha(palette.bg, 0.84)})`,
        border: `1px solid ${withAlpha(palette.accent, 0.34)}`,
        opacity: clampRange(p * 2.2),
        clipPath: `inset(0 ${((1 - r) * 100).toFixed(2)}% 0 0)`,
      }}
    >
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <path d={cornerBracketsPath(0.5, 0.5, width - 0.5, height - 0.5, corner)} fill="none" stroke={palette.accent} strokeWidth={1.6} opacity={0.85} />
        <rect x={0} y={0} width={Math.min(34, width * 0.22)} height={3} fill={palette.accent} />
      </svg>
    </div>
  );
}

function MicroTickAxis({ x1, y1, x2, y2, ticks, fontSize, color, progress, palette }: AxisSlotProps) {
  const p = clampRange(progress);
  if (p <= 0) return null;
  const r = easeOutCubic(p);
  const vertical = Math.abs(y2 - y1) > Math.abs(x2 - x1);
  const endX = x1 + (x2 - x1) * r;
  const endY = y1 + (y2 - y1) * r;
  const fineCount = 24;
  const fineLines: string[] = [];
  for (let i = 0; i <= fineCount; i++) {
    const k = i / fineCount;
    if (k > r) break;
    const x = x1 + (x2 - x1) * k;
    const y = y1 + (y2 - y1) * k;
    const len = i % 4 === 0 ? 6 : 3;
    fineLines.push(vertical ? `M${x - len},${y}L${x + len},${y}` : `M${x},${y - len}L${x},${y + len}`);
  }
  return (
    <g>
      <line x1={x1} y1={y1} x2={endX} y2={endY} stroke={withAlpha(palette.accent, 0.25)} strokeWidth={4} />
      <line x1={x1} y1={y1} x2={endX} y2={endY} stroke={color} strokeWidth={1.2} />
      <path d={fineLines.join(" ")} stroke={withAlpha(palette.accent2, 0.65)} strokeWidth={1} />
      {ticks.map((k, i) => {
        if (k.at > r + 0.02) return null;
        const x = x1 + (x2 - x1) * k.at;
        const y = y1 + (y2 - y1) * k.at;
        return k.label ? (
          <text
            key={i}
            x={vertical ? x - Math.max(10, fontSize * 0.6) : x}
            y={vertical ? y : y + fontSize * 1.5}
            dominantBaseline={vertical ? "central" : "auto"}
            textAnchor={vertical ? "end" : "middle"}
            fill={color}
            fontFamily={FONT_STACKS.mono}
            fontSize={fontSize}
          >
            {k.label}
          </text>
        ) : null;
      })}
    </g>
  );
}

function ReticlePoint({ x, y, r, color, active, progress, palette }: PointSlotProps) {
  const p = clampRange(progress);
  if (p <= 0) return null;
  const ring = Math.max(7, r * 2.2);
  return (
    <g opacity={p}>
      {active ? (
        <>
          <circle cx={x} cy={y} r={ring * 1.45} fill="none" stroke={withAlpha(palette.accent, 0.3)} strokeWidth={1.2} />
          <circle cx={x} cy={y} r={ring} fill="none" stroke={palette.ink} strokeWidth={1.6} />
          <line x1={x - ring - 4} y1={y} x2={x - ring + 4} y2={y} stroke={palette.accent} strokeWidth={1.2} />
          <line x1={x + ring - 4} y1={y} x2={x + ring + 4} y2={y} stroke={palette.accent} strokeWidth={1.2} />
          <line x1={x} y1={y - ring - 4} x2={x} y2={y - ring + 4} stroke={palette.accent} strokeWidth={1.2} />
          <line x1={x} y1={y + ring - 4} x2={x} y2={y + ring + 4} stroke={palette.accent} strokeWidth={1.2} />
        </>
      ) : null}
      <circle cx={x} cy={y} r={r} fill={active ? palette.ink : color} />
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <HoloBackdrop {...p} />,
  headline: (p) => <HoloHeadline {...p} />,
  caption: (p) => <HoloCaption {...p} />,
  emphasis: (p) => <HoloEmphasis {...p} />,
  card: (p) => <HoloCard {...p} />,
  axis: (p) => <MicroTickAxis {...p} />,
  point: (p) => <ReticlePoint {...p} />,
  graphic: (p) => <HoloGraphic {...p} />,
};
