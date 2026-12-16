import React from "react";
import { AbsoluteFill } from "remotion";

export const FFMPEG_FILTER = "colorbalance=rm=0.04:bm=-0.04";

export interface WarmEffectProps {
  strength?: number;
}

export const Warm: React.FC<WarmEffectProps> = ({ strength = 0.08 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background: `rgba(255, 176, 84, ${strength})`,
      mixBlendMode: "soft-light",
    }}
  />
);

export default Warm;
