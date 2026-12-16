import React, { type CSSProperties, type ReactNode } from "react";
import {
  FONT_STACKS,
  seededRandom,
  useTimeSeconds,
  withAlpha,
  type CaptionSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type Palette,
  type RoleColors,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const STEPS_PER_SECOND = 12;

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
  g,
}: {
  shape: VectorShape;
  width: number;
  height: number;
  children: ReactNode;
  defs?: ReactNode;
  style?: CSSProperties;
  g?: React.SVGProps<SVGGElement>;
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
      <g {...g}>{children}</g>
    </svg>
  );
}

function slapTransform(t: number, start: number) {
  if (t < start) return null;
  const step = Math.round((t - start) * STEPS_PER_SECOND);
  if (step === 0) return { scale: 1.12, tilt: 3 };
  if (step === 1) return { scale: 0.97, tilt: -1 };
  return { scale: 1, tilt: 0 };
}

function tornEdgePolygon(width: number, height: number, seed: number, tooth = 9): string {
  const pts: string[] = [];
  const edge = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    segments: number,
    tag: string,
  ) => {
    for (let i = 0; i < segments; i++) {
      const k = i / segments;
      const jitter = (seededRandom(`${seed}${tag}${i}`) - 0.5) * tooth;
      const x = x0 + (x1 - x0) * k + (y0 === y1 ? 0 : jitter);
      const y = y0 + (y1 - y0) * k + (x0 === x1 ? 0 : jitter);
      pts.push(`${((x / width) * 100).toFixed(2)}% ${((y / height) * 100).toFixed(2)}%`);
    }
  };
  const segCount = (len: number) => Math.max(6, Math.round(len / 18));
  edge(tooth, tooth, width - tooth, tooth, segCount(width), "top");
  edge(width - tooth, tooth, width - tooth, height - tooth, segCount(height), "right");
  edge(width - tooth, height - tooth, tooth, height - tooth, segCount(width), "bottom");
  edge(tooth, height - tooth, tooth, tooth, segCount(height), "left");
  return `polygon(${pts.join(",")})`;
}

/** Torn paper scrap that slaps onto the canvas and jitters subtly at 12fps. */
export function PaperScrap({
  x,
  y,
  width,
  height,
  color,
  rotation = 0,
  seed = 1,
  start = 0,
  shadow = true,
  children,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  rotation?: number;
  seed?: number;
  start?: number;
  shadow?: boolean;
  children?: ReactNode;
}) {
  const t = useTimeSeconds(STEPS_PER_SECOND);
  const slap = slapTransform(t, start);
  if (!slap) return null;
  const beat = Math.round(t * STEPS_PER_SECOND);
  const jitter = (seededRandom(`${seed}jitter${beat}`) - 0.5) * 0.6;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        height,
        transform: `rotate(${rotation + slap.tilt + jitter}deg) scale(${slap.scale})`,
        filter: shadow ? "drop-shadow(6px 8px 0 rgba(0,0,0,0.18))" : undefined,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: color,
          clipPath: tornEdgePolygon(width, height, seed),
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Translucent masking tape strip with jagged torn ends. */
export function MaskingTape({
  x,
  y,
  length = 180,
  width = 52,
  angle = -20,
  color,
  start = 0,
  seed = 1,
}: {
  x: number;
  y: number;
  length?: number;
  width?: number;
  angle?: number;
  color: string;
  start?: number;
  seed?: number;
}) {
  const t = useTimeSeconds(STEPS_PER_SECOND);
  if (t < start) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: x - length / 2,
        top: y - width / 2,
        width: length,
        height: width,
        transform: `rotate(${angle}deg)`,
        background: withAlpha(color, 0.72),
        clipPath: tornEdgePolygon(length, width, seed + 50, 6),
      }}
    />
  );
}

/** Ransom-style clipped lettering pasted one character at a time on mixed paper swatches. */
export function ClippedText({
  text,
  x = 0,
  y = 0,
  fontSize,
  palette,
  start = 0,
  stepsPerChar = 2,
  seed = 1,
  colors,
  progress,
  inline = false,
}: {
  text: string;
  x?: number;
  y?: number;
  fontSize: number;
  palette: Palette;
  start?: number;
  stepsPerChar?: number;
  seed?: number;
  colors?: string[];
  progress?: number;
  inline?: boolean;
}) {
  const t = useTimeSeconds(STEPS_PER_SECOND);
  const beat = Math.round(t * STEPS_PER_SECOND);
  const chars = [...text];
  const elapsedSteps = Math.floor((t - start) * STEPS_PER_SECOND);
  const pastedCount =
    progress === undefined
      ? -1
      : progress <= 0
        ? 0
        : Math.min(chars.length, Math.ceil(progress * chars.length));
  const isPasted = (i: number) =>
    progress === undefined ? elapsedSteps >= i * stepsPerChar : i < pastedCount;
  const isFresh = (i: number) =>
    progress === undefined
      ? elapsedSteps - i * stepsPerChar < 1
      : progress < 1 && i === pastedCount - 1;
  const swatches = colors ?? [palette.surface, palette.accent, palette.ink, palette.accent2];
  const fonts = [FONT_STACKS.serif, FONT_STACKS.sans, FONT_STACKS.mono];
  const posStyle: CSSProperties = inline
    ? { display: "inline-flex" }
    : { position: "absolute", left: x, top: y, display: "flex" };
  return (
    <div style={{ ...posStyle, alignItems: "center", gap: fontSize * 0.08 }}>
      {chars.map((ch, i) => {
        const hidden = !isPasted(i);
        if (hidden && !inline) return null;
        const r = (tag: string) => seededRandom(`${seed}${tag}${i}`);
        const bg = swatches[Math.floor(r("bg") * swatches.length)];
        const fg = bg === palette.ink || bg === palette.accent ? palette.bg : palette.ink;
        const size = fontSize * (0.85 + r("sz") * 0.35);
        const fresh = isFresh(i);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              padding: `${size * 0.08}px ${size * 0.14}px`,
              background: bg,
              color: fg,
              font: `${r("wt") > 0.5 ? 900 : 600} ${size}px ${fonts[Math.floor(r("ft") * fonts.length)]}`,
              transform: `rotate(${(r("rot") - 0.5) * 14 + (seededRandom(`${seed}jit${i}${beat}`) - 0.5) * 1.2}deg) scale(${fresh ? 1.15 : 1})`,
              boxShadow: "3px 4px 0 rgba(0,0,0,0.2)",
              clipPath: tornEdgePolygon(size * 1.3, size * 1.3, seed * 100 + i, 4),
              visibility: hidden ? "hidden" : undefined,
            }}
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
}

/** Deterministic SVG paper fiber texture overlay. */
export function PaperGrain({
  width,
  height,
  strength = 0.35,
}: {
  width: number;
  height: number;
  strength?: number;
}) {
  return (
    <svg
      width={width}
      height={height}
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        mixBlendMode: "multiply",
        opacity: strength,
      }}
    >
      <filter id="collage-paper-grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={3} seed={7} />
        <feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.45  0 0 0 0 0.4  0 0 0 0.6 0" />
      </filter>
      <rect width={width} height={height} filter="url(#collage-paper-grain)" />
    </svg>
  );
}

/** Hand-drawn marker annotation circle (place inside an SVG element). */
export function MarkerCircle({
  cx,
  cy,
  rx,
  ry,
  color,
  start = 0,
  strokeWidth = 8,
  seed = 1,
  progress,
}: {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  color: string;
  start?: number;
  strokeWidth?: number;
  seed?: number;
  progress?: number;
}) {
  const t = useTimeSeconds(STEPS_PER_SECOND);
  if (progress === undefined ? t < start : progress <= 0) return null;
  const p = progress === undefined ? Math.min(1, (t - start) / 0.5) : Math.min(1, progress);
  const pts: string[] = [];
  const turns = 1.15;
  for (let i = 0; i <= 48; i++) {
    const a = -Math.PI / 2 + (i / 48) * Math.PI * 2 * turns;
    const wobble = 1 + (seededRandom(`${seed}ring${i}`) - 0.5) * 0.06;
    pts.push(`${(cx + Math.cos(a) * rx * wobble).toFixed(1)},${(cy + Math.sin(a) * ry * wobble).toFixed(1)}`);
  }
  return (
    <polyline
      points={pts.join(" ")}
      pathLength={1}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray="1 1"
      strokeDashoffset={1 - p}
    />
  );
}

function progressSlap(p: number) {
  if (p < 1 / 3) return { scale: 1.12, tilt: 3 };
  if (p < 2 / 3) return { scale: 0.97, tilt: -1 };
  return { scale: 1, tilt: 0 };
}

function ScrapCard({ width, height, progress, palette, seed = 1 }: CardSlotProps) {
  const t = useTimeSeconds(STEPS_PER_SECOND);
  if (progress <= 0) return null;
  const s = progressSlap(progress);
  const jitter = (seededRandom(`${seed}cardjit${Math.round(t * STEPS_PER_SECOND)}`) - 0.5) * 0.4;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `rotate(${-1.2 + s.tilt + jitter}deg) scale(${s.scale})`,
        filter: "drop-shadow(8px 10px 0 rgba(0,0,0,0.2))",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: palette.surface,
          clipPath: tornEdgePolygon(width, height, seed),
        }}
      />
      {progress >= 2 / 3 ? (
        <>
          <MaskingTape
            x={width * 0.12}
            y={6}
            length={Math.min(220, width * 0.25)}
            width={54}
            angle={-14}
            color={palette.accent3}
            seed={seed}
          />
          <MaskingTape
            x={width * 0.9}
            y={height - 4}
            length={Math.min(200, width * 0.22)}
            width={50}
            angle={-24}
            color={palette.accent3}
            seed={seed + 3}
          />
        </>
      ) : null}
    </div>
  );
}

function StripCaption({ text, fontSize, color, progress, palette, seed = 1 }: CaptionSlotProps) {
  const t = useTimeSeconds(STEPS_PER_SECOND);
  const s = progressSlap(progress);
  const jitter = (seededRandom(`${seed}stripjit${Math.round(t * STEPS_PER_SECOND)}`) - 0.5) * 0.5;
  const length = [...text].length * fontSize * 0.95 + fontSize;
  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        padding: `${fontSize * 0.18}px ${fontSize * 0.5}px`,
        visibility: progress <= 0 ? "hidden" : undefined,
        transform: `rotate(${-0.8 + s.tilt + jitter}deg) scale(${s.scale})`,
      }}
    >
      <span
        style={{
          position: "absolute",
          inset: 0,
          background: palette.surface,
          clipPath: tornEdgePolygon(length, fontSize * 1.6, seed + 30, 4),
          filter: "drop-shadow(3px 4px 0 rgba(0,0,0,0.16))",
        }}
      />
      <span
        style={{
          position: "relative",
          font: `500 ${fontSize}px ${FONT_STACKS.serif}`,
          color: color === palette.muted ? palette.ink : color,
        }}
      >
        {text}
      </span>
    </span>
  );
}

function CircleEmphasis({ width, height, progress, color, seed = 1 }: EmphasisSlotProps) {
  if (progress <= 0) return null;
  const stepped = Math.ceil(Math.min(1, progress) * 6) / 6;
  const pad = Math.max(16, Math.min(width, height) * 0.18);
  return (
    <svg
      width={width + pad * 2}
      height={height + pad * 2}
      style={{ position: "absolute", left: -pad, top: -pad, overflow: "visible", pointerEvents: "none" }}
    >
      <MarkerCircle
        cx={width / 2 + pad}
        cy={height / 2 + pad}
        rx={width / 2 + pad * 0.7}
        ry={height / 2 + pad * 0.6}
        color={color}
        strokeWidth={Math.max(5, Math.min(12, height * 0.06))}
        seed={seed}
        progress={stepped}
      />
    </svg>
  );
}

function CutoutGraphic({ shape, width, height, progress, palette, seed = 1 }: GraphicSlotProps) {
  const t = useTimeSeconds(STEPS_PER_SECOND);
  if (progress <= 0) return null;
  const s = progressSlap(progress);
  const jitter = (seededRandom(`${seed}gfxjit${Math.round(t * STEPS_PER_SECOND)}`) - 0.5) * 0.6;
  const unitScale = Math.min(width / shape.viewBox[2], height / shape.viewBox[3]);
  const filterId = `collage-cutout-${seed}`;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `rotate(${-2 + s.tilt + jitter}deg) scale(${s.scale})`,
        filter: `drop-shadow(6px 8px 0 ${withAlpha(palette.ink, 0.22)})`,
      }}
    >
      <ShapeSvg
        shape={shape}
        width={width}
        height={height}
        defs={
          <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
            <feMorphology
              in="SourceAlpha"
              operator="dilate"
              radius={Math.max(5, Math.min(width, height) * 0.035) / unitScale}
              result="dilated"
            />
            <feFlood floodColor={palette.surface} />
            <feComposite in2="dilated" operator="in" result="paper" />
            <feMerge>
              <feMergeNode in="paper" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        }
        g={{ filter: `url(#${filterId})` }}
      >
        {renderShapeLayers(
          shape,
          {
            ink: palette.ink,
            stroke: palette.ink,
            fill: palette.bg,
            light: palette.surface,
            accent: palette.accent,
          },
          1,
          1.2,
        )}
      </ShapeSvg>
    </div>
  );
}

export const drawSlots: StyleDrawSlots = {
  headline: ({ text, fontSize, progress, palette, seed }) => (
    <ClippedText
      text={text}
      fontSize={fontSize * 0.66}
      palette={palette}
      progress={progress}
      seed={seed}
      inline
    />
  ),
  caption: (p) => <StripCaption {...p} />,
  emphasis: (p) => <CircleEmphasis {...p} />,
  card: (p) => <ScrapCard {...p} />,
  backdrop: ({ width, height }) => <PaperGrain width={width} height={height} strength={0.3} />,
  graphic: (p) => <CutoutGraphic {...p} />,
};
