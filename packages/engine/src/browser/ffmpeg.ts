import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { resolveWorkspaceRoot } from "../bundle/cache.js";

function findInRemotionCompositor(binaryBase: "ffmpeg" | "ffprobe", workspaceRoot?: string): string | null {
  const exeName = process.platform === "win32" ? `${binaryBase}.exe` : binaryBase;
  const searchRoots: string[] = [];

  if (workspaceRoot) {
    searchRoots.push(path.join(path.resolve(workspaceRoot), "node_modules", "@remotion"));
  }
  try {
    searchRoots.push(path.join(resolveWorkspaceRoot(), "node_modules", "@remotion"));
  } catch {
    // Ignore when workspace root cannot be resolved
  }
  searchRoots.push(path.join(process.cwd(), "node_modules", "@remotion"));

  const visited = new Set<string>();
  for (const remotionScopeDir of searchRoots) {
    if (visited.has(remotionScopeDir) || !fs.existsSync(remotionScopeDir)) continue;
    visited.add(remotionScopeDir);
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(remotionScopeDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith("compositor-")) continue;
      const candidate = path.join(remotionScopeDir, entry.name, exeName);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function isRunnableBinary(cmd: string): boolean {
  const res = spawnSync(cmd, ["-version"], { encoding: "utf8", timeout: 5000 });
  return res.status === 0;
}

/**
 * Discover a working `ffmpeg` executable in priority order:
 * 1. Explicit `FFMPEG` environment variable
 * 2. `ffmpeg` on system PATH
 * 3. Bundled binary inside `node_modules/@remotion/compositor-*`
 */
export function resolveFfmpegPath(
  env: NodeJS.ProcessEnv = process.env,
  workspaceRoot?: string,
): string {
  const explicit = env.FFMPEG?.trim();
  if (explicit) {
    if (fs.existsSync(explicit) || isRunnableBinary(explicit)) return explicit;
    throw new Error(`Configured FFMPEG path is not executable: "${explicit}"`);
  }

  if (isRunnableBinary("ffmpeg")) {
    return "ffmpeg";
  }

  const compositorBin = findInRemotionCompositor("ffmpeg", workspaceRoot);
  if (compositorBin) {
    return compositorBin;
  }

  throw new Error(
    "Unable to locate ffmpeg on PATH or inside @remotion/compositor-*. Install ffmpeg or set the FFMPEG environment variable.",
  );
}

/**
 * Discover a working `ffprobe` executable using the same priority order as `resolveFfmpegPath`.
 */
export function resolveFfprobePath(
  env: NodeJS.ProcessEnv = process.env,
  workspaceRoot?: string,
): string {
  const explicit = env.FFPROBE?.trim();
  if (explicit) {
    if (fs.existsSync(explicit) || isRunnableBinary(explicit)) return explicit;
    throw new Error(`Configured FFPROBE path is not executable: "${explicit}"`);
  }

  if (isRunnableBinary("ffprobe")) {
    return "ffprobe";
  }

  const compositorBin = findInRemotionCompositor("ffprobe", workspaceRoot);
  if (compositorBin) {
    return compositorBin;
  }

  throw new Error(
    "Unable to locate ffprobe on PATH or inside @remotion/compositor-*. Install ffmpeg/ffprobe or set the FFPROBE environment variable.",
  );
}
