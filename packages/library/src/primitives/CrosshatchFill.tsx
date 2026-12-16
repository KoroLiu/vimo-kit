import type { Palette } from "@vimo-kit/runtime/public";

export interface CrosshatchFillProps {
  w: number;
  h: number;
  palette: Palette;
  /** Hatching density in [0, 1]; first half draws forward diagonals, second half layers reverse diagonals. */
  density?: number;
}

/**
 * Lays down a first pass of diagonal hatching strokes, then layers a counter-diagonal pass to deepen shading.
 */
export function CrosshatchFill({
  w,
  h,
  palette,
  density: raw = 0.5,
}: CrosshatchFillProps) {
  const density = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const line = (i: number, reverse: boolean) => {
    const x = i * 8 - 80;
    return reverse ? `M${200 - x} 0l-80 120` : `M${x} 0l80 120`;
  };

  return (
    <svg width={w} height={h} viewBox="0 0 200 120" fill="none">
      {[false, true].map((reverse, j) => (
        <g key={j} stroke={reverse ? palette.accent : palette.ink} strokeWidth={1.3}>
          {Array.from({ length: 36 }, (_, i) => (
            <path
              key={i}
              d={line(i, reverse)}
              pathLength={1}
              strokeDasharray="1 1"
              strokeDashoffset={1 - Math.max(0, Math.min(1, (density * 2 - j) * 2 - i / 34))}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
