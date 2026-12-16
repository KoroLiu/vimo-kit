import type { Palette } from "@vimo-kit/runtime/public";

export interface GridConditionalFillProps {
  w: number;
  h: number;
  palette: Palette;
  /** Cutoff threshold in [0, 1]; cells with value >= threshold fill with palette.accent. */
  threshold?: number;
  /** Numeric series of up to 96 normalized values in [0, 1]. */
  values?: readonly number[];
}

const DEFAULT_VALUES: readonly number[] = Array.from({ length: 48 }, (_, i) => ((i * 17) % 47) / 46);

/**
 * Colors a matrix of cells conditionally against a threshold, turning numeric differences into spatial patterns.
 */
export function GridConditionalFill({
  w,
  h,
  palette,
  threshold: raw = 0.5,
  values = DEFAULT_VALUES,
}: GridConditionalFillProps) {
  const threshold = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const count = Math.min(96, values.length);
  const cols = Math.min(12, Math.max(1, Math.ceil(Math.sqrt(count * 1.7))));
  const rows = Math.max(1, Math.ceil(count / cols));

  return (
    <svg width={w} height={h} viewBox="0 0 200 120">
      {values.slice(0, count).map((v, i) => (
        <rect
          key={i}
          x={6 + ((i % cols) * 188) / cols}
          y={5 + (Math.floor(i / cols) * 110) / rows}
          width={188 / cols - 2}
          height={110 / rows - 2}
          fill={v >= threshold ? palette.accent : palette.surface}
          stroke={palette.muted}
          strokeWidth={0.6}
        />
      ))}
    </svg>
  );
}
