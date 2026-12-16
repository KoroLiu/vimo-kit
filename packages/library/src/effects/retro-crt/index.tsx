import React from "react";
import type { EffectDescriptor } from "remotion";
import { AbsoluteFill } from "remotion";
import { chromaticAberration } from "@remotion/effects/chromatic-aberration";
import { noise } from "@remotion/effects/noise";
import { scanlines } from "@remotion/effects/scanlines";
import { vignette } from "@remotion/effects/vignette";
import type { Palette } from "@vimo-kit/runtime/public";

export interface RetroCrtProps {
  scanlineAmount?: number;
  scanlineSpacing?: number;
  chromaticAmount?: number;
  noiseAmount?: number;
  vignetteAmount?: number;
}

export function createEffects(
  _palette?: Palette,
  options: RetroCrtProps = {},
): EffectDescriptor<unknown>[] {
  return [
    scanlines({
      amount: options.scanlineAmount ?? 0.3,
      spacing: options.scanlineSpacing ?? 3,
    }),
    chromaticAberration({ amount: options.chromaticAmount ?? 4 }),
    noise({ amount: options.noiseAmount ?? 0.08 }),
    vignette({ amount: options.vignetteAmount ?? 0.5 }),
  ];
}

export const RetroCrt: React.FC<RetroCrtProps> = ({
  scanlineAmount = 0.3,
  scanlineSpacing = 3,
  vignetteAmount = 0.5,
}) => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    <AbsoluteFill
      style={{
        backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,${scanlineAmount}) 0px, rgba(0,0,0,${scanlineAmount}) 1px, transparent 1px, transparent ${scanlineSpacing}px)`,
      }}
    />
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${vignetteAmount}) 100%)`,
      }}
    />
  </AbsoluteFill>
);

export default RetroCrt;
