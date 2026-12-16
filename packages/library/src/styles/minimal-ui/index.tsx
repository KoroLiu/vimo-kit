import React, { type CSSProperties, type ReactNode } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  FONT_STACKS,
  withAlpha,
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

function useSpringPop(start: number, config = { damping: 14, stiffness: 160, mass: 0.7 }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame < start * fps ? 0 : spring({ frame: frame - start * fps, fps, config });
}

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

/** Elevated white UI card with rounded corners and soft drop shadow popping in via spring. */
export function UiCard({
  x,
  y,
  width,
  height,
  palette,
  start = 0,
  borderRadius = 28,
  children,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  palette: Palette;
  start?: number;
  borderRadius?: number;
  children?: ReactNode;
}) {
  const s = useSpringPop(start);
  if (s <= 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        height,
        borderRadius,
        background: palette.surface,
        boxShadow: `0 ${24 * s}px ${60 * s}px ${withAlpha(palette.ink, 0.12)}, 0 2px 6px ${withAlpha(palette.ink, 0.06)}`,
        transform: `translateY(${(1 - s) * 40}px) scale(${0.94 + 0.06 * s})`,
        opacity: Math.min(1, s * 1.4),
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

/** Pill button that depresses briefly at `pressAt` seconds and transitions to filled accent state. */
export function UiButton({
  text,
  x,
  y,
  palette,
  pressAt,
  fontSize = 34,
  start = 0,
}: {
  text: string;
  x: number;
  y: number;
  palette: Palette;
  pressAt?: number;
  fontSize?: number;
  start?: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = useSpringPop(start);
  const t = frame / fps;
  const pressed = pressAt !== undefined && t >= pressAt;
  const squeeze =
    pressAt === undefined
      ? 0
      : interpolate(t, [pressAt, pressAt + 0.08, pressAt + 0.3], [0, 1, 0], CLAMP);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        padding: `${fontSize * 0.5}px ${fontSize * 1.1}px`,
        borderRadius: fontSize * 2,
        font: `600 ${fontSize}px ${FONT_STACKS.sans}`,
        color: pressed ? palette.surface : palette.accent,
        background: pressed ? palette.accent : palette.surface,
        border: `2px solid ${palette.accent}`,
        transform: `scale(${(0.9 + 0.1 * enter) * (1 - 0.06 * squeeze)})`,
        opacity: enter,
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  );
}

/** Animated pointer following waypoints with spring deceleration and click ripples. */
export function UiPointer({
  path,
  clicks = [],
  palette,
}: {
  path: Array<{ x: number; y: number; at: number }>;
  clicks?: number[];
  palette: Palette;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  if (path.length === 0) return null;
  let px = path[0].x;
  let py = path[0].y;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (t <= a.at) break;
    const k = spring({
      frame: frame - a.at * fps,
      fps,
      config: { damping: 20, stiffness: 90 },
      durationInFrames: Math.max(1, Math.round((b.at - a.at) * fps)),
    });
    px = a.x + (b.x - a.x) * k;
    py = a.y + (b.y - a.y) * k;
  }
  const latestClick = clicks.filter((c) => t >= c).pop();
  const ripple = latestClick === undefined ? 1 : Math.min(1, (t - latestClick) / 0.45);
  return (
    <>
      {ripple < 1 ? (
        <div
          style={{
            position: "absolute",
            left: px - 50 * ripple,
            top: py - 50 * ripple,
            width: 100 * ripple,
            height: 100 * ripple,
            borderRadius: "50%",
            border: `3px solid ${withAlpha(palette.accent, 1 - ripple)}`,
          }}
        />
      ) : null}
      <svg
        width={44}
        height={56}
        style={{
          position: "absolute",
          left: px - 4,
          top: py - 2,
          transform: `scale(${ripple < 0.15 ? 0.88 : 1})`,
          transformOrigin: "4px 2px",
          filter: `drop-shadow(0 4px 6px ${withAlpha(palette.ink, 0.25)})`,
        }}
      >
        <path
          d="M4,2 L4,44 L15,33 L23,52 L30,49 L22,30 L38,30 Z"
          fill={palette.ink}
          stroke={palette.surface}
          strokeWidth={3}
          strokeLinejoin="round"
        />
      </svg>
    </>
  );
}

/** Toggle switch sliding to the active accent state at `toggleAt` seconds. */
export function UiToggle({
  x,
  y,
  palette,
  toggleAt,
  size = 60,
}: {
  x: number;
  y: number;
  palette: Palette;
  toggleAt: number;
  size?: number;
}) {
  const s = useSpringPop(toggleAt, { damping: 13, stiffness: 200, mass: 0.6 });
  const width = size * 1.75;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        height: size,
        borderRadius: size,
        background: s > 0.5 ? palette.accent : withAlpha(palette.muted, 0.35),
      }}
    >
      <div
        style={{
          position: "absolute",
          top: size * 0.08,
          left: size * 0.08 + (width - size) * s,
          width: size * 0.84,
          height: size * 0.84,
          borderRadius: "50%",
          background: palette.surface,
          boxShadow: `0 2px 6px ${withAlpha(palette.ink, 0.25)}`,
        }}
      />
    </div>
  );
}

/** Staggered spring-animated bullet list. */
export function UiList({
  items,
  x,
  y,
  rowHeight = 76,
  palette,
  start = 0,
  stagger = 0.12,
  fontSize = 34,
}: {
  items: string[];
  x: number;
  y: number;
  rowHeight?: number;
  palette: Palette;
  start?: number;
  stagger?: number;
  fontSize?: number;
}) {
  return (
    <>
      {items.map((text, i) => (
        <UiListRow
          key={i}
          text={text}
          x={x}
          y={y + i * rowHeight}
          palette={palette}
          start={start + i * stagger}
          fontSize={fontSize}
        />
      ))}
    </>
  );
}

function UiListRow({
  text,
  x,
  y,
  palette,
  start,
  fontSize,
}: {
  text: string;
  x: number;
  y: number;
  palette: Palette;
  start: number;
  fontSize: number;
}) {
  const s = useSpringPop(start);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y + (1 - s) * 30,
        opacity: s,
        display: "flex",
        alignItems: "center",
        gap: fontSize * 0.6,
        font: `500 ${fontSize}px ${FONT_STACKS.sans}`,
        color: palette.ink,
      }}
    >
      <div
        style={{
          width: fontSize * 0.45,
          height: fontSize * 0.45,
          borderRadius: "50%",
          background: palette.accent,
        }}
      />
      {text}
    </div>
  );
}

const overshootBack = (p: number) => {
  const x = Math.max(0, Math.min(1, p));
  const c1 = 1.4;
  return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

function RollInHeadline({ text, fontSize, color, progress }: HeadlineSlotProps) {
  const chars = [...text];
  return (
    <span
      style={{
        display: "inline-flex",
        whiteSpace: "nowrap",
        font: `700 ${fontSize}px ${FONT_STACKS.sans}`,
        fontVariantNumeric: "tabular-nums",
        letterSpacing: "-0.03em",
        color,
        lineHeight: 1.05,
      }}
    >
      {chars.map((ch, i) => {
        const k = overshootBack((progress * (chars.length + 2) - i) / 3);
        return (
          <span
            key={i}
            style={{ display: "inline-block", overflow: "hidden", paddingBottom: fontSize * 0.04 }}
          >
            <span
              style={{
                display: "inline-block",
                transform: `translateY(${((1 - k) * 100).toFixed(2)}%)`,
                opacity: Math.min(1, Math.max(0, k)),
              }}
            >
              {ch === " " ? "\u00A0" : ch}
            </span>
          </span>
        );
      })}
    </span>
  );
}

function FloatCaption({ text, fontSize, color, progress }: CaptionSlotProps) {
  const k = Math.max(0, Math.min(1, progress));
  return (
    <span
      style={{
        display: "inline-block",
        whiteSpace: "normal",
        font: `500 ${fontSize}px ${FONT_STACKS.sans}`,
        color,
        opacity: k,
        transform: `translateY(${((1 - overshootBack(k)) * 14).toFixed(2)}px)`,
      }}
    >
      {text}
    </span>
  );
}

function ClickHighlight({ width, height, progress, palette }: EmphasisSlotProps) {
  if (progress <= 0) return null;
  const bgK = overshootBack(Math.min(1, progress * 1.6));
  const clicked = progress >= 0.7;
  const ripple = clicked ? Math.min(1, (progress - 0.7) / 0.3) : 0;
  const pointerX = width + 12 - (1 - Math.min(1, progress / 0.7)) * -90;
  const pointerY = height * 0.75 + (1 - Math.min(1, progress / 0.7)) * 70;
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: -16,
          top: -8,
          width: width + 32,
          height: height + 16,
          borderRadius: Math.min(24, height * 0.3),
          background: withAlpha(palette.accent, 0.14),
          transform: `scale(${(0.9 + 0.1 * bgK).toFixed(4)})`,
          opacity: Math.min(1, bgK),
          pointerEvents: "none",
        }}
      />
      {clicked && ripple < 1 ? (
        <div
          style={{
            position: "absolute",
            left: pointerX - 40 * ripple,
            top: pointerY - 40 * ripple,
            width: 80 * ripple,
            height: 80 * ripple,
            borderRadius: "50%",
            border: `3px solid ${withAlpha(palette.accent, 1 - ripple)}`,
          }}
        />
      ) : null}
      <svg
        width={44}
        height={56}
        style={{
          position: "absolute",
          left: pointerX - 4,
          top: pointerY - 2,
          transform: `scale(${clicked && ripple < 0.3 ? 0.88 : 1})`,
          transformOrigin: "4px 2px",
          filter: `drop-shadow(0 4px 6px ${withAlpha(palette.ink, 0.25)})`,
          overflow: "visible",
        }}
      >
        <path
          d="M4,2 L4,44 L15,33 L23,52 L30,49 L22,30 L38,30 Z"
          fill={palette.ink}
          stroke={palette.surface}
          strokeWidth={3}
          strokeLinejoin="round"
        />
      </svg>
    </>
  );
}

function PopCard({ progress, palette }: CardSlotProps) {
  if (progress <= 0) return null;
  const s = overshootBack(progress);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: 28,
        background: palette.surface,
        boxShadow: `0 ${24 * Math.min(1, s)}px ${60 * Math.min(1, s)}px ${withAlpha(palette.ink, 0.12)}, 0 2px 6px ${withAlpha(palette.ink, 0.06)}`,
        transform: `translateY(${((1 - s) * 40).toFixed(2)}px) scale(${(0.94 + 0.06 * s).toFixed(4)})`,
        opacity: Math.min(1, progress * 2.5),
      }}
    />
  );
}

function PopGraphic({ shape, width, height, progress, palette }: GraphicSlotProps) {
  if (progress <= 0) return null;
  const s = interpolate(progress, [0, 0.7, 1], [0.82, 1.04, 1], CLAMP);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `scale(${s})`,
        opacity: Math.min(1, progress * 3),
        filter: `drop-shadow(0 ${height * 0.03}px ${height * 0.05}px ${withAlpha(palette.ink, 0.12)})`,
      }}
    >
      <ShapeSvg shape={shape} width={width} height={height}>
        {renderShapeLayers(
          shape,
          {
            ink: palette.ink,
            stroke: palette.ink,
            fill: palette.surface,
            light: palette.bg,
            accent: palette.accent,
          },
          1,
          0.8,
        )}
      </ShapeSvg>
    </div>
  );
}

export const drawSlots: StyleDrawSlots = {
  headline: (p) => <RollInHeadline {...p} />,
  caption: (p) => <FloatCaption {...p} />,
  emphasis: (p) => <ClickHighlight {...p} />,
  card: (p) => <PopCard {...p} />,
  graphic: (p) => <PopGraphic {...p} />,
};
