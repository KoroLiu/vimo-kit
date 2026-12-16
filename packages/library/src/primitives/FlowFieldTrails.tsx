import type { Palette } from "@vimo-kit/runtime/public";

export interface FlowFieldTrailsProps {
  w: number;
  h: number;
  palette: Palette;
  /** Animation phase in [0, 1] controlling dash offset along streamlines. */
  phase?: number;
}

/**
 * Short particle trails gliding along curved streamlines to convey directional flow.
 */
export function FlowFieldTrails({
  w,
  h,
  palette,
  phase: raw = 0.35,
}: FlowFieldTrailsProps) {
  const phase = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.35));
  const tracks = Array.from({ length: 12 }, (_, i) => {
    let x = 0;
    let y = 8 + i * 9;
    let d = `M0 ${y}`;
    for (let step = 1; step <= 50; step++) {
      y += 1.5 * Math.sin(x / 33 + y / 29);
      x = step * 4;
      d += `L${x} ${y}`;
    }
    return (
      <g key={i}>
        <path d={d} stroke={palette.muted} strokeWidth={0.6} />
        <path
          d={d}
          pathLength={1}
          stroke={palette.accent}
          strokeWidth={1.8}
          strokeDasharray="0.06 0.19"
          strokeDashoffset={-phase - i * 0.037}
        />
      </g>
    );
  });

  return (
    <svg width={w} height={h} viewBox="0 0 200 120" fill="none">
      {tracks}
    </svg>
  );
}
