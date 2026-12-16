// Brick Mosaic style: isometric studded ABS plastic bricks, softbox highlights,
// painter's algorithm stacking, and damped vertical snap-in bounce.
import React, { useId } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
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
  type StyleDrawSlots,
} from "@vimo-kit/runtime/public";

const BRICK_H = 1.2;
const PLATE_H = 0.4;
const STUD_R = 0.24;
const STUD_H = 0.18;
const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));

/** Damped vertical snap-in curve (0 -> 1) with a crisp plastic click bounce. */
function snapCurve(p: number): number {
  const x = clamp01(p);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x < 0.72) {
    const u = x / 0.72;
    return u * u * 1.06;
  }
  const u = (x - 0.72) / 0.28;
  return (
    1 +
    Math.sin(u * Math.PI) * 0.06 * (1 - u) * -1 +
    0.06 * (1 - u) * Math.cos(u * Math.PI * 1.5)
  );
}

/** Isometric 3D projection: x right-down, z left-down, y up -> 2D screen coordinates. */
function iso(
  x: number,
  y: number,
  z: number,
  unit: number,
  ox: number,
  oy: number,
): [number, number] {
  return [ox + (x - z) * COS30 * unit, oy + (x + z) * SIN30 * unit - y * unit];
}

function ptsStr(pts: [number, number][]): string {
  return pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
}

export type BrickColorRole =
  | "accent"
  | "accent2"
  | "accent3"
  | "surface"
  | "ink"
  | "bg"
  | "muted";

export interface BrickSpec {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h?: "brick" | "plate" | "tall" | number;
  kind?: "box" | "tile" | "round" | "cone" | "slope";
  color: BrickColorRole;
  startAt?: number;
  duration?: number;
}

function BrickStud({
  cx,
  cy,
  z,
  unit,
  ox,
  oy,
  baseColor,
  palette,
  gradId,
}: {
  cx: number;
  cy: number;
  z: number;
  unit: number;
  ox: number;
  oy: number;
  baseColor: string;
  palette: Palette;
  gradId: string;
}) {
  const [bx, by] = iso(cx, cy, z, unit, ox, oy);
  const [tx, ty] = iso(cx, cy + STUD_H, z, unit, ox, oy);
  const rx = STUD_R * 1.414 * COS30 * unit;
  const ry = STUD_R * 1.414 * SIN30 * unit;
  const topColor = tintTowardWhite(baseColor, 0.84);
  const rimSpec = tintTowardWhite(baseColor, 0.34);
  const edgeDark = mixHex(baseColor, palette.ink, 0.42);
  const sidePath = `M${(tx - rx).toFixed(2)},${ty.toFixed(2)} L${(bx - rx).toFixed(2)},${by.toFixed(2)} A${rx.toFixed(2)},${ry.toFixed(2)} 0 0 0 ${(bx + rx).toFixed(2)},${by.toFixed(2)} L${(tx + rx).toFixed(2)},${ty.toFixed(2)} Z`;

  return (
    <g>
      <ellipse
        cx={bx + rx * 0.08}
        cy={by + ry * 0.22}
        rx={rx * 1.12}
        ry={ry * 1.16}
        fill={withAlpha(palette.ink, 0.24)}
      />
      <path
        d={sidePath}
        fill={`url(#${gradId})`}
        stroke={edgeDark}
        strokeWidth={Math.max(0.6, unit * 0.022)}
        strokeLinejoin="round"
      />
      <ellipse
        cx={tx}
        cy={ty}
        rx={rx}
        ry={ry}
        fill={topColor}
        stroke={edgeDark}
        strokeWidth={Math.max(0.55, unit * 0.02)}
      />
      <ellipse
        cx={tx - rx * 0.16}
        cy={ty - ry * 0.14}
        rx={rx * 0.68}
        ry={ry * 0.62}
        fill="none"
        stroke={rimSpec}
        strokeWidth={Math.max(0.8, unit * 0.032)}
        opacity={0.82}
      />
      <ellipse
        cx={tx - rx * 0.28}
        cy={ty - ry * 0.24}
        rx={rx * 0.22}
        ry={ry * 0.16}
        fill={tintTowardWhite(palette.bg, 0.22)}
        opacity={0.72}
      />
    </g>
  );
}

/** Single isometric 3D studded brick supporting box, tile, round, cone, and slope geometries. */
export function BrickPiece({
  brick,
  unit,
  ox,
  oy,
  palette,
  t = 99,
  idPrefix = "bk",
}: {
  brick: BrickSpec;
  unit: number;
  ox: number;
  oy: number;
  palette: Palette;
  t?: number;
  idPrefix?: string;
}) {
  const hVal =
    brick.h === "plate"
      ? PLATE_H
      : brick.h === "tall"
        ? BRICK_H * 2
        : typeof brick.h === "number"
          ? brick.h
          : BRICK_H;
  const start = brick.startAt ?? -10;
  const dur = brick.duration ?? 0.36;
  const rawP = start <= -5 ? 1 : (t - start) / Math.max(0.05, dur);
  if (rawP <= 0) return null;

  const p = clamp01(rawP);
  const eased = snapCurve(p);
  const dropOffset = (1 - eased) * 2.6;
  const opacity = clamp01(rawP * 4.5);
  const y0 = brick.y + dropOffset;
  const y1 = y0 + hVal;
  const gap = 0.03;

  const baseColor = palette[brick.color];
  const topColor = tintTowardWhite(baseColor, 0.88);
  const leftColor = mixHex(baseColor, palette.ink, 0.16);
  const rightColor = mixHex(baseColor, palette.ink, 0.34);
  const seamColor = mixHex(baseColor, palette.ink, 0.56);
  const specColor = tintTowardWhite(baseColor, 0.36);

  const x0 = brick.x + gap;
  const x1 = brick.x + brick.w - gap;
  const z0 = brick.z + gap;
  const z1 = brick.z + brick.d - gap;

  const sw = Math.max(0.75, unit * 0.028);
  const studGradId = `${idPrefix}-sg-${brick.color}`;
  const topGradId = `${idPrefix}-tg-${brick.color}`;
  const clickPulse = rawP > 0.68 && rawP < 1.12 ? 1 - Math.abs(rawP - 0.84) / 0.28 : 0;

  if (brick.kind === "round" || brick.kind === "cone") {
    const cx = brick.x + brick.w / 2;
    const cz = brick.z + brick.d / 2;
    const rad = Math.min(brick.w, brick.d) * 0.48;
    const rx = rad * 1.414 * COS30 * unit;
    const ry = rad * 1.414 * SIN30 * unit;
    const topScale = brick.kind === "cone" ? 0.52 : 1;
    const [bx, by] = iso(cx, y0, cz, unit, ox, oy);
    const [tx, ty] = iso(cx, y1, cz, unit, ox, oy);
    const [sx, sy] = iso(cx, brick.y, cz, unit, ox, oy);
    const bodyPath = `M${(tx - rx * topScale).toFixed(2)},${ty.toFixed(2)} L${(bx - rx).toFixed(2)},${by.toFixed(2)} A${rx.toFixed(2)},${ry.toFixed(2)} 0 0 0 ${(bx + rx).toFixed(2)},${by.toFixed(2)} L${(tx + rx * topScale).toFixed(2)},${ty.toFixed(2)} Z`;
    return (
      <g opacity={opacity}>
        <ellipse
          cx={sx + unit * 0.08}
          cy={sy + unit * 0.1}
          rx={rx * 1.06}
          ry={ry * 1.08}
          fill={withAlpha(palette.ink, 0.16 * p)}
        />
        <path
          d={bodyPath}
          fill={`url(#${studGradId})`}
          stroke={seamColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        <ellipse
          cx={tx}
          cy={ty}
          rx={rx * topScale}
          ry={ry * topScale}
          fill={topColor}
          stroke={seamColor}
          strokeWidth={sw}
        />
        <path
          d={`M${(tx - rx * topScale * 0.72).toFixed(2)},${ty.toFixed(2)} A${(rx * topScale * 0.72).toFixed(2)},${(ry * topScale * 0.72).toFixed(2)} 0 0 1 ${(tx + rx * topScale * 0.35).toFixed(2)},${(ty - ry * topScale * 0.52).toFixed(2)}`}
          fill="none"
          stroke={specColor}
          strokeWidth={sw * 1.3}
          strokeLinecap="round"
          opacity={0.75}
        />
        <BrickStud
          cx={cx}
          cy={y1}
          z={cz}
          unit={unit}
          ox={ox}
          oy={oy}
          baseColor={baseColor}
          palette={palette}
          gradId={studGradId}
        />
      </g>
    );
  }

  if (brick.kind === "slope") {
    const pTopA = iso(x0, y1, z0, unit, ox, oy);
    const pTopB = iso(x0 + (x1 - x0) * 0.32, y1, z0, unit, ox, oy);
    const pTopC = iso(x0 + (x1 - x0) * 0.32, y1, z1, unit, ox, oy);
    const pTopD = iso(x0, y1, z1, unit, ox, oy);
    const pLowB = iso(x1, y0 + hVal * 0.22, z0, unit, ox, oy);
    const pLowC = iso(x1, y0 + hVal * 0.22, z1, unit, ox, oy);
    const pBotA = iso(x0, y0, z1, unit, ox, oy);
    const pBotC = iso(x1, y0, z1, unit, ox, oy);
    const pBotB = iso(x1, y0, z0, unit, ox, oy);
    return (
      <g opacity={opacity}>
        <polygon
          points={ptsStr([pTopD, pTopC, pLowC, pBotC, pBotA])}
          fill={leftColor}
          stroke={seamColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        <polygon
          points={ptsStr([pLowC, pLowB, pBotB, pBotC])}
          fill={rightColor}
          stroke={seamColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        <polygon
          points={ptsStr([pTopB, pLowB, pLowC, pTopC])}
          fill={mixHex(topColor, leftColor, 0.25)}
          stroke={seamColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        <polygon
          points={ptsStr([pTopA, pTopB, pTopC, pTopD])}
          fill={topColor}
          stroke={seamColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        <line
          x1={pTopC[0]}
          y1={pTopC[1]}
          x2={pLowC[0]}
          y2={pLowC[1]}
          stroke={specColor}
          strokeWidth={sw * 1.1}
          opacity={0.78}
        />
      </g>
    );
  }

  const pT0 = iso(x0, y1, z0, unit, ox, oy);
  const pT1 = iso(x1, y1, z0, unit, ox, oy);
  const pT2 = iso(x1, y1, z1, unit, ox, oy);
  const pT3 = iso(x0, y1, z1, unit, ox, oy);
  const pB1 = iso(x1, y0, z0, unit, ox, oy);
  const pB2 = iso(x1, y0, z1, unit, ox, oy);
  const pB3 = iso(x0, y0, z1, unit, ox, oy);

  const sh0 = iso(x0 + 0.08, brick.y, z0 + 0.08, unit, ox, oy);
  const sh1 = iso(x1 + 0.14, brick.y, z0 + 0.08, unit, ox, oy);
  const sh2 = iso(x1 + 0.14, brick.y, z1 + 0.14, unit, ox, oy);
  const sh3 = iso(x0 + 0.08, brick.y, z1 + 0.14, unit, ox, oy);

  const studCoords: [number, number][] = [];
  if (brick.kind !== "tile") {
    for (let ix = 0; ix < brick.w; ix++) {
      for (let iz = 0; iz < brick.d; iz++) {
        studCoords.push([brick.x + ix + 0.5, brick.z + iz + 0.5]);
      }
    }
    studCoords.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  }

  return (
    <g opacity={opacity}>
      <polygon points={ptsStr([sh0, sh1, sh2, sh3])} fill={withAlpha(palette.ink, 0.16 * p)} />
      {clickPulse > 0 && (
        <polygon
          points={ptsStr([
            iso(x0 - 0.12 * (1 - clickPulse), brick.y, z0 - 0.12 * (1 - clickPulse), unit, ox, oy),
            iso(x1 + 0.12 * (1 - clickPulse), brick.y, z0 - 0.12 * (1 - clickPulse), unit, ox, oy),
            iso(x1 + 0.12 * (1 - clickPulse), brick.y, z1 + 0.12 * (1 - clickPulse), unit, ox, oy),
            iso(x0 - 0.12 * (1 - clickPulse), brick.y, z1 + 0.12 * (1 - clickPulse), unit, ox, oy),
          ])}
          fill="none"
          stroke={palette.bg}
          strokeWidth={sw * 1.8}
          opacity={clickPulse * 0.7}
        />
      )}
      <polygon
        points={ptsStr([pT3, pT2, pB2, pB3])}
        fill={leftColor}
        stroke={seamColor}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      <polygon
        points={ptsStr([pT2, pT1, pB1, pB2])}
        fill={rightColor}
        stroke={seamColor}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      <polyline
        points={ptsStr([pB3, pB2, pB1])}
        fill="none"
        stroke={withAlpha(palette.ink, 0.52)}
        strokeWidth={sw * 1.15}
      />
      <polygon
        points={ptsStr([pT0, pT1, pT2, pT3])}
        fill={`url(#${topGradId})`}
        stroke={seamColor}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      <polyline
        points={ptsStr([pT3, pT2, pT1])}
        fill="none"
        stroke={specColor}
        strokeWidth={sw * 1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.85}
      />
      <line
        x1={pT2[0]}
        y1={pT2[1] + sw}
        x2={pB2[0]}
        y2={pB2[1] - sw}
        stroke={specColor}
        strokeWidth={sw * 0.85}
        opacity={0.55}
      />
      {studCoords.map(([scx, scz], idx) => (
        <BrickStud
          key={idx}
          cx={scx}
          cy={y1}
          z={scz}
          unit={unit}
          ox={ox}
          oy={oy}
          baseColor={baseColor}
          palette={palette}
          gradId={studGradId}
        />
      ))}
    </g>
  );
}

/** Painter-sorted isometric brick assembly with shared plastic softbox SVG gradients. */
export function BrickAssembly({
  bricks,
  width,
  height,
  unit,
  ox,
  oy,
  palette,
  baseplate,
  t,
}: {
  bricks: BrickSpec[];
  width: number;
  height: number;
  unit: number;
  ox?: number;
  oy?: number;
  palette: Palette;
  baseplate?: { x: number; z: number; w: number; d: number; color?: BrickColorRole };
  t?: number;
}) {
  const uid = useId().replace(/:/g, "");
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = t ?? frame / fps;
  const cx = ox ?? width * 0.5;
  const cy = oy ?? height * 0.62;

  const roles: BrickColorRole[] = [
    "accent",
    "accent2",
    "accent3",
    "surface",
    "ink",
    "bg",
    "muted",
  ];

  const sorted = [...bricks].sort((a, b) => {
    const dy = a.y - b.y;
    if (Math.abs(dy) > 0.05) return dy;
    const da = a.x + a.w * 0.5 + (a.z + a.d * 0.5);
    const db = b.x + b.w * 0.5 + (b.z + b.d * 0.5);
    return da - db;
  });

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: "block", overflow: "visible" }}>
      <defs>
        {roles.map((r) => {
          const c = palette[r];
          return (
            <React.Fragment key={r}>
              <linearGradient id={`${uid}-sg-${r}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={tintTowardWhite(c, 0.72)} />
                <stop offset="32%" stopColor={c} />
                <stop offset="72%" stopColor={mixHex(c, palette.ink, 0.24)} />
                <stop offset="100%" stopColor={mixHex(c, palette.ink, 0.44)} />
              </linearGradient>
              <linearGradient id={`${uid}-tg-${r}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={tintTowardWhite(c, 0.65)} />
                <stop offset="48%" stopColor={tintTowardWhite(c, 0.88)} />
                <stop offset="100%" stopColor={mixHex(c, palette.ink, 0.08)} />
              </linearGradient>
            </React.Fragment>
          );
        })}
      </defs>
      {baseplate && (
        <BrickPiece
          brick={{
            x: baseplate.x,
            y: -0.32,
            z: baseplate.z,
            w: baseplate.w,
            d: baseplate.d,
            h: 0.32,
            color: baseplate.color ?? "surface",
            kind: "box",
          }}
          unit={unit}
          ox={cx}
          oy={cy}
          palette={palette}
          t={99}
          idPrefix={uid}
        />
      )}
      {sorted.map((b, i) => (
        <BrickPiece key={i} brick={b} unit={unit} ox={cx} oy={cy} palette={palette} t={sec} idPrefix={uid} />
      ))}
    </svg>
  );
}

/** Softbox-lit isometric studded baseplate backdrop. */
export function BrickBackdrop({ width, height, palette }: BackdropSlotProps) {
  const uid = useId().replace(/:/g, "");
  const frame = useCurrentFrame();
  const u = Math.min(width, height);
  const cell = Math.max(36, Math.round(u * 0.056));
  const rx = cell * 0.22;
  const ry = cell * 0.13;
  const drift = Math.sin(frame / 75) * 2.5;

  return (
    <div style={{ position: "absolute", inset: 0, background: palette.bg, overflow: "hidden", pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse at ${26 + drift}% 18%, ${tintTowardWhite(palette.bg, 0.3)}, transparent 58%), radial-gradient(ellipse at 82% 86%, ${withAlpha(palette.surface, 0.65)}, transparent 62%)`,
        }}
      />
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <defs>
          <pattern id={`${uid}-bp`} patternUnits="userSpaceOnUse" width={cell} height={cell * 0.58}>
            <path
              d={`M${cell / 2},0 L${cell},${cell * 0.29} L${cell / 2},${cell * 0.58} L0,${cell * 0.29} Z`}
              fill="none"
              stroke={withAlpha(palette.muted, 0.14)}
              strokeWidth={1}
            />
            <ellipse cx={cell * 0.5} cy={cell * 0.29 + 2} rx={rx} ry={ry} fill={withAlpha(palette.ink, 0.07)} />
            <ellipse
              cx={cell * 0.5}
              cy={cell * 0.29}
              rx={rx}
              ry={ry}
              fill={withAlpha(palette.surface, 0.42)}
              stroke={withAlpha(palette.muted, 0.16)}
              strokeWidth={0.9}
            />
            <ellipse
              cx={cell * 0.5 - rx * 0.24}
              cy={cell * 0.29 - ry * 0.22}
              rx={rx * 0.32}
              ry={ry * 0.26}
              fill={tintTowardWhite(palette.bg, 0.2)}
              opacity={0.65}
            />
          </pattern>
        </defs>
        <rect width={width} height={height} fill={`url(#${uid}-bp)`} opacity={0.85} />
        <rect
          x={u * 0.025}
          y={u * 0.025}
          width={width - u * 0.05}
          height={height - u * 0.05}
          rx={u * 0.012}
          fill="none"
          stroke={withAlpha(palette.muted, 0.24)}
          strokeWidth={1.5}
        />
      </svg>
    </div>
  );
}

/** Molded embossed plastic display headline with snap-in entrance. */
export function BrickHeadline({ text, fontSize, color, progress, palette }: HeadlineSlotProps) {
  const p = clamp01(progress);
  const snap = snapCurve(p);
  const depth = Math.max(2, Math.round(fontSize * 0.055));
  const sideShadow = mixHex(color, palette.ink, 0.35);
  const rimHighlight = tintTowardWhite(palette.bg, 0.25);
  const dropY = (1 - snap) * fontSize * 0.35;

  return (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontSize,
        fontWeight: 850,
        lineHeight: 1.15,
        letterSpacing: "-0.02em",
        display: "inline-block",
        color,
        opacity: clamp01(p * 3),
        transform: `translateY(${dropY.toFixed(2)}px)`,
        fontVariantNumeric: "tabular-nums",
        textShadow: `0 -1px 0 ${rimHighlight}, ${Math.round(depth * 0.5)}px ${depth}px 0 ${withAlpha(sideShadow, 0.38)}, ${depth}px ${Math.round(depth * 1.4)}px 0 ${withAlpha(palette.accent2, 0.22)}`,
      }}
    >
      {text}
    </span>
  );
}

/** Extruded plastic plate graphic renderer with circular top stud relief pattern. */
export function BrickGraphic({ shape, width, height, palette, progress }: GraphicSlotProps) {
  const uid = useId().replace(/:/g, "");
  const p = clamp01(progress);
  if (p <= 0) return null;
  const snap = snapCurve(p);
  const unit = Math.min(shape.viewBox[2], shape.viewBox[3]) / 100;
  const sw = (shape.strokeWidth ?? unit * 1.6) * 1.05;
  const studCell = unit * 9.5;
  const extrude = unit * 2.2;
  const colors = {
    light: palette.bg,
    ink: palette.ink,
    stroke: palette.ink,
    fill: palette.accent2,
    accent: palette.accent,
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      style={{
        display: "block",
        overflow: "visible",
        opacity: clamp01(p * 3.5),
        transform: `translateY(${((1 - snap) * 18).toFixed(2)}px)`,
      }}
    >
      <defs>
        <pattern id={`${uid}-studs`} patternUnits="userSpaceOnUse" width={studCell} height={studCell}>
          <circle cx={studCell * 0.52} cy={studCell * 0.56} r={studCell * 0.27} fill={withAlpha(palette.ink, 0.24)} />
          <circle
            cx={studCell * 0.5}
            cy={studCell * 0.5}
            r={studCell * 0.26}
            fill={tintTowardWhite(palette.bg, 0.3)}
            opacity={0.28}
            stroke={withAlpha(palette.ink, 0.32)}
            strokeWidth={unit * 0.45}
          />
          <circle cx={studCell * 0.42} cy={studCell * 0.42} r={studCell * 0.08} fill={palette.bg} opacity={0.75} />
        </pattern>
      </defs>
      {shape.layers.map((layer, i) => {
        const isLine = layer.role === "stroke";
        const c = colors[layer.role];
        const isFace = layer.role === "fill" || layer.role === "accent";
        const edge = mixHex(c, palette.ink, 0.45);
        const pathProps = {
          d: layer.d,
          fillRule: layer.evenOdd ? ("evenodd" as const) : ("nonzero" as const),
        };
        return (
          <g
            key={i}
            transform={layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            {isFace && (
              <path
                {...pathProps}
                transform={`translate(${(extrude * 0.85).toFixed(2)} ${(extrude * 1.15).toFixed(2)})`}
                fill={mixHex(c, palette.ink, 0.36)}
                stroke={edge}
                strokeWidth={sw * 0.9}
              />
            )}
            <path
              {...pathProps}
              fill={isLine ? "none" : c}
              stroke={isLine ? c : edge}
              strokeWidth={isLine ? sw * 1.1 : sw * 0.85}
            />
            {isFace && <path {...pathProps} fill={`url(#${uid}-studs)`} opacity={0.92} />}
            {isFace && (
              <path
                {...pathProps}
                fill="none"
                stroke={tintTowardWhite(c, 0.35)}
                strokeWidth={sw * 0.55}
                opacity={0.7}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** 1xN studded plastic bar emphasis strip snapping studs in sequence. */
export function BrickEmphasis({ width, height, color, progress, palette }: EmphasisSlotProps) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const barH = Math.max(7, Math.min(13, height * 0.18));
  const y = height - barH - 2;
  const pitch = Math.max(18, barH * 1.9);
  const totalStuds = Math.max(2, Math.floor(width / pitch));
  const activeW = width * snapCurve(p);
  const edge = mixHex(color, palette.ink, 0.48);
  const side = mixHex(color, palette.ink, 0.25);

  return (
    <svg
      width={width}
      height={height + 6}
      style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <rect x={0} y={y + 3} width={activeW} height={barH} rx={2} fill={side} stroke={edge} strokeWidth={1.1} />
      <rect
        x={0}
        y={y}
        width={activeW}
        height={barH * 0.72}
        rx={1.8}
        fill={tintTowardWhite(color, 0.85)}
        stroke={edge}
        strokeWidth={1}
      />
      <line
        x1={2}
        y1={y + 1.4}
        x2={Math.max(2, activeW - 2)}
        y2={y + 1.4}
        stroke={tintTowardWhite(color, 0.32)}
        strokeWidth={1.3}
      />
      {Array.from({ length: totalStuds }, (_, i) => {
        const sx = (i + 0.5) * (width / totalStuds);
        const studP = clamp01((p * totalStuds - i) * 1.6);
        if (studP <= 0 || sx > activeW + 2) return null;
        const lift = (1 - snapCurve(studP)) * 6;
        const r = Math.min(5.2, barH * 0.42);
        return (
          <g key={i} transform={`translate(0 ${(-lift).toFixed(2)})`} opacity={studP}>
            <rect x={sx - r} y={y - 3.2} width={r * 2} height={3.5} rx={1} fill={side} stroke={edge} strokeWidth={0.9} />
            <ellipse cx={sx} cy={y - 3.2} rx={r} ry={r * 0.46} fill={tintTowardWhite(color, 0.78)} stroke={edge} strokeWidth={0.85} />
            <circle cx={sx - r * 0.32} cy={y - 3.5} r={r * 0.22} fill={palette.bg} opacity={0.75} />
          </g>
        );
      })}
    </svg>
  );
}

function BrickCard({ progress, palette }: CardSlotProps) {
  const p = clamp01(progress);
  const snap = snapCurve(p);
  const edge = mixHex(palette.surface, palette.ink, 0.42);
  const side = mixHex(palette.surface, palette.ink, 0.22);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: clamp01(p * 3),
        transform: `translateY(${((1 - snap) * 14).toFixed(2)}px)`,
        background: `linear-gradient(155deg, ${tintTowardWhite(palette.surface, 0.78)}, ${palette.surface})`,
        border: `2px solid ${edge}`,
        borderRadius: 6,
        boxShadow: `0 6px 0 ${side}, 0 10px 18px ${withAlpha(palette.ink, 0.16)}, inset 0 2px 0 ${tintTowardWhite(palette.bg, 0.3)}`,
      }}
    />
  );
}

function BrickAxis({ x1, y1, x2, y2, ticks, fontSize, color, progress, palette }: AxisSlotProps) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const vertical = Math.abs(y2 - y1) > Math.abs(x2 - x1);
  const edge = mixHex(color, palette.ink, 0.45);
  const ex = x1 + (x2 - x1) * p;
  const ey = y1 + (y2 - y1) * p;
  return (
    <g opacity={p}>
      <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={edge} strokeWidth={4.5} strokeLinecap="round" />
      <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={color} strokeWidth={2.4} strokeLinecap="round" />
      {ticks
        .filter((k) => k.at <= p)
        .map((k, i) => {
          const kx = x1 + (x2 - x1) * k.at;
          const ky = y1 + (y2 - y1) * k.at;
          return (
            <g key={i}>
              <circle cx={kx} cy={ky} r={4.2} fill={palette.surface} stroke={edge} strokeWidth={1.6} />
              <circle cx={kx - 1} cy={ky - 1} r={1.2} fill={palette.bg} />
              {k.label && (
                <text
                  x={vertical ? kx - 12 : kx}
                  y={vertical ? ky + fontSize * 0.35 : ky + fontSize + 12}
                  fill={palette.ink}
                  fontFamily={FONT_STACKS[palette.font]}
                  fontWeight={700}
                  fontSize={fontSize}
                  textAnchor={vertical ? "end" : "middle"}
                >
                  {k.label}
                </text>
              )}
            </g>
          );
        })}
    </g>
  );
}

function BrickPoint({ x, y, r, color, active, progress, palette }: PointSlotProps) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const rr = r * snapCurve(p);
  const fill = active ? color : palette.surface;
  const edge = mixHex(fill, palette.ink, 0.48);
  return (
    <g>
      <circle cx={x + rr * 0.14} cy={y + rr * 0.24} r={rr * 1.05} fill={withAlpha(palette.ink, 0.22)} />
      <circle cx={x} cy={y} r={rr} fill={fill} stroke={edge} strokeWidth={Math.max(1.2, rr * 0.2)} />
      <circle cx={x - rr * 0.28} cy={y - rr * 0.28} r={rr * 0.26} fill={palette.bg} opacity={0.78} />
    </g>
  );
}

function BrickCaption(p: CaptionSlotProps) {
  return (
    <span
      style={{
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        fontWeight: 600,
        color: p.color,
        opacity: clamp01(p.progress),
        display: "inline-block",
        transform: `translateY(${((1 - clamp01(p.progress)) * 8).toFixed(1)}px)`,
        lineHeight: 1.35,
      }}
    >
      {p.text}
    </span>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <BrickBackdrop {...p} />,
  headline: (p) => <BrickHeadline {...p} />,
  caption: (p) => <BrickCaption {...p} />,
  emphasis: (p) => <BrickEmphasis {...p} />,
  card: (p) => <BrickCard {...p} />,
  axis: (p) => <BrickAxis {...p} />,
  point: (p) => <BrickPoint {...p} />,
  graphic: (p) => <BrickGraphic {...p} />,
};
