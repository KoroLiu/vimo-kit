import type { Palette } from "@vimo-kit/runtime/public";

export interface MullionJoinProps {
  w: number;
  h: number;
  palette: Palette;
  /** Closure progress in [0, 1] controlling stroke draw-on and the central keystone dot. */
  closure?: number;
}

/**
 * Traces arched window mullions in staggered segments and seals the intersection with an accent node.
 */
export function MullionJoin({
  w,
  h,
  palette,
  closure: raw = 0.5,
}: MullionJoinProps) {
  const closure = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const paths = [
    "M20 101V65Q24 34 62 15Q100 35 100 65V101",
    "M100 101V65Q103 34 139 15Q178 34 180 65V101",
    "M21 101H180",
    "M61 100V57Q78 59 100 74Q119 58 139 57V100",
  ];

  return (
    <svg width={w} height={h} viewBox="0 0 200 120" fill="none">
      {paths.map((d, i) => (
        <path
          key={d}
          d={d}
          stroke={palette.ink}
          strokeWidth={3}
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - Math.min(1, Math.max(0, closure * 3.1 - i * 0.65))}
        />
      ))}
      <circle cx="100" cy="74" r={5 * Math.max(0, (closure - 0.8) * 5)} fill={palette.accent} />
    </svg>
  );
}
