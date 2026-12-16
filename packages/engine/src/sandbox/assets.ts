import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DATA_URI_RE = /^data:image\/(png|webp|jpeg);base64,([A-Za-z0-9+/=\s]+)$/i;
const ALLOWED_IMAGE_EXTS = new Set([".png", ".webp", ".jpeg", ".jpg"]);
const DEFAULT_MAX_ASSET_BYTES = 20 * 1024 * 1024;

/**
 * Safely resolve `relativePath` strictly inside `projectRoot`.
 * Rejects absolute paths, null bytes, `..` traversal, and symlinks escaping `projectRoot`.
 */
export function resolveSafeProjectPath(projectRoot: string, relativePath: string): string {
  if (!projectRoot || typeof projectRoot !== "string") {
    throw new Error("projectRoot is required to resolve project files safely.");
  }
  if (!relativePath || typeof relativePath !== "string") {
    throw new Error("Asset or code file path must be a non-empty string.");
  }
  if (relativePath.includes("\0")) {
    throw new Error(`Invalid null byte in path: "${relativePath}"`);
  }
  if (path.isAbsolute(relativePath) || /^[A-Za-z]:/.test(relativePath)) {
    throw new Error(`Absolute paths are forbidden; use a path relative to projectRoot: "${relativePath}"`);
  }

  const normalized = relativePath.replace(/\\/g, "/");
  const segments = normalized.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === "..")) {
    throw new Error(`Path traversal ("..") is forbidden: "${relativePath}"`);
  }

  const realRoot = fs.realpathSync(path.resolve(projectRoot));
  const candidate = path.resolve(realRoot, ...segments);
  if (!fs.existsSync(candidate)) {
    throw new Error(`File not found inside projectRoot: "${relativePath}"`);
  }
  const realCandidate = fs.realpathSync(candidate);
  const rel = path.relative(realRoot, realCandidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path escapes projectRoot (possibly via symlink): "${relativePath}"`);
  }
  const stat = fs.statSync(realCandidate);
  if (!stat.isFile()) {
    throw new Error(`Resolved path is not a regular file: "${relativePath}"`);
  }
  return realCandidate;
}

function detectImageExtFromMagic(buf: Buffer): "png" | "jpeg" | "webp" | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpeg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export interface StageShotAssetsOptions {
  projectRoot?: string;
  maxAssetBytes?: number;
}

export interface StagedShotAssets {
  /** Temp directory holding staged image files (or null when no assets exist). */
  assetsDir: string | null;
  /** Random nonce isolating this invocation's `/public/__shot_assets__/<nonce>/` route. */
  assetNonce: string | null;
  count: number;
  /** Build rewritten `assets` map pointing at the exact local bundle server port. */
  rewriteAssetsForPort: (port: number) => Record<string, string>;
  /** Remove the scoped temporary directory. Safe to call multiple times. */
  cleanup: () => Promise<void>;
}

/**
 * Copy project-relative image files and decode base64 image data URIs into a per-invocation
 * scoped temporary directory so the hardened exact-port bundle server can serve them safely
 * without granting headless Chrome arbitrary filesystem or wildcard-port access.
 */
export function stageShotAssets(
  assets: Record<string, string> | undefined,
  options: StageShotAssetsOptions = {},
): StagedShotAssets {
  if (!assets || Object.keys(assets).length === 0) {
    return {
      assetsDir: null,
      assetNonce: null,
      count: 0,
      rewriteAssetsForPort: () => ({}),
      cleanup: async () => {},
    };
  }

  const maxBytes = options.maxAssetBytes ?? DEFAULT_MAX_ASSET_BYTES;
  const assetNonce = crypto.randomBytes(12).toString("hex");
  const assetsDir = fs.mkdtempSync(path.join(os.tmpdir(), `vimo-assets-${assetNonce.slice(0, 8)}-`));
  const fileByKey = new Map<string, string>();

  try {
    let idx = 0;
    for (const [key, value] of Object.entries(assets)) {
      if (typeof value !== "string" || !value.trim()) {
        throw new Error(`Invalid empty asset URL for key "${key}"`);
      }

      const dataMatch = DATA_URI_RE.exec(value);
      if (dataMatch) {
        const declaredExt = dataMatch[1].toLowerCase() as "png" | "webp" | "jpeg";
        const buf = Buffer.from(dataMatch[2], "base64");
        if (buf.length === 0 || buf.length > maxBytes) {
          throw new Error(`Decoded data URI asset "${key}" size (${buf.length} bytes) exceeds limit.`);
        }
        const detected = detectImageExtFromMagic(buf);
        const ext = detected ?? declaredExt;
        const fileName = `${idx}.${ext}`;
        fs.writeFileSync(path.join(assetsDir, fileName), buf);
        fileByKey.set(key, fileName);
        idx++;
        continue;
      }

      if (/^(?:https?:|file:|data:|javascript:|blob:)/i.test(value)) {
        throw new Error(
          `Disallowed asset URL scheme for key "${key}": only base64 image data URIs or project-relative image paths are allowed.`,
        );
      }

      const projectRoot = options.projectRoot ?? process.cwd();
      const safeFile = resolveSafeProjectPath(projectRoot, value);
      const rawExt = path.extname(safeFile).toLowerCase();
      if (!ALLOWED_IMAGE_EXTS.has(rawExt)) {
        throw new Error(`Unsupported image extension "${rawExt}" for asset "${key}"`);
      }
      const stat = fs.statSync(safeFile);
      if (stat.size === 0 || stat.size > maxBytes) {
        throw new Error(`Asset file "${value}" size (${stat.size} bytes) exceeds limit.`);
      }
      const buf = fs.readFileSync(safeFile);
      const detected = detectImageExtFromMagic(buf);
      if (!detected) {
        throw new Error(`Asset file "${value}" does not have valid PNG/JPEG/WebP magic bytes.`);
      }
      const fileName = `${idx}.${detected}`;
      fs.writeFileSync(path.join(assetsDir, fileName), buf);
      fileByKey.set(key, fileName);
      idx++;
    }
  } catch (err) {
    fs.rmSync(assetsDir, { recursive: true, force: true });
    throw err;
  }

  let cleaned = false;
  return {
    assetsDir,
    assetNonce,
    count: fileByKey.size,
    rewriteAssetsForPort(port: number): Record<string, string> {
      const out: Record<string, string> = {};
      for (const [key, fileName] of fileByKey) {
        out[key] = `http://127.0.0.1:${port}/public/__shot_assets__/${assetNonce}/${fileName}`;
      }
      return out;
    },
    async cleanup(): Promise<void> {
      if (cleaned) return;
      cleaned = true;
      fs.rmSync(assetsDir, { recursive: true, force: true });
    },
  };
}
