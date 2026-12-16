import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";

const BUNDLE_FORMAT_VERSION = "vimo-bundle-v3";
const DEFAULT_PRUNE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface BundleMeta {
  hash: string;
  scripts: string[];
  createdAt: string;
  formatVersion: string;
}

export interface EnsureBundleOptions {
  /** Override environment variables (primarily for testing). */
  env?: NodeJS.ProcessEnv;
  /** Override workspace root containing packages/{schema,runtime,library}. */
  workspaceRoot?: string;
  /** Force a fresh Remotion webpack build even if cache hit exists. */
  forceRebuild?: boolean;
  /** Prune cached bundles older than this duration in ms (default 7 days). Set 0 to disable. */
  pruneAgeMs?: number;
  /** Optional progress callback (0..100). */
  onProgress?: (percent: number) => void;
}

export interface BundleInfo {
  bundleDir: string;
  hash: string;
  scripts: string[];
  cached: boolean;
}

/**
 * Resolve the user-scoped cache root for vimo-kit.
 * NEVER resolves inside the npm package installation directory.
 */
export function getVimoCacheDir(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.VIMO_CACHE_DIR?.trim();
  if (explicit) return path.resolve(explicit);

  if (process.platform === "win32") {
    const localAppData = env.LOCALAPPDATA?.trim() || path.join(os.homedir(), "AppData", "Local");
    return path.join(localAppData, "vimo-kit");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Caches", "vimo-kit");
  }
  const xdg = env.XDG_CACHE_HOME?.trim() || path.join(os.homedir(), ".cache");
  return path.join(xdg, "vimo-kit");
}

/** Directory where content-hashed Remotion bundles are stored. */
export function getBundleCacheDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(getVimoCacheDir(env), "bundles");
}

/** Directory where optional downloaded OFL fonts are stored (`vimo fonts install`). */
export function getFontsCacheDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(getVimoCacheDir(env), "fonts");
}

/** Locate the vimo-kit root directory containing `packages/{runtime,library,schema}`. */
export function resolveWorkspaceRoot(startDir: string = import.meta.dirname): string {
  let cur = path.resolve(startDir);
  for (let depth = 0; depth < 10; depth++) {
    const hasRuntime = fs.existsSync(path.join(cur, "packages", "runtime", "package.json"));
    const hasLibrary = fs.existsSync(path.join(cur, "packages", "library", "package.json"));
    if (hasRuntime && hasLibrary) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  throw new Error(
    `Unable to locate vimo-kit workspace root containing packages/runtime and packages/library from ${startDir}`,
  );
}

function collectFilesSorted(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) return [];
  const results: string[] = [];
  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, "en"));
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        results.push(full);
      }
    }
  };
  walk(rootDir);
  return results;
}

/**
 * Compute a deterministic SHA-256 content hash over:
 * - `packages/runtime/src` (falling back to `packages/runtime/dist` in published installs)
 * - `packages/library/src`
 * - `packages/schema/dist` (falling back to `packages/schema/src`)
 */
export function computeBundleHash(options: { workspaceRoot?: string; salt?: string } = {}): string {
  const root = options.workspaceRoot ? path.resolve(options.workspaceRoot) : resolveWorkspaceRoot();
  const runtimeDir = fs.existsSync(path.join(root, "packages", "runtime", "src"))
    ? path.join(root, "packages", "runtime", "src")
    : path.join(root, "packages", "runtime", "dist");
  const libraryDir = path.join(root, "packages", "library", "src");
  const schemaDir = fs.existsSync(path.join(root, "packages", "schema", "dist"))
    ? path.join(root, "packages", "schema", "dist")
    : path.join(root, "packages", "schema", "src");

  const hash = crypto.createHash("sha256");
  hash.update(`${BUNDLE_FORMAT_VERSION}\n`);
  if (options.salt) hash.update(`salt:${options.salt}\n`);

  const targetDirs = [runtimeDir, libraryDir, schemaDir];
  for (const dir of targetDirs) {
    const files = collectFilesSorted(dir);
    for (const filePath of files) {
      const rel = path.relative(root, filePath).split(path.sep).join("/");
      const content = fs.readFileSync(filePath);
      hash.update(`file:${rel}:${content.length}\n`);
      hash.update(content);
      hash.update("\n");
    }
  }
  return hash.digest("hex").slice(0, 16);
}

function readBundleMeta(bundleDir: string): BundleMeta | null {
  const metaPath = path.join(bundleDir, "bundle-meta.json");
  const indexPath = path.join(bundleDir, "index.html");
  if (!fs.existsSync(metaPath) || !fs.existsSync(indexPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(metaPath, "utf8")) as Partial<BundleMeta>;
    if (
      typeof parsed.hash === "string" &&
      parsed.formatVersion === BUNDLE_FORMAT_VERSION &&
      Array.isArray(parsed.scripts) &&
      parsed.scripts.length > 0 &&
      parsed.scripts.every((s) => typeof s === "string" && /^[\w.-]+$/.test(s))
    ) {
      return parsed as BundleMeta;
    }
  } catch {
    // Corrupted metadata; treat as cache miss
  }
  return null;
}

function pruneOldBundles(cacheDir: string, currentHash: string, maxAgeMs: number): void {
  if (maxAgeMs <= 0 || !fs.existsSync(cacheDir)) return;
  const now = Date.now();
  for (const entry of fs.readdirSync(cacheDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name === currentHash) continue;
    const full = path.join(cacheDir, entry.name);
    try {
      const stat = fs.statSync(full);
      if (now - stat.mtimeMs > maxAgeMs) {
        fs.rmSync(full, { recursive: true, force: true });
      }
    } catch {
      // Ignore concurrent cleanup races
    }
  }
}

/**
 * Ensure the Remotion webpack bundle for the current library/runtime/schema content hash
 * exists in the user cache directory. Safe under concurrent invocations via atomic rename.
 */
export async function ensureBundle(options: EnsureBundleOptions = {}): Promise<BundleInfo> {
  const env = options.env ?? process.env;
  const workspaceRoot = options.workspaceRoot
    ? path.resolve(options.workspaceRoot)
    : resolveWorkspaceRoot();
  const hash = computeBundleHash({ workspaceRoot });
  const cacheRoot = getBundleCacheDir(env);
  const bundleDir = path.join(cacheRoot, hash);

  if (!options.forceRebuild) {
    const existing = readBundleMeta(bundleDir);
    if (existing) {
      return { bundleDir, hash, scripts: existing.scripts, cached: true };
    }
  }

  fs.mkdirSync(cacheRoot, { recursive: true });
  pruneOldBundles(cacheRoot, hash, options.pruneAgeMs ?? DEFAULT_PRUNE_AGE_MS);

  const entryPoint = path.join(
    workspaceRoot,
    "packages",
    "library",
    "src",
    "generated",
    "bundle-entry.tsx",
  );
  if (!fs.existsSync(entryPoint)) {
    throw new Error(
      `Missing generated bundle entry at ${entryPoint}. Run \`npm run gen\` before bundling.`,
    );
  }

  const nonce = crypto.randomBytes(6).toString("hex");
  const stagingDir = path.join(cacheRoot, `${hash}.tmp-${process.pid}-${nonce}`);
  const emptyPublicDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-empty-pub-"));

  const runtimePublicEntry = fs.existsSync(
    path.join(workspaceRoot, "packages", "runtime", "dist", "public.js"),
  )
    ? path.join(workspaceRoot, "packages", "runtime", "dist", "public.js")
    : path.join(workspaceRoot, "packages", "runtime", "src", "public.ts");
  const runtimeIndexEntry = fs.existsSync(
    path.join(workspaceRoot, "packages", "runtime", "dist", "index.js"),
  )
    ? path.join(workspaceRoot, "packages", "runtime", "dist", "index.js")
    : path.join(workspaceRoot, "packages", "runtime", "src", "index.ts");
  const schemaIndexEntry = fs.existsSync(
    path.join(workspaceRoot, "packages", "schema", "dist", "index.js"),
  )
    ? path.join(workspaceRoot, "packages", "schema", "dist", "index.js")
    : path.join(workspaceRoot, "packages", "schema", "src", "index.ts");

  try {
    await bundle({
      entryPoint,
      outDir: stagingDir,
      publicDir: emptyPublicDir,
      onProgress: options.onProgress,
      webpackOverride: (config) => ({
        ...config,
        resolve: {
          ...config.resolve,
          alias: {
            ...(config.resolve?.alias && !Array.isArray(config.resolve.alias)
              ? config.resolve.alias
              : {}),
            "@vimo-kit/runtime/public$": runtimePublicEntry,
            "@vimo-kit/runtime$": runtimeIndexEntry,
            "@vimo-kit/schema$": schemaIndexEntry,
          },
          extensionAlias: {
            ...config.resolve?.extensionAlias,
            ".js": [".ts", ".tsx", ".js"],
            ".jsx": [".tsx", ".jsx"],
            ".mjs": [".mts", ".mjs"],
            ".cjs": [".cts", ".cjs"],
          },
        },
      }),
    });

    const htmlPath = path.join(stagingDir, "index.html");
    if (!fs.existsSync(htmlPath)) {
      throw new Error(`Remotion bundler did not emit index.html in ${stagingDir}`);
    }

    const scripts = fs
      .readdirSync(stagingDir)
      .filter((name) => name.endsWith(".js"))
      .sort((a, b) => a.localeCompare(b, "en"));
    if (scripts.length === 0) {
      throw new Error(`Remotion bundler emitted no .js files in ${stagingDir}`);
    }
    for (const script of scripts) {
      if (!/^[\w.-]+$/.test(script)) {
        throw new Error(`Unexpected emitted bundle script filename: "${script}"`);
      }
    }

    // Strip Remotion's default favicon link so strict CSP never emits spurious violations.
    const rawHtml = fs.readFileSync(htmlPath, "utf8");
    const cleanedHtml = rawHtml.replace(/<link id="__remotion_favicon"[^>]*>/g, "");
    if (!/<head\b[^>]*>/i.test(cleanedHtml)) {
      throw new Error("Emitted Remotion index.html is missing a <head> tag for CSP injection.");
    }
    fs.writeFileSync(htmlPath, cleanedHtml, "utf8");

    const meta: BundleMeta = {
      hash,
      scripts,
      createdAt: new Date().toISOString(),
      formatVersion: BUNDLE_FORMAT_VERSION,
    };
    fs.writeFileSync(path.join(stagingDir, "bundle-meta.json"), JSON.stringify(meta, null, 2), "utf8");

    if (options.forceRebuild && fs.existsSync(bundleDir)) {
      fs.rmSync(bundleDir, { recursive: true, force: true });
    }

    try {
      fs.renameSync(stagingDir, bundleDir);
    } catch {
      // Another process finished writing the identical content-addressed bundle first.
      fs.rmSync(stagingDir, { recursive: true, force: true });
      const winner = readBundleMeta(bundleDir);
      if (!winner) {
        throw new Error(`Failed to commit bundle cache directory at ${bundleDir}`);
      }
      return { bundleDir, hash, scripts: winner.scripts, cached: true };
    }

    return { bundleDir, hash, scripts, cached: false };
  } catch (err) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    throw err;
  } finally {
    fs.rmSync(emptyPublicDir, { recursive: true, force: true });
  }
}
