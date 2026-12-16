import React from "react";
import { random, useCurrentFrame, useVideoConfig } from "remotion";
import type { Palette } from "@vimo-kit/runtime/public";
import { Graphic } from "./Graphic";
import type { ShapeLayer, VectorShape } from "./types";

/** Smooth cosine-interpolated deterministic noise sampled at 8 Hz. */
const waveNoise = (key: string, seconds: number): number => {
  const step = seconds * 8;
  const a = Math.floor(step);
  const t = (1 - Math.cos((step - a) * Math.PI)) / 2;
  return random(`${key}-${a}`) * (1 - t) + random(`${key}-${a + 1}`) * t;
};

export interface WaveformShapeOptions {
  /** Number of vertical bars (default 32). */
  bars?: number;
  /** Loudness / amplitude multiplier in 0..1 (default 1). */
  level?: number;
  seed?: number;
}

/** Build a symmetrical audio waveform VectorShape at timestamp `seconds`. */
export function waveformShape(
  seconds: number,
  { bars = 32, level = 1, seed = 1 }: WaveformShapeOptions = {},
): VectorShape {
  const layers: ShapeLayer[] = [];
  const clampedLevel = Math.max(0, Math.min(1, level));
  for (let i = 0; i < bars; i++) {
    const envelope = Math.sin((Math.PI * (i + 0.5)) / bars);
    const n = waveNoise(`waveform-${seed}-${i}`, seconds);
    const barH = Math.max(4, 96 * envelope * (0.25 + 0.75 * n) * clampedLevel);
    const x = i * 10 + 2.5;
    layers.push({
      role: i % 7 === 3 ? "accent" : "fill",
      d: `M${x} ${50 - barH / 2}h5v${barH}h-5z`,
    });
  }
  return { viewBox: [0, 0, bars * 10, 100], strokeWidth: 1, layers };
}

export interface WaveformPartProps {
  width: number;
  height: number;
  palette: Palette;
  /** Loudness / amplitude multiplier in 0..1 (e.g. 1 while speaking, 0.15 on pause). */
  level?: number;
  bars?: number;
  progress?: number;
  seed?: number;
  style?: React.CSSProperties;
}

/** Style-aware animated voice waveform bars rendered through the active theme's `graphic` DrawSlot. */
export function WaveformPart({
  width,
  height,
  palette,
  level = 1,
  bars,
  progress = 1,
  seed = 1,
  style,
}: WaveformPartProps) {
  const seconds = useCurrentFrame() / useVideoConfig().fps;
  return (
    <div style={{ position: "relative", width, height, ...style }}>
      <Graphic
        shape={waveformShape(seconds, { bars, level, seed })}
        width={width}
        height={height}
        progress={progress}
        palette={palette}
        seed={seed}
      />
    </div>
  );
}
