import type { ReactNode } from "react";
import type { Palette } from "@vimo-kit/runtime/public";

export interface EraserSmudgeProps {
  w: number;
  h: number;
  palette?: Palette;
  /** Erase progress in [0, 1], wiping from right to left with a jagged chalk-dust edge. */
  erase?: number;
  children: ReactNode;
}

/**
 * Clips child content along a jagged eraser sweep edge so it fades out with chalk-smudge streaks.
 */
export function EraserSmudge({
  w,
  h,
  erase: raw = 0.5,
  children,
}: EraserSmudgeProps) {
  const erase = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const edge = (1 - erase) * 108 - 4;
  const teeth = Array.from(
    { length: 17 },
    (_, i) => `${Math.min(100, Math.max(0, edge + ((i * 19) % 8) - 4))}% ${i * 6.25}%`,
  );

  return (
    <div style={{ width: w, height: h, clipPath: `polygon(0 0,${teeth.join(",")},0 100%)` }}>
      {children}
    </div>
  );
}
