import fs from "node:fs";
import path from "node:path";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { ShotSpec } from "@vimo-kit/schema";
import { computeRenderConcurrency } from "../browser/concurrency.js";
import {
  closeRenderSession,
  createRenderSession,
  type RenderSession,
} from "../browser/session.js";
import { startScopedBundleServer } from "../bundle/server.js";
import { stageShotAssets } from "../sandbox/assets.js";
import {
  checkShot,
  stripUntrustedCompiled,
  type CompiledShotSpec,
} from "../sandbox/typecheck.js";

export type X264Preset =
  | "ultrafast"
  | "superfast"
  | "veryfast"
  | "faster"
  | "fast"
  | "medium"
  | "slow";

export interface RenderShotOptions {
  shot: ShotSpec;
  /** Destination MP4 path. Parent directories are created automatically. */
  outputPath: string;
  /** Project root for safe asset and codeFile resolution. */
  projectRoot?: string;
  /** Optional workspace root override. */
  workspaceRoot?: string;
  /** Override page concurrency (defaults to WebGL-aware heuristic). */
  concurrency?: number;
  /** x264 encoding preset (default `RENDER_X264_PRESET` or `"veryfast"`). */
  x264Preset?: X264Preset;
  /** H.264 CRF quality factor (default 18). */
  crf?: number;
  /** Optional shared RenderSession (isolated InvocationContext is still created per call). */
  session?: RenderSession;
  /** Override environment variables. */
  env?: NodeJS.ProcessEnv;
  /** Optional render progress callback (0..1). */
  onProgress?: (progress: number) => void;
}

export interface RenderShotResult {
  outputPath: string;
  frames: number;
  fps: number;
  seconds: number;
  width: number;
  height: number;
  cspBlocked: string[];
}

/**
 * Render a complete `ShotSpec` to an H.264 MP4 clip inside an isolated,
 * exact-port CSP-locked browser invocation context.
 */
export async function renderShot(options: RenderShotOptions): Promise<RenderShotResult> {
  const env = options.env ?? process.env;
  const outputPath = path.resolve(options.outputPath);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  // P1-1: ALWAYS strip any caller-supplied `compiled` field and re-validate/compile from source.
  const cleanShot = stripUntrustedCompiled(options.shot);
  let activeShot: CompiledShotSpec = { ...cleanShot };
  if (activeShot.source === "code") {
    const checked = checkShot({
      shot: cleanShot,
      projectRoot: options.projectRoot,
      workspaceRoot: options.workspaceRoot,
      runTypecheck: false,
    });
    if (!checked.ok || !checked.compiled) {
      throw new Error(`Custom shot failed check: ${checked.problems.join("; ")}`);
    }
    activeShot = { ...cleanShot, compiled: checked.compiled };
  }

  const ownsSession = !options.session;
  const session =
    options.session ??
    (await createRenderSession({
      env,
      bundleOptions: { workspaceRoot: options.workspaceRoot, env },
    }));

  const stagedAssets = stageShotAssets(activeShot.assets, { projectRoot: options.projectRoot });
  const server = await startScopedBundleServer({
    bundleDir: session.bundle.bundleDir,
    scripts: session.bundle.scripts,
    fontsDir: session.fontsDir,
    assetsDir: stagedAssets.assetsDir ?? undefined,
    assetNonce: stagedAssets.assetNonce ?? undefined,
  });

  const ctx = session.createInvocationContext(server.origin);
  try {
    const finalShot: ShotSpec =
      stagedAssets.count > 0
        ? { ...activeShot, assets: stagedAssets.rewriteAssetsForPort(server.port) }
        : activeShot;
    const inputProps = finalShot as unknown as Record<string, unknown>;

    const composition = await selectComposition({
      serveUrl: server.url,
      id: "Shot",
      inputProps,
      puppeteerInstance: session.browser,
      onBrowserLog: ctx.onBrowserLog,
      timeoutInMilliseconds: session.timeoutInMilliseconds,
    });

    const preset = (options.x264Preset ?? env.RENDER_X264_PRESET ?? "veryfast") as X264Preset;
    const concurrency = options.concurrency ?? computeRenderConcurrency(finalShot, env);

    try {
      await renderMedia({
        serveUrl: server.url,
        composition,
        inputProps,
        codec: "h264",
        outputLocation: outputPath,
        colorSpace: "bt709",
        crf: options.crf ?? 18,
        x264Preset: preset,
        concurrency,
        puppeteerInstance: session.browser,
        onBrowserLog: ctx.onBrowserLog,
        cancelSignal: ctx.cancelSignal,
        timeoutInMilliseconds: session.timeoutInMilliseconds,
        onProgress: options.onProgress
          ? ({ progress }) => options.onProgress?.(progress)
          : undefined,
      });
    } finally {
      const nav = await ctx.checkNavigationViolation([outputPath]);
      if (nav.length > 0) {
        throw new Error(
          `Blocked unauthorized navigation to "${nav[0]}" during shot render; output removed.`,
        );
      }
    }

    const cspBlocked = [...ctx.cspBlocked];
    if (cspBlocked.length > 0) {
      fs.rmSync(outputPath, { force: true });
      throw new Error(
        `Custom shot triggered CSP violations during render (${cspBlocked.slice(0, 3).join("; ")}); output removed.`,
      );
    }

    return {
      outputPath,
      frames: composition.durationInFrames,
      fps: composition.fps,
      seconds: composition.durationInFrames / composition.fps,
      width: composition.width,
      height: composition.height,
      cspBlocked,
    };
  } finally {
    ctx.dispose();
    await server.close();
    await stagedAssets.cleanup();
    if (ownsSession) {
      await closeRenderSession(session);
    }
  }
}
