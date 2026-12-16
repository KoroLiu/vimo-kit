import React from "react";
import type { EffectDescriptor } from "remotion";
import { AbsoluteFill } from "remotion";
import { paper } from "@remotion/effects/paper";
import { DEFAULT_PALETTE, type Palette } from "@vimo-kit/runtime/public";

export interface PaperGrainProps {
  palette?: Palette;
  amount?: number;
  folds?: number;
  crumples?: number;
}

export function createEffects(
  palette: Palette = DEFAULT_PALETTE,
  options: Omit<PaperGrainProps, "palette"> = {},
): EffectDescriptor<unknown>[] {
  return [
    paper({
      amount: options.amount ?? 0.12,
      colorFront: palette.bg,
      colorBack: palette.bg,
      folds: options.folds ?? 0.1,
      crumples: options.crumples ?? 0.1,
    }),
  ];
}

export const PaperGrain: React.FC<PaperGrainProps> = ({ amount = 0.12 }) => (
  <AbsoluteFill style={{ pointerEvents: "none", opacity: amount, mixBlendMode: "multiply" }}>
    <svg width="100%" height="100%">
      <filter id="vimo-fx-paper-grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" seed="17" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter="url(#vimo-fx-paper-grain)" />
    </svg>
  </AbsoluteFill>
);

export default PaperGrain;
