import React from "react";
import { AbsoluteFill } from "remotion";

export const FFMPEG_FILTER = "vignette=angle=PI/5";

export interface VignetteEffectProps {
  strength?: number;
}

export const Vignette: React.FC<VignetteEffectProps> = ({ strength = 0.55 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(0,0,0,${strength}) 100%)`,
    }}
  />
);

export default Vignette;
