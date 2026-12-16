// Adapted from Lemo-Opuscar whiteboard/demo/engine/wb.js (MIT).
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { random } from "remotion";
import {
  FONT_STACKS,
  mixHex,
  withAlpha,
  type BackdropSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type RoleColors,
  type StageProps,
  type StyleDrawSlots,
  type StyleStage,
} from "@vimo-kit/runtime/public";
import { paintBoardStrokes, type MarkerStroke } from "./ink.js";

export { paintBoardStrokes, type MarkerStroke };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

const ERASER_STREAKS = Array.from({ length: 55 }, (_, i) => {
  const x = random(i + 5) * 640;
  const y = random(i + 163) * 640;
  return `M${x} ${y}q${14 + random(i + 19) * 42} 4 ${48 + random(i + 37) * 82} ${random(i + 101) * 18 - 9}`;
}).join(" ");

const SPECKLES = Array.from(
  { length: 620 },
  (_, i) => `M${random(i + 73) * 640} ${random(i + 845) * 640}h.5`,
).join(" ");

export function WhiteboardSurface({ width, height, palette }: BackdropSlotProps) {
  const id = useId();
  const isPortrait = height > width;
  const frameWidth = isPortrait ? 18 : 14;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        background: `linear-gradient(116deg,${palette.surface},${palette.bg} 70%,${mixHex(palette.bg, palette.muted, 0.1)})`,
      }}
    >
      <svg width={width} height={height} aria-hidden>
        <defs>
          <pattern id={id} width="640" height="640" patternUnits="userSpaceOnUse">
            <path
              d={ERASER_STREAKS}
              fill="none"
              stroke={palette.muted}
              strokeOpacity=".046"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path
              d={SPECKLES}
              fill="none"
              stroke={palette.ink}
              strokeOpacity=".054"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </pattern>
        </defs>
        <rect x="0" y="0" width={width} height={height} fill={`url(#${id})`} />
        <g
          fill="none"
          stroke={palette.accent2}
          strokeWidth="5"
          opacity=".042"
          transform={
            isPortrait
              ? "translate(620 350) rotate(-8)"
              : "translate(1190 165) rotate(-8)"
          }
        >
          <path d="M0 115Q150 20 319 77M18 122l93 46 119-67M74 32l75 5M51 21l114 9" />
          <ellipse cx="156" cy="120" rx="56" ry="37" />
        </g>
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          border: `${frameWidth}px solid ${mixHex(palette.muted, palette.surface, 0.7)}`,
          boxShadow: `inset 0 0 0 2px ${withAlpha(palette.ink, 0.19)},inset 0 5px 11px ${withAlpha(palette.ink, 0.09)}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: isPortrait ? "13%" : "56%",
          bottom: frameWidth * 0.65,
          width: isPortrait ? "56%" : "30%",
          height: frameWidth * 0.8,
          borderRadius: frameWidth,
          background: `linear-gradient(${palette.surface},${palette.muted})`,
          boxShadow: `0 2px 4px ${withAlpha(palette.ink, 0.17)}`,
        }}
      />
    </div>
  );
}

function WhiteboardStage({ width, height, palette, children, coverage }: StageProps) {
  return (
    <>
      {coverage === "subject" && <WhiteboardSurface width={width} height={height} palette={palette} />}
      {children}
    </>
  );
}

export const stage: StyleStage = {
  wrap: WhiteboardStage,
  portrait: WhiteboardStage,
};

export interface BoardStrokesProps {
  width: number;
  height: number;
  strokes: readonly MarkerStroke[];
  progress: number;
  palette: Palette;
}

export function BoardStrokes({ width, height, strokes, progress, palette }: BoardStrokesProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Extra canvas gutter so the tilted marker body and its cast shadow can extend past the frame edge.
  const gutterX = Math.ceil(width * 0.11);
  const gutterY = Math.ceil(height * 0.22);

  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width + 2 * gutterX, height + 2 * gutterY);
    ctx.save();
    ctx.translate(gutterX, gutterY);
    paintBoardStrokes(ctx, width, height, strokes, clamp01(progress), palette);
    ctx.restore();
  }, [width, height, gutterX, gutterY, strokes, progress, palette]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <canvas
        ref={ref}
        width={width + 2 * gutterX}
        height={height + 2 * gutterY}
        style={{
          position: "absolute",
          display: "block",
          left: `${(-100 * gutterX) / width}%`,
          top: `${(-100 * gutterY) / height}%`,
          width: `${100 + (200 * gutterX) / width}%`,
          height: `${100 + (200 * gutterY) / height}%`,
        }}
      />
    </div>
  );
}

export interface MagnetPinProps {
  palette: Palette;
  color?: string;
  size?: number;
  lift?: number;
  children?: ReactNode;
}

export function MagnetPin({ palette, color, size = 38, lift = 0, children }: MagnetPinProps) {
  const id = useId();
  const c = color ?? palette.accent;
  const up = clamp01(lift);
  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        gap: size * 0.2,
      }}
    >
      <svg
        width={size}
        height={size * 1.4}
        viewBox="-72 -184 156 208"
        style={{ overflow: "visible", flexShrink: 0 }}
      >
        <defs>
          <radialGradient id={id} cx=".32" cy=".24" r=".9">
            <stop stopColor={mixHex(c, palette.surface, 0.6)} />
            <stop offset=".45" stopColor={c} />
            <stop offset="1" stopColor={mixHex(c, palette.ink, 0.57)} />
          </radialGradient>
        </defs>
        <g transform={`translate(0 ${-up * 20}) rotate(-7)`}>
          <path
            d="M0 0C-18-40-58-70-58-112a58 58 0 1 1 116 0C58-70 18-40 0 0Z"
            fill={palette.ink}
            opacity=".19"
            transform={`translate(${8 + up * 14} ${9 + up * 24})`}
          />
          <path
            d="M0 0C-18-40-58-70-58-112a58 58 0 1 1 116 0C58-70 18-40 0 0Z"
            fill={`url(#${id})`}
          />
          <circle cy="-112" r="21" fill={palette.surface} />
          <ellipse
            cx="-23"
            cy="-141"
            rx="15"
            ry="6"
            transform="rotate(-28 -23 -141)"
            fill={palette.surface}
            opacity=".66"
          />
        </g>
      </svg>
      <div style={{ mixBlendMode: "multiply" }}>{children}</div>
    </div>
  );
}

export function MarkerHeadline({
  text,
  fontSize,
  color,
  progress,
  palette,
}: Omit<HeadlineSlotProps, "fallback">) {
  return (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontSize,
        fontWeight: 750,
        display: "inline-block",
        letterSpacing: "-0.035em",
        color,
        lineHeight: 1.11,
        opacity: clamp01(progress * 2),
        transform: "rotate(-0.7deg)",
      }}
    >
      {text}
    </span>
  );
}

export function MarkerUnderline({
  width,
  height,
  color,
  progress,
}: Omit<EmphasisSlotProps, "fallback" | "palette">) {
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <path
        d={`M1 ${height * 0.94}Q${width * 0.48} ${height * 0.86} ${width} ${height * 0.96}`}
        fill="none"
        stroke={color}
        strokeWidth={Math.max(2, height * 0.055)}
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={`${clamp01(progress)} 1`}
      />
    </svg>
  );
}

export function MarkerGraphic({
  shape,
  width,
  height,
  palette,
  progress,
}: Omit<GraphicSlotProps, "fallback">) {
  const colors: RoleColors = {
    ink: palette.ink,
    stroke: palette.ink,
    fill: mixHex(palette.surface, palette.accent2, 0.12),
    light: palette.bg,
    accent: palette.accent,
  };
  const strokeW = (shape.strokeWidth ?? 2) * 1.16;
  const fillOpacity = clamp01((progress - 0.35) / 0.5);
  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
    >
      <g>
        {shape.layers.map((layer, i) => {
          const c = colors[layer.role];
          if (!c || c === "none") return null;
          const common = {
            d: layer.d,
            transform: layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined,
            fillRule: layer.evenOdd ? ("evenodd" as const) : undefined,
          };
          if (layer.role === "stroke") {
            return (
              <path
                key={i}
                {...common}
                fill="none"
                stroke={c}
                strokeWidth={strokeW}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - Math.min(1, progress * 1.3)}
              />
            );
          }
          return <path key={i} {...common} fill={c} opacity={fillOpacity} />;
        })}
      </g>
    </svg>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: WhiteboardSurface,
  headline: MarkerHeadline,
  graphic: MarkerGraphic,
  emphasis: MarkerUnderline,
  caption: ({ text, fontSize, color, progress, palette }) => (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontSize,
        fontWeight: 550,
        color,
        lineHeight: 1.2,
        opacity: clamp01(progress),
      }}
    >
      {text}
    </span>
  ),
  card: ({ palette, progress }) => (
    <div
      style={{
        position: "absolute",
        inset: 0,
        border: `2px solid ${withAlpha(palette.muted, 0.65)}`,
        background: withAlpha(palette.surface, 0.64),
        borderRadius: "8px 13px 9px 12px",
        opacity: clamp01(progress),
      }}
    />
  ),
  point: ({ x, y, color, r, active, progress, palette }) => (
    <g opacity={clamp01(progress)}>
      <circle cx={x + 1} cy={y + 2} r={r} fill={palette.muted} opacity=".3" />
      <circle cx={x} cy={y} r={r} fill={color} />
      <circle cx={x - r * 0.28} cy={y - r * 0.33} r={r * (active ? 0.32 : 0.18)} fill={palette.surface} />
    </g>
  ),
  axis: ({ x1, y1, x2, y2, ticks, color, fontSize, progress }) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    return (
      <g>
        <path
          d={`M${x1} ${y1}Q${(x1 + x2) / 2 + nx * 1.8} ${(y1 + y2) / 2 + ny * 1.8} ${x2} ${y2}`}
          pathLength={1}
          strokeDasharray={`${clamp01(progress)} 1`}
          stroke={color}
          strokeWidth={2.5}
          fill="none"
        />
        {ticks
          .filter((v) => v.at <= progress)
          .map((v, i) => {
            const tx = x1 + dx * v.at;
            const ty = y1 + dy * v.at;
            return (
              <g key={i}>
                <path d={`M${tx - nx * 4} ${ty - ny * 4}l${nx * 9} ${ny * 9}`} stroke={color} strokeWidth={2} />
                {v.label ? (
                  <text x={tx + nx * 18} y={ty + ny * 18} fontSize={fontSize} fill={color} textAnchor="middle">
                    {v.label}
                  </text>
                ) : null}
              </g>
            );
          })}
      </g>
    );
  },
};
