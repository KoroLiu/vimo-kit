// Adapted from LemoLab isometric-picture-book (MIT).
import { useId, type ReactNode } from "react";
import { AbsoluteFill, random } from "remotion";
import {
  Canvas2D,
  FONT_STACKS,
  SubjectImage,
  useDrawSlots,
  withAlpha,
  type BackdropSlotProps,
  type Palette,
  type RoleColors,
  type StageProps,
  type StyleDrawSlots,
  type StyleStage,
} from "@vimo-kit/runtime/public";
import { blendHex, foldPoint, PaperModel, type IsoCamera, type Vec3 } from "./papercraft.js";

export { blendHex, foldPoint, PaperModel, type IsoCamera, type Vec3 };

const PAPER_FIBERS = Array.from({ length: 350 }, (_, i) => {
  const x = random(`paper-x${i}`) * 128;
  const y = random(`paper-y${i}`) * 128;
  return `M${x.toFixed(1)},${y.toFixed(1)}l${(0.5 + random(i) * 2.6).toFixed(1)},${(random(`tilt${i}`) - 0.65).toFixed(1)}`;
}).join("");

export function PaperSheet({ width, height, palette }: BackdropSlotProps) {
  const id = useId();
  const isPortrait = height > width;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse at ${isPortrait ? "30% 28%" : "24% 20%"}, ${palette.surface}, ${palette.bg} 82%)`,
      }}
    >
      <svg width={width} height={height} aria-hidden>
        <defs>
          <pattern id={id} width="128" height="128" patternUnits="userSpaceOnUse">
            <path d={PAPER_FIBERS} stroke={palette.muted} strokeOpacity=".16" strokeWidth=".7" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
      <div
        style={{
          position: "absolute",
          left: isPortrait ? "12%" : "17%",
          top: isPortrait ? "48%" : "38%",
          width: isPortrait ? "86%" : "75%",
          height: isPortrait ? "39%" : "55%",
          background: `radial-gradient(ellipse, ${withAlpha(palette.muted, 0.14)}, transparent 67%)`,
          transform: `rotate(${isPortrait ? -30 : 12}deg)`,
        }}
      />
    </AbsoluteFill>
  );
}

function PapercraftStage({ palette, width, height, coverage, children }: StageProps) {
  return (
    <AbsoluteFill>
      {coverage === "subject" && <PaperSheet palette={palette} width={width} height={height} />}
      {children}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background: `linear-gradient(${height > width ? 158 : 106}deg, ${withAlpha(palette.surface, 0.075)}, transparent 42%, ${withAlpha(palette.muted, 0.035)})`,
        }}
      />
    </AbsoluteFill>
  );
}

export const stage: StyleStage = {
  wrap: PapercraftStage,
  portrait: PapercraftStage,
};

export interface PaperDioramaProps {
  width: number;
  height: number;
  palette: Palette;
  camera: IsoCamera;
  draw: (model: PaperModel, seconds: number) => void;
}

export function PaperDiorama({ width, height, palette, camera, draw }: PaperDioramaProps) {
  return (
    <Canvas2D
      width={width}
      height={height}
      draw={(ctx, seconds) => {
        const model = new PaperModel(ctx, palette, camera);
        draw(model, seconds);
        model.flush();
      }}
    />
  );
}

export interface PaperPlateProps {
  x: number;
  y: number;
  width: number;
  height: number;
  palette: Palette;
  plane?: "front" | "ground" | "wall";
  assetKey?: string;
  children?: ReactNode;
}

export function PaperPlate({
  x,
  y,
  width,
  height,
  palette,
  plane = "front",
  assetKey,
  children,
}: PaperPlateProps) {
  const transform =
    plane === "ground"
      ? "matrix(.866,-.5,.866,.5,0,0)"
      : plane === "wall"
        ? "matrix(.866,-.5,0,1,0,0)"
        : undefined;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        height,
        transformOrigin: "0 0",
        transform,
        overflow: "hidden",
        mixBlendMode: "multiply",
        color: palette.ink,
      }}
    >
      {assetKey && <SubjectImage assetKey={assetKey} width={width} height={height} blendMode="multiply" />}
      {children}
    </div>
  );
}

export interface PageCaptionProps {
  title: string;
  subtitle: string;
  palette: Palette;
  x: number;
  y: number;
  portrait: boolean;
}

export function PageCaption({ title, subtitle, palette, x, y, portrait }: PageCaptionProps) {
  const slots = useDrawSlots();
  const base = { palette, progress: 1, fallback: null };
  return (
    <div style={{ position: "absolute", left: x, top: y, lineHeight: 1.3 }}>
      {slots.caption({ ...base, text: subtitle, color: palette.accent, fontSize: portrait ? 30 : 24 })}
      <div>{slots.headline({ ...base, text: title, color: palette.ink, fontSize: portrait ? 82 : 72 })}</div>
    </div>
  );
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export const drawSlots: StyleDrawSlots = {
  backdrop: PaperSheet,
  headline: ({ text, fontSize, color, progress, palette }) => (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontWeight: 750,
        letterSpacing: "0.035em",
        fontSize,
        color,
        opacity: progress,
      }}
    >
      {text}
    </span>
  ),
  caption: ({ text, fontSize, color, progress, palette }) => (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontWeight: 580,
        letterSpacing: "0.045em",
        fontSize,
        color,
        opacity: progress,
      }}
    >
      {text}
    </span>
  ),
  card: ({ palette, progress }) => (
    <AbsoluteFill
      style={{
        background: palette.surface,
        opacity: progress,
        borderBottom: `4px solid ${blendHex(palette.bg, palette.muted, 0.32)}`,
        boxShadow: `3px 4px 0 ${withAlpha(palette.ink, 0.12)}`,
      }}
    />
  ),
  emphasis: ({ width, height, progress, color }) => (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      <path d={`M0 ${height - 3}l${width * progress} -0.6`} stroke={color} strokeWidth={4} />
    </svg>
  ),
  axis: ({ x1, y1, x2, y2, ticks, color, fontSize, progress, palette }) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const d = Math.hypot(dx, dy) || 1;
    const ux = -dy / d;
    const uy = dx / d;
    return (
      <g>
        <line x1={x1} y1={y1} x2={x1 + dx * progress} y2={y1 + dy * progress} stroke={color} strokeWidth={2} />
        {ticks
          .filter((k) => k.at <= progress)
          .map((k, i) => {
            const tx = x1 + dx * k.at;
            const ty = y1 + dy * k.at;
            return (
              <g key={i}>
                <line x1={tx} y1={ty} x2={tx + ux * 8} y2={ty + uy * 8} stroke={color} />
                {k.label ? (
                  <text
                    x={tx + ux * (fontSize + 8)}
                    y={ty + uy * (fontSize + 8)}
                    fontSize={fontSize}
                    fontFamily={FONT_STACKS[palette.font]}
                    fill={palette.ink}
                    textAnchor="middle"
                  >
                    {k.label}
                  </text>
                ) : null}
              </g>
            );
          })}
      </g>
    );
  },
  point: ({ x, y, r, color, active, palette, progress }) => (
    <g opacity={progress}>
      <ellipse cx={x + 2} cy={y + 3} rx={r} ry={r * 0.55} fill={palette.muted} opacity=".3" />
      <circle cx={x} cy={y} r={r} fill={active ? palette.accent : color} />
    </g>
  ),
  graphic: ({ shape, width, height, palette, progress }) => {
    const colors: RoleColors = {
      ink: palette.ink,
      stroke: palette.muted,
      fill: palette.bg,
      light: palette.surface,
      accent: palette.accent,
    };
    const strokeW = shape.strokeWidth ?? 2;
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
  },
};
