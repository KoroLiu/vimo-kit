import React, { type CSSProperties, type ReactNode } from "react";
import { Easing } from "remotion";
import {
  FONT_STACKS,
  phaseProgress,
  useTimeSeconds,
  type BackdropSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type RoleColors,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const SNAP_STOP = Easing.bezier(0.7, 0, 0.1, 1);

const snapProgress = (p: number) => SNAP_STOP(Math.max(0, Math.min(1, p)));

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

/** Compute a Swiss multi-column grid across horizontal bounds `[x0, x1]`. */
export function createGrid(bounds: { x0: number; x1: number }, columns = 12, gutter = 24) {
  const colWidth = (bounds.x1 - bounds.x0 - gutter * (columns - 1)) / columns;
  return {
    columns,
    colWidth,
    gutter,
    left: (col: number) => bounds.x0 + col * (colWidth + gutter),
    span: (fromCol: number, toCol: number) =>
      (toCol - fromCol + 1) * colWidth + (toCol - fromCol) * gutter,
  };
}

/** Masked grid cell that slides its children into place with a crisp snap-stop ease. */
export function GridReveal({
  x,
  y,
  width,
  height,
  start = 0,
  duration = 0.45,
  direction = "up",
  children,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  start?: number;
  duration?: number;
  direction?: "up" | "down" | "left" | "right";
  children?: ReactNode;
}) {
  const t = useTimeSeconds();
  const p = phaseProgress(t, start, duration, SNAP_STOP);
  const dist = (1 - p) * (direction === "left" || direction === "right" ? width : height);
  const dx = direction === "left" ? dist : direction === "right" ? -dist : 0;
  const dy = direction === "up" ? dist : direction === "down" ? -dist : 0;
  return (
    <div style={{ position: "absolute", left: x, top: y, width, height, overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, transform: `translate(${dx}px, ${dy}px)` }}>
        {children}
      </div>
    </div>
  );
}

/** Tightly leaded grotesque headline lines revealed sequentially from behind baseline masks. */
export function BoldHeading({
  lines,
  x,
  y,
  fontSize,
  palette,
  start = 0,
  color,
  lineHeight = 0.98,
}: {
  lines: string[];
  x: number;
  y: number;
  fontSize: number;
  palette: Palette;
  start?: number;
  color?: string;
  lineHeight?: number;
}) {
  const t = useTimeSeconds();
  return (
    <div style={{ position: "absolute", left: x, top: y }}>
      {lines.map((line, i) => {
        const p = phaseProgress(t, start + i * 0.08, 0.5, SNAP_STOP);
        return (
          <div key={i} style={{ height: fontSize * lineHeight, overflow: "hidden" }}>
            <div
              style={{
                transform: `translateY(${(1 - p) * fontSize}px)`,
                font: `800 ${fontSize}px ${FONT_STACKS.sans}`,
                letterSpacing: -fontSize * 0.04,
                lineHeight,
                color: color ?? palette.ink,
                whiteSpace: "nowrap",
              }}
            >
              {line}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Solid signal-accent color block wiped cleanly along the horizontal or vertical axis. */
export function SignalBlock({
  x,
  y,
  width,
  height,
  palette,
  start = 0,
  duration = 0.4,
  direction = "right",
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  palette: Palette;
  start?: number;
  duration?: number;
  direction?: "right" | "down";
}) {
  const t = useTimeSeconds();
  const p = phaseProgress(t, start, duration, SNAP_STOP);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: direction === "right" ? width * p : width,
        height: direction === "down" ? height * p : height,
        background: palette.accent,
      }}
    />
  );
}

/** Crisp 1-3px horizontal divider rule drawn left to right. */
export function HairlineRule({
  x,
  y,
  width,
  palette,
  start = 0,
  thickness = 3,
  color,
}: {
  x: number;
  y: number;
  width: number;
  palette: Palette;
  start?: number;
  thickness?: number;
  color?: string;
}) {
  const t = useTimeSeconds();
  const p = phaseProgress(t, start, 0.5, SNAP_STOP);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: width * p,
        height: thickness,
        background: color ?? palette.ink,
      }}
    />
  );
}

/** Two-digit tabular index numeral paired with a concise label. */
export function IndexNumber({
  index,
  label,
  x,
  y,
  fontSize,
  palette,
  start = 0,
}: {
  index: number;
  label: string;
  x: number;
  y: number;
  fontSize: number;
  palette: Palette;
  start?: number;
}) {
  const t = useTimeSeconds();
  const p = phaseProgress(t, start, 0.4, SNAP_STOP);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: p > 0 ? 1 : 0 }}>
      <div
        style={{
          font: `800 ${fontSize}px ${FONT_STACKS.sans}`,
          fontVariantNumeric: "tabular-nums",
          color: palette.accent,
          lineHeight: 1,
          transform: `translateY(${(1 - p) * fontSize * 0.3}px)`,
        }}
      >
        {String(index).padStart(2, "0")}
      </div>
      <div
        style={{
          marginTop: fontSize * 0.15,
          font: `500 ${fontSize * 0.32}px ${FONT_STACKS.sans}`,
          color: palette.ink,
          opacity: p,
        }}
      >
        {label}
      </div>
    </div>
  );
}

function SlideText({
  text,
  fontSize,
  color,
  progress,
  weight,
  wrap = false,
}: HeadlineSlotProps & { weight: number; wrap?: boolean }) {
  const k = snapProgress(progress);
  return (
    <span
      style={{
        display: "inline-block",
        overflow: "hidden",
        verticalAlign: "bottom",
        lineHeight: 1.08,
        paddingBottom: fontSize * 0.04,
      }}
    >
      <span
        style={{
          display: "inline-block",
          whiteSpace: wrap ? "normal" : "nowrap",
          font: `${weight} ${fontSize}px ${FONT_STACKS.sans}`,
          letterSpacing: "-0.02em",
          color,
          transform: `translateY(${((1 - k) * 105).toFixed(2)}%)`,
        }}
      >
        {text}
      </span>
    </span>
  );
}

function SignalBar({ width, height, progress, palette }: EmphasisSlotProps) {
  const k = snapProgress(progress);
  if (k <= 0) return null;
  const barHeight = Math.max(8, height * 0.14);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: height + barHeight * 0.4,
        width: width * k,
        height: barHeight,
        background: palette.accent,
        pointerEvents: "none",
      }}
    />
  );
}

function FlatCard({ progress, palette }: CardSlotProps) {
  const k = snapProgress(progress);
  if (k <= 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        clipPath: `inset(0 ${((1 - k) * 100).toFixed(2)}% 0 0)`,
      }}
    >
      <div style={{ position: "absolute", inset: 0, background: palette.surface }} />
      <div
        style={{ position: "absolute", left: 0, right: 0, top: 0, height: 4, background: palette.ink }}
      />
    </div>
  );
}

function GridBackdrop({ width, height, palette }: BackdropSlotProps) {
  const grid = createGrid({ x0: 64, x1: width - 64 });
  return (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      {Array.from({ length: grid.columns }, (_, i) => (
        <rect
          key={i}
          x={grid.left(i)}
          y={0}
          width={grid.colWidth}
          height={height}
          fill={palette.ink}
          opacity={0.025}
        />
      ))}
    </svg>
  );
}

function FlatGraphic({ shape, width, height, progress, palette }: GraphicSlotProps) {
  if (progress <= 0) return null;
  const e = Easing.inOut(Easing.cubic)(Math.min(1, progress));
  return (
    <ShapeSvg
      shape={shape}
      width={width}
      height={height}
      style={{ clipPath: `inset(0 ${(1 - e) * 100}% 0 0)` }}
    >
      {renderShapeLayers(shape, {
        ink: palette.ink,
        stroke: palette.ink,
        fill: palette.accent3,
        light: palette.surface,
        accent: palette.accent,
      })}
    </ShapeSvg>
  );
}

export const drawSlots: StyleDrawSlots = {
  headline: (p) => <SlideText {...p} weight={800} />,
  caption: (p) => <SlideText {...p} weight={500} wrap />,
  emphasis: (p) => <SignalBar {...p} />,
  card: (p) => <FlatCard {...p} />,
  backdrop: (p) => <GridBackdrop {...p} />,
  graphic: (p) => <FlatGraphic {...p} />,
};
