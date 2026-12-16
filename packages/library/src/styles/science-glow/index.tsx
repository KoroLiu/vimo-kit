import React, { type CSSProperties, type ReactNode } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  FONT_STACKS,
  withAlpha,
  type AxisSlotProps,
  type BackdropSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type RoleColors,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));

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

/** Deep-navy ambient dark-field backdrop with subtle radial glow and deterministic star dust. */
export function DarkField({ width, height, palette }: BackdropSlotProps) {
  const f = useCurrentFrame();
  return (
    <div style={{ position: "absolute", inset: 0, background: palette.bg, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse at ${48 + Math.sin(f / 240) * 4}% 45%, ${withAlpha(palette.accent2, 0.12)}, transparent 65%), radial-gradient(ellipse at 18% 35%, ${withAlpha(palette.accent, 0.07)}, transparent 45%)`,
        }}
      />
      <svg width={width} height={height} style={{ position: "absolute" }}>
        {Array.from({ length: 48 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 197.39) % width}
            cy={(((i * 97.13 - f * 0.08) % height) + height) % height}
            r={i % 3 ? 0.7 : 1.2}
            fill={palette.muted}
            opacity={0.1 + (i % 4) * 0.025}
          />
        ))}
      </svg>
    </div>
  );
}

/** Serif display title or hero metric with gentle upward settle and controlled luminous halo. */
export function Inscription({ text, fontSize, color, progress }: HeadlineSlotProps) {
  const p = clamp01(progress);
  return (
    <span
      style={{
        fontFamily: FONT_STACKS.serif,
        fontSize,
        fontWeight: 600,
        color,
        opacity: p,
        display: "inline-block",
        transform: `translateY(${(1 - p) * 8}px)`,
        lineHeight: 1.2,
        fontVariantNumeric: "tabular-nums",
        textShadow: `0 0 ${fontSize * 0.12}px ${withAlpha(color, 0.15)}`,
      }}
    >
      {text}
    </span>
  );
}

/** Multi-layer luminous underline with a glowing leading node. */
export function FocusLine({ width, height, color, progress }: EmphasisSlotProps) {
  const p = clamp01(progress);
  return (
    <svg
      width={width}
      height={height + 12}
      style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
    >
      {[10, 5, 1.5].map((strokeW, i) => (
        <line
          key={strokeW}
          x1={0}
          y1={height + 5}
          x2={width * p}
          y2={height + 5}
          stroke={color}
          strokeWidth={strokeW}
          opacity={[0.05, 0.12, 0.9][i] * p}
        />
      ))}
      <circle cx={width * p} cy={height + 5} r={2.5} fill={color} opacity={p} />
    </svg>
  );
}

/** Crisp glowing vector line rendering for layered shapes. */
export function LineDrawing({ shape, width, height, palette, progress }: GraphicSlotProps) {
  const p = clamp01(progress);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: p, clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}>
      <ShapeSvg shape={shape} width={width} height={height}>
        {renderShapeLayers(
          shape,
          {
            ink: palette.ink,
            stroke: palette.accent,
            fill: palette.surface,
            light: palette.ink,
            accent: palette.accent2,
          },
          1,
          0.8,
        )}
      </ShapeSvg>
    </div>
  );
}

/** Luminous data path rendered inside an SVG container. */
export function LightTrail({
  d,
  color,
  progress = 1,
}: {
  d: string;
  color: string;
  progress?: number;
}) {
  return (
    <g fill="none">
      {[10, 5, 1.7].map((w, i) => (
        <path
          key={w}
          d={d}
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={1 - clamp01(progress)}
          stroke={color}
          strokeWidth={w}
          opacity={[0.05, 0.13, 1][i]}
          strokeLinecap="round"
        />
      ))}
    </g>
  );
}

function GlowAxis(p: AxisSlotProps) {
  const vertical = Math.abs(p.y2 - p.y1) > Math.abs(p.x2 - p.x1);
  const gap = Math.max(8, p.fontSize * 0.45);
  return (
    <g opacity={clamp01(p.progress)} stroke={p.color} strokeWidth={1}>
      <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} opacity={0.5} />
      {p.ticks.map((tick, i) => {
        const x = p.x1 + (p.x2 - p.x1) * tick.at;
        const y = p.y1 + (p.y2 - p.y1) * tick.at;
        return (
          <g key={i}>
            <line
              x1={vertical ? x - 3 : x}
              y1={vertical ? y : y - 3}
              x2={vertical ? x + 3 : x}
              y2={vertical ? y : y + 3}
            />
            <text
              x={vertical ? x - gap : x}
              y={vertical ? y : y + p.fontSize * 1.6}
              dominantBaseline={vertical ? "central" : "auto"}
              textAnchor={vertical ? "end" : "middle"}
              fill={p.color}
              stroke="none"
              fontFamily={FONT_STACKS.serif}
              fontSize={p.fontSize}
            >
              {tick.label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <DarkField {...p} />,
  headline: (p) => <Inscription {...p} />,
  caption: (p) => (
    <span
      style={{
        fontFamily: FONT_STACKS.sans,
        fontSize: p.fontSize,
        color: p.color,
        opacity: clamp01(p.progress),
        lineHeight: 1.4,
      }}
    >
      {p.text}
    </span>
  ),
  emphasis: (p) => <FocusLine {...p} />,
  card: (p) => (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: clamp01(p.progress),
        transform: `translateY(${(1 - clamp01(p.progress)) * 12}px)`,
        background: `linear-gradient(145deg, ${withAlpha(p.palette.surface, 0.96)}, ${withAlpha(p.palette.bg, 0.96)})`,
        border: `1px solid ${withAlpha(p.palette.muted, 0.32)}`,
        boxShadow: `inset 0 1px ${withAlpha(p.palette.accent, 0.15)}, 0 12px 24px ${withAlpha(p.palette.bg, 0.4)}`,
      }}
    />
  ),
  axis: (p) => <GlowAxis {...p} />,
  point: (p) => (
    <g opacity={clamp01(p.progress)}>
      {p.active ? (
        <>
          <circle cx={p.x} cy={p.y} r={p.r * 4} fill={p.color} opacity={0.06} />
          <circle cx={p.x} cy={p.y} r={p.r * 2.2} fill={p.color} opacity={0.15} />
        </>
      ) : null}
      <circle cx={p.x} cy={p.y} r={p.r} fill={p.color} />
    </g>
  ),
  graphic: (p) => <LineDrawing {...p} />,
};

/** Responsive harmonic wave superposition visualizer demonstrating synchronized luminous nodes. */
export function WaveSuperposition({
  width,
  height,
  palette,
}: {
  width: number;
  height: number;
  palette: Palette;
}) {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const portrait = height > width;
  const w = portrait ? 880 : 1600;
  const h = portrait ? 1450 : 760;
  const left = portrait ? 90 : 570;
  const top = portrait ? 640 : 190;
  const gw = portrait ? 700 : 930;
  const gh = portrait ? 370 : 350;
  const q = (f / fps / 5) % 1;
  const phase = q * Math.PI * 2;
  const val = (x: number, n: number) => Math.sin(n * x) / n;
  const sum = (x: number) => val(x, 1) + val(x, 2) + val(x, 3);
  const path = (x: number, y: number, sw: number, a: number, fn: (v: number) => number) =>
    Array.from(
      { length: 241 },
      (_, i) => `${i ? "L" : "M"}${x + (sw * i) / 240},${y - a * fn((i / 240) * Math.PI * 2)}`,
    ).join(" ");
  return (
    <div
      style={{
        position: "absolute",
        left: width * 0.06,
        top: height * 0.09,
        width: width * 0.88,
        height: height * 0.76,
      }}
    >
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`}>
        <text x={40} y={55} fill={palette.ink} fontFamily={FONT_STACKS.serif} fontSize={portrait ? 45 : 54}>
          Simple Waves Compose Complex Forms
        </text>
        <text x={40} y={105} fill={palette.muted} fontFamily={FONT_STACKS.sans} fontSize={24}>
          Frequency sets pace; amplitude sets height.
        </text>
        {[1, 2, 3].map((n, i) => {
          const x = portrait ? 100 : 55;
          const y = (portrait ? 230 : 250) + i * (portrait ? 110 : 130);
          const sw = portrait ? 680 : 390;
          const color = [palette.accent, palette.accent2, palette.accent3][i];
          return (
            <g key={n}>
              <text x={x} y={y - 42} fill={color} fontFamily={FONT_STACKS.serif} fontSize={25}>
                {["sin(x)", "1/2 sin(2x)", "1/3 sin(3x)"][i]}
              </text>
              <line x1={x} y1={y} x2={x + sw} y2={y} stroke={palette.muted} opacity={0.3} />
              <LightTrail d={path(x, y, sw, 32, (v) => val(v, n))} color={color} />
              {drawSlots.point!({
                x: x + sw * q,
                y: y - 32 * val(phase, n),
                r: 4,
                color,
                active: true,
                palette,
                progress: 1,
                fallback: null,
              })}
            </g>
          );
        })}
        <rect
          x={left - 25}
          y={top - 40}
          width={gw + 50}
          height={gh + 100}
          fill={palette.surface}
          opacity={0.4}
          stroke={palette.muted}
          strokeWidth={1}
        />
        <text x={left} y={top} fill={palette.ink} fontFamily={FONT_STACKS.serif} fontSize={portrait ? 25 : 29}>
          f(x) = sin(x) + 1/2 sin(2x) + 1/3 sin(3x)
        </text>
        <line
          x1={left}
          y1={top + gh / 2}
          x2={left + gw}
          y2={top + gh / 2}
          stroke={palette.muted}
          opacity={0.5}
        />
        <LightTrail d={path(left, top + gh / 2, gw, 75, sum)} color={palette.accent} />
        <line
          x1={left + q * gw}
          y1={top + 30}
          x2={left + q * gw}
          y2={top + gh}
          stroke={palette.muted}
          opacity={0.5}
        />
        {drawSlots.point!({
          x: left + q * gw,
          y: top + gh / 2 - sum(phase) * 75,
          r: 6,
          color: palette.accent,
          active: true,
          palette,
          progress: 1,
          fallback: null,
        })}
        <text x={left} y={top + gh + 35} fill={palette.muted} fontSize={20}>
          0
        </text>
        <text x={left + gw - 25} y={top + gh + 35} fill={palette.muted} fontSize={20}>
          2pi
        </text>
        <text
          x={w / 2}
          y={h - 90}
          textAnchor="middle"
          fill={palette.ink}
          fontFamily={FONT_STACKS.serif}
          fontSize={34}
        >
          Pointwise addition, not visual collage.
        </text>
      </svg>
    </div>
  );
}
