import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

export interface BinaryResolution {
  path: string;
  source: "env" | "path" | "remotion-compositor";
  version: string | null;
}

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const COMPOSITOR_CANDIDATES: Record<string, string[]> = {
  "win32:x64": ["@remotion/compositor-win32-x64-msvc"],
  "darwin:arm64": ["@remotion/compositor-darwin-arm64"],
  "darwin:x64": ["@remotion/compositor-darwin-x64"],
  "linux:x64": [
    "@remotion/compositor-linux-x64-gnu",
    "@remotion/compositor-linux-x64-musl",
  ],
  "linux:arm64": [
    "@remotion/compositor-linux-arm64-gnu",
    "@remotion/compositor-linux-arm64-musl",
  ],
};

let cachedFfmpeg: BinaryResolution | null = null;
let cachedFfprobe: BinaryResolution | null = null;
let cachedFilterFlag: "-/filter_complex" | "-filter_complex_script" | null = null;

function isExecutableBinary(candidate: string): boolean {
  try {
    const res = spawnSync(candidate, ["-version"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 8000,
    });
    return res.status === 0;
  } catch {
    return false;
  }
}

function readBinaryVersion(candidate: string): string | null {
  try {
    const res = spawnSync(candidate, ["-version"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 8000,
    });
    if (res.status !== 0) return null;
    const firstLine = (res.stdout || "").split(/\r?\n/)[0]?.trim() || "";
    const m = firstLine.match(/version\s+([^\s]+)/i);
    return m ? m[1] : firstLine || null;
  } catch {
    return null;
  }
}

function findRemotionCompositorBinary(binaryBase: "ffmpeg" | "ffprobe"): string | null {
  const exeName = process.platform === "win32" ? `${binaryBase}.exe` : binaryBase;
  const key = `${process.platform}:${process.arch}`;
  const candidates = COMPOSITOR_CANDIDATES[key] ?? [];

  for (const pkgName of candidates) {
    try {
      const pkgJson = require.resolve(`${pkgName}/package.json`);
      const binPath = path.join(path.dirname(pkgJson), exeName);
      if (fs.existsSync(binPath)) return binPath;
    } catch {
      // Fall through to filesystem walk.
    }
  }

  // Walk upward from this module and cwd to locate hoisted node_modules/@remotion/compositor-*
  const startDirs = [__dirname, process.cwd()];
  const visited = new Set<string>();
  for (const startDir of startDirs) {
    let cur = path.resolve(startDir);
    for (let depth = 0; depth < 8; depth++) {
      if (visited.has(cur)) break;
      visited.add(cur);
      const remotionDir = path.join(cur, "node_modules", "@remotion");
      if (fs.existsSync(remotionDir)) {
        try {
          const entries = fs.readdirSync(remotionDir, { withFileTypes: true });
          for (const entry of entries) {
            if (!entry.isDirectory() || !entry.name.startsWith("compositor-")) continue;
            const binPath = path.join(remotionDir, entry.name, exeName);
            if (fs.existsSync(binPath)) return binPath;
          }
        } catch {
          // Ignore unreadable dirs.
        }
      }
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  }

  return null;
}

export function resetFfmpegCache(): void {
  cachedFfmpeg = null;
  cachedFfprobe = null;
  cachedFilterFlag = null;
}

export function resolveFfmpeg(options?: { bypassCache?: boolean }): BinaryResolution {
  if (cachedFfmpeg && !options?.bypassCache) return cachedFfmpeg;

  const envPath = process.env.VIMO_FFMPEG_PATH || process.env.FFMPEG;
  if (envPath && isExecutableBinary(envPath)) {
    const resolved: BinaryResolution = {
      path: envPath,
      source: "env",
      version: readBinaryVersion(envPath),
    };
    cachedFfmpeg = resolved;
    return resolved;
  }

  const pathCmd = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  if (isExecutableBinary(pathCmd)) {
    const resolved: BinaryResolution = {
      path: pathCmd,
      source: "path",
      version: readBinaryVersion(pathCmd),
    };
    cachedFfmpeg = resolved;
    return resolved;
  }

  const bundled = findRemotionCompositorBinary("ffmpeg");
  if (bundled && isExecutableBinary(bundled)) {
    const resolved: BinaryResolution = {
      path: bundled,
      source: "remotion-compositor",
      version: readBinaryVersion(bundled),
    };
    cachedFfmpeg = resolved;
    return resolved;
  }

  throw new Error(
    "Unable to locate ffmpeg. Set VIMO_FFMPEG_PATH, install ffmpeg on PATH, or ensure @remotion/compositor-* is installed.",
  );
}

export function resolveFfprobe(options?: { bypassCache?: boolean }): BinaryResolution {
  if (cachedFfprobe && !options?.bypassCache) return cachedFfprobe;

  const envPath = process.env.VIMO_FFPROBE_PATH || process.env.FFPROBE;
  if (envPath && isExecutableBinary(envPath)) {
    const resolved: BinaryResolution = {
      path: envPath,
      source: "env",
      version: readBinaryVersion(envPath),
    };
    cachedFfprobe = resolved;
    return resolved;
  }

  // If VIMO_FFMPEG_PATH is set, also check sibling ffprobe
  const ffmpegEnv = process.env.VIMO_FFMPEG_PATH || process.env.FFMPEG;
  if (ffmpegEnv) {
    const sibling = path.join(
      path.dirname(ffmpegEnv),
      process.platform === "win32" ? "ffprobe.exe" : "ffprobe",
    );
    if (fs.existsSync(sibling) && isExecutableBinary(sibling)) {
      const resolved: BinaryResolution = {
        path: sibling,
        source: "env",
        version: readBinaryVersion(sibling),
      };
      cachedFfprobe = resolved;
      return resolved;
    }
  }

  const pathCmd = process.platform === "win32" ? "ffprobe.exe" : "ffprobe";
  if (isExecutableBinary(pathCmd)) {
    const resolved: BinaryResolution = {
      path: pathCmd,
      source: "path",
      version: readBinaryVersion(pathCmd),
    };
    cachedFfprobe = resolved;
    return resolved;
  }

  const bundled = findRemotionCompositorBinary("ffprobe");
  if (bundled && isExecutableBinary(bundled)) {
    const resolved: BinaryResolution = {
      path: bundled,
      source: "remotion-compositor",
      version: readBinaryVersion(bundled),
    };
    cachedFfprobe = resolved;
    return resolved;
  }

  throw new Error(
    "Unable to locate ffprobe. Set VIMO_FFPROBE_PATH, install ffprobe on PATH, or ensure @remotion/compositor-* is installed.",
  );
}

export function parseMajorVersion(version: string | null): number | null {
  if (!version) return null;
  const m = version.match(/^n?(\d+)/i);
  return m ? Number(m[1]) : null;
}

/**
 * FFmpeg 7+ supports `-/filter_complex <file>` (`-filter_complex_script` was deprecated
 * and removed in FFmpeg 9); FFmpeg 5/6 only supports `-filter_complex_script <file>`.
 */
export function getFfmpegFilterScriptFlag(): "-/filter_complex" | "-filter_complex_script" {
  if (cachedFilterFlag) return cachedFilterFlag;
  const info = resolveFfmpeg();
  const major = parseMajorVersion(info.version);
  cachedFilterFlag = major !== null && major >= 7 ? "-/filter_complex" : "-filter_complex_script";
  return cachedFilterFlag;
}

export interface RunFfmpegOptions {
  cwd?: string;
  label?: string;
  timeoutMs?: number;
  allowFailure?: boolean;
}

export function runFfmpeg(
  args: string[],
  options?: RunFfmpegOptions,
): SpawnSyncReturns<string> {
  const { path: bin } = resolveFfmpeg();
  const res = spawnSync(bin, ["-hide_banner", "-loglevel", "error", "-y", ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
    cwd: options?.cwd,
    timeout: options?.timeoutMs,
    windowsHide: true,
  });
  if (!options?.allowFailure && res.status !== 0) {
    const detail = (res.stderr || res.error?.message || "unknown error").slice(-1500);
    throw new Error(`ffmpeg ${options?.label ?? "command"} failed: ${detail}`);
  }
  return res;
}

export function runFfprobe(
  args: string[],
  options?: RunFfmpegOptions,
): SpawnSyncReturns<string> {
  const { path: bin } = resolveFfprobe();
  const res = spawnSync(bin, ["-v", "error", ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 25,
    cwd: options?.cwd,
    timeout: options?.timeoutMs,
    windowsHide: true,
  });
  if (!options?.allowFailure && res.status !== 0) {
    const detail = (res.stderr || res.error?.message || "unknown error").slice(-1500);
    throw new Error(`ffprobe ${options?.label ?? "command"} failed: ${detail}`);
  }
  return res;
}

export interface MediaProbeInfo {
  durationSec: number;
  width?: number;
  height?: number;
  codecName?: string;
  sampleRate?: number;
  channels?: number;
}

export function probeMedia(filePath: string): MediaProbeInfo {
  const res = runFfprobe(
    ["-show_entries", "format=duration:stream=codec_type,codec_name,width,height,sample_rate,channels", "-of", "json", filePath],
    { label: "probe" },
  );
  const parsed = JSON.parse(res.stdout || "{}") as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      sample_rate?: string;
      channels?: number;
    }>;
  };
  const durationSec = Number(parsed.format?.duration ?? 0);
  const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
  const audioStream = parsed.streams?.find((s) => s.codec_type === "audio");
  return {
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0,
    width: videoStream?.width,
    height: videoStream?.height,
    codecName: videoStream?.codec_name ?? audioStream?.codec_name,
    sampleRate: audioStream?.sample_rate ? Number(audioStream.sample_rate) : undefined,
    channels: audioStream?.channels,
  };
}

export function probeAudioDuration(filePath: string): number {
  const info = probeMedia(filePath);
  if (info.durationSec > 0) return info.durationSec;
  throw new Error(`Unable to determine audio duration for: ${filePath}`);
}
