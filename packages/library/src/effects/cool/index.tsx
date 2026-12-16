import React from "react";
import { AbsoluteFill } from "remotion";

export const FFMPEG_FILTER = "colorbalance=rm=-0.04:bm=0.04";

export interface CoolEffectProps {
  strength?: number;
}

export const Cool: React.FC<CoolEffectProps> = ({ strength = 0.08 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background: `rgba(84, 168, 255, ${strength})`,
      mixBlendMode: "soft-light",
    }}
  />
);

export default Cool;
