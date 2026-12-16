import fs from "node:fs";
import {
  makeCancelSignal,
  openBrowser,
  type BrowserLog,
  type CancelSignal,
} from "@remotion/renderer";
import {
  ensureBundle,
  getFontsCacheDir,
  type BundleInfo,
  type EnsureBundleOptions,
} from "../bundle/cache.js";

export type HeadlessBrowserInstance = Awaited<ReturnType<typeof openBrowser>>;

const CSP_LOG_PREFIX = "[vimo-csp-blocked]";
const MEASURE_LOG_PREFIX = "[vimo-measure] ";

/**
 * Injected into every Chromium page context before document scripts run to prevent
 * WebRTC ICE UDP leaks and cross-tab messaging even if a script bypasses static checks.
 */
const PAGE_HARDENING_INIT_SCRIPT = `(() => {
  const blocked = [
    "RTCPeerConnection",
    "webkitRTCPeerConnection",
    "mozRTCPeerConnection",
    "RTCDataChannel",
    "BroadcastChannel",
  ];
  for (const name of blocked) {
    try {
      Object.defineProperty(globalThis, name, {
        value: undefined,
        writable: false,
        configurable: false,
      });
    } catch {}
  }
})();`;

/**
 * Determine whether a browser request/navigation URL is strictly permitted for a render
 * invocation bound to `expectedOrigin` (`http://127.0.0.1:<exactPort>`).
 *
 * Allows ONLY:
 * - `about:blank`
 * - `data:` URLs (further governed by CSP directives)
 * - `blob:` URLs scoped to `expectedOrigin`
 * - Exact `expectedOrigin` / `${expectedOrigin}/...` EXCLUDING `/proxy`
 */
export function isAllowedBrowserRequestUrl(url: string, expectedOrigin: string): boolean {
  if (!url) return false;
  if (url === "about:blank") return true;
  if (url.startsWith("data:")) return true;

  const normalizedOrigin = expectedOrigin.replace(/\/+$/, "");
  if (url.startsWith(`blob:${normalizedOrigin}/`)) return true;

  const base = url.split("#")[0];
  if (base === normalizedOrigin) return true;
  if (base.startsWith(`${normalizedOrigin}/`)) {
    const pathname = base.slice(normalizedOrigin.length).split("?")[0];
    if (pathname === "/proxy" || pathname.startsWith("/proxy/")) {
      return false;
    }
    return true;
  }
  return false;
}

export interface CreateRenderSessionOptions {
  /** Pre-built bundle info; if omitted, calls `ensureBundle()`. */
  bundle?: BundleInfo;
  bundleOptions?: EnsureBundleOptions;
  /** Override environment variables. */
  env?: NodeJS.ProcessEnv;
  /** Per-page Remotion timeout in milliseconds (default 120000 or RENDER_PAGE_TIMEOUT_SECONDS * 1000). */
  timeoutInMilliseconds?: number;
  /** Optional custom fonts cache directory. */
  fontsDir?: string;
}

export interface RawMeasureLog {
  frame: number;
  fine: boolean;
  error?: string;
  [key: string]: unknown;
}

/**
 * Per-invocation isolated guard & telemetry collector.
 * Guarantees zero mutable state bleeds between requests in long-lived MCP servers or parallel tests.
 */
export interface InvocationContext {
  expectedOrigin: string;
  cancelSignal: CancelSignal;
  navigatedAway: string[];
  cspBlocked: Set<string>;
  measureLogs: RawMeasureLog[];
  consoleErrors: string[];
  onBrowserLog: (log: BrowserLog) => void;
  /**
   * Wait briefly for any in-flight navigation event, delete any produced artifacts if navigation
   * occurred, and return whether a violation happened.
   */
  checkNavigationViolation: (outputPathsToDelete?: string[]) => Promise<string[]>;
  /** Detach this invocation's listeners and disable CDP interception on attached targets. */
  dispose: () => void;
}

export interface RenderSession {
  readonly browser: HeadlessBrowserInstance;
  readonly bundle: BundleInfo;
  readonly fontsDir: string;
  readonly timeoutInMilliseconds: number;
  readonly chromeMode: "headless-shell" | "chrome-for-testing";
  readonly gl: string | null;
  readonly isClosed: () => boolean;
  /** Create a fresh, isolated per-invocation guard & log collector scoped to `expectedOrigin`. */
  createInvocationContext: (expectedOrigin: string) => InvocationContext;
}

function resolvePageTimeoutMs(env: NodeJS.ProcessEnv, override?: number): number {
  if (typeof override === "number" && Number.isFinite(override) && override > 0) {
    return override;
  }
  const sec = Number(env.RENDER_PAGE_TIMEOUT_SECONDS);
  const clamped = Number.isFinite(sec) && sec >= 30 ? sec : 120;
  return clamped * 1000;
}

interface TargetLike {
  type: () => string;
  url: () => string;
  createCDPSession?: () => Promise<CdpSessionLike>;
}

interface CdpSessionLike {
  send: (method: string, params?: Record<string, unknown>) => Promise<unknown>;
  on: (event: string, listener: (params: Record<string, unknown>) => void) => void;
  off?: (event: string, listener: (params: Record<string, unknown>) => void) => void;
}

/**
 * Launch a headless Chromium browser bound to a content-addressed Remotion bundle.
 * Does NOT use module-level global state; callers own the lifecycle and must call
 * `closeRenderSession(session)` in `finally`.
 */
export async function createRenderSession(
  options: CreateRenderSessionOptions = {},
): Promise<RenderSession> {
  const env = options.env ?? process.env;
  const bundleInfo = options.bundle ?? (await ensureBundle({ ...options.bundleOptions, env }));
  const chromeMode: "headless-shell" | "chrome-for-testing" =
    env.RENDER_CHROME_MODE === "chrome-for-testing" ? "chrome-for-testing" : "headless-shell";
  const gl = env.RENDER_GL?.trim() || null;
  const timeoutInMilliseconds = resolvePageTimeoutMs(env, options.timeoutInMilliseconds);
  const fontsDir = options.fontsDir ?? getFontsCacheDir(env);

  const browser = await openBrowser("chrome", {
    logLevel: "error",
    chromeMode,
    chromiumOptions: {
      gl: gl as Parameters<typeof openBrowser>[1] extends {
        chromiumOptions?: { gl?: infer G };
      }
        ? G
        : never,
    },
  });

  let closed = false;

  const createInvocationContext = (expectedOrigin: string): InvocationContext => {
    const normalizedOrigin = expectedOrigin.replace(/\/+$/, "");
    const { cancel, cancelSignal } = makeCancelSignal();
    const navigatedAway: string[] = [];
    const cspBlocked = new Set<string>();
    const measureLogs: RawMeasureLog[] = [];
    const consoleErrors: string[] = [];
    const pageHomes = new WeakMap<object, string>();
    const attachedTargets = new WeakSet<object>();
    const activeCdpCleanup: Array<() => void> = [];
    let disposed = false;

    const attachTargetGuards = (target: TargetLike) => {
      if (disposed || target.type() !== "page") return;
      if (attachedTargets.has(target) || typeof target.createCDPSession !== "function") return;
      attachedTargets.add(target);

      void target
        .createCDPSession()
        .then(async (cdp) => {
          if (disposed) return;

          const onRequestPaused = (params: Record<string, unknown>) => {
            const requestId = typeof params.requestId === "string" ? params.requestId : "";
            if (!requestId) return;
            if (disposed) {
              void cdp.send("Fetch.continueRequest", { requestId }).catch(() => {});
              return;
            }
            const req = params.request as { url?: unknown } | undefined;
            const reqUrl = typeof req?.url === "string" ? req.url : "";
            const resourceType =
              typeof params.resourceType === "string" ? params.resourceType : "";

            if (isAllowedBrowserRequestUrl(reqUrl, normalizedOrigin)) {
              void cdp.send("Fetch.continueRequest", { requestId }).catch(() => {});
              return;
            }

            // Proactively abort disallowed request/navigation BEFORE it leaves the browser.
            void cdp
              .send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })
              .catch(() => {});
            if (resourceType === "Document") {
              navigatedAway.push(reqUrl.slice(0, 240));
            } else {
              cspBlocked.add(`proactive-abort ${resourceType || "resource"} ${reqUrl.slice(0, 180)}`);
            }
            cancel();
          };

          cdp.on("Fetch.requestPaused", onRequestPaused);
          activeCdpCleanup.push(() => {
            cdp.off?.("Fetch.requestPaused", onRequestPaused);
            void cdp.send("Fetch.disable").catch(() => {});
          });

          await cdp
            .send("Page.addScriptToEvaluateOnNewDocument", {
              source: PAGE_HARDENING_INIT_SCRIPT,
            })
            .catch(() => {});

          if (!disposed) {
            await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }).catch(() => {});
          }
        })
        .catch(() => {
          // Target may close before CDP session attaches; targetchanged guard still applies.
        });
    };

    const onTargetCreated = (target: TargetLike) => {
      attachTargetGuards(target);
    };

    const onTargetChanged = (target: TargetLike) => {
      if (target.type() !== "page") return;
      const url = target.url();
      if (!url || url === "about:blank") return;
      const base = url.split("#")[0];
      const allowed = isAllowedBrowserRequestUrl(url, normalizedOrigin);

      if (!pageHomes.has(target)) {
        if (allowed) {
          pageHomes.set(target, base);
          return;
        }
        navigatedAway.push(url.slice(0, 240));
        cancel();
        return;
      }

      if (pageHomes.get(target) === base && allowed) {
        return;
      }
      navigatedAway.push(url.slice(0, 240));
      cancel();
    };

    browser.on("targetcreated", onTargetCreated);
    browser.on("targetchanged", onTargetChanged);

    // Attach to any existing page targets in the browser.
    try {
      for (const existing of browser.targets()) {
        attachTargetGuards(existing as unknown as TargetLike);
      }
    } catch {
      // Ignore if targets() is unavailable during teardown
    }

    const onBrowserLog = (log: BrowserLog) => {
      const text = log.text ?? "";
      if (text.startsWith(CSP_LOG_PREFIX)) {
        cspBlocked.add(text.slice(CSP_LOG_PREFIX.length).trim().slice(0, 300));
        return;
      }
      if (text.startsWith(MEASURE_LOG_PREFIX)) {
        try {
          const parsed = JSON.parse(text.slice(MEASURE_LOG_PREFIX.length)) as RawMeasureLog;
          measureLogs.push(parsed);
        } catch {
          // Ignore truncated/unparseable console payloads
        }
        return;
      }
      if (log.type === "error") {
        consoleErrors.push(text.slice(0, 300));
      }
    };

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      browser.off("targetcreated", onTargetCreated);
      browser.off("targetchanged", onTargetChanged);
      for (const cleanup of activeCdpCleanup.splice(0)) {
        cleanup();
      }
    };

    const checkNavigationViolation = async (outputPathsToDelete: string[] = []): Promise<string[]> => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      if (navigatedAway.length > 0) {
        for (const filePath of outputPathsToDelete) {
          try {
            fs.rmSync(filePath, { force: true });
          } catch {
            // Ignore cleanup errors
          }
        }
      }
      return [...navigatedAway];
    };

    return {
      expectedOrigin: normalizedOrigin,
      cancelSignal,
      navigatedAway,
      cspBlocked,
      measureLogs,
      consoleErrors,
      onBrowserLog,
      checkNavigationViolation,
      dispose,
    };
  };

  return {
    browser,
    bundle: bundleInfo,
    fontsDir,
    timeoutInMilliseconds,
    chromeMode,
    gl,
    isClosed: () => closed,
    createInvocationContext,
  };
}

/** Close a RenderSession's headless browser cleanly. Safe to call multiple times. */
export async function closeRenderSession(session: RenderSession | null | undefined): Promise<void> {
  if (!session || session.isClosed()) return;
  try {
    await session.browser.close({ silent: true });
  } catch {
    // Browser may already be closed
  }
}
