import { useCurrentFrame, useVideoConfig } from "remotion";
import type { Palette } from "@vimo-kit/runtime/public";

export interface SpeedLinesProps {
  w: number;
  h: number;
  palette: Palette;
  /** Signed vertical speed in [-1, 1]; sign controls direction and magnitude controls opacity and velocity. */
  speed?: number;
}

/**
 * Vertical speed lines streaking in the opposite direction of rapid vertical motion.
 */
export function SpeedLines({
  w,
  h,
  palette,
  speed: raw = 0.7,
}: SpeedLinesProps) {
  const speed = Math.max(-1, Math.min(1, Number.isFinite(raw) ? raw : 0.7));
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const lines = Array.from({ length: 22 }, (_, i) => {
    const x = (i * 67 + 7) % 200;
    const len = 8 + ((i * 13) % 31);
    const offset = (i * 47 - (frame / fps) * speed * 139) % (120 + len);
    const y = ((offset + 120 + len) % (120 + len)) - len;
    return <path key={i} d={`M${x} ${y}v${len}`} strokeWidth={0.5 + (i % 3) * 0.5} />;
  });

  return (
    <svg width={w} height={h} viewBox="0 0 200 120" stroke={palette.accent} opacity={Math.abs(speed)}>
      {lines}
    </svg>
  );
}
