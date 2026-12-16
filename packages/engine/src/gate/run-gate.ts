import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { renderFrames, renderStill, selectComposition } from "@remotion/renderer";
import type { GateDefect, GateReport, ShotSpec } from "@vimo-kit/schema";
import { computeRenderConcurrency } from "../browser/concurrency.js";
import {
  closeRenderSession,
  createRenderSession,
  type RenderSession,
} from "../browser/session.js";
import { startScopedBundleServer } from "../bundle/server.js";
import { measureImageContrast, readGrayBuffer } from "../measure/frame-stats.js";
import {
  evaluateCoarseSnapshots,
  evaluateFineSnapshots,
  mergeDefects,
  type CoarseMeasureData,
  type FineMeasureData,
  type MeasureThresholds,
  type RawDefectItem,
} from "../measure/layout.js";
import { stageShotAssets } from "../sandbox/assets.js";
import {
  checkShot,
  stripUntrustedCompiled,
  type CompiledShotSpec,
} from "../sandbox/typecheck.js";
import {
  buildContactSheet,
  pickFineSampleFrames,
  pickGateFrames,
} from "./contact-sheet.js";
import { buildGateReport } from "./report.js";

export interface RunGateOptions {
  shot: ShotSpec;
  /** Directory where sample PNG frames and the 6x6 contact sheet PNG are written. */
  outputDir: string;
  /** Project root for safe asset and codeFile resolution. */
  projectRoot?: string;
  /** Optional workspace root override. */
  workspaceRoot?: string;
  /** Number of frames to render for the contact sheet (default 36 for 6x6 sheet). */
  frameCount?: number;
  /** Number of key narrative frames to measure with MeasureOverlay fine mode (default 6). */
  fineSampleCount?: number;
  /** Explicit timestamps in seconds to sample instead of default spacing. */
  sampleSeconds?: number[];
  /** Custom layout measurement thresholds. */
  thresholds?: Partial<MeasureThresholds>;
  /** Also run coarse timeline pass (every 0.2s) for reading-duration & stagnation checks (default false). */
  includeCoarse?: boolean;
  /** Run real `tsc --noEmit` against `vimo-env.d.ts` for custom code shots (default true). */
  runTypecheck?: boolean;
  /** Optional shared RenderSession (per-invocation isolation is always enforced). */
  session?: RenderSession;
  /** Override environment variables. */
  env?: NodeJS.ProcessEnv;
}

export function cleanStaleGateArtifacts(outputDir: string): void {
  const sheetFramesDir = path.join(outputDir, "sheet-frames");
  fs.rmSync(sheetFramesDir, { recursive: true, force: true });
  if (!fs.existsSync(outputDir)) return;
  for (const entry of fs.readdirSync(outputDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (
      entry.name === "contact-sheet.png" ||
      entry.name === "grid-overlay.png" ||
      /^(?:frame|fine)-\d+\.png$/.test(entry.name)
    ) {
      fs.rmSync(path.join(outputDir, entry.name), { force: true });
    }
  }
}

/**
 * Dual-mode quality gate for both multimodal vision agents (6x6 contact sheet PNG)
 * and text-only agents like DeepSeek (structured `defects[]` + `textSummary`).
 */
export async function runGate(options: RunGateOptions): Promise<GateReport> {
  const env = options.env ?? process.env;
  const outputDir = path.resolve(options.outputDir);
  const shotId = options.shot.id;
  const aspect = options.shot.aspect;
  // P1-1: ALWAYS strip any caller-supplied `compiled` field and re-validate/compile from source.
  const cleanShot = stripUntrustedCompiled(options.shot);
  let activeShot: CompiledShotSpec = { ...cleanShot };

  // 1. Static security blacklist + TSX compile + real tsc --noEmit (zero render cost)
  if (activeShot.source === "code") {
    const checked = checkShot({
      shot: cleanShot,
      projectRoot: options.projectRoot,
      workspaceRoot: options.workspaceRoot,
      runTypecheck: options.runTypecheck !== false,
    });
    if (!checked.ok || !checked.compiled) {
      const defects: GateDefect[] = checked.issues.map((iss, idx) => ({
        id: `D${idx + 1}`,
        severity: "fatal",
        code: iss.code,
        message: iss.message,
        ...(iss.suggestion ? { suggestedFix: iss.suggestion } : {}),
      }));
      return buildGateReport({
        pass: false,
        ...(shotId ? { shotId } : {}),
        aspect,
        contactSheetPath: null,
        framePaths: [],
        momentsSec: [],
        problems: checked.problems,
        defects,
        measureError: null,
      });
    }
    activeShot = { ...cleanShot, compiled: checked.compiled };
  }

  fs.mkdirSync(outputDir, { recursive: true });
  // P1-6: Clean stale frame/sheet artifacts from prior gate rounds before rendering.
  cleanStaleGateArtifacts(outputDir);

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
  const problems: string[] = [];
  const rawDefects: RawDefectItem[] = [];
  const framePaths: string[] = [];
  let momentsSec: number[] = [];
  let contactSheetPath: string | null = null;
  let measureError: string | null = null;

  try {
    const finalShot: ShotSpec =
      stagedAssets.count > 0
        ? { ...activeShot, assets: stagedAssets.rewriteAssetsForPort(server.port) }
        : activeShot;
    const inputProps = finalShot as unknown as Record<string, unknown>;

    let composition;
    try {
      composition = await selectComposition({
        serveUrl: server.url,
        id: "Shot",
        inputProps,
        puppeteerInstance: session.browser,
        onBrowserLog: ctx.onBrowserLog,
        timeoutInMilliseconds: session.timeoutInMilliseconds,
      });
    } catch (err) {
      const msg = `Shot failed during initialization: ${String(err instanceof Error ? err.message : err).slice(0, 800)}`;
      return buildGateReport({
        pass: false,
        ...(shotId ? { shotId } : {}),
        aspect,
        contactSheetPath: null,
        framePaths: [],
        momentsSec: [],
        problems: [msg],
        defects: [
          {
            id: "D1",
            severity: "fatal",
            code: "render_error",
            message: msg,
            suggestedFix: "Fix the runtime exception thrown during initial component render.",
          },
        ],
        measureError: null,
      });
    }

    const fps = composition.fps;
    const totalFrames = composition.durationInFrames;
    const targetFrameCount = options.frameCount ?? 36;
    const contactFrames = pickGateFrames(totalFrames, fps, options.sampleSeconds, targetFrameCount);
    const fineFrames =
      options.sampleSeconds && options.sampleSeconds.length > 0
        ? contactFrames.slice(0, Math.min(contactFrames.length, options.fineSampleCount ?? 6))
        : pickFineSampleFrames(totalFrames, fps, finalShot.sentences, options.fineSampleCount ?? 6);

    const fineFramePngs = new Map<number, string>();
    const allRenderedPngs: string[] = [];

    // 2. Render fine-measured frames with MeasureOverlay active
    const fineProps = { ...composition.props, measureMode: "fine" as const };
    const fineComposition = { ...composition, props: fineProps };
    for (const frame of fineFrames) {
      const png = path.join(outputDir, `fine-${String(frame).padStart(4, "0")}.png`);
      try {
        await renderStill({
          serveUrl: server.url,
          composition: fineComposition,
          inputProps: fineProps,
          output: png,
          frame,
          imageFormat: "png",
          puppeteerInstance: session.browser,
          onBrowserLog: ctx.onBrowserLog,
          cancelSignal: ctx.cancelSignal,
          timeoutInMilliseconds: session.timeoutInMilliseconds,
        });
        fineFramePngs.set(frame, png);
        allRenderedPngs.push(png);
      } catch (err) {
        if (ctx.navigatedAway.length === 0) {
          const msg = `Failed to render frame ${frame}: ${String(err instanceof Error ? err.message : err).slice(0, 600)}`;
          problems.push(msg);
          rawDefects.push({
            key: `render_error|${frame}`,
            severity: "fatal",
            code: "render_error",
            frame,
            timeSec: Math.round((frame / fps) * 100) / 100,
            message: msg,
            suggestedFix: "Inspect component logic at this frame for NaN/undefined errors.",
          });
        }
        break;
      }
    }

    // 3. Render 36-frame contact sheet frames efficiently in parallel (reusing fine frames when possible)
    if (problems.length === 0 && ctx.navigatedAway.length === 0) {
      if (contactFrames.length <= 6) {
        for (const frame of contactFrames) {
          const existing = fineFramePngs.get(frame);
          if (existing) {
            framePaths.push(existing);
            continue;
          }
          const png = path.join(outputDir, `frame-${String(frame).padStart(4, "0")}.png`);
          try {
            await renderStill({
              serveUrl: server.url,
              composition,
              inputProps: composition.props,
              output: png,
              frame,
              imageFormat: "png",
              puppeteerInstance: session.browser,
              onBrowserLog: ctx.onBrowserLog,
              cancelSignal: ctx.cancelSignal,
              timeoutInMilliseconds: session.timeoutInMilliseconds,
            });
            framePaths.push(png);
            allRenderedPngs.push(png);
          } catch (err) {
            if (ctx.navigatedAway.length === 0) {
              const msg = `Failed to render frame ${frame}: ${String(err instanceof Error ? err.message : err).slice(0, 600)}`;
              problems.push(msg);
              rawDefects.push({
                key: `render_error|${frame}`,
                severity: "fatal",
                code: "render_error",
                frame,
                timeSec: Math.round((frame / fps) * 100) / 100,
                message: msg,
              });
            }
            break;
          }
        }
      } else {
        const sheetFramesDir = path.join(outputDir, "sheet-frames");
        fs.mkdirSync(sheetFramesDir, { recursive: true });
        const step = Math.max(1, Math.floor(totalFrames / targetFrameCount));
        try {
          await renderFrames({
            serveUrl: server.url,
            composition,
            inputProps: composition.props,
            imageFormat: "png",
            outputDir: sheetFramesDir,
            everyNthFrame: step,
            concurrency: computeRenderConcurrency(finalShot, env),
            onStart: () => {},
            onFrameUpdate: () => {},
            puppeteerInstance: session.browser,
            onBrowserLog: ctx.onBrowserLog,
            cancelSignal: ctx.cancelSignal,
            timeoutInMilliseconds: session.timeoutInMilliseconds,
          });
          const emitted = fs
            .readdirSync(sheetFramesDir)
            .filter((n) => n.endsWith(".png"))
            .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
            .map((n) => path.join(sheetFramesDir, n));

          const pickedCount = Math.min(targetFrameCount, emitted.length);
          for (let i = 0; i < pickedCount; i++) {
            const idx =
              pickedCount === 1
                ? 0
                : Math.round((i * (emitted.length - 1)) / (pickedCount - 1));
            const p = emitted[idx];
            if (p && !framePaths.includes(p)) {
              framePaths.push(p);
              allRenderedPngs.push(p);
            }
          }
        } catch (err) {
          if (ctx.navigatedAway.length === 0) {
            const msg = `Failed during contact sheet frame render: ${String(err instanceof Error ? err.message : err).slice(0, 600)}`;
            problems.push(msg);
            rawDefects.push({
              key: "render_error|sheet",
              severity: "fatal",
              code: "render_error",
              frame: 0,
              timeSec: 0,
              message: msg,
            });
          }
        }
      }
    }

    // 4. Security guards: navigation & CSP violations
    const navViolations = await ctx.checkNavigationViolation(allRenderedPngs);
    if (navViolations.length > 0) {
      framePaths.length = 0;
      const msg = `Shot attempted unauthorized navigation to "${navViolations[0]}"; render aborted and frames deleted.`;
      problems.push(msg);
      rawDefects.push({
        key: "navigation_blocked|0",
        severity: "fatal",
        code: "navigation_blocked",
        frame: 0,
        timeSec: 0,
        message: msg,
        suggestedFix: "Remove any location/history navigation calls from the shot.",
      });
    }

    if (ctx.cspBlocked.size > 0) {
      const blockedList = [...ctx.cspBlocked].slice(0, 5).join("; ");
      const msg = `CSP blocked disallowed resource/network access: ${blockedList}`;
      problems.push(msg);
      rawDefects.push({
        key: "csp_blocked|0",
        severity: "fatal",
        code: "csp_blocked",
        frame: 0,
        timeSec: 0,
        message: msg,
        suggestedFix: "Remove external URLs, fetches, or embeds; import images into project assets.",
      });
    }

    // 5. Pixel-level blank frame & static video verification (pure Node PNG decoding)
    if (problems.length === 0 && framePaths.length > 0) {
      const checkSample =
        framePaths.length <= 6
          ? framePaths
          : [
              framePaths[0],
              framePaths[Math.floor(framePaths.length / 2)],
              framePaths[framePaths.length - 1],
            ];
      const contrasts = checkSample.map((p) => measureImageContrast(p));
      if (Math.max(...contrasts) < 40) {
        const msg = `Rendered frames appear nearly blank / flat solid color (luma range: ${contrasts.join(", ")}).`;
        problems.push(msg);
        rawDefects.push({
          key: "blank_frame|contrast",
          severity: "fatal",
          code: "blank_frame",
          frame: 0,
          timeSec: 0,
          message: msg,
          suggestedFix: "Verify colors, opacity, and entrance timing so visible elements render on screen.",
        });
      }

      if (checkSample.length > 1) {
        const hashes = new Set(
          checkSample.map((p) => crypto.createHash("sha1").update(fs.readFileSync(p)).digest("hex")),
        );
        if (hashes.size === 1) {
          const msg = `Sampled frames are pixel-identical from start to end; shot has no animation.`;
          problems.push(msg);
          rawDefects.push({
            key: "static_video|identical",
            severity: "error",
            code: "static_video",
            frame: 0,
            timeSec: 0,
            message: msg,
            suggestedFix: "Drive animation from useCurrentFrame() / interpolate() / spring() so visuals evolve over time.",
          });
        }
      }
    }

    // 6. Bilingual layout measurement (fine + optional coarse)
    if (problems.length === 0) {
      const fineByFrame = new Map<number, FineMeasureData>();
      for (const entry of ctx.measureLogs) {
        if (entry.fine === true) {
          fineByFrame.set(entry.frame, entry as unknown as FineMeasureData);
        }
      }
      const fineSnapshots = fineFrames.map((f) => fineByFrame.get(f) ?? null);
      const validFine = fineSnapshots.filter((m): m is FineMeasureData => m !== null);

      let coarseSnapshots: CoarseMeasureData[] = [];
      if (options.includeCoarse) {
        const startLogIdx = ctx.measureLogs.length;
        const coarseProps = { ...composition.props, measureMode: "coarse" as const };
        const coarseComposition = { ...composition, props: coarseProps };
        try {
          await renderFrames({
            serveUrl: server.url,
            composition: coarseComposition,
            inputProps: coarseProps,
            imageFormat: "none",
            outputDir: null,
            everyNthFrame: Math.max(1, Math.round(fps * 0.2)),
            concurrency: computeRenderConcurrency(finalShot, env),
            onStart: () => {},
            onFrameUpdate: () => {},
            puppeteerInstance: session.browser,
            onBrowserLog: ctx.onBrowserLog,
            cancelSignal: ctx.cancelSignal,
            timeoutInMilliseconds: session.timeoutInMilliseconds,
          });
          await new Promise((r) => setTimeout(r, 100));
          coarseSnapshots = ctx.measureLogs
            .slice(startLogIdx)
            .filter((e) => e.fine === false) as unknown as CoarseMeasureData[];
        } catch (err) {
          measureError = `Coarse layout pass failed: ${String(err instanceof Error ? err.message : err).slice(0, 400)}`;
        }
      }

      const erroredSnap = [...fineSnapshots, ...coarseSnapshots].find((m) => m && m.error);
      if (erroredSnap?.error) {
        measureError = `MeasureOverlay error: ${erroredSnap.error}`;
      } else if (validFine.length === 0) {
        measureError = "No MeasureOverlay fine snapshots were captured.";
      } else {
        const grayByFrame: Record<number, Uint8Array | undefined> = {};
        for (const [frame, png] of fineFramePngs.entries()) {
          const gray = readGrayBuffer(png);
          if (gray) grayByFrame[frame] = gray;
        }
        rawDefects.push(
          ...evaluateFineSnapshots(validFine, grayByFrame, options.thresholds, fps),
          ...evaluateCoarseSnapshots(coarseSnapshots, options.thresholds, fps, totalFrames),
        );
      }
    }

    // 7. Build 6x6 contact sheet PNG (overlay GridOverlay on <=6 tile sheets or tile 36 frames cleanly)
    if (problems.length === 0 && framePaths.length > 0) {
      let gridOverlayPath: string | null = null;
      if (framePaths.length <= 6) {
        const gridPng = path.join(outputDir, "grid-overlay.png");
        try {
          const gridComp = await selectComposition({
            serveUrl: server.url,
            id: "GridOverlay",
            inputProps: { aspect },
            puppeteerInstance: session.browser,
            onBrowserLog: ctx.onBrowserLog,
            timeoutInMilliseconds: session.timeoutInMilliseconds,
          });
          await renderStill({
            serveUrl: server.url,
            composition: gridComp,
            inputProps: { aspect },
            output: gridPng,
            frame: 0,
            imageFormat: "png",
            puppeteerInstance: session.browser,
            onBrowserLog: ctx.onBrowserLog,
            cancelSignal: ctx.cancelSignal,
            timeoutInMilliseconds: session.timeoutInMilliseconds,
          });
          gridOverlayPath = gridPng;
        } catch {
          gridOverlayPath = null;
        }
      }

      contactSheetPath = buildContactSheet({
        framePaths,
        aspect,
        outputPath: path.join(outputDir, "contact-sheet.png"),
        gridOverlayPath,
        cols: framePaths.length >= 16 ? 6 : undefined,
      });
    }

    // P1-5: Fail closed whenever layout telemetry errored or was missing.
    if (measureError) {
      rawDefects.push({
        key: "measure_error|0",
        severity: "error",
        code: "measure_error",
        frame: 0,
        timeSec: 0,
        message: measureError,
        suggestedFix:
          "Ensure the shot mounts cleanly so MeasureOverlay emits telemetry, then re-run gate.",
      });
    }

    momentsSec = contactFrames
      .slice(0, framePaths.length)
      .map((f) => Math.round((f / fps) * 100) / 100);

    const defects = mergeDefects(rawDefects, options.thresholds);
    const hasBlockingDefect =
      problems.length > 0 ||
      Boolean(measureError) ||
      defects.some((d) => d.severity === "fatal" || d.severity === "error");

    return buildGateReport({
      pass: !hasBlockingDefect,
      ...(shotId ? { shotId } : {}),
      aspect,
      contactSheetPath,
      framePaths,
      momentsSec,
      problems,
      defects,
      measureError,
    });
  } finally {
    ctx.dispose();
    await server.close();
    await stagedAssets.cleanup();
    if (ownsSession) {
      await closeRenderSession(session);
    }
  }
}
