import { useId } from "react";
import type { Palette } from "@vimo-kit/runtime/public";

export interface BackstageLampProps {
  w: number;
  h: number;
  palette: Palette;
  /** Horizontal lamp position in [0, 1] moving behind the scrim. */
  lampPos?: number;
}

/**
 * Casts a warm radial backlight moving behind a shadow-puppet scrim to shift light and shadow across the stage.
 */
export function BackstageLamp({
  w,
  h,
  palette,
  lampPos: raw = 0.5,
}: BackstageLampProps) {
  const lampPos = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const id = useId();

  return (
    <svg width={w} height={h} viewBox="0 0 200 120" preserveAspectRatio="none">
      <defs>
        <radialGradient id={id} cx={0.14 + 0.72 * lampPos} cy=".56" r=".58">
          <stop stopColor={palette.accent} stopOpacity=".85" />
          <stop offset=".46" stopColor={palette.accent2} stopOpacity=".4" />
          <stop offset="1" stopColor={palette.surface} stopOpacity=".04" />
        </radialGradient>
      </defs>
      <rect width="200" height="120" fill={`url(#${id})`} />
    </svg>
  );
}
