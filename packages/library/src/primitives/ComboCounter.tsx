import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  contractFont,
  fontWeight,
  radius,
  useContract,
  type Palette,
} from "@vimo-kit/runtime/public";

export interface ComboNumberProps {
  /** Hit timestamps in seconds. */
  times: number[];
  x: number;
  y: number;
  fontSize?: number;
  prefix?: string;
  /** Number of heat-meter cells (defaults to `times.length`). */
  cells?: number;
  palette: Palette;
}

/** Arcade-style combo hit counter with escalating scale, punch recoil, and heat gauge cells. */
export const ComboNumber: React.FC<ComboNumberProps> = ({
  times,
  x,
  y,
  fontSize = 150,
  prefix = "x",
  cells,
  palette,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = fps / 30;
  const n = times.filter((s) => frame >= s * fps).length;
  const lastFrame = n > 0 ? times[n - 1] * fps : -1e9;
  const t = (frame - lastFrame) / k;
  const bounce = Math.max(0, Math.min(1, contract.motion.bounce));
  const pulse = n > 0 ? Math.exp(-t / 2.4) : 0;
  const size = fontSize * (1 + (0.4 * Math.max(0, n - 1)) / Math.max(1, times.length - 1));
  const tilt = (n % 2 ? -6 : 6) * pulse * (0.4 + 0.6 * bounce);
  const cellCount = cells ?? times.length;

  return (
    <div style={{ position: "absolute", left: x, top: y }}>
      <div
        style={{
          font: `italic ${fontWeight(contract, 900)} ${size}px ${contractFont(contract, palette, "number")}`,
          lineHeight: 1,
          color: n > 0 ? palette.accent : palette.muted,
          opacity: n > 0 ? 1 : 0.45,
          transform: `scale(${1 + 0.35 * pulse * (0.5 + 0.5 * bounce)}) rotate(${tilt}deg)`,
          transformOrigin: "20% 80%",
          whiteSpace: "nowrap",
        }}
      >
        {prefix}
        {n}
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
        {Array.from({ length: cellCount }, (_, i) => {
          const lit =
            i < n
              ? interpolate(frame, [times[i] * fps, times[i] * fps + 4 * k], [0, 1], CLAMP)
              : 0;
          return (
            <div
              key={i}
              style={{
                width: fontSize * 0.45,
                height: fontSize * 0.1,
                borderRadius: radius(contract, 4),
                background: palette.muted,
                opacity: 0.3,
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  borderRadius: radius(contract, 4),
                  background: palette.accent,
                  opacity: lit,
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface FloatingTextProps {
  text: string;
  /** Spawn time in seconds. */
  at: number;
  x: number;
  y: number;
  fontSize?: number;
  color?: string;
  palette: Palette;
}

/** Impact popup text that punches in at 1.45x scale, floats upward, and fades out. */
export const FloatingText: React.FC<FloatingTextProps> = ({
  text,
  at,
  x,
  y,
  fontSize = 72,
  color,
  palette,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = fps / 30;
  const f0 = at * fps;
  if (frame < f0) return null;

  const scale = interpolate(frame, [f0, f0 + 5 * k], [1.45, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const rise = interpolate(frame, [f0, f0 + 16 * k], [0, 150], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const opacity = interpolate(frame, [f0 + 4 * k, f0 + 16 * k], [1, 0], CLAMP);
  if (opacity <= 0) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y - rise,
        transform: `translate(-50%, -50%) scale(${scale})`,
        opacity,
        whiteSpace: "nowrap",
        font: `italic ${fontWeight(contract, 900)} ${fontSize}px ${contractFont(contract, palette, "number")}`,
        color: color ?? palette.accent3,
      }}
    >
      {text}
    </div>
  );
};
