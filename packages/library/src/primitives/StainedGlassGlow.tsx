import { useId } from "react";
import type { Palette } from "@vimo-kit/runtime/public";

export interface StainedGlassGlowProps {
  w: number;
  h: number;
  palette: Palette;
  /** Horizontal light focal position in [0, 1]. */
  lightPos?: number;
}

/**
 * Translucent stained-glass bands paired with a sweeping radial glow so underlying shapes tint with light.
 */
export function StainedGlassGlow({
  w,
  h,
  palette,
  lightPos: raw = 0.5,
}: StainedGlassGlowProps) {
  const lightPos = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const id = useId();

  return (
    <svg width={w} height={h} viewBox="0 0 200 120">
      <defs>
        <radialGradient id={id} cx={lightPos} cy=".48" r=".68">
          <stop stopColor={palette.accent2} />
          <stop offset=".48" stopColor={palette.accent} stopOpacity=".57" />
          <stop offset="1" stopColor={palette.bg} stopOpacity="0" />
        </radialGradient>
      </defs>
      {Array.from({ length: 7 }, (_, i) => (
        <path
          key={i}
          d={`M${i * 33 - 30} 0h31l-19 120h-31Z`}
          fill={i % 2 ? palette.accent2 : palette.accent3}
          opacity=".18"
        />
      ))}
      <rect width="200" height="120" fill={`url(#${id})`} />
    </svg>
  );
}
