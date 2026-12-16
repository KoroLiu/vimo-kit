import type { Palette } from "@vimo-kit/runtime/public";

export interface WindowLightsSequenceProps {
  w: number;
  h: number;
  palette: Palette;
  /** Extinction progress in [0, 1]. */
  progress?: number;
  /** Number of lit window cells in [1, 30]. */
  windows?: number;
}

/**
 * Sequentially dims a row of illuminated window panes, holding the final pane briefly before it goes dark.
 */
export function WindowLightsSequence({
  w,
  h,
  palette,
  progress: raw = 0.5,
  windows = 8,
}: WindowLightsSequenceProps) {
  const progress = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const count = Math.max(1, Math.min(30, Math.round(windows)));
  const stride = 168 / count;

  return (
    <svg width={w} height={h} viewBox="0 0 200 120">
      <path d="M10 27H190V91H10Z" fill={palette.surface} stroke={palette.ink} />
      {Array.from({ length: count }, (_, i) => {
        const t = i === count - 1 ? 0.89 : (i / count) * 0.81;
        const light = 1 - Math.max(0, Math.min(1, (progress - t) / 0.1));
        return (
          <rect
            key={i}
            x={16 + stride * i}
            y={43}
            width={stride * 0.7}
            height={29}
            fill={palette.accent}
            opacity={0.09 + 0.91 * light}
          />
        );
      })}
    </svg>
  );
}
