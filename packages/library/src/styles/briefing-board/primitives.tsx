// Briefing Board physical primitives: 3D spherical magnets and window-light elevation shadows.
import type React from "react";
import { useId } from "react";
import { mixHex, withAlpha, type Palette } from "@vimo-kit/runtime/public";
import { WINDOW_LIGHT_VECTOR, clamp } from "./physics";

export type MagnetColor = "red" | "graphite" | "blue" | "white";

export function magnetShades(palette: Palette, color: MagnetColor): [string, string] {
  if (color === "red") return [mixHex(palette.accent, palette.surface, 0.16), mixHex(palette.accent, palette.ink, 0.34)];
  if (color === "blue") return [mixHex(palette.accent2, palette.surface, 0.18), mixHex(palette.accent2, palette.ink, 0.38)];
  if (color === "white") return [palette.surface, mixHex(palette.surface, palette.ink, 0.22)];
  return [mixHex(palette.ink, palette.surface, 0.24), mixHex(palette.ink, palette.ink, 0)];
}

/** 3D spherical magnet rendered in SVG with specular highlight and directional cast shadow. */
export const MagnetPinSvg: React.FC<{
  cx: number;
  cy: number;
  r: number;
  color?: MagnetColor;
  palette: Palette;
  elevation?: number;
}> = ({ cx, cy, r, color = "graphite", palette, elevation = 10 }) => {
  const id = useId();
  const [hi, lo] = magnetShades(palette, color);
  const ox = WINDOW_LIGHT_VECTOR[0] * Math.max(3, elevation * 0.42);
  const oy = WINDOW_LIGHT_VECTOR[1] * Math.max(4, elevation * 0.42);
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-m`} cx="35%" cy="30%" r="68%">
          <stop offset="0%" stopColor={hi} />
          <stop offset="100%" stopColor={lo} />
        </radialGradient>
      </defs>
      <ellipse cx={cx + ox} cy={cy + oy} rx={r * 1.06} ry={r * 1.02} fill={withAlpha(palette.ink, 0.28)} />
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={`url(#${id}-m)`}
        stroke={withAlpha(palette.ink, 0.32)}
        strokeWidth={Math.max(1, r * 0.08)}
      />
      <ellipse
        cx={cx - r * 0.28}
        cy={cy - r * 0.36}
        rx={r * 0.36}
        ry={r * 0.16}
        transform={`rotate(-28 ${cx - r * 0.28} ${cy - r * 0.36})`}
        fill={withAlpha(palette.surface, 0.48)}
      />
    </g>
  );
};

/** Standalone HTML-container 3D spherical magnet pin. */
export const MagnetPin: React.FC<{
  r: number;
  color?: MagnetColor;
  palette: Palette;
  style?: React.CSSProperties;
}> = ({ r, color = "graphite", palette, style }) => {
  const pad = Math.ceil(r * 0.9);
  const size = r * 2 + pad * 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${-pad} ${-pad} ${size} ${size}`}
      style={{ overflow: "visible", pointerEvents: "none", ...style }}
      aria-hidden
    >
      <MagnetPinSvg cx={r} cy={r} r={r} color={color} palette={palette} />
    </svg>
  );
};

export function cardElevationShadow(palette: Palette, z: number, strength = 1): string {
  const zz = Math.max(3, z);
  const ox = (WINDOW_LIGHT_VECTOR[0] * zz * 0.72).toFixed(1);
  const oy = (WINDOW_LIGHT_VECTOR[1] * zz * 0.72).toFixed(1);
  const blur = Math.max(4, zz * 0.85).toFixed(1);
  const aMain = (clamp(0.28 - (zz - 10) * 0.0004, 0.1, 0.28) * strength).toFixed(3);
  const aNear = (0.14 * strength * clamp(1 - (zz - 10) / 50)).toFixed(3);
  return `${ox}px ${oy}px ${blur}px ${withAlpha(palette.ink, Number(aMain))}, 1px 2px 3px ${withAlpha(palette.ink, Number(aNear))}`;
}
