import React from "react";
import { AbsoluteFill, Easing, useCurrentFrame, useVideoConfig } from "remotion";
import { contractEasing, useContract } from "@vimo-kit/runtime/public";

export const CAMERA_MOVE_KINDS = [
  "crash-impact",
  "crash-zoom",
  "multiplane-parallax",
  "tilt-reveal",
  "freeze-orbit",
  "pull-back-isolation",
  "perspective-snap",
  "jump-cut-punch",
  "flash-freeze",
] as const;

export type CameraMoveKind = (typeof CAMERA_MOVE_KINDS)[number];

export interface CameraMoveProps {
  kind: CameraMoveKind;
  /** Start time in seconds. */
  start?: number;
  /** Motion duration in seconds. */
  duration?: number;
  /** Focal origin as normalized [x, y] in 0..1. */
  origin?: [number, number];
  /** Intensity multiplier (1 = default). */
  intensity?: number;
  /** Depth factor for `multiplane-parallax` (0 = far, 1 = near). */
  depth?: number;
  children: React.ReactNode;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const segment = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

/**
 * Style-agnostic camera motion wrapper (9 presets: crash-impact, crash-zoom, multiplane-parallax,
 * tilt-reveal, freeze-orbit, pull-back-isolation, perspective-snap, jump-cut-punch, flash-freeze).
 * Respects contract easing and bounce settings.
 */
export const CameraMove: React.FC<CameraMoveProps> = ({
  kind,
  start = 0,
  duration = 0.6,
  origin = [0.5, 0.5],
  intensity = 1,
  depth = 1,
  children,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const p = clamp01((frame / fps - start) / Math.max(0.05, duration));
  const bounce = contract.motion.curve === "linear" ? 0 : contract.motion.bounce;
  const easeOut = contractEasing(contract, Easing.out(Easing.cubic));
  const easeInOut = contractEasing(contract, Easing.inOut(Easing.cubic));
  const transformOrigin = `${origin[0] * 100}% ${origin[1] * 100}%`;

  let transform = "";
  let filter: string | undefined;
  let perspective: string | undefined;

  switch (kind) {
    case "crash-impact": {
      const push = easeOut(segment(p, 0, 0.35));
      const rattle =
        bounce * Math.sin(segment(p, 0.35, 1) * Math.PI * 3) * (1 - segment(p, 0.35, 1)) * 0.04;
      transform = `scale(${1 + 0.28 * intensity * push - rattle * intensity})`;
      break;
    }
    case "crash-zoom": {
      const push = easeOut(segment(p, 0, 0.45));
      const overshoot = bounce * Math.sin(segment(p, 0.3, 1) * Math.PI) * 0.1;
      transform = `scale(${1 + (0.15 * push + overshoot) * intensity})`;
      break;
    }
    case "multiplane-parallax": {
      transform = `translateX(${-(width * 0.08 * intensity * depth) * easeInOut(p)}px) scale(${1 + 0.1 * depth})`;
      break;
    }
    case "tilt-reveal": {
      const t = easeOut(p);
      perspective = "1200px";
      transform = `rotateX(${(1 - t) * 36 * intensity}deg) translateY(${(1 - t) * 8}%) scale(${1 + (1 - t) * 0.12})`;
      break;
    }
    case "freeze-orbit": {
      perspective = "1600px";
      transform = `rotateY(${(easeInOut(p) - 0.5) * 28 * intensity}deg) scale(${1.06 + 0.04 * Math.sin(p * Math.PI)})`;
      break;
    }
    case "pull-back-isolation": {
      transform = `scale(${1 + 0.8 * intensity * (1 - easeOut(p))})`;
      break;
    }
    case "perspective-snap": {
      const t = easeOut(segment(p, 0, 0.55));
      const wobble =
        bounce * Math.sin(segment(p, 0.55, 1) * Math.PI * 2) * (1 - segment(p, 0.55, 1)) * 3;
      perspective = "900px";
      transform = `translateZ(${-(1 - t) * 900 * intensity}px) rotateY(${(1 - t) * -24 * intensity + wobble}deg) rotateZ(${(1 - t) * 6}deg)`;
      break;
    }
    case "jump-cut-punch": {
      const step = p < 1 / 3 ? 0 : p < 2 / 3 ? 1 : 2;
      transform = `scale(${1 + 0.16 * intensity * step})`;
      break;
    }
    case "flash-freeze": {
      const step = Math.min(2, Math.floor(p * 3));
      const flash =
        frame / fps < start || p >= 1 ? 0 : Math.max(0, 1 - ((p * 3) % 1) * 6);
      transform = `scale(${1 + 0.05 * intensity * (step + (p >= 1 ? 1 : 0))})`;
      filter =
        flash > 0 ? `brightness(${1 + 2.2 * flash}) contrast(${1 - 0.3 * flash})` : undefined;
      break;
    }
  }

  return (
    <AbsoluteFill style={{ perspective, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform, transformOrigin, filter }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};
