import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderFrames, renderStill, selectComposition } from "@remotion/renderer";
import type { DefectCode, DefectSeverity, GateDefect, ShotSpec } from "@vimo-kit/schema";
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
import {
  computeWcagContrastRatio,
  readGrayBuffer,
  type PixelBox,
} from "./frame-stats.js";
import { countBilingualText } from "./text-metrics.js";

const COL_LABELS = "ABCDEF";
const GRID_DIM = 6;

export interface SafeAreaSpec {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  subtitleTop: number;
  graphicBottom: number;
}

export interface MeasuredTextRecord {
  text: string;
  boxes: PixelBox[];
  opacity: number;
  fontSize: number;
  samplePoints: number;
  occludedBy: { label: string; points: number } | null;
  restingOn: { label: string; points: number } | null;
}

export interface MeasuredShapeRecord {
  label: string;
  box: PixelBox;
}

export interface FineMeasureData {
  frame: number;
  fine: true;
  width: number;
  height: number;
  safeArea: SafeAreaSpec;
  texts: MeasuredTextRecord[];
  shapes: MeasuredShapeRecord[];
  largeSubjectBoxes: PixelBox[];
  hasCanvas: boolean;
  hasLargeCanvas: boolean;
  canvasValid: boolean;
  canvasUnreadable: boolean;
  hasStage: boolean;
  stageTexts: string[];
  fontErrors?: string[];
  error?: string;
}

export interface CoarseMeasureData {
  frame: number;
  fine: false;
  texts: Array<{ path: string; text: string; visible: boolean }>;
  fingerprint: number;
  canvasUnreadable: boolean;
  error?: string;
}

export interface MeasureThresholds {
  minFontRatio: number;
  minContrastRatio: number;
  charsPerSecZh: number;
  wordsPerSecEn: number;
  readBufferSec: number;
  stagnantSec: number;
  edgeTolerancePx: number;
  occlusionRatio: number;
  maxDefects: number;
}

export const DEFAULT_MEASURE_THRESHOLDS: MeasureThresholds = {
  minFontRatio: 0.026,
  minContrastRatio: 3.0,
  charsPerSecZh: 4.5,
  wordsPerSecEn: 2.8,
  readBufferSec: 1.5,
  stagnantSec: 3.0,
  edgeTolerancePx: 4,
  occlusionRatio: 0.2,
  maxDefects: 12,
};

const DEFECT_PRIORITY: DefectCode[] = [
  "compile_error",
  "type_error",
  "sandbox_violation",
  "navigation_blocked",
  "csp_blocked",
  "render_error",
  "blank_frame",
  "static_video",
  "out_of_bounds",
  "subtitle_overlap",
  "occluded",
  "text_too_small",
  "low_contrast",
  "edge_crowding",
  "unreadable_duration",
  "stagnant_segment",
  "stage_text_leak",
  "measure_error",
];

function roundSec(frame: number, fps: number): number {
  return Math.round((frame / fps) * 100) / 100;
}

function quoteText(text: string): string {
  const clean = String(text).trim();
  return clean.length > 32 ? `${clean.slice(0, 32)}...` : clean;
}

function unionBoxes(boxes: PixelBox[]): PixelBox {
  const x = Math.min(...boxes.map((b) => b[0]));
  const y = Math.min(...boxes.map((b) => b[1]));
  const r = Math.max(...boxes.map((b) => b[0] + b[2]));
  const d = Math.max(...boxes.map((b) => b[1] + b[3]));
  return [x, y, r - x, d - y];
}

function boxArea(b: PixelBox): number {
  return Math.max(0, b[2]) * Math.max(0, b[3]);
}

function intersectBox(a: PixelBox, b: PixelBox): PixelBox | null {
  const x = Math.max(a[0], b[0]);
  const y = Math.max(a[1], b[1]);
  const r = Math.min(a[0] + a[2], b[0] + b[2]);
  const d = Math.min(a[1] + a[3], b[1] + b[3]);
  return r > x && d > y ? [x, y, r - x, d - y] : null;
}

/**
 * Convert a pixel bounding box `[x, y, w, h]` into a 6x6 contact-sheet grid cell coordinate
 * matching `GateDefectSchema`'s regex `/^[A-F][1-6](?:-[A-F][1-6])?$/` (e.g. `"C3"` or `"B2-D4"`).
 */
export function boxToGridCell(box: PixelBox, width: number, height: number): string {
  const clampIdx = (v: number) => Math.max(0, Math.min(GRID_DIM - 1, v));
  const c0 = clampIdx(Math.floor((box[0] / Math.max(1, width)) * GRID_DIM));
  const r0 = clampIdx(Math.floor((box[1] / Math.max(1, height)) * GRID_DIM));
  const c1 = clampIdx(Math.floor(((box[0] + Math.max(1, box[2]) - 1) / Math.max(1, width)) * GRID_DIM));
  const r1 = clampIdx(Math.floor(((box[1] + Math.max(1, box[3]) - 1) / Math.max(1, height)) * GRID_DIM));
  const start = `${COL_LABELS[c0]}${r0 + 1}`;
  const end = `${COL_LABELS[c1]}${r1 + 1}`;
  return start === end ? start : `${start}-${end}`;
}

export interface RawDefectItem {
  key: string;
  severity: DefectSeverity;
  code: DefectCode;
  message: string;
  textQuote?: string;
  gridCell?: string;
  frame: number;
  timeSec: number;
  box?: PixelBox;
  suggestedFix?: string;
}

/**
 * Evaluate fine per-frame DOM/pixel snapshots for layout defects:
 * clipping/overflow, safe-area crowding, subtitle collision, text/element occlusion,
 * tiny unreadable text, low WCAG contrast, blank frames, stage text leaks, and font errors.
 */
export function evaluateFineSnapshots(
  snapshots: readonly (FineMeasureData | null)[],
  grayByFrame: Record<number, Uint8Array | undefined>,
  thresholds: Partial<MeasureThresholds> = {},
  fps = 30,
): RawDefectItem[] {
  const t: MeasureThresholds = { ...DEFAULT_MEASURE_THRESHOLDS, ...thresholds };
  const items: RawDefectItem[] = [];

  const push = (item: Omit<RawDefectItem, "timeSec">) => {
    items.push({ ...item, timeSec: roundSec(item.frame, fps) });
  };

  for (const snap of snapshots) {
    if (!snap || snap.error || !Array.isArray(snap.texts)) continue;
    const { width, height, safeArea } = snap;
    const viewport: PixelBox = [0, 0, width, height];
    const minFontPx = t.minFontRatio * Math.min(width, height);

    if (snap.fontErrors && snap.fontErrors.length > 0) {
      push({
        key: `measure_error|fonts|${snap.fontErrors.join(",")}`,
        severity: "warning",
        code: "measure_error",
        frame: snap.frame,
        message: `Font load failure detected: ${snap.fontErrors.join(", ")}.`,
        suggestedFix: "Run `vimo fonts install` or fall back to bundled sans/serif/mono font stacks.",
      });
    }

    if (snap.stageTexts && snap.stageTexts.length > 0) {
      push({
        key: `stage_text_leak|${snap.stageTexts[0]}`,
        severity: "warning",
        code: "stage_text_leak",
        frame: snap.frame,
        textQuote: quoteText(snap.stageTexts[0]),
        message: `Stage wrapper leaked visible text outside subject root: "${quoteText(snap.stageTexts[0])}".`,
        suggestedFix: "Remove visible text labels from decorative stage wrapper elements.",
      });
    }

    const visibleTexts = snap.texts.filter((item) => item.opacity >= 0.5 && item.boxes.length > 0);
    const hasVisualContent =
      visibleTexts.length > 0 ||
      snap.shapes.length > 0 ||
      snap.largeSubjectBoxes.length > 0 ||
      snap.canvasValid ||
      snap.canvasUnreadable;

    if (!hasVisualContent) {
      push({
        key: `blank_frame|empty`,
        severity: "error",
        code: "blank_frame",
        frame: snap.frame,
        message: `Frame ${snap.frame} has no visible text, shapes, or drawn canvas content.`,
        suggestedFix: "Ensure primary visuals enter early enough and remain visible during the shot.",
      });
    }

    for (const txt of visibleTexts) {
      const box = unionBoxes(txt.boxes);
      const onScreen = intersectBox(box, viewport);
      if (!onScreen) continue;
      const cell = boxToGridCell(box, width, height);
      const quote = quoteText(txt.text);

      // 1. Out of bounds / viewport clipping
      const overLeft = -box[0];
      const overRight = box[0] + box[2] - width;
      const overTop = -box[1];
      const overBottom = box[1] + box[3] - height;
      const maxOver = Math.max(overLeft, overRight, overTop, overBottom);

      if (maxOver > 2) {
        const edge =
          maxOver === overLeft
            ? "left"
            : maxOver === overRight
              ? "right"
              : maxOver === overTop
                ? "top"
                : "bottom";
        push({
          key: `out_of_bounds|${txt.text}`,
          severity: "error",
          code: "out_of_bounds",
          frame: snap.frame,
          textQuote: quote,
          gridCell: cell,
          box,
          message: `Text "${quote}" clips past the ${edge} viewport edge by ~${Math.round(maxOver)}px (box ${box.join(",")}, cell ${cell}).`,
          suggestedFix: `Move or wrap "${quote}" inside the safe area [${safeArea.x0}..${safeArea.x1}, ${safeArea.y0}..${safeArea.y1}] or reduce font size.`,
        });
      } else if (
        box[0] < safeArea.x0 - t.edgeTolerancePx ||
        box[0] + box[2] > safeArea.x1 + t.edgeTolerancePx ||
        box[1] < safeArea.y0 - t.edgeTolerancePx
      ) {
        const edgeDesc =
          box[0] < safeArea.x0 - t.edgeTolerancePx
            ? `left safe margin (x=${safeArea.x0})`
            : box[0] + box[2] > safeArea.x1 + t.edgeTolerancePx
              ? `right safe margin (x=${safeArea.x1})`
              : `top safe margin (y=${safeArea.y0})`;
        push({
          key: `edge_crowding|${txt.text}`,
          severity: "warning",
          code: "edge_crowding",
          frame: snap.frame,
          textQuote: quote,
          gridCell: cell,
          box,
          message: `Text "${quote}" crowds past the ${edgeDesc} (box ${box.join(",")}, cell ${cell}).`,
          suggestedFix: `Add inner padding so "${quote}" stays within x=[${safeArea.x0},${safeArea.x1}], y>=${safeArea.y0}.`,
        });
      }

      // 2. Subtitle zone collision
      if (box[1] + box[3] > safeArea.subtitleTop + t.edgeTolerancePx) {
        push({
          key: `subtitle_overlap|${txt.text}`,
          severity: "error",
          code: "subtitle_overlap",
          frame: snap.frame,
          textQuote: quote,
          gridCell: cell,
          box,
          message: `Text "${quote}" enters the subtitle reserve band (y=${safeArea.subtitleTop}+); bottom edge reaches y=${box[1] + box[3]} (cell ${cell}).`,
          suggestedFix: `Raise "${quote}" above y=${safeArea.subtitleTop} (safe y1=${safeArea.y1}) to avoid colliding with subtitles.`,
        });
      }

      // 3. Text occlusion / text-on-text overlap
      const sameTextLabel = `text "${txt.text.slice(0, 18)}"`;
      const isCoLocated = (other: MeasuredTextRecord) => {
        if (other === txt || other.boxes.length !== 1 || txt.boxes.length !== 1) return false;
        const inter = intersectBox(txt.boxes[0], other.boxes[0]);
        return (
          Boolean(inter) &&
          boxArea(inter!) >= 0.8 * Math.max(boxArea(txt.boxes[0]), boxArea(other.boxes[0]))
        );
      };
      const isCoLocatedLabel = (hit: { label: string } | null) =>
        Boolean(hit?.label.startsWith('text "')) &&
        visibleTexts.some((o) => hit!.label === `text "${o.text.slice(0, 18)}"` && isCoLocated(o));
      const isStackedGroup = visibleTexts.some(isCoLocated);

      if (
        txt.samplePoints >= 2 &&
        txt.occludedBy &&
        txt.occludedBy.label !== sameTextLabel &&
        !isCoLocatedLabel(txt.occludedBy) &&
        txt.occludedBy.points / txt.samplePoints >= t.occlusionRatio
      ) {
        const pct = Math.round((100 * txt.occludedBy.points) / txt.samplePoints);
        push({
          key: `occluded|${txt.text}`,
          severity: "error",
          code: "occluded",
          frame: snap.frame,
          textQuote: quote,
          gridCell: cell,
          box,
          message: `Text "${quote}" is ~${pct}% occluded by ${txt.occludedBy.label} (cell ${cell}).`,
          suggestedFix: `Separate z-index or layout position of "${quote}" and ${txt.occludedBy.label} so text is unobstructed.`,
        });
      } else if (
        txt.samplePoints >= 2 &&
        txt.restingOn &&
        txt.restingOn.label.startsWith('text "') &&
        txt.restingOn.label !== sameTextLabel &&
        txt.restingOn.points / txt.samplePoints >= t.occlusionRatio &&
        txt.restingOn.points / txt.samplePoints <= 1 - t.occlusionRatio
      ) {
        push({
          key: `occluded|${txt.text}`,
          severity: "error",
          code: "occluded",
          frame: snap.frame,
          textQuote: quote,
          gridCell: cell,
          box,
          message: `Text "${quote}" partially overlaps ${txt.restingOn.label} (cell ${cell}).`,
          suggestedFix: `Increase vertical/horizontal spacing between "${quote}" and ${txt.restingOn.label}.`,
        });
      }

      // 4. Tiny unreadable text
      if (txt.fontSize < minFontPx - 0.5 && txt.text.replace(/\s+/g, "").length > 0) {
        push({
          key: `text_too_small|${txt.text}`,
          severity: "warning",
          code: "text_too_small",
          frame: snap.frame,
          textQuote: quote,
          gridCell: cell,
          box,
          message: `Text "${quote}" rendered at ${txt.fontSize}px, below minimum legible size ${Math.round(minFontPx)}px (${(t.minFontRatio * 100).toFixed(1)}% of short edge, cell ${cell}).`,
          suggestedFix: `Increase font size of "${quote}" to at least ${Math.ceil(minFontPx)}px.`,
        });
      }

      // 5. Low WCAG contrast
      const gray = grayByFrame[snap.frame];
      if (gray && !isStackedGroup && txt.fontSize >= minFontPx * 0.6) {
        const clippedBoxes = txt.boxes
          .map((b) => intersectBox(b, viewport))
          .filter((b): b is PixelBox => b !== null);
        const ratio = computeWcagContrastRatio(gray, width, height, clippedBoxes);
        if (ratio !== null && ratio < t.minContrastRatio) {
          push({
            key: `low_contrast|${txt.text}`,
            severity: "warning",
            code: "low_contrast",
            frame: snap.frame,
            textQuote: quote,
            gridCell: cell,
            box,
            message: `Text "${quote}" has low contrast ratio ${ratio}:1 (minimum ${t.minContrastRatio}:1, cell ${cell}).`,
            suggestedFix: `Use higher-contrast palette.ink/palette.accent or add a backing plate behind "${quote}".`,
          });
        }
      }
    }

    // 6. Shape clipping out of viewport
    for (const shape of snap.shapes ?? []) {
      const area = boxArea(shape.box);
      if (area <= 0) continue;
      const inside = intersectBox(shape.box, viewport);
      const outRatio = 1 - (inside ? boxArea(inside) : 0) / area;
      if (inside && outRatio >= 0.15) {
        const cell = boxToGridCell(shape.box, width, height);
        push({
          key: `out_of_bounds|shape|${shape.label}`,
          severity: "error",
          code: "out_of_bounds",
          frame: snap.frame,
          gridCell: cell,
          box: shape.box,
          message: `${shape.label} has ${Math.round(outRatio * 100)}% of its area outside the viewport (cell ${cell}).`,
          suggestedFix: `Scale down or reposition ${shape.label} so it fits cleanly inside the ${width}x${height} frame.`,
        });
      }
    }
  }

  return items;
}

/**
 * Evaluate coarse timeline snapshots for bilingual reading duration (`unreadable_duration`)
 * and stagnant segments (`stagnant_segment`).
 */
export function evaluateCoarseSnapshots(
  snapshots: readonly CoarseMeasureData[],
  thresholds: Partial<MeasureThresholds> = {},
  fps = 30,
  totalFrames = 90,
): RawDefectItem[] {
  const t: MeasureThresholds = { ...DEFAULT_MEASURE_THRESHOLDS, ...thresholds };
  const list = snapshots
    .filter((m) => m && !m.error && Array.isArray(m.texts))
    .sort((a, b) => a.frame - b.frame);
  const out: RawDefectItem[] = [];
  if (list.length < 2) return out;

  const step = Math.max(1, list[1].frame - list[0].frame);
  const normalizeTextKey = (s: string) => String(s).replace(/[\d.,]+/g, "#");

  interface ActiveRun {
    fromFrame: number;
    toFrame: number;
    text: string;
    key: string;
    path: string;
  }

  const runs: ActiveRun[] = [];
  let active: ActiveRun[] = [];

  for (const snap of list) {
    const next: ActiveRun[] = [];
    for (const item of snap.texts) {
      if (!item.visible) continue;
      const key = normalizeTextKey(item.text);
      const match = active.find(
        (r) =>
          !next.includes(r) &&
          (r.key === key ||
            (r.path === item.path &&
              (item.text.startsWith(r.text) || r.text.startsWith(item.text)))),
      );
      if (match) {
        match.toFrame = snap.frame;
        match.text = item.text;
        match.key = key;
        match.path = item.path;
        next.push(match);
      } else {
        const created: ActiveRun = {
          fromFrame: snap.frame,
          toFrame: snap.frame,
          text: item.text,
          key,
          path: item.path,
        };
        runs.push(created);
        next.push(created);
      }
    }
    active = next;
  }

  for (const run of runs) {
    const metrics = countBilingualText(run.text, {
      charsPerSecZh: t.charsPerSecZh,
      wordsPerSecEn: t.wordsPerSecEn,
      readBufferSec: t.readBufferSec,
    });
    if (metrics.totalUnits < 2) continue;
    const visibleSec = (run.toFrame - run.fromFrame + step) / fps;
    if (visibleSec >= (0.9 * totalFrames) / fps) continue;
    if (visibleSec < metrics.readingSeconds) {
      const quote = quoteText(run.text);
      const unitDesc =
        metrics.cjkChars > 0 && metrics.latinWords > 0
          ? `${metrics.cjkChars} CJK chars + ${metrics.latinWords} words`
          : metrics.cjkChars > 0
            ? `${metrics.cjkChars} CJK chars`
            : `${metrics.latinWords} words`;
      out.push({
        key: `unreadable_duration|${run.text}`,
        severity: "warning",
        code: "unreadable_duration",
        frame: run.fromFrame,
        timeSec: roundSec(run.fromFrame, fps),
        textQuote: quote,
        message: `Text "${quote}" (${unitDesc}) stays visible for only ${visibleSec.toFixed(1)}s; needs ~${metrics.readingSeconds.toFixed(1)}s to read.`,
        suggestedFix: `Keep "${quote}" on screen longer or shorten the copy.`,
      });
    }
  }

  if (!list.some((m) => m.canvasUnreadable)) {
    let startIdx = 0;
    for (let i = 1; i <= list.length; i++) {
      if (i < list.length && list[i].fingerprint === list[startIdx].fingerprint) continue;
      const startFrame = list[startIdx].frame;
      const endFrame = list[i - 1].frame;
      const durSec = (endFrame - startFrame) / fps;
      if (durSec >= t.stagnantSec) {
        out.push({
          key: `stagnant_segment|${startFrame}`,
          severity: "warning",
          code: "stagnant_segment",
          frame: startFrame,
          timeSec: roundSec(startFrame, fps),
          message: `Visuals stay frozen for ${durSec.toFixed(1)}s (${roundSec(startFrame, fps)}s-${roundSec(endFrame, fps)}s), exceeding ${t.stagnantSec}s threshold.`,
          suggestedFix: "Add subtle motion, camera drift, or staged element reveal during the hold.",
        });
      }
      startIdx = i;
    }
  }

  return out;
}

/**
 * Deduplicate raw per-frame defects by semantic key, prioritize by severity/code,
 * and emit schema-valid `GateDefect[]`.
 */
export function mergeDefects(
  items: readonly RawDefectItem[],
  thresholds: Partial<MeasureThresholds> = {},
): GateDefect[] {
  const maxDefects = thresholds.maxDefects ?? DEFAULT_MEASURE_THRESHOLDS.maxDefects;
  const deduped = new Map<string, RawDefectItem>();

  for (const item of items) {
    if (!deduped.has(item.key)) {
      deduped.set(item.key, item);
    }
  }

  const ordered: RawDefectItem[] = [];
  for (const code of DEFECT_PRIORITY) {
    const group = [...deduped.values()].filter((d) => d.code === code);
    ordered.push(...group.slice(0, 4));
  }

  return ordered.slice(0, maxDefects).map((item, idx) => {
    const defect: GateDefect = {
      id: `D${idx + 1}`,
      severity: item.severity,
      code: item.code,
      message: item.message,
      ...(item.textQuote ? { textQuote: item.textQuote } : {}),
      ...(item.gridCell ? { gridCell: item.gridCell } : {}),
      frame: item.frame,
      timeSec: item.timeSec,
      ...(item.box ? { box: item.box } : {}),
      ...(item.suggestedFix ? { suggestedFix: item.suggestedFix } : {}),
    };
    return defect;
  });
}

export interface MeasureLayoutOptions {
  shot: ShotSpec;
  projectRoot?: string;
  workspaceRoot?: string;
  sampleSeconds?: number[];
  thresholds?: Partial<MeasureThresholds>;
  includeCoarse?: boolean;
  session?: RenderSession;
  env?: NodeJS.ProcessEnv;
}

export interface MeasureLayoutResult {
  pass: boolean;
  defects: GateDefect[];
  fineSnapshots: Array<FineMeasureData | null>;
  coarseSnapshots: CoarseMeasureData[];
  sampledFrames: number[];
  measureError: string | null;
}

/**
 * Render sample frames with `MeasureOverlay` inside an isolated browser invocation context
 * and return bilingual layout defects.
 */
export async function measureLayout(options: MeasureLayoutOptions): Promise<MeasureLayoutResult> {
  const env = options.env ?? process.env;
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
      return {
        pass: false,
        defects: checked.issues.map((iss, i) => ({
          id: `D${i + 1}`,
          severity: "fatal",
          code: iss.code,
          message: iss.message,
          ...(iss.suggestion ? { suggestedFix: iss.suggestion } : {}),
        })),
        fineSnapshots: [],
        coarseSnapshots: [],
        sampledFrames: [],
        measureError: null,
      };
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
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-measure-"));
  const server = await startScopedBundleServer({
    bundleDir: session.bundle.bundleDir,
    scripts: session.bundle.scripts,
    fontsDir: session.fontsDir,
    assetsDir: stagedAssets.assetsDir ?? undefined,
    assetNonce: stagedAssets.assetNonce ?? undefined,
  });

  const ctx = session.createInvocationContext(server.origin);
  try {
    const rewrittenAssets =
      stagedAssets.count > 0 ? stagedAssets.rewriteAssetsForPort(server.port) : activeShot.assets;
    const inputProps: ShotSpec = { ...activeShot, assets: rewrittenAssets };

    const composition = await selectComposition({
      serveUrl: server.url,
      id: "Shot",
      inputProps: inputProps as unknown as Record<string, unknown>,
      puppeteerInstance: session.browser,
      onBrowserLog: ctx.onBrowserLog,
      timeoutInMilliseconds: session.timeoutInMilliseconds,
    });

    const fps = composition.fps;
    const totalFrames = composition.durationInFrames;
    const defaultSeconds = [
      Math.min(0.4, Math.max(0, activeShot.seconds * 0.15)),
      activeShot.seconds * 0.5,
      Math.max(0, activeShot.seconds - 0.4),
    ];
    const secondsList =
      options.sampleSeconds && options.sampleSeconds.length > 0
        ? options.sampleSeconds
        : defaultSeconds;

    const sampledFrames = [
      ...new Set(
        secondsList.map((sec) =>
          Math.min(totalFrames - 1, Math.max(0, Math.round(Number(sec) * fps))),
        ),
      ),
    ].sort((a, b) => a - b);

    const fineProps = { ...composition.props, measureMode: "fine" as const };
    const fineComposition = { ...composition, props: fineProps };
    const pngPaths: string[] = [];

    for (const frame of sampledFrames) {
      const png = path.join(tempDir, `measure-${frame}.png`);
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
      pngPaths.push(png);
    }

    const navViolations = await ctx.checkNavigationViolation(pngPaths);
    if (navViolations.length > 0) {
      return {
        pass: false,
        defects: [
          {
            id: "D1",
            severity: "fatal",
            code: "navigation_blocked",
            message: `Shot attempted unauthorized navigation to ${navViolations[0]}.`,
            suggestedFix: "Remove any navigation or location/history mutations.",
          },
        ],
        fineSnapshots: [],
        coarseSnapshots: [],
        sampledFrames,
        measureError: null,
      };
    }

    const fineByFrame = new Map<number, FineMeasureData>();
    for (const entry of ctx.measureLogs) {
      if (entry.fine === true) {
        fineByFrame.set(entry.frame, entry as unknown as FineMeasureData);
      }
    }
    const fineSnapshots = sampledFrames.map((f) => fineByFrame.get(f) ?? null);

    let coarseSnapshots: CoarseMeasureData[] = [];
    if (options.includeCoarse) {
      const logStart = ctx.measureLogs.length;
      const coarseProps = { ...composition.props, measureMode: "coarse" as const };
      const coarseComposition = { ...composition, props: coarseProps };
      await renderFrames({
        serveUrl: server.url,
        composition: coarseComposition,
        inputProps: coarseProps,
        imageFormat: "none",
        outputDir: null,
        everyNthFrame: Math.max(1, Math.round(fps * 0.2)),
        concurrency: computeRenderConcurrency(activeShot, env),
        onStart: () => {},
        onFrameUpdate: () => {},
        puppeteerInstance: session.browser,
        onBrowserLog: ctx.onBrowserLog,
        cancelSignal: ctx.cancelSignal,
        timeoutInMilliseconds: session.timeoutInMilliseconds,
      });
      await new Promise((r) => setTimeout(r, 100));
      coarseSnapshots = ctx.measureLogs
        .slice(logStart)
        .filter((e) => e.fine === false) as unknown as CoarseMeasureData[];
    }

    const errored = [...fineSnapshots, ...coarseSnapshots].find((m) => m && m.error);
    if (errored?.error) {
      const msg = `MeasureOverlay error: ${errored.error}`;
      return {
        pass: false,
        defects: [
          {
            id: "D1",
            severity: "error",
            code: "measure_error",
            frame: 0,
            timeSec: 0,
            message: msg,
            suggestedFix:
              "Ensure the shot mounts cleanly so MeasureOverlay emits telemetry, then re-run measure.",
          },
        ],
        fineSnapshots,
        coarseSnapshots,
        sampledFrames,
        measureError: msg,
      };
    }

    const validFine = fineSnapshots.filter((m): m is FineMeasureData => m !== null);
    if (validFine.length === 0) {
      const msg = "No MeasureOverlay snapshots were emitted during layout measurement.";
      return {
        pass: false,
        defects: [
          {
            id: "D1",
            severity: "error",
            code: "measure_error",
            frame: 0,
            timeSec: 0,
            message: msg,
            suggestedFix:
              "Ensure the shot mounts cleanly so MeasureOverlay emits telemetry, then re-run measure.",
          },
        ],
        fineSnapshots,
        coarseSnapshots,
        sampledFrames,
        measureError: msg,
      };
    }

    const grayByFrame: Record<number, Uint8Array | undefined> = {};
    pngPaths.forEach((png, idx) => {
      const gray = readGrayBuffer(png);
      if (gray) grayByFrame[sampledFrames[idx]] = gray;
    });

    const rawDefects = [
      ...evaluateFineSnapshots(validFine, grayByFrame, options.thresholds, fps),
      ...evaluateCoarseSnapshots(coarseSnapshots, options.thresholds, fps, totalFrames),
    ];
    const defects = mergeDefects(rawDefects, options.thresholds);
    const hasBlocking = defects.some((d) => d.severity === "fatal" || d.severity === "error");

    return {
      pass: !hasBlocking,
      defects,
      fineSnapshots,
      coarseSnapshots,
      sampledFrames,
      measureError: null,
    };
  } finally {
    ctx.dispose();
    await server.close();
    await stagedAssets.cleanup();
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (ownsSession) {
      await closeRenderSession(session);
    }
  }
}
