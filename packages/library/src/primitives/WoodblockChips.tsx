import type { Palette } from "@vimo-kit/runtime/public";

export interface WoodblockChipsProps {
  w: number;
  h: number;
  palette: Palette;
  /** Animation phase in [0, 1] driving parabolic chip trajectories and spin. */
  phase?: number;
}

/**
 * Deterministic parabolic arcs and angular spin depicting carved woodblock shavings flying off a cut.
 */
export function WoodblockChips({
  w,
  h,
  palette,
  phase: raw = 0.5,
}: WoodblockChipsProps) {
  const phase = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));

  return (
    <svg width={w} height={h} viewBox="0 0 200 120">
      {Array.from({ length: 15 }, (_, i) => {
        const t = Math.max(0, Math.min(1, phase * 1.45 - i * 0.033));
        const x = 50 + (40 + ((i * 29) % 99)) * t;
        const y = 90 - (42 + ((i * 17) % 48)) * 4 * t * (1 - t);
        return (
          <path
            key={i}
            d="M-5 0q3 -4 10 -2l-6 5Z"
            transform={`translate(${x} ${y}) rotate(${t * (i % 2 ? -1 : 1) * (60 + i * 16)})`}
            fill={i % 3 ? palette.accent : palette.ink}
            opacity={t === 0 ? 0 : 1 - t * 0.8}
          />
        );
      })}
    </svg>
  );
}
