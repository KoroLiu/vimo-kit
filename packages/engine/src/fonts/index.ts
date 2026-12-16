import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { resolveFfmpeg, resolveFfprobe } from "../ffmpeg/index.js";
import { listCatalog } from "../catalog/index.js";
import { safeFetch } from "../providers/ssrf.js";

const require = createRequire(import.meta.url);

export interface FontAssetSpec {
  id: string;
  family: string;
  weight: number;
  filename: string;
  license: "SIL OFL 1.1";
  cjk: boolean;
  url: string;
  /**
   * Optional pinned SHA-256 hex digest. When set, downloads must match exactly.
   */
  sha256?: string;
}

/**
 * Official SIL OFL 1.1 Noto Sans & Noto Sans SC font assets downloaded on demand
 * into the user's cache directory (never shipped bloated inside npm tarballs).
 */
export const NOTO_FONT_ASSETS: FontAssetSpec[] = [
  {
    id: "noto-sans-regular",
    family: "Noto Sans",
    weight: 400,
    filename: "NotoSans-Regular.ttf",
    license: "SIL OFL 1.1",
    cjk: false,
    url: "https://github.com/notofonts/latin-greek-cyrillic/raw/main/fonts/NotoSans/hinted/ttf/NotoSans-Regular.ttf",
  },
  {
    id: "noto-sans-bold",
    family: "Noto Sans",
    weight: 700,
    filename: "NotoSans-Bold.ttf",
    license: "SIL OFL 1.1",
    cjk: false,
    url: "https://github.com/notofonts/latin-greek-cyrillic/raw/main/fonts/NotoSans/hinted/ttf/NotoSans-Bold.ttf",
  },
  {
    id: "noto-sans-sc-regular",
    family: "Noto Sans SC",
    weight: 400,
    filename: "NotoSansSC-Regular.otf",
    license: "SIL OFL 1.1",
    cjk: true,
    url: "https://github.com/notofonts/noto-cjk/raw/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf",
  },
  {
    id: "noto-sans-sc-bold",
    family: "Noto Sans SC",
    weight: 700,
    filename: "NotoSansCJKsc-Bold.otf",
    license: "SIL OFL 1.1",
    cjk: true,
    url: "https://github.com/notofonts/noto-cjk/raw/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Bold.otf",
  },
];

export function resolveVimoCacheDir(): string {
  if (process.env.VIMO_CACHE_DIR) {
    return path.resolve(process.env.VIMO_CACHE_DIR);
  }
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(localAppData, "vimo-kit");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Caches", "vimo-kit");
  }
  const xdg = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(xdg, "vimo-kit");
}

export function resolveFontsCacheDir(): string {
  return path.join(resolveVimoCacheDir(), "fonts");
}

export function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

export function verifyFileSha256(filePath: string, expectedSha256: string): boolean {
  const actual = computeFileSha256(filePath).toLowerCase();
  return actual === expectedSha256.trim().toLowerCase();
}

function detectSystemFallbackFonts(): string[] {
  const dirs: string[] = [];
  if (process.platform === "win32") {
    const winDir = process.env.WINDIR || "C:\\Windows";
    dirs.push(path.join(winDir, "Fonts"));
  } else if (process.platform === "darwin") {
    dirs.push("/System/Library/Fonts", "/Library/Fonts", path.join(os.homedir(), "Library", "Fonts"));
  } else {
    dirs.push("/usr/share/fonts", "/usr/local/share/fonts", path.join(os.homedir(), ".local", "share", "fonts"));
  }

  const knownPatterns = [
    /^segoeui/i,
    /^msyh/i,
    /^simhei/i,
    /^pingfang/i,
    /^noto/i,
    /^inter/i,
    /^dejavu/i,
    /^liberation/i,
    /^arial/i,
  ];

  const found: string[] = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      const entries = fs.readdirSync(dir);
      for (const entry of entries) {
        if (knownPatterns.some((re) => re.test(entry))) {
          found.push(path.join(dir, entry));
          if (found.length >= 12) return found;
        }
      }
    } catch {
      // Ignore unreadable system font dir
    }
  }
  return found;
}

export interface FontCheckResult {
  cacheDir: string;
  installed: Array<{ id: string; filename: string; path: string; sha256: string }>;
  missing: string[];
  systemFallbacks: string[];
  ready: boolean;
}

export function checkFonts(): FontCheckResult {
  const cacheDir = resolveFontsCacheDir();
  const installed: FontCheckResult["installed"] = [];
  const missing: string[] = [];

  for (const spec of NOTO_FONT_ASSETS) {
    const target = path.join(cacheDir, spec.filename);
    if (fs.existsSync(target) && fs.statSync(target).size > 1024) {
      installed.push({
        id: spec.id,
        filename: spec.filename,
        path: target,
        sha256: computeFileSha256(target),
      });
    } else {
      missing.push(spec.id);
    }
  }

  const systemFallbacks = detectSystemFallbackFonts();
  return {
    cacheDir,
    installed,
    missing,
    systemFallbacks,
    ready: missing.length === 0 || systemFallbacks.length > 0,
  };
}

export interface InstallFontsOptions {
  includeCjk?: boolean;
  force?: boolean;
  timeoutMs?: number;
  offlineFallback?: boolean;
  expectedChecksums?: Record<string, string>;
}

export interface InstallFontsResult {
  cacheDir: string;
  downloaded: Array<{ id: string; path: string; sha256: string; bytes: number }>;
  skipped: string[];
  failed: Array<{ id: string; error: string }>;
  usingSystemFallback: boolean;
  systemFallbacks: string[];
}

export async function installFonts(options?: InstallFontsOptions): Promise<InstallFontsResult> {
  const includeCjk = options?.includeCjk ?? true;
  const force = options?.force ?? false;
  const timeoutMs = options?.timeoutMs ?? 60_000;
  const offlineFallback = options?.offlineFallback ?? true;

  const cacheDir = resolveFontsCacheDir();
  fs.mkdirSync(cacheDir, { recursive: true });

  const specs = NOTO_FONT_ASSETS.filter((spec) => includeCjk || !spec.cjk);
  const downloaded: InstallFontsResult["downloaded"] = [];
  const skipped: string[] = [];
  const failed: InstallFontsResult["failed"] = [];

  const manifestPath = path.join(cacheDir, "fonts-manifest.json");
  const checksumMap: Record<string, { filename: string; sha256: string; license: string }> = {};
  if (fs.existsSync(manifestPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<
        string,
        { filename: string; sha256: string; license: string }
      >;
      Object.assign(checksumMap, prev);
    } catch {
      // Ignore corrupt manifest
    }
  }

  for (const spec of specs) {
    const dest = path.join(cacheDir, spec.filename);
    const expectedSha = options?.expectedChecksums?.[spec.id] ?? spec.sha256;

    if (!force && fs.existsSync(dest) && fs.statSync(dest).size > 1024) {
      if (!expectedSha || verifyFileSha256(dest, expectedSha)) {
        skipped.push(spec.id);
        checksumMap[spec.id] = {
          filename: spec.filename,
          sha256: computeFileSha256(dest),
          license: spec.license,
        };
        continue;
      }
    }

    const tmpDest = `${dest}.tmp-${process.pid}`;
    try {
      const resp = await safeFetch(
        spec.url,
        { method: "GET" },
        { allowLocal: false, timeoutMs },
      );
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} while downloading ${spec.filename}`);
      }
      const bytes = Buffer.from(await resp.arrayBuffer());
      if (bytes.length < 1024) {
        throw new Error(`Downloaded file too small (${bytes.length} bytes)`);
      }
      fs.writeFileSync(tmpDest, bytes);
      const actualSha = computeFileSha256(tmpDest);
      if (expectedSha && actualSha.toLowerCase() !== expectedSha.toLowerCase()) {
        fs.rmSync(tmpDest, { force: true });
        throw new Error(
          `SHA-256 mismatch for ${spec.filename}: expected ${expectedSha}, got ${actualSha}`,
        );
      }
      fs.renameSync(tmpDest, dest);
      checksumMap[spec.id] = {
        filename: spec.filename,
        sha256: actualSha,
        license: spec.license,
      };
      downloaded.push({ id: spec.id, path: dest, sha256: actualSha, bytes: bytes.length });
    } catch (err) {
      fs.rmSync(tmpDest, { force: true });
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ id: spec.id, error: message });
      if (!offlineFallback) {
        throw new Error(`Failed to install font "${spec.id}": ${message}`);
      }
    }
  }

  fs.writeFileSync(manifestPath, `${JSON.stringify(checksumMap, null, 2)}\n`, "utf8");
  const systemFallbacks = detectSystemFallbackFonts();

  return {
    cacheDir,
    downloaded,
    skipped,
    failed,
    usingSystemFallback: failed.length > 0 && systemFallbacks.length > 0,
    systemFallbacks,
  };
}

export interface DoctorCheckItem {
  name: string;
  ok: boolean;
  severity: "required" | "recommended";
  detail: string;
  meta?: Record<string, unknown>;
}

export interface DoctorReport {
  ok: boolean;
  platform: string;
  nodeVersion: string;
  cacheDir: string;
  checks: DoctorCheckItem[];
  summary: string;
}

export function runDoctor(): DoctorReport {
  const checks: DoctorCheckItem[] = [];

  // 1. Node.js >= 22
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  checks.push({
    name: "node",
    ok: nodeMajor >= 22,
    severity: "required",
    detail:
      nodeMajor >= 22
        ? `Node.js v${process.versions.node} (>= 22)`
        : `Node.js v${process.versions.node} is below required >= 22`,
    meta: { version: process.versions.node },
  });

  // 2. FFmpeg
  try {
    const ff = resolveFfmpeg({ bypassCache: true });
    checks.push({
      name: "ffmpeg",
      ok: true,
      severity: "required",
      detail: `Found ffmpeg (${ff.source}): ${ff.path}${ff.version ? ` [v${ff.version}]` : ""}`,
      meta: { ...ff },
    });
  } catch (err) {
    checks.push({
      name: "ffmpeg",
      ok: false,
      severity: "required",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // 3. FFprobe
  try {
    const fp = resolveFfprobe({ bypassCache: true });
    checks.push({
      name: "ffprobe",
      ok: true,
      severity: "required",
      detail: `Found ffprobe (${fp.source}): ${fp.path}${fp.version ? ` [v${fp.version}]` : ""}`,
      meta: { ...fp },
    });
  } catch (err) {
    checks.push({
      name: "ffprobe",
      ok: false,
      severity: "required",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // 4. Remotion / Chromium packages
  let remotionOk = false;
  let remotionDetail = "";
  try {
    const rendererPkg = require.resolve("@remotion/renderer/package.json");
    const bundlerPkg = require.resolve("@remotion/bundler/package.json");
    const rendererVer = (JSON.parse(fs.readFileSync(rendererPkg, "utf8")) as { version: string }).version;
    remotionOk = true;
    remotionDetail = `@remotion/renderer@${rendererVer} & @remotion/bundler available`;
    void bundlerPkg;
  } catch (err) {
    remotionDetail = `Remotion packages missing: ${err instanceof Error ? err.message : String(err)}`;
  }
  checks.push({
    name: "remotion-chromium",
    ok: remotionOk,
    severity: "required",
    detail: remotionDetail,
  });

  // 5. User cache dir writability
  const cacheDir = resolveVimoCacheDir();
  let cacheOk = false;
  let cacheDetail = "";
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    const probeFile = path.join(cacheDir, `.doctor-probe-${process.pid}`);
    fs.writeFileSync(probeFile, "ok", "utf8");
    fs.rmSync(probeFile, { force: true });
    cacheOk = true;
    cacheDetail = `Writable user cache dir: ${cacheDir}`;
  } catch (err) {
    cacheDetail = `Cache dir not writable (${cacheDir}): ${err instanceof Error ? err.message : String(err)}`;
  }
  checks.push({
    name: "cache-dir",
    ok: cacheOk,
    severity: "required",
    detail: cacheDetail,
  });

  // 6. Fonts (Noto OFL cache + system fallbacks)
  const fontStatus = checkFonts();
  checks.push({
    name: "fonts",
    ok: fontStatus.ready,
    severity: "recommended",
    detail:
      fontStatus.missing.length === 0
        ? `All ${fontStatus.installed.length} Noto OFL fonts cached in ${fontStatus.cacheDir}`
        : fontStatus.systemFallbacks.length > 0
          ? `${fontStatus.installed.length}/${NOTO_FONT_ASSETS.length} Noto cached; ${fontStatus.systemFallbacks.length} system fallback fonts available (run \`vimo fonts install\` for Noto OFL)`
          : "No Noto OFL or fallback system fonts found (run `vimo fonts install`)",
    meta: {
      installedCount: fontStatus.installed.length,
      missingCount: fontStatus.missing.length,
      systemFallbackCount: fontStatus.systemFallbacks.length,
    },
  });

  // 7. Catalog index
  try {
    const cat = listCatalog();
    checks.push({
      name: "catalog",
      ok: true,
      severity: "recommended",
      detail: `Catalog loaded (${cat.counts.styles} styles, ${cat.counts.motions} motions, ${cat.counts.primitives} primitives, ${cat.counts.parts} parts, ${cat.counts.effects} effects, ${cat.counts.sfx} sfx)`,
      meta: { counts: cat.counts },
    });
  } catch (err) {
    checks.push({
      name: "catalog",
      ok: false,
      severity: "recommended",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  const requiredFailed = checks.filter((c) => c.severity === "required" && !c.ok);
  const ok = requiredFailed.length === 0;
  const summary = ok
    ? `vimo-kit doctor PASSED (${checks.filter((c) => c.ok).length}/${checks.length} checks ok)`
    : `vimo-kit doctor FAILED (${requiredFailed.map((c) => c.name).join(", ")})`;

  return {
    ok,
    platform: `${process.platform}-${process.arch}`,
    nodeVersion: process.versions.node,
    cacheDir,
    checks,
    summary,
  };
}
