import type { Palette } from "@vimo-kit/runtime/public";

export interface FormulaTraceLineProps {
  w: number;
  h: number;
  palette: Palette;
  /** Trace progress in [0, 1]; first half traces primary dependency, second half traces secondary dependency. */
  trace?: number;
}

/**
 * Traces orthogonal spreadsheet dependency lines from a result cell back to two input cells.
 */
export function FormulaTraceLine({
  w,
  h,
  palette,
  trace: raw = 0.5,
}: FormulaTraceLineProps) {
  const trace = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const cells: ReadonlyArray<readonly [number, number]> = [
    [18, 20],
    [18, 77],
    [139, 48],
  ];

  return (
    <svg width={w} height={h} viewBox="0 0 200 120">
      {cells.map(([x, y], i) => (
        <rect
          key={i}
          x={x}
          y={y}
          width="40"
          height="22"
          fill={palette.surface}
          stroke={i === 2 ? palette.accent : palette.ink}
        />
      ))}
      {["M139 59H92V31H58", "M139 59H104V88H58"].map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke={i ? palette.accent2 : palette.accent}
          strokeWidth={2.4}
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - Math.max(0, Math.min(1, trace * 2 - i))}
        />
      ))}
      <circle cx="156" cy="59" r={3 + 2 * trace} fill={palette.accent} />
    </svg>
  );
}
