import type { EffectDescriptor } from "remotion";
import { chromaticAberration } from "@remotion/effects/chromatic-aberration";
import { glow } from "@remotion/effects/glow";
import { noise } from "@remotion/effects/noise";
import { paper } from "@remotion/effects/paper";
import { scanlines } from "@remotion/effects/scanlines";
import { vignette } from "@remotion/effects/vignette";
import type { Palette, PostFxRecipe } from "./types.js";

/**
 * WebGL hero-shot post-processing recipes via @remotion/effects.
 * Use sparingly on hero shots (at most 1-2 per video on CPU-only environments).
 */
export const POST_FX_RECIPES: Record<PostFxRecipe, (palette: Palette) => EffectDescriptor<unknown>[]> = {
  "glow-scanlines": () => [
    glow({ radius: 14, intensity: 0.7, threshold: 0.55 }),
    chromaticAberration({ amount: 2 }),
    scanlines({ amount: 0.18, spacing: 4 }),
  ],
  "paper-grain": (palette) => [
    paper({
      amount: 0.12,
      colorFront: palette.bg,
      colorBack: palette.bg,
      folds: 0.1,
      crumples: 0.1,
    }),
  ],
  "retro-crt": () => [
    scanlines({ amount: 0.3, spacing: 3 }),
    chromaticAberration({ amount: 4 }),
    noise({ amount: 0.08 }),
    vignette({ amount: 0.5 }),
  ],
  misprint: (palette) => [
    paper({
      amount: 0.14,
      colorFront: palette.bg,
      colorBack: palette.bg,
      folds: 0.08,
      crumples: 0.12,
    }),
    chromaticAberration({ amount: 5 }),
    noise({ amount: 0.05 }),
  ],
};
