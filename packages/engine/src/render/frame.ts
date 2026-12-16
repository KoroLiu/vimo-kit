import fs from "node:fs";
import path from "node:path";
import { renderStill, selectComposition } from "@remotion/renderer";
import type { ShotSpec } from "@vimo-kit/schema";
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

export interface RenderFrameOptions {
  /** Shot specification when rendering the core `Shot` composition. */
  shot?: ShotSpec;
  /** Composition id (defaults to `"Shot"`). Supports `"SubtitleLayer"`, `"GridOverlay"`, etc. */
  compositionId?: string;
  /** Raw input props when rendering non-Shot compositions (e.g. `SubtitleLayer`). */
  inputProps?: Record<string, unknown>;
  /** Zero-based frame index; defaults to the middle frame of the composition. */
  frame?: number;
  /** Destination PNG path. Parent directories are created automatically. */
  outputPath: string;
  /** Project root for safe asset and codeFile resolution. */
  projectRoot?: string;
  /** Optional workspace root override. */
  workspaceRoot?: string;
  /** Optional shared RenderSession (isolated InvocationContext is still created per call). */
  session?: RenderSession;
  /** Override environment variables. */
  env?: NodeJS.ProcessEnv;
}

export interface RenderFrameResult {
  outputPath: string;
  frame: number;
  frames: number;
  fps: number;
  width: number;
  height: number;
  cspBlocked: string[];
}

/**
 * Render a single PNG frame from a Remotion composition inside an isolated,
 * exact-port CSP-locked browser invocation context.
 */
export async function renderFrame(options: RenderFrameOptions): Promise<RenderFrameResult> {
  const env = options.env ?? process.env;
  const compositionId = options.compositionId ?? "Shot";
  const outputPath = path.resolve(options.outputPath);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  let rawProps: Record<string, unknown>;
  let assetsMap: Record<string, string> | undefined;

  if (options.shot) {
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
    rawProps = activeShot as unknown as Record<string, unknown>;
    assetsMap = activeShot.assets;
  } else {
    const cleanProps = { ...(options.inputProps ?? {}) };
    delete cleanProps.compiled;
    rawProps = cleanProps;
    if (rawProps.assets && typeof rawProps.assets === "object" && !Array.isArray(rawProps.assets)) {
      assetsMap = rawProps.assets as Record<string, string>;
    }
  }

  const ownsSession = !options.session;
  const session =
    options.session ??
    (await createRenderSession({
      env,
      bundleOptions: { workspaceRoot: options.workspaceRoot, env },
    }));

  const stagedAssets = stageShotAssets(assetsMap, { projectRoot: options.projectRoot });
  const server = await startScopedBundleServer({
    bundleDir: session.bundle.bundleDir,
    scripts: session.bundle.scripts,
    fontsDir: session.fontsDir,
    assetsDir: stagedAssets.assetsDir ?? undefined,
    assetNonce: stagedAssets.assetNonce ?? undefined,
  });

  const ctx = session.createInvocationContext(server.origin);
  try {
    const finalProps: Record<string, unknown> =
      stagedAssets.count > 0
        ? { ...rawProps, assets: stagedAssets.rewriteAssetsForPort(server.port) }
        : rawProps;

    const composition = await selectComposition({
      serveUrl: server.url,
      id: compositionId,
      inputProps: finalProps,
      puppeteerInstance: session.browser,
      onBrowserLog: ctx.onBrowserLog,
      timeoutInMilliseconds: session.timeoutInMilliseconds,
    });

    const targetFrame =
      options.frame !== undefined
        ? Math.min(composition.durationInFrames - 1, Math.max(0, Math.round(options.frame)))
        : Math.floor(composition.durationInFrames / 2);

    try {
      await renderStill({
        serveUrl: server.url,
        composition,
        inputProps: finalProps,
        output: outputPath,
        frame: targetFrame,
        imageFormat: "png",
        puppeteerInstance: session.browser,
        onBrowserLog: ctx.onBrowserLog,
        cancelSignal: ctx.cancelSignal,
        timeoutInMilliseconds: session.timeoutInMilliseconds,
      });
    } finally {
      const nav = await ctx.checkNavigationViolation([outputPath]);
      if (nav.length > 0) {
        throw new Error(
          `Blocked unauthorized navigation to "${nav[0]}" during frame render; output removed.`,
        );
      }
    }

    return {
      outputPath,
      frame: targetFrame,
      frames: composition.durationInFrames,
      fps: composition.fps,
      width: composition.width,
      height: composition.height,
      cspBlocked: [...ctx.cspBlocked],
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
