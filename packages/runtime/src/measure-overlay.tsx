import type React from "react";
import { useLayoutEffect } from "react";
import { continueRender, delayRender, useCurrentFrame } from "remotion";
import { STAGE_DECOR_ATTR, STAGE_ROOT_ATTR } from "./stage.js";
import { getSafeArea, type AspectRatio, type SafeArea } from "./types.js";

/** DOM attribute marking the subject root container measured by MeasureOverlay. */
export const MEASURE_ROOT_ATTR = "data-measure-root";

/** Console log prefix parsed by the Node engine's layout measurement collector. */
export const MEASURE_LOG_PREFIX = "[vimo-measure] ";

export type MeasureBox = [number, number, number, number];

export interface MeasuredTextItem {
  text: string;
  boxes: MeasureBox[];
  opacity: number;
  fontSize: number;
  samplePoints: number;
  occludedBy: { label: string; points: number } | null;
  restingOn: { label: string; points: number } | null;
}

export interface MeasuredShapeItem {
  label: string;
  box: MeasureBox;
}

export interface FineMeasureSnapshot {
  frame: number;
  fine: true;
  width: number;
  height: number;
  safeArea: SafeArea;
  texts: MeasuredTextItem[];
  shapes: MeasuredShapeItem[];
  largeSubjectBoxes: MeasureBox[];
  hasCanvas: boolean;
  hasLargeCanvas: boolean;
  canvasValid: boolean;
  canvasUnreadable: boolean;
  hasStage: boolean;
  stageTexts: string[];
  fontErrors?: string[];
  error?: string;
}

export interface CoarseMeasureSnapshot {
  frame: number;
  fine: false;
  texts: Array<{ path: string; text: string; visible: boolean }>;
  fingerprint: number;
  canvasUnreadable: boolean;
  error?: string;
}

const SVG_SHAPE_TAGS = new Set([
  "path",
  "circle",
  "rect",
  "ellipse",
  "polygon",
  "polyline",
  "line",
  "image",
  "use",
]);

const roundInt = (n: number) => Math.round(n);
const toBox = (r: { x: number; y: number; width: number; height: number }): MeasureBox => [
  roundInt(r.x),
  roundInt(r.y),
  roundInt(r.width),
  roundInt(r.height),
];

function intersectBoxes(a: MeasureBox, b: MeasureBox): MeasureBox | null {
  const x = Math.max(a[0], b[0]);
  const y = Math.max(a[1], b[1]);
  const r = Math.min(a[0] + a[2], b[0] + b[2]);
  const d = Math.min(a[1] + a[3], b[1] + b[3]);
  return r - x >= 1 && d - y >= 1 ? [x, y, r - x, d - y] : null;
}

function colorAlpha(color: string): number {
  if (!color || color === "transparent" || color === "none") return 0;
  const match = /rgba?\(([^)]+)\)/.exec(color);
  if (!match) return 1;
  const parts = match[1].split(/[\s,/]+/).filter(Boolean);
  return parts.length >= 4 ? Number.parseFloat(parts[3]) : 1;
}

function effectiveOpacity(el: Element, root: Element): number {
  if (getComputedStyle(el).visibility === "hidden") return 0;
  let o = 1;
  for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
    o *= Number.parseFloat(getComputedStyle(e).opacity);
    if (o < 0.01) return 0;
  }
  return o;
}

function effectiveScale(el: Element): number {
  if (el instanceof SVGGraphicsElement) {
    const m = el.getScreenCTM();
    if (m) return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  }
  let s = 1;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.transform && cs.transform !== "none") {
      try {
        const m = new DOMMatrix(cs.transform);
        s *= Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
      } catch {
        // Ignore unparseable transform strings
      }
    }
    if (cs.scale && cs.scale !== "none") {
      const [a, b] = cs.scale.split(" ").map(Number.parseFloat);
      s *= Math.sqrt(Math.abs(a * (Number.isFinite(b) ? b : a)));
    }
  }
  return s;
}

function isIn3DSpace(el: Element): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (
      (cs.perspective && cs.perspective !== "none") ||
      (cs.transform && cs.transform.startsWith("matrix3d("))
    ) {
      return true;
    }
  }
  return false;
}

function clipBox(el: Element, root: Element): MeasureBox | null {
  let clip: MeasureBox | null = null;
  for (let e = el.parentElement; e; e = e.parentElement) {
    if (e.getAttribute("data-stage-viewport") === "1") {
      if (e === root) break;
      continue;
    }
    const s = getComputedStyle(e);
    if (
      s.overflowX !== "visible" ||
      s.overflowY !== "visible" ||
      (s.clipPath && s.clipPath !== "none")
    ) {
      const b = toBox(e.getBoundingClientRect());
      clip = clip ? intersectBoxes(clip, b) : b;
      if (!clip) return [0, 0, 0, 0];
    }
    if (e === root) break;
  }
  return clip;
}

function ownText(el: Element): string {
  let t = "";
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === Node.TEXT_NODE) t += n.textContent ?? "";
  }
  return t.replace(/\s+/g, " ").trim();
}

function textLineBoxes(el: Element): MeasureBox[] {
  if (el instanceof SVGElement) return [toBox(el.getBoundingClientRect())];
  const out: MeasureBox[] = [];
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType !== Node.TEXT_NODE || !/\S/.test(n.textContent ?? "")) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) {
      if (r.width > 0.5 && r.height > 0.5) out.push(toBox(r));
    }
  }
  return out;
}

function isTextColorVisible(el: Element): boolean {
  const s = getComputedStyle(el);
  if (el instanceof SVGElement) return colorAlpha(s.fill) > 0.05 || colorAlpha(s.stroke) > 0.05;
  const fill = s.getPropertyValue("-webkit-text-fill-color") || s.color;
  const clipText =
    s.backgroundClip === "text" || s.getPropertyValue("-webkit-background-clip") === "text";
  const stroke = Number.parseFloat(s.getPropertyValue("-webkit-text-stroke-width")) || 0;
  return colorAlpha(fill) > 0.05 || clipText || stroke > 0;
}

function isTranslucentPattern(s: CSSStyleDeclaration): boolean {
  return (
    colorAlpha(s.backgroundColor) < 0.3 &&
    /gradient\(/.test(s.backgroundImage) &&
    /rgba\([^)]*,\s*0\)|transparent/.test(s.backgroundImage)
  );
}

function paintsAtPoint(el: Element, root: Element, x: number, y: number): boolean {
  if (effectiveOpacity(el, root) < 0.3) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "img" || tag === "video") return true;
  if (tag === "canvas") return false;
  const s = getComputedStyle(el);
  if (el instanceof SVGElement) {
    if (SVG_SHAPE_TAGS.has(tag)) return colorAlpha(s.fill) > 0.3 || colorAlpha(s.stroke) > 0.3;
    if (tag === "text" || tag === "tspan") return isTextColorVisible(el);
    return false;
  }
  if (
    colorAlpha(s.backgroundColor) >= 0.3 ||
    (s.backgroundImage && s.backgroundImage !== "none" && !isTranslucentPattern(s))
  ) {
    return true;
  }
  if (ownText(el) && isTextColorVisible(el)) {
    return textLineBoxes(el).some(
      ([bx, by, bw, bh]) => x >= bx && x <= bx + bw && y >= by && y <= by + bh,
    );
  }
  return false;
}

function describeElement(el: Element): string {
  const t = ownText(el);
  if (t) return `text "${t.slice(0, 18)}"`;
  const tag = el.tagName.toLowerCase();
  const s = getComputedStyle(el);
  const b = el.getBoundingClientRect();
  const color = el instanceof SVGElement ? (s.fill !== "none" ? s.fill : s.stroke) : s.backgroundColor;
  const kind = el instanceof SVGElement ? `SVG <${tag}>` : tag === "img" ? "image" : `<${tag}> block`;
  return `${kind} (${color}, ${roundInt(b.width)}x${roundInt(b.height)} at ${roundInt(b.x)},${roundInt(b.y)})`;
}

function collectTextOwners(root: Element): Element[] {
  const owners: Element[] = [];
  const seen = new Set<Element>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n && owners.length < 80; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || seen.has(el) || !/\S/.test(n.textContent ?? "")) continue;
    if (["style", "script", "title", "desc"].includes(el.tagName.toLowerCase())) continue;
    seen.add(el);
    owners.push(el);
  }
  return owners;
}

function domPath(el: Element, root: Element): string {
  const parts: number[] = [];
  for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
    parts.push(e.parentElement ? Array.prototype.indexOf.call(e.parentElement.children, e) : 0);
  }
  return parts.reverse().join(".");
}

function measureTextElement(el: Element, root: Element) {
  const clip = clipBox(el, root);
  const rawBoxes = textLineBoxes(el);
  const boxes = rawBoxes
    .map((b) => (clip ? intersectBoxes(b, clip) : b))
    .filter((b): b is MeasureBox => b !== null);
  const s = getComputedStyle(el);
  const baseFontSize = Number.parseFloat(s.fontSize);
  let scale = effectiveScale(el);
  if (!(el instanceof SVGElement) && rawBoxes.length > 0 && isIn3DSpace(el)) {
    const computedLineHeight = Number.parseFloat(s.lineHeight);
    const baseLineHeight =
      Number.isFinite(computedLineHeight) && computedLineHeight > 0
        ? computedLineHeight
        : baseFontSize * 1.2;
    const renderedLineHeight = rawBoxes[0][3];
    if (baseLineHeight > 1 && renderedLineHeight > 1) {
      scale = Math.max(0.2, Math.min(4, renderedLineHeight / baseLineHeight));
    }
  }
  return {
    text: ownText(el),
    boxes: boxes.slice(0, 6),
    opacity: isTextColorVisible(el) ? Math.round(effectiveOpacity(el, root) * 100) / 100 : 0,
    fontSize: Math.round(baseFontSize * scale * 10) / 10,
  };
}

function captureFine(frame: number, aspect: AspectRatio): FineMeasureSnapshot {
  const root = document.querySelector(`[${MEASURE_ROOT_ATTR}]`) ?? document.body;
  const width = window.innerWidth;
  const height = window.innerHeight;

  const texts: MeasuredTextItem[] = collectTextOwners(root)
    .map((el) => {
      const m = measureTextElement(el, root);
      let samplePoints = 0;
      const occluded = new Map<Element, number>();
      const resting = new Map<Element, number>();
      if (m.opacity >= 0.5) {
        for (const [x, y, w, h] of m.boxes.slice(0, 4)) {
          for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 2; j++) {
              const px = x + (w * (i + 0.5)) / 3;
              const py = y + (h * (j + 0.5)) / 2;
              if (px < 0 || py < 0 || px >= width || py >= height) continue;
              samplePoints++;
              const stack = document.elementsFromPoint(px, py);
              let k = 0;
              let hitAbove = false;
              for (; k < stack.length; k++) {
                const e = stack[k];
                if (e === el || el.contains(e) || e.contains(el)) break;
                if (paintsAtPoint(e, root, px, py)) {
                  occluded.set(e, (occluded.get(e) ?? 0) + 1);
                  hitAbove = true;
                  break;
                }
              }
              if (hitAbove || k >= stack.length) continue;
              for (let u = k + 1; u < stack.length; u++) {
                const e = stack[u];
                if (e.contains(el) || e === root) break;
                if (e.closest(`[${STAGE_DECOR_ATTR}="1"]`)) continue;
                if (paintsAtPoint(e, root, px, py)) {
                  const b = e.getBoundingClientRect();
                  if (
                    b.width * b.height < 0.35 * width * height &&
                    b.width < 0.9 * width &&
                    b.height < 0.9 * height
                  ) {
                    resting.set(e, (resting.get(e) ?? 0) + 1);
                  }
                  break;
                }
              }
            }
          }
        }
      }
      const topEntry = (counts: Map<Element, number>) => {
        const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
        return best ? { label: describeElement(best[0]), points: best[1] } : null;
      };
      return {
        ...m,
        samplePoints,
        occludedBy: topEntry(occluded),
        restingOn: topEntry(resting),
      };
    })
    .filter((t) => t.boxes.length > 0);

  const shapes: MeasuredShapeItem[] = [];
  const largeSubjectBoxes: MeasureBox[] = [];
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (shapes.length >= 200 && largeSubjectBoxes.length >= 20) break;
    if (el.closest(`[${STAGE_DECOR_ATTR}="1"]`)) continue;
    const tag = el.tagName.toLowerCase();
    if (tag === "canvas") continue;
    const isShape = el instanceof SVGElement ? SVG_SHAPE_TAGS.has(tag) : tag === "img" || tag === "video";
    const s = getComputedStyle(el);
    const hasBox =
      !(el instanceof SVGElement) &&
      (colorAlpha(s.backgroundColor) >= 0.3 || s.backgroundImage !== "none");
    if (!isShape && !hasBox) continue;
    const b = el.getBoundingClientRect();
    const area = b.width * b.height;
    if (area < 0.002 * width * height) continue;
    if (effectiveOpacity(el, root) < 0.5) continue;
    const clip = clipBox(el, root);
    const box = clip ? intersectBoxes(toBox(b), clip) : toBox(b);
    if (!box) continue;
    if (area <= 0.35 * width * height && b.width < 0.9 * width && b.height < 0.9 * height) {
      if (shapes.length < 200) shapes.push({ label: describeElement(el), box });
    } else if (!(b.width >= 0.98 * width && b.height >= 0.98 * height)) {
      if (largeSubjectBoxes.length < 20) largeSubjectBoxes.push(box);
    }
  }

  const canvases = Array.from(root.querySelectorAll("canvas")).filter((c) => {
    const b = c.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && effectiveOpacity(c, root) >= 0.5;
  });
  const hasCanvas = canvases.length > 0;
  const hasLargeCanvas = canvases.some((c) => {
    const b = c.getBoundingClientRect();
    return b.width * b.height >= 0.35 * width * height;
  });
  let canvasValid = false;
  let canvasUnreadable = false;
  for (const el of canvases) {
    try {
      const probe = document.createElement("canvas");
      probe.width = probe.height = 16;
      const g = probe.getContext("2d");
      g?.drawImage(el as HTMLCanvasElement, 0, 0, 16, 16);
      const px = g?.getImageData(0, 0, 16, 16).data;
      if (!px) {
        canvasUnreadable = true;
        continue;
      }
      let nonZeroAlpha = 0;
      let minL = 255;
      let maxL = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] > 10) {
          nonZeroAlpha++;
          const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          if (lum < minL) minL = lum;
          if (lum > maxL) maxL = lum;
        }
      }
      if (nonZeroAlpha === 0) {
        if (el.getContext("webgl2") || el.getContext("webgl")) canvasUnreadable = true;
      } else if (maxL - minL >= 12 || nonZeroAlpha < 256) {
        canvasValid = true;
      }
    } catch {
      canvasUnreadable = true;
    }
  }

  const stageRoot = document.querySelector(`[${STAGE_ROOT_ATTR}]`);
  const stageTexts = stageRoot
    ? collectTextOwners(stageRoot)
        .filter(
          (el) =>
            !root.contains(el) && effectiveOpacity(el, stageRoot) >= 0.5 && isTextColorVisible(el),
        )
        .map((el) => ownText(el))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const fontErrors: string[] = [];
  if (typeof document !== "undefined" && document.fonts) {
    try {
      for (const face of document.fonts) {
        if (face.status === "error") {
          fontErrors.push(`${face.family} (${face.weight})`);
        }
      }
    } catch {
      // Ignore font iteration errors in restricted environments
    }
  }

  return {
    frame,
    fine: true,
    width,
    height,
    safeArea: getSafeArea(aspect),
    texts,
    shapes,
    largeSubjectBoxes,
    hasCanvas,
    hasLargeCanvas,
    canvasValid,
    canvasUnreadable,
    hasStage: stageRoot !== null,
    stageTexts,
    ...(fontErrors.length > 0 ? { fontErrors } : {}),
  };
}

function hashString(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h >>> 0;
}

function captureCoarse(frame: number): CoarseMeasureSnapshot {
  const root = document.querySelector(`[${MEASURE_ROOT_ATTR}]`) ?? document.body;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const texts = collectTextOwners(root).map((el) => {
    const m = measureTextElement(el, root);
    const visible =
      m.opacity >= 0.5 && m.boxes.some((b) => intersectBoxes(b, [0, 0, width, height]) !== null);
    return { path: domPath(el, root), text: m.text.slice(0, 60), visible };
  });

  const parts: string[] = [];
  let canvasUnreadable = false;
  for (const el of Array.from(root.querySelectorAll("*")).slice(0, 800)) {
    const b = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    parts.push(
      `${roundInt(b.x)},${roundInt(b.y)},${roundInt(b.width)},${roundInt(b.height)},${Math.round(Number.parseFloat(s.opacity) * 20)},` +
        `${s.transform},${s.fill},${s.backgroundColor},${s.color},${ownText(el)},${el.getAttribute("d") ?? ""}`,
    );
    if (el.tagName.toLowerCase() === "canvas") {
      try {
        const probe = document.createElement("canvas");
        probe.width = probe.height = 8;
        const g = probe.getContext("2d");
        g?.drawImage(el as HTMLCanvasElement, 0, 0, 8, 8);
        const px = g?.getImageData(0, 0, 8, 8).data;
        if (!px || px.every((v) => v === 0)) canvasUnreadable = true;
        else parts.push(Array.from(px).join(","));
      } catch {
        canvasUnreadable = true;
      }
    }
  }

  return {
    frame,
    fine: false,
    texts,
    fingerprint: hashString(parts.join("|")),
    canvasUnreadable,
  };
}

export interface MeasureOverlayProps {
  mode: "fine" | "coarse";
  aspect: AspectRatio;
}

/**
 * Mounted inside `<Shot>` exclusively during `vimo gate` / layout checks.
 * Waits for fonts and paint, emits structured JSON telemetry to console, then releases render.
 */
export const MeasureOverlay: React.FC<MeasureOverlayProps> = ({ mode, aspect }) => {
  const frame = useCurrentFrame();
  useLayoutEffect(() => {
    const handle = delayRender(`MeasureOverlay frame ${frame}`);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try {
        const payload = mode === "fine" ? captureFine(frame, aspect) : captureCoarse(frame);
        console.log(`${MEASURE_LOG_PREFIX}${JSON.stringify(payload)}`);
      } catch (err) {
        console.log(
          `${MEASURE_LOG_PREFIX}${JSON.stringify({
            frame,
            fine: mode === "fine",
            error: String(err).slice(0, 200),
          })}`,
        );
      }
      continueRender(handle);
    };
    const trigger = () => {
      requestAnimationFrame(() => requestAnimationFrame(finish));
      setTimeout(finish, 80);
    };
    if (document.fonts && document.fonts.status !== "loaded") {
      document.fonts.ready.then(trigger, trigger);
    } else {
      trigger();
    }
  }, [frame, mode, aspect]);

  return null;
};
