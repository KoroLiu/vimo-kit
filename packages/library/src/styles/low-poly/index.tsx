import React, { type CSSProperties, type ReactNode } from "react";
import { Easing, useCurrentFrame, useVideoConfig } from "remotion";
import {
  Canvas2D,
  FONT_STACKS,
  mixHex,
  withAlpha,
  type AxisSlotProps,
  type BackdropSlotProps,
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

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

function renderShapeLayers(
  shape: VectorShape,
  colors: Partial<RoleColors>,
  drawTo = 1,
  strokeScale = 1,
): ReactNode {
  const sw = (shape.strokeWidth ?? 2) * strokeScale;
  const fillOpacity = Math.max(0, Math.min(1, (drawTo - 0.35) / 0.5));
  return shape.layers.map((layer, i) => {
    const color = colors[layer.role];
    if (!color || color === "none") return null;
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
          stroke={color}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - Math.min(1, drawTo * 1.3)}
        />
      );
    }
    return <path {...common} fill={color} opacity={fillOpacity} />;
  });
}

function ShapeSvg({
  shape,
  width,
  height,
  children,
  defs,
  style,
}: {
  shape: VectorShape;
  width: number;
  height: number;
  children: ReactNode;
  defs?: ReactNode;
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
      {defs ? <defs>{defs}</defs> : null}
      <g>{children}</g>
    </svg>
  );
}

export type Vec3 = [number, number, number];

export interface TriangleFace {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  color: string;
  specular?: number;
  doubleSided?: boolean;
  emissive?: number;
}

export interface CameraConfig {
  pos: Vec3;
  target: Vec3;
  fov?: number;
}

const sub3 = (u: Vec3, v: Vec3): Vec3 => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
const cross3 = (u: Vec3, v: Vec3): Vec3 => [
  u[1] * v[2] - u[2] * v[1],
  u[2] * v[0] - u[0] * v[2],
  u[0] * v[1] - u[1] * v[0],
];
const dot3 = (u: Vec3, v: Vec3): number => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const normalize3 = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Four-frequency sinusoidal wave displacement for low-poly ocean meshes. */
export function waveHeight(x: number, z: number, t: number, amp = 1): number {
  return (
    amp *
    (0.075 * Math.sin(0.9 * x + 1.25 * t) +
      0.06 * Math.sin(0.77 * z - 1.05 * t + 1.3) +
      0.045 * Math.sin(1.6 * (x + z) + 2.0 * t) +
      0.03 * Math.sin(2.3 * x - 1.9 * z + 2.6 * t))
  );
}

/** Convert axial hexagonal coordinates (q, r) to world-space [x, z]. */
export function hexToWorld(q: number, r: number): [number, number] {
  return [Math.sqrt(3) * (q + r / 2), 1.5 * r];
}

function flatShade(
  base: string,
  normal: Vec3,
  lightDir: Vec3,
  viewDir: Vec3,
  palette: Palette,
  specW = 0.08,
  glow = 0,
): string {
  const ndl = dot3(normal, lightDir);
  const hemi = normal[1] * 0.5 + 0.5;
  const shade = clamp(0.32 + Math.max(0, ndl) * 0.62 + hemi * 0.16 + glow * 0.55, 0, 1.25);
  let spec = 0;
  if (specW > 0 && ndl > 0) {
    const H = normalize3([lightDir[0] + viewDir[0], lightDir[1] + viewDir[1], lightDir[2] + viewDir[2]]);
    spec = Math.pow(Math.max(0, dot3(normal, H)), 18) * specW;
  }
  if (shade < 0.58) {
    const k = clamp((0.58 - shade) / 0.58, 0, 0.72);
    return mixHex(base, palette.bg, k);
  }
  const k = clamp((shade - 0.58) / 0.65 + spec, 0, 0.75);
  const hi = spec > 0.18 ? palette.ink : mixHex(palette.accent, palette.ink, 0.55);
  return mixHex(base, hi, k);
}

/** Build an 18-triangle 3D hexagonal terrain prism. */
export function buildHexPrism(
  cx: number,
  cz: number,
  r: number,
  yTop: number,
  yBot: number,
  topColor: string,
  sideColor: string,
  angleOffset = Math.PI / 6,
): TriangleFace[] {
  const out: TriangleFace[] = [];
  const top: Vec3[] = [];
  const bot: Vec3[] = [];
  for (let i = 0; i < 6; i++) {
    const a = angleOffset + (i * Math.PI) / 3;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    top.push([x, yTop, z]);
    bot.push([x, yBot, z]);
  }
  const center: Vec3 = [cx, yTop, cz];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    out.push({ a: center, b: top[j], c: top[i], color: topColor });
    out.push({ a: top[i], b: top[j], c: bot[j], color: sideColor });
    out.push({ a: top[i], b: bot[j], c: bot[i], color: sideColor });
  }
  return out;
}

/** Build an undulating low-poly triangular ocean mesh. */
export function buildOceanMesh(
  spanX: number,
  spanZ: number,
  segX: number,
  segZ: number,
  t: number,
  amp: number,
  deepColor: string,
  shallowColor: string,
  shallowMask?: (x: number, z: number) => number,
): TriangleFace[] {
  const pts: Vec3[][] = [];
  for (let iz = 0; iz <= segZ; iz++) {
    const row: Vec3[] = [];
    const z = (iz / segZ - 0.5) * spanZ;
    for (let ix = 0; ix <= segX; ix++) {
      const x = (ix / segX - 0.5) * spanX;
      row.push([x, waveHeight(x, z, t, amp), z]);
    }
    pts.push(row);
  }
  const out: TriangleFace[] = [];
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const p00 = pts[iz][ix];
      const p10 = pts[iz][ix + 1];
      const p01 = pts[iz + 1][ix];
      const p11 = pts[iz + 1][ix + 1];
      const mx = (p00[0] + p11[0]) * 0.5;
      const mz = (p00[2] + p11[2]) * 0.5;
      const sh = shallowMask ? clamp(shallowMask(mx, mz)) : 0;
      const col = sh > 0.01 ? mixHex(deepColor, shallowColor, sh) : deepColor;
      if ((ix + iz) % 2 === 0) {
        out.push({ a: p00, b: p01, c: p10, color: col, specular: 0.42 });
        out.push({ a: p10, b: p01, c: p11, color: col, specular: 0.42 });
      } else {
        out.push({ a: p00, b: p01, c: p11, color: col, specular: 0.42 });
        out.push({ a: p00, b: p11, c: p10, color: col, specular: 0.42 });
      }
    }
  }
  return out;
}

/** Build a faceted polygonal pyramid or frustum for mountain peaks and landmarks. */
export function buildPyramid(
  cx: number,
  yBot: number,
  cz: number,
  rBot: number,
  rTop: number,
  h: number,
  sides: number,
  color: string,
  angleOffset = 0,
): TriangleFace[] {
  const out: TriangleFace[] = [];
  const bot: Vec3[] = [];
  const top: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = angleOffset + (i / sides) * Math.PI * 2;
    bot.push([cx + Math.cos(a) * rBot, yBot, cz + Math.sin(a) * rBot]);
    top.push([cx + Math.cos(a) * rTop, yBot + h, cz + Math.sin(a) * rTop]);
  }
  const apex: Vec3 = [cx, yBot + h, cz];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    if (rTop <= 0.001) {
      out.push({ a: bot[i], b: apex, c: bot[j], color });
    } else {
      out.push({ a: bot[i], b: top[i], c: top[j], color });
      out.push({ a: bot[i], b: top[j], c: bot[j], color });
      out.push({ a: apex, b: top[j], c: top[i], color });
    }
  }
  return out;
}

/** Perspective-project, backface-cull, painter-sort, and flat-shade a list of 3D triangles onto Canvas 2D. */
export function projectAndRender(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  faces: TriangleFace[],
  camera: CameraConfig,
  lightDir: Vec3,
  palette: Palette,
  edgeStroke = 0.65,
) {
  const fwd = normalize3(sub3(camera.target, camera.pos));
  const upRef: Vec3 = [0, 1, 0];
  const right = normalize3(cross3(fwd, upRef));
  const up = cross3(right, fwd);
  const f = (Math.min(width, height) * 0.5) / Math.tan(((camera.fov ?? 36) * Math.PI) / 360);
  const cx = width * 0.5;
  const cy = height * 0.5;
  const L = normalize3(lightDir);

  const toCam = (p: Vec3): Vec3 => {
    const d = sub3(p, camera.pos);
    return [dot3(d, right), dot3(d, up), dot3(d, fwd)];
  };

  const list: Array<{ p: Array<[number, number]>; z: number; fill: string }> = [];
  for (let i = 0; i < faces.length; i++) {
    const tri = faces[i];
    const ca = toCam(tri.a);
    const cb = toCam(tri.b);
    const cc = toCam(tri.c);
    if (ca[2] < 0.25 || cb[2] < 0.25 || cc[2] < 0.25) continue;

    const nRaw = cross3(sub3(tri.b, tri.a), sub3(tri.c, tri.a));
    const nLen = Math.hypot(nRaw[0], nRaw[1], nRaw[2]);
    if (nLen < 1e-6) continue;
    let N: Vec3 = [nRaw[0] / nLen, nRaw[1] / nLen, nRaw[2] / nLen];
    const mid: Vec3 = [
      (tri.a[0] + tri.b[0] + tri.c[0]) / 3,
      (tri.a[1] + tri.b[1] + tri.c[1]) / 3,
      (tri.a[2] + tri.b[2] + tri.c[2]) / 3,
    ];
    const viewDir = normalize3(sub3(camera.pos, mid));
    const facing = dot3(N, viewDir);
    if (!tri.doubleSided && facing < -0.02) continue;
    if (tri.doubleSided && facing < 0) N = [-N[0], -N[1], -N[2]];

    const pa: [number, number] = [cx + (ca[0] / ca[2]) * f, cy - (ca[1] / ca[2]) * f];
    const pb: [number, number] = [cx + (cb[0] / cb[2]) * f, cy - (cb[1] / cb[2]) * f];
    const pc: [number, number] = [cx + (cc[0] / cc[2]) * f, cy - (cc[1] / cc[2]) * f];
    const fill = flatShade(tri.color, N, L, viewDir, palette, tri.specular ?? 0.08, tri.emissive ?? 0);
    list.push({ p: [pa, pb, pc], z: (ca[2] + cb[2] + cc[2]) / 3, fill });
  }

  list.sort((u, v) => v.z - u.z);
  ctx.lineJoin = "round";
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    ctx.beginPath();
    ctx.moveTo(item.p[0][0], item.p[0][1]);
    ctx.lineTo(item.p[1][0], item.p[1][1]);
    ctx.lineTo(item.p[2][0], item.p[2][1]);
    ctx.closePath();
    ctx.fillStyle = item.fill;
    ctx.fill();
    if (edgeStroke > 0) {
      ctx.strokeStyle = item.fill;
      ctx.lineWidth = edgeStroke;
      ctx.stroke();
    }
  }
}

/** Reusable pure-math 3D low-poly Canvas 2D stage component. */
export function LowPolyStage({
  width,
  height,
  palette,
  build,
  background = true,
}: {
  width: number;
  height: number;
  palette: Palette;
  build: (
    seconds: number,
    width: number,
    height: number,
  ) => {
    faces: TriangleFace[];
    camera: CameraConfig;
    light?: Vec3;
    overlay?: (ctx: CanvasRenderingContext2D) => void;
  };
  background?: boolean;
}) {
  return (
    <Canvas2D
      width={width}
      height={height}
      draw={(ctx, seconds, w, h) => {
        if (background) {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, palette.bg);
          g.addColorStop(0.55, mixHex(palette.bg, palette.surface, 0.55));
          g.addColorStop(1, palette.bg);
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        }
        const scene = build(seconds, w, h);
        projectAndRender(ctx, w, h, scene.faces, scene.camera, scene.light ?? [0.55, 0.82, 0.42], palette, 0.7);
        if (scene.overlay) scene.overlay(ctx);
      }}
    />
  );
}

/** Stepped sky bands, distant faceted peaks, and real-time rippling low-poly ocean waves. */
export function LowPolyBackdrop({ width, height, palette }: BackdropSlotProps) {
  return (
    <Canvas2D
      width={width}
      height={height}
      draw={(ctx, seconds, w, h) => {
        const skyBands = 5;
        const horizonY = h * 0.58;
        for (let i = 0; i < skyBands; i++) {
          const k = i / (skyBands - 1);
          ctx.fillStyle = mixHex(palette.bg, palette.surface, k * 0.52);
          ctx.fillRect(0, (horizonY * i) / skyBands, w, horizonY / skyBands + 2);
        }
        ctx.fillStyle = palette.bg;
        ctx.fillRect(0, horizonY, w, h - horizonY);

        const faces: TriangleFace[] = [];
        const peaks: Array<[number, number, number, number]> = [
          [-9.5, -13.5, 3.6, 3.2],
          [-4.2, -14.8, 4.4, 4.1],
          [3.4, -14.2, 4.0, 3.6],
          [9.2, -13.0, 3.8, 3.0],
        ];
        for (let i = 0; i < peaks.length; i++) {
          const [px, pz, pr, ph] = peaks[i];
          faces.push(
            ...buildPyramid(
              px,
              -0.4,
              pz,
              pr,
              0,
              ph,
              5,
              i % 2 ? palette.surface : mixHex(palette.surface, palette.accent2, 0.25),
              i * 0.6,
            ),
          );
        }
        faces.push(
          ...buildOceanMesh(
            24,
            18,
            14,
            10,
            seconds * 0.9,
            1.15,
            mixHex(palette.bg, palette.surface, 0.65),
            palette.accent2,
            (x, z) => Math.max(0, 1 - Math.hypot(x * 0.14, (z + 2) * 0.18)) * 0.55,
          ),
        );

        const yaw = Math.sin(seconds * 0.18) * 0.12;
        const camera: CameraConfig = {
          pos: [Math.sin(yaw) * 14, 5.2, Math.cos(yaw) * 14],
          target: [0, -0.4, -2.5],
          fov: 40,
        };
        projectAndRender(ctx, w, h, faces, camera, [0.58, 0.72, 0.44], palette, 0.65);

        const topWash = ctx.createLinearGradient(0, 0, 0, h * 0.42);
        topWash.addColorStop(0, withAlpha(palette.bg, 0.52));
        topWash.addColorStop(1, withAlpha(palette.bg, 0));
        ctx.fillStyle = topWash;
        ctx.fillRect(0, 0, w, h * 0.42);

        const botWash = ctx.createLinearGradient(0, h * 0.68, 0, h);
        botWash.addColorStop(0, withAlpha(palette.bg, 0));
        botWash.addColorStop(1, withAlpha(palette.bg, 0.64));
        ctx.fillStyle = botWash;
        ctx.fillRect(0, h * 0.68, w, h * 0.32);
      }}
    />
  );
}

/** Faceted headline paired with a four-plane crystalline diamond emblem. */
export function CrystalHeadline({ text, fontSize, color, progress, palette }: HeadlineSlotProps) {
  const k = clamp(progress);
  if (k <= 0) return null;
  const pop = k >= 1 ? 1 : 1 - Math.exp(-k * 6.5) * Math.cos(k * 9.5);
  const dy = (1 - pop) * fontSize * 0.24;
  const dm = Math.max(12, Math.round(fontSize * 0.34));
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: Math.max(8, Math.round(fontSize * 0.18)),
        opacity: Math.min(1, k * 2.2),
        transform: `translateY(${dy.toFixed(2)}px)`,
        lineHeight: 1.16,
      }}
    >
      <svg width={dm} height={dm} viewBox="0 0 20 20" style={{ flexShrink: 0, overflow: "visible" }}>
        <polygon points="10,1 2,10 10,11" fill={palette.accent} />
        <polygon points="10,1 18,10 10,11" fill={palette.accent2} />
        <polygon points="2,10 10,19 10,11" fill={mixHex(palette.accent, palette.bg, 0.35)} />
        <polygon points="18,10 10,19 10,11" fill={mixHex(palette.accent2, palette.bg, 0.45)} />
      </svg>
      <span
        style={{
          fontFamily: FONT_STACKS.sans,
          fontSize,
          fontWeight: 700,
          letterSpacing: "0.01em",
          color,
          textShadow: `0 ${Math.max(2, fontSize * 0.04).toFixed(1)}px 0 ${withAlpha(palette.bg, 0.72)}`,
        }}
      >
        {text}
      </span>
    </span>
  );
}

/** Faceted vector graphic renderer overlaying lit and shadowed polygonal ridge planes. */
export function FacetedGraphic({ shape, width, height, progress, palette, seed = 1 }: GraphicSlotProps) {
  const k = Easing.out(Easing.cubic)(clamp(progress));
  if (k <= 0) return null;
  const [vx, vy, vw, vh] = shape.viewBox;
  const uid = `lp-shp-${seed}-${Math.round(width)}-${Math.round(height)}`;
  const mx = vx + vw * 0.52;
  const my = vy + vh * 0.46;

  return (
    <ShapeSvg
      shape={shape}
      width={width}
      height={height}
      style={{
        opacity: Math.min(1, k * 1.6),
        transform: `scale(${(0.92 + 0.08 * k).toFixed(4)})`,
        transformOrigin: "50% 60%",
      }}
      defs={
        <clipPath id={`${uid}-clip`}>
          {shape.layers
            .filter((l) => l.role === "fill" || l.role === "accent")
            .map((l, idx) => (
              <path key={idx} d={l.d} />
            ))}
        </clipPath>
      }
    >
      {renderShapeLayers(
        shape,
        {
          fill: mixHex(palette.surface, palette.accent2, 0.32),
          accent: palette.accent,
          light: palette.ink,
          ink: mixHex(palette.bg, palette.surface, 0.4),
          stroke: withAlpha(palette.ink, 0.75),
        },
        k,
        0.9,
      )}
      <g clipPath={`url(#${uid}-clip)`} opacity={0.9 * k}>
        <polygon points={`${vx},${vy} ${mx},${vy} ${mx},${my} ${vx},${vy + vh}`} fill={palette.ink} opacity={0.14} />
        <polygon
          points={`${mx},${vy} ${vx + vw},${vy} ${vx + vw},${vy + vh} ${mx},${my}`}
          fill={palette.bg}
          opacity={0.22}
        />
        <polygon
          points={`${vx},${vy + vh} ${mx},${my} ${vx + vw},${vy + vh}`}
          fill={palette.accent2}
          opacity={0.16}
        />
        <line x1={mx} y1={vy} x2={mx} y2={my} stroke={palette.ink} strokeWidth={Math.max(0.7, vw * 0.008)} opacity={0.42} />
        <line
          x1={vx}
          y1={vy + vh}
          x2={mx}
          y2={my}
          stroke={palette.ink}
          strokeWidth={Math.max(0.6, vw * 0.006)}
          opacity={0.28}
        />
        <line
          x1={vx + vw}
          y1={vy + vh}
          x2={mx}
          y2={my}
          stroke={palette.bg}
          strokeWidth={Math.max(0.7, vw * 0.007)}
          opacity={0.35}
        />
      </g>
    </ShapeSvg>
  );
}

/** Multi-faceted 3D prism ribbon underline with lit upper faces and shadowed lower faces. */
export function PrismRibbon({ width, height, color, progress, palette }: EmphasisSlotProps) {
  const k = Easing.out(Easing.cubic)(clamp(progress));
  if (k <= 0) return null;
  const bh = Math.max(9, Math.round(height * 0.18));
  const cy = height + bh * 0.9;
  const tip = Math.min(14, bh * 1.15);
  const rw = Math.max(tip * 2, width * k);
  const mx = rw * 0.5;
  const lit = mixHex(color, palette.ink, 0.32);
  const dark = mixHex(color, palette.bg, 0.34);

  return (
    <svg
      width={width + 8}
      height={cy + bh + 8}
      style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <polygon points={`0,${cy} ${tip},${cy - bh * 0.5} ${mx},${cy}`} fill={lit} />
      <polygon points={`${tip},${cy - bh * 0.5} ${rw - tip},${cy - bh * 0.5} ${mx},${cy}`} fill={color} />
      <polygon points={`${rw - tip},${cy - bh * 0.5} ${rw},${cy} ${mx},${cy}`} fill={lit} />
      <polygon points={`0,${cy} ${mx},${cy} ${tip},${cy + bh * 0.5}`} fill={dark} />
      <polygon
        points={`${tip},${cy + bh * 0.5} ${mx},${cy} ${rw - tip},${cy + bh * 0.5}`}
        fill={mixHex(color, palette.bg, 0.22)}
      />
      <polygon points={`${rw - tip},${cy + bh * 0.5} ${mx},${cy} ${rw},${cy}`} fill={dark} />
      <line x1={tip * 0.5} y1={cy} x2={rw - tip * 0.5} y2={cy} stroke={withAlpha(palette.ink, 0.5)} strokeWidth={1} />
    </svg>
  );
}

function ChamferedCard({ width, height, progress, palette }: CardSlotProps) {
  const k = Easing.out(Easing.cubic)(clamp(progress));
  if (k <= 0) return null;
  const c = Math.min(18, Math.min(width, height) * 0.12);
  const pts = `${c},0 ${width - c},0 ${width},${c} ${width},${height - c} ${width - c},${height} ${c},${height} 0,${height - c} 0,${c}`;
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, overflow: "visible", opacity: k, pointerEvents: "none" }}
    >
      <polygon points={pts} fill={withAlpha(palette.surface, 0.92)} />
      <polygon points={`${c},0 ${width - c},0 ${width},${c} 0,${height - c} 0,${c}`} fill={palette.ink} opacity={0.06} />
      <polygon
        points={`${width},${c} ${width},${height - c} ${width - c},${height} ${c},${height} 0,${height - c}`}
        fill={palette.bg}
        opacity={0.18}
      />
      <polyline
        points={`0,${height - c} 0,${c} ${c},0 ${width - c},0 ${width},${c}`}
        fill="none"
        stroke={withAlpha(palette.ink, 0.34)}
        strokeWidth={1.6}
      />
      <polyline
        points={`${width},${c} ${width},${height - c} ${width - c},${height} ${c},${height} 0,${height - c}`}
        fill="none"
        stroke={withAlpha(palette.bg, 0.58)}
        strokeWidth={1.8}
      />
      <polygon points={`${c},0 ${c + 26},0 ${c + 18},5 ${c - 2},5`} fill={palette.accent} />
    </svg>
  );
}

function LowPolyCaption({ text, fontSize, color, progress }: HeadlineSlotProps) {
  const k = Easing.out(Easing.cubic)(clamp(progress));
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS.sans,
        fontSize,
        fontWeight: 500,
        color,
        opacity: k,
        transform: `translateY(${((1 - k) * 6).toFixed(2)}px)`,
        lineHeight: 1.4,
      }}
    >
      {text}
    </span>
  );
}

function LowPolyAxis(p: AxisSlotProps) {
  const k = clamp(p.progress);
  const vertical = Math.abs(p.y2 - p.y1) > Math.abs(p.x2 - p.x1);
  const gap = Math.max(10, p.fontSize * 0.55);
  return (
    <g opacity={k}>
      <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={withAlpha(p.color, 0.72)} strokeWidth={1.6} />
      {p.ticks.map((t, i) => {
        const x = p.x1 + (p.x2 - p.x1) * t.at;
        const y = p.y1 + (p.y2 - p.y1) * t.at;
        return (
          <g key={i}>
            <polygon points={`${x},${y - 4} ${x + 4},${y} ${x},${y + 4} ${x - 4},${y}`} fill={p.palette.accent} />
            <text
              x={vertical ? x - gap : x}
              y={vertical ? y : y + p.fontSize * 1.55}
              dominantBaseline={vertical ? "central" : "auto"}
              textAnchor={vertical ? "end" : "middle"}
              fill={p.color}
              fontFamily={FONT_STACKS.sans}
              fontWeight={600}
              fontSize={p.fontSize}
            >
              {t.label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function LowPolyPoint(p: PointSlotProps) {
  const k = clamp(p.progress);
  if (k <= 0) return null;
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const r = p.r * (p.active ? 1.45 + Math.sin((f / fps) * 4) * 0.1 : 1.15);
  const lit = mixHex(p.color, p.palette.ink, 0.35);
  const dark = mixHex(p.color, p.palette.bg, 0.32);
  return (
    <g opacity={k}>
      {p.active ? (
        <polygon
          points={`${p.x},${p.y - r * 1.8} ${p.x + r * 1.8},${p.y} ${p.x},${p.y + r * 1.8} ${p.x - r * 1.8},${p.y}`}
          fill={p.color}
          opacity={0.2}
        />
      ) : null}
      <polygon points={`${p.x},${p.y - r} ${p.x - r},${p.y} ${p.x},${p.y}`} fill={lit} />
      <polygon points={`${p.x},${p.y - r} ${p.x + r},${p.y} ${p.x},${p.y}`} fill={p.color} />
      <polygon points={`${p.x - r},${p.y} ${p.x},${p.y + r} ${p.x},${p.y}`} fill={dark} />
      <polygon points={`${p.x + r},${p.y} ${p.x},${p.y + r} ${p.x},${p.y}`} fill={mixHex(p.color, p.palette.bg, 0.48)} />
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <LowPolyBackdrop {...p} />,
  headline: (p) => <CrystalHeadline {...p} />,
  caption: (p) => <LowPolyCaption {...p} />,
  emphasis: (p) => <PrismRibbon {...p} />,
  card: (p) => <ChamferedCard {...p} />,
  axis: (p) => <LowPolyAxis {...p} />,
  point: (p) => <LowPolyPoint {...p} />,
  graphic: (p) => <FacetedGraphic {...p} />,
};
