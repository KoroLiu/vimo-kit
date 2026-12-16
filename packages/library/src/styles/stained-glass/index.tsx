// Stained Glass style: leaded stained-glass mosaic panes with WebGL2 backlit luminescence,
// pot-metal glass grain, dark lead cames, and radiant inscriptions.
import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  FONT_STACKS,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type StyleDrawSlots,
} from "@vimo-kit/runtime/public";
import { buildGlassLayers, illuminateGlass, type GlassPiece } from "./craft.js";

export type { GlassPiece };

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));

const revealStyle = (p: number): React.CSSProperties => ({
  visibility: p <= 0 ? "hidden" : "visible",
  clipPath: `inset(0 ${(1 - clamp01(p)) * 100}% 0 0)`,
});

/** Deep cathedral dark backdrop with subtle ambient lantern glow. */
export function StainedGlassBackdrop({ width, height, palette }: BackdropSlotProps) {
  return (
    <div
      style={{
        position: "absolute",
        width,
        height,
        background: `radial-gradient(ellipse at 35% 36%, ${palette.surface}, ${palette.bg} 78%)`,
      }}
    />
  );
}

/** Luminous serif inscription headline over dark cathedral ground. */
export function StainedGlassHeadline(p: HeadlineSlotProps) {
  return (
    <span
      style={{
        fontFamily: FONT_STACKS.serif,
        fontSize: p.fontSize,
        lineHeight: 1.15,
        fontWeight: 650,
        display: "inline-block",
        color: p.color,
        letterSpacing: "0.055em",
        textShadow: `0 1px 2px ${p.palette.bg}`,
        ...revealStyle(p.progress),
      }}
    >
      {p.text}
    </span>
  );
}

/** Leaded diamond-tipped accent rule emphasis. */
export function StainedGlassEmphasis(p: EmphasisSlotProps) {
  return (
    <svg
      width={p.width}
      height={p.height}
      style={{ ...revealStyle(p.progress), display: "block" }}
      viewBox="0 0 100 12"
      preserveAspectRatio="none"
    >
      <path d="M0 6H92M95 3L99 6L95 9L91 6Z" stroke={p.color} fill={p.palette.accent2} />
    </svg>
  );
}

/** Backlit stained-glass mosaic panel illuminated by WebGL2 bloom and sweeping light position. */
export function StainedGlassPanel({
  viewBox,
  pieces,
  width,
  height,
  lightPos = 0.5,
}: {
  viewBox: [number, number, number, number];
  pieces: GlassPiece[];
  width: number;
  height: number;
  lightPos?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = Math.max(8, Math.round(width));
  const h = Math.max(8, Math.round(height));
  const layers = useMemo(() => buildGlassLayers(viewBox, pieces, w, h), [viewBox, pieces, w, h]);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) illuminateGlass(ctx, layers, lightPos);
  }, [layers, lightPos]);
  return <canvas ref={ref} width={w} height={h} style={{ display: "block", width, height }} />;
}

/** Animated backlit stained-glass graphic renderer mapping vector shape roles to dyed glass facets. */
export function StainedGlassGraphic(p: GraphicSlotProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pieces = useMemo<GlassPiece[]>(() => {
    const colors = {
      fill: p.palette.accent2,
      accent: p.palette.accent,
      ink: p.palette.bg,
      stroke: p.palette.muted,
      light: p.palette.ink,
    };
    return p.shape.layers.map((l) => ({
      d: l.d,
      evenOdd: l.evenOdd,
      transform: l.transform,
      color: colors[l.role],
      strokeOnly: l.role === "stroke",
      leadWidth: p.shape.strokeWidth ?? 1.4,
    }));
  }, [p.shape, p.palette]);

  return (
    <div style={revealStyle(p.progress)}>
      <StainedGlassPanel
        viewBox={p.shape.viewBox}
        pieces={pieces}
        width={p.width}
        height={p.height}
        lightPos={0.5 + 0.32 * Math.sin(frame / fps)}
      />
    </div>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <StainedGlassBackdrop {...p} />,
  headline: (p) => <StainedGlassHeadline {...p} />,
  caption: (p: CaptionSlotProps) => <StainedGlassHeadline {...p} />,
  emphasis: (p) => <StainedGlassEmphasis {...p} />,
  graphic: (p) => <StainedGlassGraphic {...p} />,
};
