import React from "react";
import { AbsoluteFill, Img } from "remotion";

export interface StageLight {
  x: number;
  y: number;
  /** Light radius in pixels (canvas coordinates). */
  r: number;
  /** Intensity from 0 to 1; pair with `ignite()` for expanding glow. */
  on: number;
  /** RGB triplet string (e.g. "255,170,80") for a subtle warm halo. */
  color?: string;
}

export interface StagePrimitiveProps {
  src: string;
  /** Base brightness of the backdrop image (0 to 1, typically 0.3-0.45). */
  dim?: number;
  /** Camera scale and pixel translation. */
  cam?: { s: number; x?: number; y?: number };
  lights?: StageLight[];
  /** Render a dark bottom gradient behind subtitles. */
  subtitleShade?: boolean;
}

/**
 * Illuminated backdrop stage: dims a large background image and selectively reveals
 * lit regions where `lights` are active, paired with camera pan/zoom.
 */
export const Stage: React.FC<StagePrimitiveProps> = ({
  src,
  dim = 0.38,
  cam = { s: 1 },
  lights = [],
  subtitleShade = true,
}) => {
  const tf = `translate(${cam.x ?? 0}px, ${cam.y ?? 0}px) scale(${cam.s})`;
  const renderImg = (style: React.CSSProperties) => (
    <AbsoluteFill style={{ transform: tf, ...style }}>
      <Img src={src} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </AbsoluteFill>
  );

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#000" }}>
      {renderImg({ filter: `brightness(${dim})` })}
      {lights
        .filter((l) => l.on > 0.001)
        .map((l, i) => {
          const mask = `radial-gradient(circle ${l.r}px at ${l.x}px ${l.y}px, rgba(0,0,0,1) 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0) 100%)`;
          return (
            <React.Fragment key={i}>
              <AbsoluteFill style={{ opacity: l.on, WebkitMaskImage: mask, maskImage: mask }}>
                {renderImg({ filter: "brightness(1.05) saturate(1.1)" })}
              </AbsoluteFill>
              <AbsoluteFill
                style={{
                  opacity: l.on * 0.5,
                  mixBlendMode: "screen",
                  background: `radial-gradient(circle ${l.r * 0.8}px at ${l.x}px ${l.y}px, rgba(${l.color ?? "255,170,80"},0.22) 0%, rgba(0,0,0,0) 100%)`,
                }}
              />
            </React.Fragment>
          );
        })}
      {subtitleShade ? (
        <AbsoluteFill
          style={{
            background:
              "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.55) 14%, rgba(0,0,0,0) 32%)",
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
