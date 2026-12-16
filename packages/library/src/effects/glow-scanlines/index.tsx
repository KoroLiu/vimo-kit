import React from "react";
import type { EffectDescriptor } from "remotion";
import { AbsoluteFill } from "remotion";
import { chromaticAberration } from "@remotion/effects/chromatic-aberration";
import { glow } from "@remotion/effects/glow";
import { scanlines } from "@remotion/effects/scanlines";
import type { Palette } from "@vimo-kit/runtime/public";

export interface GlowScanlinesProps {
  glowRadius?: number;
  glowIntensity?: number;
  glowThreshold?: number;
  chromaticAmount?: number;
  scanlineAmount?: number;
  scanlineSpacing?: number;
}

export function createEffects(
  _palette?: Palette,
  options: GlowScanlinesProps = {},
): EffectDescriptor<unknown>[] {
  return [
    glow({
      radius: options.glowRadius ?? 14,
      intensity: options.glowIntensity ?? 0.7,
      threshold: options.glowThreshold ?? 0.55,
    }),
    chromaticAberration({ amount: options.chromaticAmount ?? 2 }),
    scanlines({
      amount: options.scanlineAmount ?? 0.18,
      spacing: options.scanlineSpacing ?? 4,
    }),
  ];
}

export const GlowScanlines: React.FC<GlowScanlinesProps> = ({
  scanlineAmount = 0.18,
  scanlineSpacing = 4,
}) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,${scanlineAmount}) 0px, rgba(0,0,0,${scanlineAmount}) 1px, transparent 1px, transparent ${scanlineSpacing}px)`,
      boxShadow: "inset 0 0 80px rgba(80,255,160,0.08)",
    }}
  />
);

export default GlowScanlines;
