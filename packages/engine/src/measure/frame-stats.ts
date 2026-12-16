import { decodePng, rgbaToGrayBuffer } from "./png-codec.js";

export type PixelBox = [number, number, number, number];

/**
 * Measure single-frame luma range (`YMAX - YMIN`, 0..255) using pure Node PNG decoding.
 * Throws if the PNG cannot be decoded so blank frames never silently slip through.
 */
export function measureImageContrast(pngPath: string, _ffmpegPath?: string): number {
  let decoded;
  try {
    decoded = decodePng(pngPath);
  } catch (err) {
    throw new Error(
      `Failed to measure image contrast for ${pngPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const gray = rgbaToGrayBuffer(decoded.rgba, decoded.width, decoded.height);
  if (gray.length === 0) {
    throw new Error(`Failed to measure image contrast for ${pngPath}: empty image.`);
  }
  let min = 255;
  let max = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return max - min;
}

/**
 * Decode a PNG frame to a raw `width * height` 8-bit grayscale buffer for WCAG text contrast sampling.
 * Pure Node implementation (zero ffmpeg subprocess dependency). Returns null if decoding fails.
 */
export function readGrayBuffer(pngPath: string, _ffmpegPath?: string): Buffer | null {
  try {
    const decoded = decodePng(pngPath);
    return rgbaToGrayBuffer(decoded.rgba, decoded.width, decoded.height);
  } catch {
    return null;
  }
}

function relativeLuminanceByte(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Estimate WCAG contrast ratio between text foreground and its immediate background
 * using the 50th percentile (background) vs extreme 3rd/97th percentile (glyph strokes).
 */
export function computeWcagContrastRatio(
  gray: Uint8Array,
  width: number,
  height: number,
  boxes: PixelBox[],
): number | null {
  const samples: number[] = [];
  for (const [x, y, w, h] of boxes) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(width, Math.round(x + w));
    const y1 = Math.min(height, Math.round(y + h));
    const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    if (area <= 0) continue;
    const step = Math.max(1, Math.floor(Math.sqrt(area / 4000)));
    for (let yy = y0; yy < y1; yy += step) {
      const rowOffset = yy * width;
      for (let xx = x0; xx < x1; xx += step) {
        const idx = rowOffset + xx;
        if (idx >= 0 && idx < gray.length) {
          samples.push(gray[idx]);
        }
      }
    }
  }
  if (samples.length < 20) return null;
  samples.sort((a, b) => a - b);
  const at = (p: number) => samples[Math.min(samples.length - 1, Math.floor(p * samples.length))];
  const median = at(0.5);
  const lo = at(0.03);
  const hi = at(0.97);
  const fg = hi - median >= median - lo ? hi : lo;
  const lumA = relativeLuminanceByte(median);
  const lumB = relativeLuminanceByte(fg);
  const ratio = (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
  return Math.round(ratio * 10) / 10;
}

export interface MultiFrameMotionResult {
  ok: boolean;
  blank: boolean;
  staticVideo: boolean;
  maxContrast: number;
  maxStdDev: number;
  maxFrameDiff: number;
  reasons: string[];
}

/**
 * Pure pixel-level blank & static-video detector across grayscale frame buffers.
 */
export function evaluateMultiFrameMotion(
  frames: readonly Uint8Array[],
  options: { minContrast?: number; minStdDev?: number; minFrameDiff?: number } = {},
): MultiFrameMotionResult {
  const minContrast = options.minContrast ?? 18;
  const minStdDev = options.minStdDev ?? 4;
  const minFrameDiff = options.minFrameDiff ?? 0.6;

  if (frames.length < 2) {
    return {
      ok: false,
      blank: true,
      staticVideo: true,
      maxContrast: 0,
      maxStdDev: 0,
      maxFrameDiff: 0,
      reasons: ["Fewer than 2 sample frames were available for motion analysis."],
    };
  }

  let maxContrast = 0;
  let maxStdDev = 0;
  for (const buf of frames) {
    if (!buf.length) continue;
    let min = 255;
    let max = 0;
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = buf[i];
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    const mean = sum / buf.length;
    let sq = 0;
    for (let i = 0; i < buf.length; i++) {
      const d = buf[i] - mean;
      sq += d * d;
    }
    const std = Math.sqrt(sq / buf.length);
    if (max - min > maxContrast) maxContrast = max - min;
    if (std > maxStdDev) maxStdDev = std;
  }

  let maxFrameDiff = 0;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1];
    const b = frames[i];
    const len = Math.min(a.length, b.length);
    if (!len) continue;
    let diff = 0;
    for (let j = 0; j < len; j++) diff += Math.abs(a[j] - b[j]);
    const mad = diff / len;
    if (mad > maxFrameDiff) maxFrameDiff = mad;
  }

  const blank = maxContrast < minContrast || maxStdDev < minStdDev;
  const staticVideo = maxFrameDiff < minFrameDiff;
  const reasons: string[] = [];
  if (blank) {
    reasons.push(
      `Frame appears blank or flat solid color (contrast ${maxContrast.toFixed(1)}, stdDev ${maxStdDev.toFixed(1)}).`,
    );
  }
  if (staticVideo) {
    reasons.push(
      `Shot appears completely static across sampled frames (max mean pixel diff ${maxFrameDiff.toFixed(2)} < ${minFrameDiff}).`,
    );
  }

  return {
    ok: !blank && !staticVideo,
    blank,
    staticVideo,
    maxContrast: Number(maxContrast.toFixed(1)),
    maxStdDev: Number(maxStdDev.toFixed(2)),
    maxFrameDiff: Number(maxFrameDiff.toFixed(2)),
    reasons,
  };
}
