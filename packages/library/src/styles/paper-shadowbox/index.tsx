// Adapted from LemoLab styles/paper-lantern (MIT): backlit fibrous paper sheets and layered cutout shadows.
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { useCurrentFrame, useDelayRender, useVideoConfig } from "remotion";
import {
  FONT_STACKS,
  isSafeAssetUrl,
  useAssets,
  type BackdropSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type StageProps,
  type StyleDrawSlots,
  type StyleStage,
} from "@vimo-kit/runtime/public";
import { generatePulpTexture } from "./pulp";

export type LampPosition = [number, number];

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const mixSrgb = (a: string, b: string, pct: number): string => `color-mix(in srgb, ${a} ${100 - pct}%, ${b})`;

function revealStyle(progress: number): CSSProperties {
  return {
    visibility: progress <= 0 ? "hidden" : "visible",
    clipPath: `inset(0 ${(1 - clamp01(progress)) * 100}% 0 0)`,
  };
}

export function ShadowboxBackdrop({ width, height, palette }: BackdropSlotProps) {
  const portrait = height > width;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: `radial-gradient(ellipse at ${portrait ? "70% 35%" : "68% 42%"}, ${mixSrgb(palette.bg, palette.accent2, 57)}, ${palette.bg} 72%)`,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `url(${generatePulpTexture(palette.bg, palette.ink)})`,
          backgroundSize: portrait ? 390 : 440,
          opacity: 0.17,
        }}
      />
    </div>
  );
}

function LightboxStage(props: StageProps, portrait: boolean) {
  const t = Math.min(1, useCurrentFrame() / (useVideoConfig().fps * 3.55));
  const margin = portrait ? "2.2% 3.2%" : "3.2% 1.8%";
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      {props.coverage === "subject" && (
        <ShadowboxBackdrop width={props.width} height={props.height} palette={props.palette} />
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: props.hasCameraMove ? undefined : `scale(${1 + 0.008 * t})`,
        }}
      >
        {props.children}
      </div>
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          boxShadow: `inset 0 0 45px 8px ${props.palette.bg}`,
        }}
      />
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: margin,
          pointerEvents: "none",
          border: `1px solid ${mixSrgb(props.palette.bg, props.palette.muted, 35)}`,
          outline: `4px solid ${props.palette.bg}`,
          outlineOffset: 5,
        }}
      />
    </div>
  );
}

export const stage: StyleStage = {
  wrap: (p) => LightboxStage(p, false),
  portrait: (p) => LightboxStage(p, true),
};

export function PaperScene({
  width,
  height,
  viewBox,
  children,
}: {
  width: number;
  height: number;
  viewBox: string;
  children: ReactNode;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid slice"
      style={{ display: "block", overflow: "hidden" }}
    >
      {children}
    </svg>
  );
}

export interface PaperImagePlacement {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function NativeCutoutImage({ src, image }: { src: string; image: PaperImagePlacement }) {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("Waiting for paper cutout image decode"));
  useEffect(() => () => continueRender(handle), [continueRender, handle]);
  return (
    <image
      href={src}
      x={image.x}
      y={image.y}
      width={image.w}
      height={image.h}
      preserveAspectRatio="xMidYMid meet"
      onLoad={() => continueRender(handle)}
      onError={() => cancelRender(new Error("Failed to decode paper layer image asset"))}
    />
  );
}

export interface PaperLayerProps {
  palette: Palette;
  color: string;
  depth: number;
  translucency: number;
  progress: number;
  contours: string[];
  lampPosition?: LampPosition;
  offsetX?: number;
  content?: ReactNode;
  image?: PaperImagePlacement;
}

export function PaperLayer({
  palette,
  color,
  depth,
  translucency,
  progress,
  contours,
  lampPosition = [690, 200],
  offsetX = 0,
  content,
  image,
}: PaperLayerProps) {
  const id = useId();
  const z = clamp01(depth);
  const p = clamp01(progress);
  const { assets } = useAssets();
  const src = image ? assets[image.key] : undefined;
  if (image && !isSafeAssetUrl(src)) return null;

  // A transparent subject is cut stock in its own right; its alpha reveals earlier sheets.
  if (image && src) {
    return (
      <g transform={`translate(${offsetX + (1 - p) * 36 * z} ${(1 - p) * 11 * z})`}>
        <defs>
          <clipPath id={`${id}picture`}>
            {contours.map((d, i) => (
              <path key={i} d={d} clipRule="evenodd" />
            ))}
          </clipPath>
        </defs>
        <g clipPath={`url(#${id}picture)`}>
          <NativeCutoutImage key={src} src={src} image={image} />
          {content}
        </g>
      </g>
    );
  }

  // Map Gaussian backlight falloff to user-space gradient stops; cloud/fibre texture modulates lit stock.
  const levels = [0, 0.25, 0.5, 0.75, 1];
  const radius = 520;
  return (
    <g transform={`translate(${offsetX + (1 - p) * 36 * z} ${(1 - p) * 11 * z})`}>
      <defs>
        <clipPath id={`${id}cut`}>
          {contours.map((d, i) => (
            <path key={i} d={d} clipRule="evenodd" />
          ))}
        </clipPath>
        <radialGradient id={`${id}lamp`} gradientUnits="userSpaceOnUse" cx={lampPosition[0]} cy={lampPosition[1]} r={radius}>
          {levels.map((r) => (
            <stop
              key={r}
              offset={r}
              stopColor={mixSrgb(color, palette.ink, 100 * translucency * (0.055 + 0.4 * Math.exp(-4 * r * r)))}
            />
          ))}
        </radialGradient>
        <pattern id={`${id}pulp`} patternUnits="userSpaceOnUse" width={164} height={164} patternTransform={`rotate(${19 * z})`}>
          <image href={generatePulpTexture(palette.bg, palette.ink)} width={164} height={164} />
        </pattern>
      </defs>
      <g transform={`translate(${2 + z * 4} ${3 + z * 7})`} opacity={0.52} fill={palette.bg}>
        {contours.map((d, i) => (
          <path key={i} d={d} fillRule="evenodd" />
        ))}
      </g>
      <g clipPath={`url(#${id}cut)`}>
        <rect x={-500} y={-500} width={2200} height={2100} fill={`url(#${id}lamp)`} />
        <rect x={-500} y={-500} width={2200} height={2100} fill={`url(#${id}pulp)`} opacity={0.2 + 0.35 * translucency} />
        {content}
      </g>
      {contours.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={palette.ink} opacity={0.11 + 0.14 * translucency} strokeWidth={0.9} />
      ))}
    </g>
  );
}

export function ShadowboxHeadline(p: HeadlineSlotProps) {
  return (
    <span
      style={{
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        lineHeight: 1.15,
        fontWeight: 800,
        display: "inline-block",
        color: p.color,
        letterSpacing: "0.06em",
        textShadow: `1px 2px ${p.palette.bg}`,
        ...revealStyle(p.progress),
      }}
    >
      {p.text}
    </span>
  );
}

function PaperTabCard(p: CardSlotProps) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: p.palette.surface,
        borderLeft: `4px solid ${p.palette.accent}`,
        boxShadow: `3px 5px ${p.palette.bg}`,
        opacity: p.progress,
      }}
    />
  );
}

export function ShadowboxEmphasis(p: EmphasisSlotProps) {
  return (
    <svg width={p.width} height={p.height} style={{ position: "absolute", inset: 0 }}>
      <path
        d={`M0 ${p.height * 0.91}l${p.width * p.progress} ${-p.height * 0.018}l${-p.width * p.progress * 0.04} ${p.height * 0.044}Z`}
        fill={p.color}
      />
    </svg>
  );
}

export function ShadowboxGraphic(p: GraphicSlotProps) {
  const roleColors = {
    ink: p.palette.bg,
    stroke: p.palette.ink,
    fill: p.palette.accent2,
    light: p.palette.ink,
    accent: p.palette.accent,
  };
  return (
    <svg width={p.width} height={p.height} viewBox={p.shape.viewBox.join(" ")}>
      {p.shape.layers.map((layer, i) => (
        <g key={i} transform={layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined}>
          {layer.role === "stroke" ? (
            <path d={layer.d} fill="none" stroke={roleColors.stroke} strokeWidth={p.shape.strokeWidth ?? 1} opacity={p.progress} />
          ) : (
            <PaperLayer
              palette={p.palette}
              color={roleColors[layer.role]}
              depth={i / Math.max(1, p.shape.layers.length)}
              translucency={0.42}
              progress={p.progress}
              contours={[layer.d]}
            />
          )}
        </g>
      ))}
    </svg>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: ShadowboxBackdrop,
  headline: ShadowboxHeadline,
  caption: ShadowboxHeadline,
  card: PaperTabCard,
  graphic: ShadowboxGraphic,
  emphasis: ShadowboxEmphasis,
  axis: (p) => {
    const dx = p.x2 - p.x1;
    const dy = p.y2 - p.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 5;
    const ny = (dx / len) * 5;
    const vertical = Math.abs(dy) > Math.abs(dx);
    const pr = clamp01(p.progress);
    return (
      <g visibility={p.progress <= 0 ? "hidden" : "visible"} stroke={p.color} fill={p.palette.ink} strokeWidth={2}>
        <line x1={p.x1} y1={p.y1} x2={p.x1 + dx * pr} y2={p.y1 + dy * pr} />
        {p.ticks
          .filter((k) => k.at <= pr)
          .map((k, i) => (
            <g key={i} transform={`translate(${p.x1 + dx * k.at} ${p.y1 + dy * k.at})`}>
              <path d={`M${-nx},${-ny} L${nx},${ny}`} />
              {k.label && (
                <text
                  x={vertical ? -12 : 0}
                  y={vertical ? p.fontSize * 0.35 : p.fontSize + 12}
                  stroke="none"
                  fontFamily={FONT_STACKS[p.palette.font]}
                  fontSize={p.fontSize}
                  textAnchor={vertical ? "end" : "middle"}
                >
                  {k.label}
                </text>
              )}
            </g>
          ))}
      </g>
    );
  },
  point: (p) => (
    <circle
      cx={p.x}
      cy={p.y}
      r={p.r * clamp01(p.progress)}
      fill={p.active ? p.color : p.palette.surface}
      stroke={p.palette.ink}
      strokeWidth={2}
      visibility={p.progress <= 0 ? "hidden" : "visible"}
    />
  ),
};
