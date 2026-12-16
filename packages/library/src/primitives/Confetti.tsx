import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { radius, useContract, type Palette } from "@vimo-kit/runtime/public";

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ConfettiProps {
  palette: Palette;
  /** Frame index when the burst starts. */
  startFrame?: number;
  /** Burst horizontal origin (0 to 1). */
  x?: number;
  /** Burst vertical origin (0 to 1). */
  y?: number;
  /** Number of confetti particles. */
  count?: number;
  /** Burst lifetime in frames. */
  durationFrames?: number;
  /** Launch impulse at 720p height. */
  force?: number;
  /** Deterministic PRNG seed. */
  seed?: number;
}

/** Celebratory confetti burst driven by palette accents and contract corner radius. */
export const Confetti: React.FC<ConfettiProps> = ({
  palette,
  startFrame = 0,
  x = 0.5,
  y = 0.5,
  count = 140,
  durationFrames = 90,
  force = 17,
  seed = 1,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const contract = useContract();
  const tt = frame - startFrame;
  if (tt < 0 || tt > durationFrames) return null;

  const colors = [palette.accent, palette.accent2, palette.accent3, palette.ink];
  const rand = createRng(seed);
  const sc = height / 720;
  const opacity = Math.min(
    interpolate(tt, [0, 4], [0, 1], { extrapolateRight: "clamp" }),
    interpolate(tt, [durationFrames * 0.7, durationFrames], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {Array.from({ length: count }, (_, i) => {
        const angle = rand() * Math.PI * 2;
        const speed = 0.35 + 0.65 * rand();
        const color = colors[Math.floor(rand() * colors.length)];
        const sizeScale = 0.7 + 0.6 * rand();
        const rot0 = rand() * Math.PI * 2;
        const spin = (rand() - 0.5) * 0.6;
        const drift = (rand() - 0.5) * 2;
        const vx = Math.cos(angle) * speed * force + drift;
        const vy = Math.sin(angle) * speed * force;
        const w = 13 * sizeScale * sc;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: width * x + vx * tt * sc,
              top: height * y + (vy * tt + 0.5 * 0.45 * tt * tt) * sc,
              width: w,
              height: w * 0.62,
              borderRadius: radius(contract, 2),
              background: color,
              opacity,
              translate: "-50% -50%",
              rotate: `${rot0 + spin * tt}rad`,
              scale: `${Math.cos(rot0 + spin * tt * 1.6)} 1`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};
