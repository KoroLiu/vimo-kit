import fs from "node:fs";
import path from "node:path";
import { AssetKeySchema, AssetMetaSchema, type AssetMeta } from "@vimo-kit/schema";
import { probeMedia, runFfmpeg } from "../ffmpeg/index.js";
import { assertPathWithinRoot, toRelativePosix } from "./path-guard.js";

export type SupportedImageFormat = "png" | "webp" | "jpeg";

export interface ImageDimensions {
  width: number;
  height: number;
  format: SupportedImageFormat;
}

/**
 * Pure-JS image header inspector for PNG, WebP, and JPEG (falls back to ffprobe if needed).
 */
export function inspectImageDimensions(filePath: string): ImageDimensions {
  const buf = fs.readFileSync(filePath);

  // PNG: 8-byte signature + IHDR chunk (width @ 16, height @ 20)
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
      format: "png",
    };
  }

  // WebP: RIFF....WEBP + VP8 / VP8L / VP8X
  if (
    buf.length >= 30 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { width, height, format: "webp" };
    }
    if (chunk === "VP8 " && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return { width, height, format: "webp" };
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      return { width, height, format: "webp" };
    }
  }

  // JPEG: SOI (FF D8) + SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      offset += 2;
      if (marker === 0xd9 || marker === 0xda) break;
      const len = buf.readUInt16BE(offset);
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (offset + 7 <= buf.length) {
          const height = buf.readUInt16BE(offset + 3);
          const width = buf.readUInt16BE(offset + 5);
          return { width, height, format: "jpeg" };
        }
      }
      offset += len;
    }
  }

  // Fallback to ffprobe
  const info = probeMedia(filePath);
  if (info.width && info.height) {
    const ext = path.extname(filePath).toLowerCase();
    const format: SupportedImageFormat =
      ext === ".webp" ? "webp" : ext === ".jpg" || ext === ".jpeg" ? "jpeg" : "png";
    return { width: info.width, height: info.height, format };
  }

  throw new Error(`Unsupported or unreadable image file: ${filePath}`);
}

export interface ImportImageOptions {
  projectRoot: string;
  sourcePath: string;
  assetKey: string;
  allowedSourceRoots?: string[];
  assetsDir?: string;
  targetFormat?: SupportedImageFormat;
  label?: string;
  z?: number;
  box?: [number, number, number, number];
}

export interface AssetManifestRecord {
  key: string;
  path: string;
  format: SupportedImageFormat;
  aspectRatio: number;
  meta: AssetMeta;
}

export interface ImportImageResult {
  assetKey: string;
  relativePath: string;
  absolutePath: string;
  format: SupportedImageFormat;
  aspectRatio: number;
  meta: AssetMeta;
  manifestPath: string;
}

/**
 * Primary agent-native image workflow:
 * Validates source image inside allowed roots, inspects dimensions, normalizes to PNG/WebP/JPEG,
 * copies into `<projectRoot>/assets/`, and updates `<projectRoot>/assets/manifest.json` for `<SubjectImage />`.
 */
export function importImage(options: ImportImageOptions): ImportImageResult {
  const assetKey = AssetKeySchema.parse(options.assetKey);
  const allowedRoots = [options.projectRoot, ...(options.allowedSourceRoots ?? [])];
  const safeSource = assertPathWithinRoot(options.sourcePath, allowedRoots, "image.sourcePath");
  if (!fs.existsSync(safeSource)) {
    throw new Error(`Source image file does not exist: ${safeSource}`);
  }

  const assetsSubdir = options.assetsDir ?? "assets";
  const safeAssetsDir = assertPathWithinRoot(
    path.isAbsolute(assetsSubdir)
      ? assetsSubdir
      : path.join(options.projectRoot, assetsSubdir),
    options.projectRoot,
    "assetsDir",
  );
  fs.mkdirSync(safeAssetsDir, { recursive: true });

  const inspected = inspectImageDimensions(safeSource);
  const outFormat: SupportedImageFormat = options.targetFormat ?? inspected.format;
  const outExt = outFormat === "jpeg" ? "jpg" : outFormat;
  const destPath = assertPathWithinRoot(
    path.join(safeAssetsDir, `${assetKey}.${outExt}`),
    options.projectRoot,
    "image.destPath",
  );

  if (outFormat === inspected.format) {
    if (path.resolve(safeSource) !== path.resolve(destPath)) {
      fs.copyFileSync(safeSource, destPath);
    }
  } else {
    runFfmpeg(["-i", safeSource, "-frames:v", "1", destPath], {
      label: `convert-image-${outFormat}`,
    });
  }

  const finalDim = inspectImageDimensions(destPath);
  const meta: AssetMeta = AssetMetaSchema.parse({
    w: finalDim.width,
    h: finalDim.height,
    ...(options.box ? { box: options.box } : {}),
    ...(options.z !== undefined ? { z: options.z } : {}),
    ...(options.label ? { label: options.label } : {}),
  });

  const relativePath = toRelativePosix(destPath, options.projectRoot);
  const aspectRatio = Math.round((finalDim.width / finalDim.height) * 1000) / 1000;

  const manifestPath = path.join(safeAssetsDir, "manifest.json");
  let manifest: { assets: Record<string, AssetManifestRecord> } = { assets: {} };
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
        assets?: Record<string, AssetManifestRecord>;
      };
      if (parsed && typeof parsed.assets === "object" && parsed.assets !== null) {
        manifest = { assets: parsed.assets };
      }
    } catch {
      manifest = { assets: {} };
    }
  }

  manifest.assets[assetKey] = {
    key: assetKey,
    path: relativePath,
    format: outFormat,
    aspectRatio,
    meta,
  };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  return {
    assetKey,
    relativePath,
    absolutePath: destPath,
    format: outFormat,
    aspectRatio,
    meta,
    manifestPath,
  };
}
