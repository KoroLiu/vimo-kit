import React from "react";
import { AbsoluteFill } from "remotion";

export const FFMPEG_FILTER = "rgbashift=rh=-2:bh=2";

export interface ChromaticEffectProps {
  /** Subtle edge fringe opacity (0..0.3). */
  intensity?: number;
}

export const Chromatic: React.FC<ChromaticEffectProps> = ({ intensity = 0.14 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      mixBlendMode: "screen",
      boxShadow: `inset 3px 0 10px rgba(255,40,80,${intensity}), inset -3px 0 10px rgba(40,180,255,${intensity})`,
    }}
  />
);

export default Chromatic;
