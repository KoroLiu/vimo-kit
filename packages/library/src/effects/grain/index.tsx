import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";

export const FFMPEG_FILTER = "noise=alls=8:allf=u";

export interface GrainEffectProps {
  opacity?: number;
  animated?: boolean;
}

export const Grain: React.FC<GrainEffectProps> = ({ opacity = 0.08, animated = false }) => {
  const frame = useCurrentFrame();
  const seed = animated ? frame % 50 : 7;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity, mixBlendMode: "overlay" }}>
      <svg width="100%" height="100%">
        <filter id={`vimo-fx-grain-${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed} />
        </filter>
        <rect width="100%" height="100%" filter={`url(#vimo-fx-grain-${seed})`} />
      </svg>
    </AbsoluteFill>
  );
};

export default Grain;
