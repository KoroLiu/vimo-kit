import React, { type CSSProperties, type ReactNode } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  FONT_STACKS,
  seededRandom,
  withAlpha,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type RoleColors,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const popScale = (p: number) => interpolate(p, [0, 0.6, 0.8, 1], [0.6, 1.08, 0.97, 1], CLAMP);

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

/** Deep saturated radial backdrop sprinkled with deterministic twinkling starlight. */
export function StarfieldBackdrop({
  width,
  height,
  palette,
  count = 70,
}: {
  width: number;
  height: number;
  palette: Palette;
  count?: number;
}) {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: `radial-gradient(ellipse at 50% 40%, ${palette.surface} 0%, ${palette.bg} 70%)`,
      }}
    >
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: count }, (_, i) => {
          const x = seededRandom(`starX${i}`) * width;
          const y = seededRandom(`starY${i}`) * height;
          const r = 0.8 + seededRandom(`starR${i}`) * 1.8;
          const twinkle = 0.35 + 0.35 * Math.sin(frame / 18 + seededRandom(`starP${i}`) * 6.28);
          return <circle key={i} cx={x} cy={y} r={r} fill={palette.ink} opacity={twinkle} />;
        })}
      </svg>
    </div>
  );
}

/** Bold rounded pill badge centered at (x, y) popping in via spring. */
export function PillBadge({
  text,
  x,
  y,
  fontSize = 34,
  color,
  start = 0,
  palette,
}: {
  text: string;
  x: number;
  y: number;
  fontSize?: number;
  color?: string;
  start?: number;
  palette: Palette;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - start * fps, fps, config: { damping: 12, stiffness: 160 } });
  if (frame < start * fps) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(-50%, -50%) scale(${p})`,
        background: color ?? palette.accent2,
        color: palette.bg,
        font: `800 ${fontSize}px ${FONT_STACKS.sans}`,
        padding: `${fontSize * 0.18}px ${fontSize * 0.6}px`,
        borderRadius: fontSize,
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  );
}

/** Thick-rimmed circular orb with radial inner sheen centering its child element. */
export function OrbBubble({
  x,
  y,
  radius,
  palette,
  start = 0,
  rimColor,
  children,
}: {
  x: number;
  y: number;
  radius: number;
  palette: Palette;
  start?: number;
  rimColor?: string;
  children?: ReactNode;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = Math.min(1, Math.max(0, (frame / fps - start) / 0.5));
  if (p <= 0) return null;
  const rim = rimColor ?? palette.accent2;
  return (
    <div
      style={{
        position: "absolute",
        left: x - radius,
        top: y - radius,
        width: radius * 2,
        height: radius * 2,
        transform: `scale(${popScale(p)})`,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          background: `radial-gradient(circle at 35% 30%, ${withAlpha(palette.ink, 0.95)} 0%, ${withAlpha(palette.ink, 0.82)} 60%, ${withAlpha(rim, 0.4)} 100%)`,
          border: `${radius * 0.09}px solid ${rim}`,
          boxShadow: `0 ${radius * 0.08}px ${radius * 0.25}px ${withAlpha(palette.bg, 0.6)}`,
        }}
      />
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
        {children}
      </div>
    </div>
  );
}

/** Gently breathing neon emphasis ring centered at (x, y). */
export function GlowRing({
  x,
  y,
  radius,
  palette,
  start = 0,
  color,
}: {
  x: number;
  y: number;
  radius: number;
  palette: Palette;
  start?: number;
  color?: string;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps - start;
  if (t < 0) return null;
  const c = color ?? palette.accent;
  const breath = 1 + 0.05 * Math.sin(t * 4);
  const enter = Math.min(1, t / 0.35);
  return (
    <div
      style={{
        position: "absolute",
        left: x - radius,
        top: y - radius,
        width: radius * 2,
        height: radius * 2,
        borderRadius: "50%",
        border: `${radius * 0.06}px solid ${c}`,
        boxShadow: `0 0 ${radius * 0.3}px ${c}, inset 0 0 ${radius * 0.2}px ${withAlpha(c, 0.5)}`,
        transform: `scale(${popScale(enter) * breath})`,
        opacity: enter,
      }}
    />
  );
}

/** High-impact hero numeral backed by a solid yellow accent block. */
export function MetricBlock({
  text,
  x,
  y,
  fontSize = 120,
  palette,
  start = 0,
}: {
  text: string;
  x: number;
  y: number;
  fontSize?: number;
  palette: Palette;
  start?: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = Math.min(1, Math.max(0, (frame / fps - start) / 0.45));
  if (p <= 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(-50%, -50%) scale(${popScale(p)})`,
        background: palette.accent,
        color: palette.bg,
        font: `900 ${fontSize}px ${FONT_STACKS.sans}`,
        padding: `0 ${fontSize * 0.2}px`,
        borderRadius: fontSize * 0.08,
        lineHeight: 1.15,
      }}
    >
      {text}
    </div>
  );
}

function AccentBlockHeadline({ text, fontSize, progress, palette }: HeadlineSlotProps) {
  return (
    <span
      style={{
        display: "inline-block",
        background: palette.accent,
        color: palette.bg,
        font: `900 ${fontSize * 0.82}px ${FONT_STACKS.sans}`,
        padding: `0 ${fontSize * 0.16}px`,
        borderRadius: fontSize * 0.08,
        lineHeight: 1.15,
        transform: `scale(${popScale(progress)})`,
        opacity: progress <= 0 ? 0 : 1,
      }}
    >
      {text}
    </span>
  );
}

function PillCaption({ text, fontSize, color, progress, palette }: CaptionSlotProps) {
  return (
    <span
      style={{
        display: "inline-block",
        background: color === palette.muted ? palette.accent2 : color,
        color: palette.bg,
        font: `800 ${fontSize * 0.9}px ${FONT_STACKS.sans}`,
        padding: `${fontSize * 0.12}px ${fontSize * 0.55}px`,
        borderRadius: fontSize,
        transform: `scale(${popScale(progress)})`,
        opacity: progress <= 0 ? 0 : 1,
      }}
    >
      {text}
    </span>
  );
}

function RingEmphasis({ width, height, color, progress }: EmphasisSlotProps) {
  if (progress <= 0) return null;
  const pad = Math.max(width, height) * 0.18;
  return (
    <div
      style={{
        position: "absolute",
        left: -pad,
        top: -pad,
        width: width + pad * 2,
        height: height + pad * 2,
        borderRadius: Math.min(width, height),
        border: `5px solid ${color}`,
        boxShadow: `0 0 24px ${color}`,
        transform: `scale(${popScale(progress)})`,
        opacity: Math.min(1, progress * 2),
      }}
    />
  );
}

function DeepRoundedCard({ progress, palette }: CardSlotProps) {
  if (progress <= 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: 28,
        background: `linear-gradient(160deg, ${palette.surface}, ${withAlpha(palette.bg, 0.9)})`,
        boxShadow: `inset 0 2px 0 ${withAlpha(palette.ink, 0.12)}, 0 18px 40px ${withAlpha(palette.bg, 0.7)}`,
        transform: `scale(${popScale(progress)})`,
      }}
    />
  );
}

function FlatVectorGraphic({ shape, width, height, progress, palette, seed = 1 }: GraphicSlotProps) {
  if (progress <= 0) return null;
  const gradId = `vivid-flat-grad-${seed}`;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `scale(${popScale(progress)})`,
        filter: `drop-shadow(0 0 ${Math.min(width, height) * 0.05}px ${withAlpha(palette.accent2, 0.45)})`,
      }}
    >
      <ShapeSvg
        shape={shape}
        width={width}
        height={height}
        defs={
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={palette.accent2} />
            <stop offset="1" stopColor={withAlpha(palette.accent2, 0.7)} />
          </linearGradient>
        }
      >
        {renderShapeLayers(
          shape,
          {
            ink: palette.bg,
            stroke: palette.ink,
            fill: `url(#${gradId})`,
            light: palette.ink,
            accent: palette.accent3,
          },
          1,
          1.1,
        )}
      </ShapeSvg>
    </div>
  );
}

export const drawSlots: StyleDrawSlots = {
  headline: (p) => <AccentBlockHeadline {...p} />,
  caption: (p) => <PillCaption {...p} />,
  emphasis: (p) => <RingEmphasis {...p} />,
  card: (p) => <DeepRoundedCard {...p} />,
  backdrop: (p: BackdropSlotProps) => <StarfieldBackdrop {...p} count={50} />,
  graphic: (p) => <FlatVectorGraphic {...p} />,
};
