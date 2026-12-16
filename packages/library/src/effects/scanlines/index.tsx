import React from "react";
import { AbsoluteFill } from "remotion";

export const FFMPEG_FILTER = "drawgrid=w=iw:h=4:t=1:c=black@0.18";

export interface ScanlinesEffectProps {
  spacing?: number;
  opacity?: number;
}

export const Scanlines: React.FC<ScanlinesEffectProps> = ({ spacing = 4, opacity = 0.18 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,${opacity}) 0px, rgba(0,0,0,${opacity}) 1px, transparent 1px, transparent ${spacing}px)`,
    }}
  />
);

export default Scanlines;
