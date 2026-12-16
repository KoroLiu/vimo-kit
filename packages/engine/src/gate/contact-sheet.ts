import fs from "node:fs";
import path from "node:path";
import type { AspectRatio, SentenceCue } from "@vimo-kit/schema";
import { decodePng, encodeRgbaPng, type DecodedPng } from "../measure/png-codec.js";

const DIMENSIONS: Record<AspectRatio, [number, number]> = {
  "16:9": [1920, 1080],
  "9:16": [1080, 1920],
};

/**
 * Pick evenly-spaced frame indices for a contact sheet (default 36 frames for 6x6 grid),
 * avoiding the very first/last fade frames when enough frames exist.
 */
export function pickGateFrames(
  durationInFrames: number,
  fps: number,
  sampleSeconds?: number[],
  targetCount = 36,
): number[] {
  const maxFrame = Math.max(0, durationInFrames - 1);
  if (Array.isArray(sampleSeconds) && sampleSeconds.length > 0) {
    return [
      ...new Set(
        sampleSeconds
          .slice(0, Math.max(1, targetCount))
          .map((sec) => Math.min(maxFrame, Math.max(0, Math.round(Number(sec) * fps)))),
      ),
    ].sort((a, b) => a - b);
  }

  const count = Math.max(1, Math.min(targetCount, durationInFrames));
  if (count === 1) return [Math.floor(durationInFrames / 2)];

  const edge =
    durationInFrames > count + 4
      ? Math.min(Math.round(fps * 0.15), Math.floor(durationInFrames / 12))
      : 0;
  const start = Math.min(maxFrame, edge);
  const end = Math.max(start, maxFrame - edge);
  const picked: number[] = [];

  for (let i = 0; i < count; i++) {
    const f = Math.round(start + ((end - start) * i) / (count - 1));
    if (picked.length === 0 || f !== picked[picked.length - 1]) {
      picked.push(f);
    }
  }
  return picked;
}

/**
 * Pick up to `maxFrames` (default 6) key narrative moments for fine DOM/pixel layout measurement:
 * opening after fade-in, ~0.8s after each sentence start, and closing before fade-out.
 */
export function pickFineSampleFrames(
  durationInFrames: number,
  fps: number,
  sentences: readonly SentenceCue[] = [],
  maxFrames = 6,
): number[] {
  const edge = Math.min(Math.round(fps * 0.5), Math.floor(durationInFrames / 4));
  const last = Math.max(0, durationInFrames - 1 - edge);
  const sentenceFrames = sentences.map((s) =>
    Math.round(Math.min(s.start + 0.8, Math.max(s.start, s.end)) * fps),
  );
  const all = [edge, ...sentenceFrames, last]
    .map((f) => Math.min(last, Math.max(edge, f)))
    .sort((a, b) => a - b);

  const deduped: number[] = [];
  for (const f of all) {
    if (deduped.length === 0 || f - deduped[deduped.length - 1] >= fps * 0.3) {
      deduped.push(f);
    }
  }
  if (deduped.length === 0) return [Math.floor(durationInFrames / 2)];
  if (deduped.length <= maxFrames) return deduped;

  const inner = deduped.slice(1, -1);
  const keepInner = Math.max(0, maxFrames - 2);
  const chosen = Array.from({ length: keepInner }, (_, i) => {
    const idx = Math.round((i * (inner.length - 1)) / Math.max(1, keepInner - 1));
    return inner[idx];
  });
  return [...new Set([deduped[0], ...chosen, deduped[deduped.length - 1]])].sort((a, b) => a - b);
}

/**
 * Bilinear downscale of an RGBA image to `dstW x dstH` (with 2x2 supersampling when shrinking strongly).
 */
function resizeRgba(src: DecodedPng, dstW: number, dstH: number): Uint8Array {
  const out = new Uint8Array(dstW * dstH * 4);
  const sx = src.width / dstW;
  const sy = src.height / dstH;
  const srcRgba = src.rgba;
  const srcW = src.width;
  const srcH = src.height;

  for (let y = 0; y < dstH; y++) {
    const fy = (y + 0.5) * sy - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(fy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const wy = Math.max(0, Math.min(1, fy - y0));
    const wy0 = 1 - wy;

    for (let x = 0; x < dstW; x++) {
      const fx = (x + 0.5) * sx - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(fx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const wx = Math.max(0, Math.min(1, fx - x0));
      const wx0 = 1 - wx;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      const w00 = wx0 * wy0;
      const w10 = wx * wy0;
      const w01 = wx0 * wy;
      const w11 = wx * wy;

      const dstIdx = (y * dstW + x) * 4;
      out[dstIdx] = Math.round(
        srcRgba[i00] * w00 + srcRgba[i10] * w10 + srcRgba[i01] * w01 + srcRgba[i11] * w11,
      );
      out[dstIdx + 1] = Math.round(
        srcRgba[i00 + 1] * w00 +
          srcRgba[i10 + 1] * w10 +
          srcRgba[i01 + 1] * w01 +
          srcRgba[i11 + 1] * w11,
      );
      out[dstIdx + 2] = Math.round(
        srcRgba[i00 + 2] * w00 +
          srcRgba[i10 + 2] * w10 +
          srcRgba[i01 + 2] * w01 +
          srcRgba[i11 + 2] * w11,
      );
      out[dstIdx + 3] = Math.round(
        srcRgba[i00 + 3] * w00 +
          srcRgba[i10 + 3] * w10 +
          srcRgba[i01 + 3] * w01 +
          srcRgba[i11 + 3] * w11,
      );
    }
  }
  return out;
}

function alphaCompositeOver(dst: Uint8Array, overlay: Uint8Array): void {
  const len = Math.min(dst.length, overlay.length);
  for (let i = 0; i < len; i += 4) {
    const sa = overlay[i + 3] / 255;
    if (sa <= 0) continue;
    if (sa >= 1) {
      dst[i] = overlay[i];
      dst[i + 1] = overlay[i + 1];
      dst[i + 2] = overlay[i + 2];
      dst[i + 3] = 255;
      continue;
    }
    const inv = 1 - sa;
    dst[i] = Math.round(overlay[i] * sa + dst[i] * inv);
    dst[i + 1] = Math.round(overlay[i + 1] * sa + dst[i + 1] * inv);
    dst[i + 2] = Math.round(overlay[i + 2] * sa + dst[i + 2] * inv);
    dst[i + 3] = 255;
  }
}

export interface BuildContactSheetOptions {
  framePaths: readonly string[];
  aspect: AspectRatio;
  outputPath: string;
  /** Optional transparent 6x6 coordinate grid PNG overlaid onto each tile. */
  gridOverlayPath?: string | null;
  /** Columns in the contact sheet (defaults to 6 when >=16 frames, else min(3, count)). */
  cols?: number;
  /** Max longest-edge pixel size of the output contact sheet (default 1560). */
  maxEdgePx?: number;
  /** Unused legacy option retained for backwards compatibility. */
  ffmpegPath?: string;
}

/**
 * Assemble rendered gate frames into a single contact sheet PNG (6x6 grid for 36 frames)
 * using a pure Node.js RGBA compositor + PNG encoder (zero ffmpeg filter dependencies).
 */
export function buildContactSheet(options: BuildContactSheetOptions): string | null {
  const framePaths = options.framePaths.filter((p) => fs.existsSync(p));
  if (framePaths.length === 0) return null;

  try {
    const [W, H] = DIMENSIONS[options.aspect];
    const k = framePaths.length;
    const cols = options.cols ?? (k >= 16 ? 6 : Math.min(3, k));
    const rows = Math.ceil(k / cols);
    const gap = k >= 16 ? 4 : 8;
    const halfGap = Math.floor(gap / 2);
    const maxEdge = options.maxEdgePx ?? 1560;

    const scale = Math.min(
      (maxEdge - cols * gap) / (cols * W),
      (maxEdge - rows * gap) / (rows * H),
    );
    const tileW = Math.max(16, 2 * Math.floor((W * scale) / 2));
    const tileH = Math.max(16, 2 * Math.floor((H * scale) / 2));
    const cellW = tileW + gap;
    const cellH = tileH + gap;
    const outW = cols * cellW;
    const outH = rows * cellH;

    // Fill canvas with neutral 0x808080 gray gutters
    const canvas = new Uint8Array(outW * outH * 4);
    for (let i = 0; i < canvas.length; i += 4) {
      canvas[i] = 0x80;
      canvas[i + 1] = 0x80;
      canvas[i + 2] = 0x80;
      canvas[i + 3] = 0xff;
    }

    let scaledGrid: Uint8Array | null = null;
    if (options.gridOverlayPath && fs.existsSync(options.gridOverlayPath)) {
      const gridPng = decodePng(options.gridOverlayPath);
      scaledGrid = resizeRgba(gridPng, tileW, tileH);
    }

    for (let i = 0; i < k; i++) {
      const decoded = decodePng(framePaths[i]);
      const tile = resizeRgba(decoded, tileW, tileH);
      if (scaledGrid) {
        alphaCompositeOver(tile, scaledGrid);
      }

      const col = i % cols;
      const row = Math.floor(i / cols);
      const dstBaseX = col * cellW + halfGap;
      const dstBaseY = row * cellH + halfGap;
      const tileStride = tileW * 4;

      for (let y = 0; y < tileH; y++) {
        const dstOffset = ((dstBaseY + y) * outW + dstBaseX) * 4;
        const srcOffset = y * tileStride;
        canvas.set(tile.subarray(srcOffset, srcOffset + tileStride), dstOffset);
      }
    }

    const outputPath = path.resolve(options.outputPath);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, encodeRgbaPng(canvas, outW, outH));
    return outputPath;
  } catch {
    return null;
  }
}
