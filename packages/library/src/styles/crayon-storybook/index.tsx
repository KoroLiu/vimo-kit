// Crayon Storybook style: real wax crayon, colored-pencil, and watercolor strokes powered by
// p5.brush/standalone (no p5.js required) with deterministic stepped boil (2fps wash / 12fps ink).
import type React from "react";
import { useLayoutEffect, useRef } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import * as p5BrushRaw from "p5.brush/standalone";
import {
  FONT_STACKS,
  seededRandom,
  tintTowardWhite,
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

export interface P5BrushApi {
  DEGREES: string;
  load: (canvas: HTMLCanvasElement) => void;
  scaleBrushes: (scale: number) => void;
  angleMode: (mode: string) => void;
  clear: (color: string) => void;
  seed: (seed: number) => void;
  noiseSeed: (seed: number) => void;
  push: () => void;
  pop: () => void;
  translate: (x: number, y: number) => void;
  render: () => void;
  noStroke: () => void;
  noFill: () => void;
  noHatch: () => void;
  fill: (color: string, opacity?: number) => void;
  fillBleed: (strength: number, direction?: "in" | "out") => void;
  fillTexture: (strength: number, borderIntensity?: number) => void;
  polygon: (points: [number, number][]) => void;
  circle: (x: number, y: number, r: number) => void;
  set: (brushName: string, color: string, weight?: number) => void;
  line: (x1: number, y1: number, x2: number, y2: number) => void;
  spline: (points: [number, number][], curvature?: number) => void;
  hatch: (
    dist: number,
    angle: number,
    opts?: { rand?: number; continuous?: boolean; gradient?: number },
  ) => void;
  hatchStyle: (brushName: string, color: string, weight?: number) => void;
  rect: (x: number, y: number, w: number, h: number) => void;
}

const brush = p5BrushRaw as unknown as P5BrushApi;

let brushesScaled = false;

/** Single stepped p5.brush WebGL2 canvas layer; redraws only when the beat changes. */
function BrushLayer({
  palette,
  width,
  height,
  draw,
  seed,
  stepsPerSecond,
  transparentBg,
}: {
  palette: Palette;
  width: number;
  height: number;
  draw: (b: P5BrushApi, seconds: number) => void;
  seed: number;
  stepsPerSecond: number;
  transparentBg: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const beat = Math.floor((frame / fps) * stepsPerSecond);
  const seconds = beat / stepsPerSecond;
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    brush.load(c);
    if (!brushesScaled) {
      brush.scaleBrushes(Math.max(width, height) / 700);
      brushesScaled = true;
    }
    brush.angleMode(brush.DEGREES);
    brush.clear(transparentBg ? "#FFFFFF" : palette.bg);
    brush.seed(seed * 1000 + beat);
    brush.noiseSeed(seed);
    brush.push();
    brush.translate(-width / 2, -height / 2);
    drawRef.current(brush, seconds);
    brush.pop();
    brush.render();
  }, [beat, seconds, palette, seed, width, height, transparentBg]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      style={{
        position: "absolute",
        inset: 0,
        width,
        height,
        mixBlendMode: transparentBg ? "multiply" : undefined,
      }}
    />
  );
}

/**
 * Dual-layer p5.brush/standalone storybook paper stage:
 * - `wash`: slow watercolor fills (2fps default)
 * - `draw`: boiling colored-pencil & charcoal linework (12fps default, multiply-blended over wash)
 */
export function PaperCanvas({
  palette,
  width,
  height,
  wash,
  draw,
  seed = 1,
  washStepsPerSecond = 2,
  stepsPerSecond = 12,
}: {
  palette: Palette;
  width: number;
  height: number;
  wash?: (b: P5BrushApi, seconds: number) => void;
  draw?: (b: P5BrushApi, seconds: number) => void;
  seed?: number;
  washStepsPerSecond?: number;
  stepsPerSecond?: number;
}) {
  const noop = () => {};
  return (
    <>
      <BrushLayer
        palette={palette}
        width={width}
        height={height}
        draw={wash ?? noop}
        seed={seed}
        stepsPerSecond={washStepsPerSecond}
        transparentBg={false}
      />
      {draw ? (
        <BrushLayer
          palette={palette}
          width={width}
          height={height}
          draw={draw}
          seed={seed + 7}
          stepsPerSecond={stepsPerSecond}
          transparentBg
        />
      ) : null}
    </>
  );
}

/** Paint a watercolor wash circle or polygon with outward pigment bleed and granulation. */
export function watercolorBlob(
  b: P5BrushApi,
  shape: { x: number; y: number; r: number } | { points: [number, number][] },
  color: string,
  opacity = 120,
) {
  b.noStroke();
  b.noHatch();
  b.fill(color, opacity);
  b.fillBleed(0.25, "out");
  b.fillTexture(0.5, 0.4);
  if ("points" in shape) b.polygon(shape.points);
  else b.circle(shape.x, shape.y, shape.r);
  b.noFill();
}

/** Draw a wax colored-pencil or charcoal line through two or more points. */
export function crayonLine(
  b: P5BrushApi,
  points: [number, number][],
  color: string,
  weight = 1.2,
  brushName: "cpencil" | "charcoal" | "2B" = "cpencil",
) {
  b.noFill();
  b.noHatch();
  b.set(brushName, color, weight);
  if (points.length === 2) b.line(points[0][0], points[0][1], points[1][0], points[1][1]);
  else b.spline(points, 0.5);
}

/** Shade a rectangular region with diagonal colored-pencil hatching. */
export function hatchBox(
  b: P5BrushApi,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  spacing = 10,
  angle = 45,
) {
  b.noFill();
  b.noStroke();
  b.hatch(spacing, angle, { rand: 0.15, continuous: false, gradient: 0.2 });
  b.hatchStyle("cpencil", color, 0.8);
  b.rect(x, y, w, h);
  b.noHatch();
}

/** Handwritten storybook text typed glyph-by-glyph with 12fps boil wobble. */
export function HandwrittenText({
  text,
  x,
  y,
  fontSize,
  palette,
  start = 0,
  secondsPerChar = 0.08,
  color,
}: {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  palette: Palette;
  start?: number;
  secondsPerChar?: number;
  color?: string;
}) {
  const t = useTimeSeconds(12);
  const beat = Math.round(t * 12);
  const n = Math.floor((t - start) / secondsPerChar) + 1;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        font: `700 ${fontSize}px ${FONT_STACKS[palette.font]}`,
        color: color ?? palette.ink,
        whiteSpace: "pre",
      }}
    >
      {[...text].map((ch, i) => (
        <span
          key={i}
          style={{
            display: "inline-block",
            opacity: i < n ? 1 : 0,
            transform: `translate(${(seededRandom(`x${i}-${beat}`) - 0.5) * fontSize * 0.04}px, ${(seededRandom(`y${i}-${beat}`) - 0.5) * fontSize * 0.05}px) rotate(${(seededRandom(`r${i}-${beat}`) - 0.5) * 4}deg)`,
          }}
        >
          {ch}
        </span>
      ))}
    </div>
  );
}

// ── Draw Slots ──

function StorybookText({
  text,
  fontSize,
  color,
  progress: p,
  seed = 1,
  weight,
}: HeadlineSlotProps & { weight: number }) {
  const t = useTimeSeconds(12);
  const beat = Math.round(t * 12);
  const chars = [...text];
  const n = p <= 0 ? 0 : Math.min(chars.length, Math.ceil(p * chars.length));
  return (
    <span
      style={{
        display: "inline-block",
        whiteSpace: weight >= 700 ? "pre" : "pre-wrap",
        font: `${weight} ${fontSize}px ${FONT_STACKS.serif}`,
        color,
        lineHeight: 1.1,
      }}
    >
      {chars.map((ch, i) => (
        <span
          key={i}
          style={{
            display: "inline-block",
            visibility: i < n ? undefined : "hidden",
            transform: `translate(${((seededRandom(`${seed}x${i}-${beat}`) - 0.5) * fontSize * 0.04).toFixed(2)}px, ${((seededRandom(`${seed}y${i}-${beat}`) - 0.5) * fontSize * 0.05).toFixed(2)}px) rotate(${((seededRandom(`${seed}r${i}-${beat}`) - 0.5) * 4 + (seededRandom(`${seed}tilt${i}`) - 0.5) * 5).toFixed(2)}deg)`,
          }}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}

/** Diagonal wax-crayon hatching emphasis swept across the target box at 12fps. */
export function CrayonHatchEmphasis({
  width,
  height,
  progress: p,
  color,
  seed = 1,
}: EmphasisSlotProps) {
  if (p <= 0) return null;
  const t = useTimeSeconds(12);
  const beat = Math.round(t * 12);
  const pad = 10;
  const gap = 14;
  const total = Math.ceil((width + height + pad * 4) / gap);
  const count = Math.ceil(Math.min(1, p) * total);
  const lines: React.ReactNode[] = [];
  for (let i = 0; i < count; i++) {
    const d = i * gap - height;
    const j = (k: string) => (seededRandom(`${seed}${k}${i}-${beat}`) - 0.5) * 4;
    lines.push(
      <line
        key={i}
        x1={d + j("a")}
        y1={height + pad + j("b")}
        x2={d + height + pad * 2 + j("c")}
        y2={-pad + j("d")}
        stroke={color}
        strokeWidth={4}
        strokeLinecap="round"
        opacity={0.42 + seededRandom(`${seed}op${i}`) * 0.2}
      />,
    );
  }
  return (
    <svg
      width={width + pad * 2}
      height={height + pad * 2}
      style={{
        position: "absolute",
        left: -pad,
        top: -pad,
        overflow: "hidden",
        pointerEvents: "none",
        mixBlendMode: "multiply",
      }}
    >
      <g transform={`translate(${pad} ${pad})`}>{lines}</g>
    </svg>
  );
}

/** Watercolor-wash card blooming outward in 4 stepped beats with organic paper-tooth edges. */
export function WatercolorCard({ width, height, progress: p, palette, seed = 1 }: CardSlotProps) {
  if (p <= 0) return null;
  const step = Math.ceil(Math.min(1, p) * 4) / 4;
  const id = `wc-card-${seed}`;
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", left: 0, top: 0, overflow: "visible", opacity: 0.4 + 0.6 * step }}
    >
      <defs>
        <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={3} seed={seed * 7} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale={18} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <g filter={`url(#${id})`}>
        <rect
          x={width * (0.5 - 0.5 * step)}
          y={height * (0.5 - 0.5 * step)}
          width={width * step}
          height={height * step}
          rx={22}
          fill={palette.surface}
        />
        <rect
          x={width * 0.04}
          y={height * 0.06}
          width={width * 0.92 * step}
          height={height * 0.88}
          rx={30}
          fill={palette.accent2}
          opacity={0.12}
        />
      </g>
    </svg>
  );
}

function StorybookPaperBackdrop({ width, height }: BackdropSlotProps) {
  return (
    <svg
      width={width}
      height={height}
      style={{
        position: "absolute",
        inset: 0,
        mixBlendMode: "multiply",
        opacity: 0.32,
        pointerEvents: "none",
      }}
    >
      <filter id="storybook-paper-grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves={3} seed={11} />
        <feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.4  0 0 0 0 0.33  0 0 0 0.55 0" />
      </filter>
      <rect width={width} height={height} filter="url(#storybook-paper-grain)" />
    </svg>
  );
}

function renderStorybookLayers(shape: VectorShape, colors: RoleColors, drawTo: number) {
  const sw = (shape.strokeWidth ?? 2) * 1.4;
  const solidOpacity = Math.max(0, Math.min(1, (drawTo - 0.35) / 0.5));
  return shape.layers.map((layer, i) => {
    const c = colors[layer.role];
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
          stroke={c}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - Math.min(1, drawTo * 1.3)}
        />
      );
    }
    return <path {...common} fill={c} opacity={solidOpacity} />;
  });
}

/** Crayon-outlined vector graphic with 12fps paper-tooth displacement boil and soft watercolor fill. */
export function CrayonGraphic({
  shape,
  width,
  height,
  progress: p,
  palette,
  seed = 1,
}: GraphicSlotProps) {
  if (p <= 0) return null;
  const beat = Math.round(useTimeSeconds(12) * 12);
  const drawTo = Math.ceil(Math.min(1, p) * 12) / 12;
  const k = Math.min(width / shape.viewBox[2], height / shape.viewBox[3]);
  const id = `crayon-gfx-${seed}-${beat % 3}`;
  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible", mixBlendMode: "multiply" }}
    >
      <defs>
        <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency={0.08 / k}
            numOctaves={2}
            seed={seed * 7 + (beat % 3)}
            result="tooth"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="tooth"
            scale={4 / k}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
      <g filter={`url(#${id})`}>
        {renderStorybookLayers(
          shape,
          {
            ink: palette.ink,
            stroke: palette.ink,
            fill: tintTowardWhite(palette.accent, 0.35),
            light: palette.surface,
            accent: palette.accent,
          },
          drawTo,
        )}
      </g>
    </svg>
  );
}

export const drawSlots: StyleDrawSlots = {
  headline: (p) => <StorybookText {...p} weight={700} />,
  caption: (p) => <StorybookText {...p} weight={500} />,
  emphasis: (p) => <CrayonHatchEmphasis {...p} />,
  card: (p) => <WatercolorCard {...p} />,
  backdrop: (p) => <StorybookPaperBackdrop {...p} />,
  graphic: (p) => <CrayonGraphic {...p} />,
};
