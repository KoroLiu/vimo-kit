import fs from "node:fs";
import http from "node:http";
import type { Socket } from "node:net";
import path from "node:path";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

/**
 * Build a strict Content-Security-Policy locked to the EXACT loopback origin `http://127.0.0.1:<port>`.
 * Contains ZERO port wildcards (`*`) and forbids frames, objects, forms, and external network fetches.
 * `'unsafe-eval'` is restricted strictly to `script-src` so browser-side `new Function` shot sandboxing works.
 */
export function buildExactPortCsp(port: number, scripts: readonly string[]): string {
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid loopback port for CSP: ${String(port)}`);
  }
  if (scripts.length === 0) {
    throw new Error("buildExactPortCsp requires at least one emitted bundle script filename.");
  }
  for (const name of scripts) {
    if (!/^[\w.-]+$/.test(name)) {
      throw new Error(`Unsafe script filename for CSP: "${name}"`);
    }
  }
  const origin = `http://127.0.0.1:${port}`;
  const publicPrefix = `${origin}/public/`;
  const scriptOrigins = scripts.map((name) => `${origin}/${name}`).join(" ");

  return [
    "default-src 'none'",
    `script-src ${scriptOrigins} 'unsafe-inline' 'unsafe-eval'`,
    "style-src 'unsafe-inline'",
    `img-src ${publicPrefix} data: blob:`,
    `font-src ${publicPrefix} data: blob:`,
    `media-src ${publicPrefix} data: blob:`,
    `connect-src ${publicPrefix} data: blob:`,
    "worker-src blob:",
    "frame-src 'none'",
    "child-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "manifest-src 'none'",
  ].join("; ");
}

export interface ScopedBundleServerOptions {
  bundleDir: string;
  scripts: readonly string[];
  /** Optional user-cached fonts directory served under `/public/fonts/`. */
  fontsDir?: string;
  /** Optional per-invocation staged shot assets directory served under `/public/__shot_assets__/<assetNonce>/`. */
  assetsDir?: string;
  /** Nonce isolating the per-invocation shot assets route. */
  assetNonce?: string;
}

export interface ScopedBundleServer {
  /** Base URL passed as `serveUrl` to Remotion (`http://127.0.0.1:<port>`). */
  url: string;
  /** Exact origin (`http://127.0.0.1:<port>`). */
  origin: string;
  port: number;
  csp: string;
  close: () => Promise<void>;
}

const FONT_EXTENSIONS = new Set([".ttf", ".otf", ".woff", ".woff2"]);

function listAvailableFontFiles(dirs: readonly (string | undefined)[]): string[] {
  const names = new Set<string>();
  for (const dir of dirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (FONT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        names.add(entry.name);
      }
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, "en"));
}

function resolveContainedFile(rootDir: string, relPath: string): string | null {
  if (!rootDir || !fs.existsSync(rootDir)) return null;
  if (relPath.includes("\0") || relPath.includes("\\")) return null;
  const segments = relPath.split("/").filter(Boolean);
  if (segments.some((s) => s === "." || s === "..")) return null;

  const realRoot = fs.realpathSync(rootDir);
  const candidate = path.resolve(realRoot, ...segments);
  if (!fs.existsSync(candidate)) return null;
  const realCandidate = fs.realpathSync(candidate);
  const rel = path.relative(realRoot, realCandidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  const stat = fs.statSync(realCandidate);
  return stat.isFile() ? realCandidate : null;
}

function injectCspMeta(rawHtml: string, csp: string): string {
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${csp}" />`;
  const replaced = rawHtml.replace(/<head\b[^>]*>/i, (match) => `${match}\n    ${metaTag}`);
  if (!replaced.includes(metaTag)) {
    throw new Error("Failed to inject Content-Security-Policy meta tag into bundle index.html.");
  }
  return replaced;
}

/**
 * Start a hardened loopback-only HTTP server on an ephemeral port (`127.0.0.1:0`)
 * that serves the cached Remotion bundle, optional user fonts, and per-invocation staged assets.
 *
 * Security guarantees:
 * - Exposes ZERO `/proxy` endpoint (eliminates Remotion SSRF proxy surface).
 * - Locks both HTTP `Content-Security-Policy` header and `<meta>` tag to `http://127.0.0.1:<exactPort>`.
 * - Enforces symlink-aware root containment on every static file route.
 */
export async function startScopedBundleServer(
  options: ScopedBundleServerOptions,
): Promise<ScopedBundleServer> {
  const bundleDir = path.resolve(options.bundleDir);
  const indexHtmlPath = path.join(bundleDir, "index.html");
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(`Bundle index.html not found at ${indexHtmlPath}`);
  }
  const rawHtml = fs.readFileSync(indexHtmlPath, "utf8");
  const scripts = [...options.scripts];

  let csp = "";
  let indexHtmlBuffer = Buffer.alloc(0);
  const sockets = new Set<Socket>();

  const assetPrefix =
    options.assetsDir && options.assetNonce
      ? `/public/__shot_assets__/${options.assetNonce}/`
      : null;

  const server = http.createServer((req, res) => {
    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }

    let pathname: string;
    try {
      const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
      pathname = decodeURIComponent(parsed.pathname);
    } catch {
      res.writeHead(400).end("Bad Request");
      return;
    }

    // Explicitly refuse Remotion's /proxy route if anything probes it.
    if (pathname === "/proxy" || pathname.startsWith("/proxy/")) {
      res.writeHead(404).end("Not Found");
      return;
    }

    if (pathname === "/" || pathname === "/index.html") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": indexHtmlBuffer.length,
        "Content-Security-Policy": csp,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      if (method === "HEAD") res.end();
      else res.end(indexHtmlBuffer);
      return;
    }

    if (pathname === "/public/fonts/manifest.json") {
      const files = listAvailableFontFiles([
        options.fontsDir,
        path.join(bundleDir, "public", "fonts"),
      ]);
      const payload = Buffer.from(JSON.stringify({ files }), "utf8");
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": payload.length,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      if (method === "HEAD") res.end();
      else res.end(payload);
      return;
    }

    let filePath: string | null = null;
    if (assetPrefix && pathname.startsWith(assetPrefix) && options.assetsDir) {
      const rel = pathname.slice(assetPrefix.length);
      filePath = resolveContainedFile(options.assetsDir, rel);
    } else if (pathname.startsWith("/public/fonts/")) {
      const rel = pathname.slice("/public/fonts/".length);
      if (options.fontsDir) {
        filePath = resolveContainedFile(options.fontsDir, rel);
      }
      if (!filePath) {
        filePath = resolveContainedFile(path.join(bundleDir, "public", "fonts"), rel);
      }
    } else if (!pathname.startsWith("/public/")) {
      const rel = pathname.replace(/^\/+/, "");
      if (rel !== "bundle-meta.json") {
        filePath = resolveContainedFile(bundleDir, rel);
      }
    }

    if (!filePath) {
      res.writeHead(404).end("Not Found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": stat.size,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=3600",
    });
    if (method === "HEAD") {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
  });

  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen({ host: "127.0.0.1", port: 0 }, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  if (!addr || typeof addr !== "object") {
    server.close();
    throw new Error("Scoped bundle server failed to bind an ephemeral loopback port.");
  }

  const port = addr.port;
  const origin = `http://127.0.0.1:${port}`;
  csp = buildExactPortCsp(port, scripts);
  indexHtmlBuffer = Buffer.from(injectCspMeta(rawHtml, csp), "utf8");

  let closed = false;
  const close = () => {
    if (closed) return Promise.resolve();
    closed = true;
    return new Promise<void>((resolve) => {
      for (const sock of sockets) sock.destroy();
      sockets.clear();
      server.close(() => resolve());
    });
  };

  return {
    url: origin,
    origin,
    port,
    csp,
    close,
  };
}
