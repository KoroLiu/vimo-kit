import type { Palette } from "@vimo-kit/runtime/public";

export interface SelectionSweepProps {
  w: number;
  h: number;
  palette: Palette;
  /** Left-to-right sweep progress in [0, 1]. */
  progress?: number;
  /** Bounding rectangle [left, top, width, height] in local 200x120 coordinates. */
  region?: readonly [number, number, number, number];
}

/**
 * Sweeps a scanline left-to-right across a framed selection rectangle, leaving a tinted area trail.
 */
export function SelectionSweep({
  w,
  h,
  palette,
  progress: raw = 0.6,
  region = [16, 21, 168, 78],
}: SelectionSweepProps) {
  const progress = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.6));
  const [left, top, width, height] = region;
  const corner = Math.min(18, width / 4, height / 4);
  const x = left + width * progress;
  const bottom = top + height;
  const right = left + width;
  const marks = `M${left} ${top + corner}v${-corner}h${corner}M${right - corner} ${top}h${corner}v${corner}M${right} ${bottom - corner}v${corner}h${-corner}M${left + corner} ${bottom}h${-corner}v${-corner}`;

  return (
    <svg width={w} height={h} viewBox="0 0 200 120" fill="none">
      <rect x={left} y={top} width={width * progress} height={height} fill={palette.accent} opacity={0.16} />
      <path d={marks} stroke={palette.ink} strokeWidth={2} />
      <path d={`M${x} ${top}v${height}`} stroke={palette.accent} strokeWidth={2.4} />
    </svg>
  );
}
