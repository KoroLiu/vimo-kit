import type React from "react";
import { AbsoluteFill, random, useCurrentFrame, useVideoConfig } from "remotion";

export interface DustProps {
  count?: number;
  /** RGB triplet string, e.g. "255, 214, 140" */
  color?: string;
  size?: number;
  speed?: number;
  seed?: string;
}

export const Dust: React.FC<DustProps> = ({
  count = 70,
  color = "255, 214, 140",
  size = 3,
  speed = 18,
  seed = "dust",
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = frame / fps;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {new Array(count).fill(0).map((_, i) => {
        const r = (k: string) => random(`${seed}-${i}-${k}`);
        const depth = 0.3 + r("d") * 0.7;
        const x = (r("x") * width + Math.sin(t * (0.2 + r("w")) + i) * 30 * depth) % width;
        const y = (((r("y") * height - t * speed * depth) % height) + height) % height;
        const twinkle = 0.5 + 0.5 * Math.sin(t * (1 + r("f") * 2) + i);
        const rad = size * depth;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: rad * 2,
              height: rad * 2,
              borderRadius: "50%",
              background: `rgba(${color}, ${0.25 + 0.55 * twinkle * depth})`,
              boxShadow: `0 0 ${rad * 4}px rgba(${color}, ${0.5 * depth})`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

export interface VignetteProps {
  strength?: number;
}

export const Vignette: React.FC<VignetteProps> = ({ strength = 0.75 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${strength}) 100%)`,
    }}
  />
);

export interface GrainProps {
  opacity?: number;
}

export const Grain: React.FC<GrainProps> = ({ opacity = 0.08 }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity, mixBlendMode: "overlay" }}>
      <svg width="100%" height="100%">
        <filter id={`vimo-grain-${frame}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={frame % 50} />
        </filter>
        <rect width="100%" height="100%" filter={`url(#vimo-grain-${frame})`} />
      </svg>
    </AbsoluteFill>
  );
};

export const SubtitleShade: React.FC = () => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background:
        "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.5) 14%, rgba(0,0,0,0) 30%)",
    }}
  />
);
