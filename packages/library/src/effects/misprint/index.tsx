import React from "react";
import type { EffectDescriptor } from "remotion";
import { AbsoluteFill } from "remotion";
import { chromaticAberration } from "@remotion/effects/chromatic-aberration";
import { noise } from "@remotion/effects/noise";
import { paper } from "@remotion/effects/paper";
import { DEFAULT_PALETTE, type Palette } from "@vimo-kit/runtime/public";

export interface MisprintProps {
  palette?: Palette;
  paperAmount?: number;
  folds?: number;
  crumples?: number;
  chromaticAmount?: number;
  noiseAmount?: number;
}

export function createEffects(
  palette: Palette = DEFAULT_PALETTE,
  options: Omit<MisprintProps, "palette"> = {},
): EffectDescriptor<unknown>[] {
  return [
    paper({
      amount: options.paperAmount ?? 0.14,
      colorFront: palette.bg,
      colorBack: palette.bg,
      folds: options.folds ?? 0.08,
      crumples: options.crumples ?? 0.12,
    }),
    chromaticAberration({ amount: options.chromaticAmount ?? 5 }),
    noise({ amount: options.noiseAmount ?? 0.05 }),
  ];
}

export const Misprint: React.FC<MisprintProps> = ({ paperAmount = 0.14 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      opacity: paperAmount,
      mixBlendMode: "multiply",
      boxShadow: "inset 4px 0 0 rgba(255,60,90,0.28), inset -4px 0 0 rgba(40,170,220,0.28)",
    }}
  />
);

export default Misprint;
