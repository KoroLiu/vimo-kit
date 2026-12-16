// Adapted from Lemo-Opuscar ukiyoe/demo (MIT).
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
import { carve, waveScene, type CarveOptions } from "./woodblock.js";

export { carve, waveScene, type CarveOptions };

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

const WASHI_FIBERS = Array.from({ length: 920 }, (_, i) => {
  const x = random(i + 71) * 256;
  const y = random(i + 1213) * 256;
  return `M${x.toFixed(1)} ${y.toFixed(1)}l${(0.5 + random(i + 71) * 4).toFixed(1)} -.7`;
}).join(" ");

const WOOD_GRAIN = Array.from({ length: 54 }, (_, i) => {
  const y = random(i + 97) * 256;
  const x = random(i + 725) * 256;
  const len = 32 + random(i + 9) * 105;
  return [x, x - 256].map((start) => `M${start} ${y}q${len * 0.4} -4 ${len} 2`).join(" ");
}).join(" ");

function PaperGrainOverlay({ palette, strength = 1 }: { palette: Palette; strength?: number }) {
  const id = useId();
  return (
    <svg
      width="100%"
      height="100%"
      aria-hidden
      style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: strength }}
    >
      <defs>
        <pattern id={id} width="256" height="256" patternUnits="userSpaceOnUse">
          <path d={WASHI_FIBERS} stroke={palette.ink} opacity=".14" strokeWidth="1.05" />
          <path
            d={WASHI_FIBERS}
            transform="translate(-7 13)"
            stroke={palette.surface}
            opacity=".60"
            strokeWidth="1.5"
          />
          <path d={WOOD_GRAIN} stroke={palette.ink} opacity=".095" fill="none" strokeWidth="1.2" />
          <g fill="none" stroke={palette.surface} opacity=".08">
            {[38, 42, 46, 50, 54, 59].map((r) => (
              <path
                key={r}
                d={`M ${55 - r} 128 a ${r} ${r * 0.82} -25 0 1 ${r * 1.82} -20`}
                strokeWidth="2.2"
              />
            ))}
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

export function WashiPaper({ width, height, palette }: BackdropSlotProps) {
  const isPortrait = height > width;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: `linear-gradient(${isPortrait ? 155 : 118}deg,${palette.surface},${palette.bg} 65%,${mixHex(palette.bg, palette.muted, 0.23)})`,
      }}
    >
      <PaperGrainOverlay palette={palette} />
      <div
        style={{
          position: "absolute",
          inset: isPortrait ? "2.1% 3.1%" : "2.6% 1.7%",
          border: `1px solid ${withAlpha(palette.ink, 0.52)}`,
          outline: `3px double ${withAlpha(palette.muted, 0.48)}`,
          outlineOffset: 3,
        }}
      />
    </div>
  );
}

function WoodblockStage({ width, height, palette, children, coverage }: StageProps) {
  return (
    <>
      {coverage === "subject" && <WashiPaper width={width} height={height} palette={palette} />}
      {children}
    </>
  );
}

export const stage: StyleStage = {
  wrap: WoodblockStage,
  portrait: WoodblockStage,
};

export type PlateDrawFn = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: Palette,
  progress: number,
) => void;

export interface WoodblockPlateProps {
  width: number;
  height: number;
  palette: Palette;
  progress: number;
  draw: PlateDrawFn;
}

export function WoodblockPlate({ width, height, palette, progress, draw }: WoodblockPlateProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    draw(ctx, width, height, palette, clamp01(progress));
    ctx.restore();
  }, [width, height, palette, progress, draw]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
      <canvas
        ref={ref}
        width={width}
        height={height}
        style={{ display: "block", width: "100%", height: "100%" }}
      />
      <PaperGrainOverlay palette={palette} strength={0.9} />
    </div>
  );
}

export interface PrintFrameProps {
  palette: Palette;
  children: ReactNode;
}

export function PrintFrame({ palette, children }: PrintFrameProps) {
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        outline: `2px solid ${palette.ink}`,
        outlineOffset: 3,
      }}
    >
      <div style={{ width: "100%", height: "100%", mixBlendMode: "multiply" }}>{children}</div>
    </div>
  );
}

export function WoodblockHeadline({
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
        color,
        letterSpacing: "0.085em",
        fontWeight: 850,
        lineHeight: 1.12,
        opacity: clamp01(progress * 2),
      }}
    >
      {text}
    </span>
  );
}

export function VermilionSeal({
  width,
  height,
  color,
  progress,
}: Omit<EmphasisSlotProps, "palette" | "fallback">) {
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      opacity={clamp01(progress)}
    >
      <path
        d={`M0 ${height * 0.95}l${width * 0.32} ${-height * 0.04} ${width * 0.68} ${height * 0.014}l${-width * 0.08} ${height * 0.045}H0Z`}
        fill={color}
      />
    </svg>
  );
}

export function WoodblockGraphic({
  shape,
  width,
  height,
  progress,
  palette,
}: Omit<GraphicSlotProps, "fallback">) {
  const colors: RoleColors = {
    ink: palette.ink,
    stroke: palette.ink,
    fill: mixHex(palette.surface, palette.accent2, 0.43),
    light: palette.bg,
    accent: palette.accent,
  };
  const strokeW = (shape.strokeWidth ?? 2) * 1.35;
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
  backdrop: WashiPaper,
  headline: WoodblockHeadline,
  graphic: WoodblockGraphic,
  emphasis: VermilionSeal,
  caption: ({ text, fontSize, color, progress, palette }) => (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontSize,
        fontWeight: 600,
        letterSpacing: "0.04em",
        lineHeight: 1.15,
        color,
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
        background: palette.surface,
        border: `3px double ${palette.ink}`,
        opacity: clamp01(progress),
      }}
    />
  ),
  point: ({ x, y, r, color, progress, palette }) => (
    <g opacity={clamp01(progress)}>
      <path
        d={`M${x - r} ${y - r * 0.72}l${1.8 * r} ${-0.18 * r} ${0.15 * r} ${1.7 * r} ${-1.83 * r} ${0.09 * r}Z`}
        fill={color}
        stroke={palette.ink}
      />
    </g>
  ),
  axis: ({ x1, y1, x2, y2, ticks, color, fontSize, progress }) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d;
    const ny = dx / d;
    return (
      <g fill={color}>
        <path
          d={`M${x1} ${y1}L${x1 + dx * progress} ${y1 + dy * progress}`}
          stroke={color}
          strokeWidth={3}
        />
        {ticks
          .filter((t) => t.at <= progress)
          .map((t, i) => {
            const tx = x1 + dx * t.at;
            const ty = y1 + dy * t.at;
            return (
              <g key={i}>
                <path d={`M${tx} ${ty}l${nx * 9} ${ny * 9}`} stroke={color} strokeWidth={3} />
                {t.label ? (
                  <text x={tx + nx * 24} y={ty + ny * 24} fontSize={fontSize} textAnchor="middle">
                    {t.label}
                  </text>
                ) : null}
              </g>
            );
          })}
      </g>
    );
  },
};
