import type { Palette } from "@vimo-kit/runtime/public";

export interface DitherRevealProps {
  w: number;
  h: number;
  palette: Palette;
  /** Reveal progress in [0, 1], scanning top-to-bottom across rows. */
  progress?: number;
  /** 44 columns x 24 rows in row-major order, each luminance value in [0, 1]. Defaults to a wave gradient. */
  luminance?: readonly number[];
}

/**
 * Quantizes a luminance grid row-by-row into a 1-bit dot matrix using Atkinson error diffusion across 6 neighbors.
 */
export function DitherReveal({
  w,
  h,
  palette,
  progress: raw = 1,
  luminance,
}: DitherRevealProps) {
  const progress = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 1));
  const cols = 44;
  const rows = 24;
  const values = Array.from({ length: cols * rows }, (_, i) => {
    const x = (i % cols) / (cols - 1);
    const y = Math.floor(i / cols) / (rows - 1);
    const sample = luminance?.[i];
    return typeof sample === "number" && Number.isFinite(sample)
      ? Math.min(1, Math.max(0, sample))
      : Math.min(1, Math.max(0, 0.08 + 0.95 * x - 0.23 * Math.cos(y * Math.PI * 2)));
  });

  let dots = "";
  const kernel: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [2, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [0, 2],
  ];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const index = y * cols + x;
      const bit = values[index] >= 0.5 ? 1 : 0;
      const error = (values[index] - bit) / 8;
      if (bit && y < progress * rows) {
        dots += `M${x} ${y}h1v1h-1Z`;
      }
      for (const [dx, dy] of kernel) {
        if (x + dx >= 0 && x + dx < cols && y + dy < rows) {
          values[(y + dy) * cols + x + dx] += error;
        }
      }
    }
  }

  return (
    <svg width={w} height={h} viewBox={`0 0 ${cols} ${rows}`} shapeRendering="crispEdges">
      <path fill={palette.accent} d={dots} />
    </svg>
  );
}
