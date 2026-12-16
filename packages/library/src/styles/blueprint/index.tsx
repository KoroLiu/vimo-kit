import React, { useId, type CSSProperties, type ReactNode } from "react";
import { Easing } from "remotion";
import {
  FONT_STACKS,
  phaseProgress,
  useTimeSeconds,
  withAlpha,
  type AxisSlotProps,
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

// Local vector-shape SVG helpers (self-contained inside the blueprint style)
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

/** Drafting grid with fine minor lines and heavier major lines every `majorStep` cells. */
export function BlueprintGrid({
  width,
  height,
  palette,
  spacing = 40,
  majorStep = 5,
}: {
  width: number;
  height: number;
  palette: Palette;
  spacing?: number;
  majorStep?: number;
}) {
  const lines: ReactNode[] = [];
  for (let i = 0, x = 0; x <= width; i++, x += spacing) {
    lines.push(
      <line
        key={`x${i}`}
        x1={x}
        y1={0}
        x2={x}
        y2={height}
        stroke={withAlpha(palette.ink, i % majorStep === 0 ? 0.16 : 0.07)}
        strokeWidth={i % majorStep === 0 ? 1.5 : 1}
      />,
    );
  }
  for (let i = 0, y = 0; y <= height; i++, y += spacing) {
    lines.push(
      <line
        key={`y${i}`}
        x1={0}
        y1={y}
        x2={width}
        y2={y}
        stroke={withAlpha(palette.ink, i % majorStep === 0 ? 0.16 : 0.07)}
        strokeWidth={i % majorStep === 0 ? 1.5 : 1}
      />,
    );
  }
  return <g>{lines}</g>;
}

/**
 * Constant-speed plotter path trace. Pass `dashArray="12 8"` for hidden lines or centerlines.
 */
export function BlueprintTrace({
  d,
  start = 0,
  duration = 1,
  color,
  strokeWidth = 3,
  dashArray,
  palette,
}: {
  d: string;
  start?: number;
  duration?: number;
  color?: string;
  strokeWidth?: number;
  dashArray?: string;
  palette: Palette;
}) {
  const uid = useId().replace(/:/g, "");
  const t = useTimeSeconds();
  const p = phaseProgress(t, start, duration, Easing.linear);
  if (p <= 0) return null;
  const strokeColor = color ?? palette.ink;
  if (dashArray) {
    const maskId = `bp-trace-${uid}`;
    return (
      <g>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={-10000} y={-10000} width={20000} height={20000}>
          <path
            d={d}
            pathLength={1}
            stroke="#ffffff"
            strokeWidth={strokeWidth + 4}
            fill="none"
            strokeDasharray="1 1"
            strokeDashoffset={1 - p}
          />
        </mask>
        <path
          d={d}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={dashArray}
          mask={`url(#${maskId})`}
        />
      </g>
    );
  }
  return (
    <path
      d={d}
      pathLength={1}
      stroke={strokeColor}
      strokeWidth={strokeWidth}
      fill="none"
      strokeLinecap="round"
      strokeDasharray="1 1"
      strokeDashoffset={1 - p}
    />
  );
}

/** Engineering dimension line: extension lines + center-out shaft + arrowheads + measurement label. */
export function DimensionLine({
  x1,
  y1,
  x2,
  y2,
  label,
  start = 0,
  duration = 0.6,
  offset = 40,
  palette,
  fontSize = 30,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
  start?: number;
  duration?: number;
  offset?: number;
  palette: Palette;
  fontSize?: number;
}) {
  const t = useTimeSeconds();
  const p = phaseProgress(t, start, duration, Easing.inOut(Easing.cubic));
  if (p <= 0) return null;
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [nx, ny] = [-(y2 - y1) / len, (x2 - x1) / len];
  const [ax, ay] = [x1 + nx * offset, y1 + ny * offset];
  const [bx, by] = [x2 + nx * offset, y2 + ny * offset];
  const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
  const [hx, hy] = [((bx - ax) / 2) * p, ((by - ay) / 2) * p];
  const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  const arrow = (x: number, y: number, dir: number) => (
    <path d="M0,0 L18,-6 L18,6 Z" fill={palette.accent} transform={`translate(${x},${y}) rotate(${angle + dir})`} />
  );
  return (
    <g opacity={Math.min(1, p * 2)}>
      <line x1={x1 + nx * 8} y1={y1 + ny * 8} x2={ax + nx * 12} y2={ay + ny * 12} stroke={palette.accent} strokeWidth={1.5} />
      <line x1={x2 + nx * 8} y1={y2 + ny * 8} x2={bx + nx * 12} y2={by + ny * 12} stroke={palette.accent} strokeWidth={1.5} />
      <line x1={mx - hx} y1={my - hy} x2={mx + hx} y2={my + hy} stroke={palette.accent} strokeWidth={2} />
      {p >= 1 ? (
        <>
          {arrow(ax, ay, 0)}
          {arrow(bx, by, 180)}
        </>
      ) : null}
      <text
        x={mx + nx * (fontSize * 0.6)}
        y={my + ny * (fontSize * 0.6)}
        fill={palette.accent}
        fontFamily={FONT_STACKS.mono}
        fontSize={fontSize}
        textAnchor="middle"
        dominantBaseline="middle"
        opacity={phaseProgress(t, start + duration * 0.6, 0.3)}
        transform={`rotate(${Math.abs(angle) > 90 ? angle + 180 : angle}, ${mx + nx * (fontSize * 0.6)}, ${my + ny * (fontSize * 0.6)})`}
      >
        {label}
      </text>
    </g>
  );
}

/** Leader callout: anchor ring + bent leader trace + horizontal landing shelf and label. */
export function BlueprintCallout({
  x,
  y,
  targetX,
  targetY,
  label,
  start = 0,
  palette,
  fontSize = 32,
}: {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  label: string;
  start?: number;
  palette: Palette;
  fontSize?: number;
}) {
  const t = useTimeSeconds();
  const p = phaseProgress(t, start, 0.5, Easing.linear);
  if (p <= 0) return null;
  const shelf = targetX > x ? 60 : -60;
  const d = `M${x},${y} L${targetX},${targetY} L${targetX + shelf},${targetY}`;
  return (
    <g>
      <circle cx={x} cy={y} r={7} fill="none" stroke={palette.ink} strokeWidth={2} />
      <path
        d={d}
        pathLength={1}
        stroke={palette.ink}
        strokeWidth={1.5}
        fill="none"
        strokeDasharray="1 1"
        strokeDashoffset={1 - p}
      />
      <text
        x={targetX + shelf + (shelf > 0 ? 12 : -12)}
        y={targetY}
        fill={palette.ink}
        fontFamily={FONT_STACKS.sans}
        fontSize={fontSize}
        textAnchor={shelf > 0 ? "start" : "end"}
        dominantBaseline="middle"
        opacity={phaseProgress(t, start + 0.4, 0.25)}
      >
        {label}
      </text>
    </g>
  );
}

/** Engineering drawing title block anchored at bottom-right (x, y). */
export function TitleBlock({
  x,
  y,
  title,
  code,
  palette,
  fontSize = 26,
}: {
  x: number;
  y: number;
  title: string;
  code: string;
  palette: Palette;
  fontSize?: number;
}) {
  const w = fontSize * 14;
  const h = fontSize * 3.2;
  return (
    <g fontFamily={FONT_STACKS.mono} fontSize={fontSize} fill={palette.ink}>
      <rect x={x - w} y={y - h} width={w} height={h} fill="none" stroke={palette.ink} strokeWidth={2} />
      <line x1={x - w} y1={y - h / 2} x2={x} y2={y - h / 2} stroke={palette.ink} strokeWidth={1} />
      <text x={x - w + fontSize * 0.6} y={y - h * 0.75} dominantBaseline="middle">
        {title}
      </text>
      <text x={x - w + fontSize * 0.6} y={y - h * 0.25} dominantBaseline="middle" fill={palette.muted}>
        {code}
      </text>
    </g>
  );
}

// ── DrawSlots implementation ──

const linearClip = (p: number): CSSProperties => ({
  clipPath: `inset(-20% ${((1 - Math.max(0, Math.min(1, p))) * 100).toFixed(2)}% -20% 0)`,
});

function OutlinedHeadline({ text, fontSize, color, progress }: HeadlineSlotProps) {
  return (
    <span
      style={{
        display: "inline-block",
        whiteSpace: "nowrap",
        font: `500 ${fontSize}px ${FONT_STACKS.mono}`,
        lineHeight: 1,
        color: "transparent",
        WebkitTextStroke: `${Math.max(1.5, fontSize * 0.022)}px ${color}`,
        ...linearClip(progress),
      }}
    >
      {text}
    </span>
  );
}

function MonoCaption({ text, fontSize, color, progress }: CaptionSlotProps) {
  return (
    <span
      style={{
        display: "inline-block",
        whiteSpace: "normal",
        font: `400 ${fontSize * 0.9}px ${FONT_STACKS.mono}`,
        color,
        letterSpacing: "0.04em",
        ...linearClip(progress),
      }}
    >
      {text}
    </span>
  );
}

function DimensionEmphasis({ width, height, progress, color }: EmphasisSlotProps) {
  if (progress <= 0) return null;
  const k = Math.min(1, progress);
  const y = height + Math.max(12, height * 0.12);
  const half = (width / 2) * k;
  const a = Math.max(8, Math.min(16, height * 0.08));
  return (
    <svg
      width={width}
      height={y + a * 2}
      style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <line x1={0} y1={height * 0.6} x2={0} y2={y + a} stroke={color} strokeWidth={1.5} opacity={k} />
      <line x1={width} y1={height * 0.6} x2={width} y2={y + a} stroke={color} strokeWidth={1.5} opacity={k} />
      <line x1={width / 2 - half} y1={y} x2={width / 2 + half} y2={y} stroke={color} strokeWidth={2.5} />
      {k >= 1 ? (
        <>
          <path d={`M0,${y} l${a},${-a / 2.5} v${(a * 2) / 2.5} Z`} fill={color} />
          <path d={`M${width},${y} l${-a},${-a / 2.5} v${(a * 2) / 2.5} Z`} fill={color} />
        </>
      ) : null}
    </svg>
  );
}

function WireframeCard({ width, height, progress, palette }: CardSlotProps) {
  if (progress <= 0) return null;
  const k = Math.min(1, progress);
  const arm = 18;
  return (
    <svg width={width} height={height} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        fill={withAlpha(palette.surface, 0.35 * k)}
        stroke={palette.ink}
        strokeWidth={2}
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset={1 - k}
      />
      {k >= 1
        ? [
            [0, 0],
            [width, 0],
            [width, height],
            [0, height],
          ].map(([x, y], i) => (
            <g key={i} stroke={palette.muted} strokeWidth={1.2}>
              <line x1={x - arm} y1={y} x2={x + arm} y2={y} />
              <line x1={x} y1={y - arm} x2={x} y2={y + arm} />
            </g>
          ))
        : null}
    </svg>
  );
}

function DimensionAxis({ x1, y1, x2, y2, ticks, fontSize, color, progress }: AxisSlotProps) {
  if (progress <= 0) return null;
  const k = Math.min(1, progress);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
  const [nx, ny] = [-uy, ux];
  const a = 12;
  return (
    <g>
      <line x1={x1} y1={y1} x2={x1 + (x2 - x1) * k} y2={y1 + (y2 - y1) * k} stroke={color} strokeWidth={2} />
      {k >= 1 ? (
        <path
          d={`M${x2},${y2} L${x2 - ux * a + nx * a * 0.4},${y2 - uy * a + ny * a * 0.4} L${x2 - ux * a - nx * a * 0.4},${y2 - uy * a - ny * a * 0.4} Z`}
          fill={color}
        />
      ) : null}
      {ticks.map((t, i) => {
        if (t.at > k) return null;
        const x = x1 + (x2 - x1) * t.at;
        const y = y1 + (y2 - y1) * t.at;
        return (
          <g key={i}>
            <line x1={x - nx * 8} y1={y - ny * 8} x2={x + nx * 8} y2={y + ny * 8} stroke={color} strokeWidth={1.5} />
            {t.label ? (
              <text
                x={x - nx * fontSize * 1.1}
                y={y - ny * fontSize * 1.1}
                fill={color}
                fontFamily={FONT_STACKS.mono}
                fontSize={fontSize * 0.8}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {t.label}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

function HollowPoint({ x, y, r, color, progress, active, palette }: PointSlotProps) {
  if (progress <= 0) return null;
  const k = Math.min(1, progress);
  if (!active) {
    return (
      <circle
        cx={x}
        cy={y}
        r={r * 0.9}
        fill="none"
        stroke={color}
        strokeWidth={Math.max(1, r * 0.3)}
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset={1 - k}
      />
    );
  }
  const arm = r * 3.2;
  return (
    <g stroke={palette.accent} strokeWidth={2}>
      <circle cx={x} cy={y} r={r * 1.4} fill="none" />
      <line x1={x - arm} y1={y} x2={x + arm} y2={y} />
      <line x1={x} y1={y - arm} x2={x} y2={y + arm} />
    </g>
  );
}

function BlueprintGraphic({ shape, width, height, progress, palette }: GraphicSlotProps) {
  if (progress <= 0) return null;
  const corner = Math.min(width, height) * 0.08;
  const brackets = [
    [0, 0, 1, 1],
    [width, 0, -1, 1],
    [0, height, 1, -1],
    [width, height, -1, -1],
  ] as const;
  return (
    <>
      <ShapeSvg shape={shape} width={width} height={height}>
        {renderShapeLayers({
          shape,
          colors: {
            ink: palette.ink,
            stroke: palette.ink,
            fill: withAlpha(palette.accent2, 0.9),
            light: "none",
            accent: palette.accent,
          },
          progress,
          strokeScale: 0.6,
          fillStrokeWidth: (shape.strokeWidth ?? 2) * 0.35,
        })}
      </ShapeSvg>
      <svg
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0, overflow: "visible", opacity: Math.min(1, progress * 2) }}
      >
        {brackets.map(([x, y, sx, sy], i) => (
          <path
            key={i}
            d={`M${x} ${y + sy * corner}V${y}H${x + sx * corner}`}
            fill="none"
            stroke={withAlpha(palette.ink, 0.5)}
            strokeWidth={1.5}
          />
        ))}
      </svg>
    </>
  );
}

export const drawSlots: StyleDrawSlots = {
  headline: (p) => <OutlinedHeadline {...p} />,
  caption: (p) => <MonoCaption {...p} />,
  emphasis: (p) => <DimensionEmphasis {...p} />,
  card: (p) => <WireframeCard {...p} />,
  backdrop: ({ width, height, palette }) => (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      <BlueprintGrid width={width} height={height} palette={palette} />
    </svg>
  ),
  axis: (p) => <DimensionAxis {...p} />,
  point: (p) => <HollowPoint {...p} />,
  graphic: (p) => <BlueprintGraphic {...p} />,
};
