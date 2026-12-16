// Ink Wash style: Xuan paper WebGL2 synthesis, wet-ink diffusion with pooled edges,
// dry-brush flying-white strokes, vermilion seal accents, and six draw slots.
import type React from "react";
import { useLayoutEffect, useRef } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  FONT_STACKS,
  type BackdropSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";
import {
  INK_TONES,
  borrowInkCanvasSet,
  buildMountainBody,
  buildStroke,
  clamp,
  compositeInk,
  createInkCanvasSet,
  drawMountainCun,
  drawRipple,
  drawStroke,
  drawStrokeSequence,
  drawVermilionSeal,
  easeInOutCubic,
  easeOutCubic,
  lerp,
  rawInkDot,
  rawInkWash,
  ridgeCurve,
  sampleSvgPath,
  type BrushOptions,
  type InkCanvasSet,
  type InkLayers,
  type PreparedStroke,
  type StrokePoint,
} from "./craft.js";

export { INK_TONES };
export type { BrushOptions, StrokePoint };

const hexToRgbTuple = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const SERIF = FONT_STACKS.serif;
const measureCtx = (() => {
  let c: CanvasRenderingContext2D | null = null;
  return () => (c ??= document.createElement("canvas").getContext("2d")!);
})();

function InkCanvasElement({
  w,
  h,
  x = 0,
  y = 0,
  draw,
  deps,
  style,
}: {
  w: number;
  h: number;
  x?: number;
  y?: number;
  draw: (c: CanvasRenderingContext2D) => void;
  deps: unknown[];
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw);
  latest.current = draw;
  useLayoutEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    latest.current(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, ...deps]);
  return (
    <canvas
      ref={ref}
      width={Math.max(1, Math.ceil(w))}
      height={Math.max(1, Math.ceil(h))}
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: Math.ceil(w),
        height: Math.ceil(h),
        pointerEvents: "none",
        ...style,
      }}
    />
  );
}

const blockCache = new Map<string, HTMLCanvasElement>();
function cachedCompositeBlock(
  key: string,
  w: number,
  h: number,
  draw: (set: InkCanvasSet) => {
    inkColor?: string;
    bleed?: number;
    rim?: number;
    paperOffset?: [number, number, number];
  },
  palette: Palette,
): HTMLCanvasElement {
  const fullKey = `${key}|${w}x${h}|${palette.bg}|${palette.ink}|${palette.muted}`;
  const hit = blockCache.get(fullKey);
  if (hit) return hit;
  const set = borrowInkCanvasSet(w, h, 2);
  set.clear();
  const opts = draw(set);
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  compositeInk(out.getContext("2d")!, set, { palette, withPaper: false, ...opts });
  if (blockCache.size > 3000) blockCache.clear();
  blockCache.set(fullKey, out);
  return out;
}

// ── Backdrop: Xuan Paper ──

const paperCache = new Map<string, HTMLCanvasElement>();

/** Full-canvas procedural Xuan paper sheet with cloud mottling, long fibers, and warm vignette. */
export function XuanPaper({
  palette,
  width,
  height,
  vignette = 0.22,
  warmth = 0.5,
}: {
  palette: Palette;
  width: number;
  height: number;
  vignette?: number;
  warmth?: number;
}) {
  const w = Math.round(width);
  const h = Math.round(height);
  return (
    <InkCanvasElement
      w={w}
      h={h}
      deps={[palette.bg, vignette, warmth]}
      draw={(c) => {
        const key = `${w}x${h}|${palette.bg}|${vignette}|${warmth}`;
        let img = paperCache.get(key);
        if (!img) {
          const set = borrowInkCanvasSet(w, h, 0);
          set.clear();
          img = document.createElement("canvas");
          img.width = w;
          img.height = h;
          compositeInk(img.getContext("2d")!, set, { palette, withPaper: true, vignette, warmth });
          paperCache.set(key, img);
        }
        c.drawImage(img, 0, 0);
      }}
    />
  );
}

// ── Full-Canvas Ink Painting Stage ──

export type InkContext = InkLayers & {
  palette: Palette;
  width: number;
  height: number;
  seconds: number;
};

const underpaintingCache = new Map<string, InkCanvasSet>();

/** Full-canvas WebGL2-composited ink-wash painting surface with optional cached underpainting and ink-drop reveal. */
export function InkPainting({
  palette,
  width,
  height,
  draw,
  underpainting,
  underpaintingKey = "base",
  camera,
  reveal,
  withPaper = true,
  bleed = 6,
  rim = 0.8,
  vignette = 0.22,
  warmth = 0.5,
}: {
  palette: Palette;
  width: number;
  height: number;
  draw?: (ink: InkContext, seconds: number) => void;
  underpainting?: (ink: InkContext) => void;
  underpaintingKey?: string;
  camera?: { x?: number; y?: number; scale?: number; center?: [number, number] };
  reveal?: { x: number; y: number; start?: number; duration?: number; radius?: number };
  withPaper?: boolean;
  bleed?: number;
  rim?: number;
  vignette?: number;
  warmth?: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const seconds = frame / fps;
  const w = Math.round(width);
  const h = Math.round(height);
  return (
    <InkCanvasElement
      w={w}
      h={h}
      deps={[frame, palette, withPaper, bleed, rim, camera?.x, camera?.y, camera?.scale]}
      draw={(c) => {
        const set = borrowInkCanvasSet(w, h, 1);
        set.clear();
        const wrap = (L: InkLayers): InkContext =>
          Object.assign({}, L, { palette, width: w, height: h, seconds });
        if (underpainting) {
          const key = `${underpaintingKey}|${w}x${h}|${palette.accent}`;
          let base = underpaintingCache.get(key);
          if (!base) {
            base = createInkCanvasSet(w, h);
            underpainting(wrap(base.layers));
            if (underpaintingCache.size > 6) underpaintingCache.clear();
            underpaintingCache.set(key, base);
          }
          const dx = camera?.x ?? 0;
          const dy = camera?.y ?? 0;
          const s = camera?.scale ?? 1;
          const [cx, cy] = camera?.center ?? [w / 2, h / 2];
          for (const [dst, src] of [
            [set.layers.wet, base.wet],
            [set.layers.dry, base.dry],
            [set.layers.color, base.color],
          ] as const) {
            dst.save();
            if (dx !== 0 || dy !== 0 || s !== 1) {
              dst.translate(cx + dx, cy + dy);
              dst.scale(s, s);
              dst.translate(-cx, -cy);
            }
            dst.drawImage(src, 0, 0);
            dst.restore();
          }
        }
        draw?.(wrap(set.layers), seconds);
        let revTuple: [number, number, number] | null = null;
        if (reveal) {
          const full =
            reveal.radius ??
            Math.hypot(Math.max(reveal.x, w - reveal.x), Math.max(reveal.y, h - reveal.y)) * 1.6;
          const p = clamp((seconds - (reveal.start ?? 0)) / (reveal.duration ?? 2));
          if (p < 1) revTuple = [reveal.x, reveal.y, full * easeInOutCubic(p) + 1];
        }
        compositeInk(c, set, {
          palette,
          withPaper,
          bleed,
          rim,
          reveal: revTuple,
          vignette,
          warmth,
        });
      }}
    />
  );
}

// ── Public Brush Helpers for Custom Shots ──

export function inkBrush(
  ink: InkLayers,
  points: StrokePoint[],
  opts: BrushOptions = {},
  progress = 1,
  alphaMul = 1,
) {
  drawStroke(ink, buildStroke(points, opts), progress, alphaMul);
}

export function inkStrokeOrder(
  ink: InkLayers,
  strokes: { points: StrokePoint[]; opts?: BrushOptions }[],
  progress = 1,
) {
  drawStrokeSequence(
    ink,
    strokes.map((b) => buildStroke(b.points, b.opts)),
    progress,
  );
}

export function inkDot(ink: InkLayers, x: number, y: number, r: number, tone = 0.8, seed = 0) {
  rawInkDot(ink.wet, x, y, r, tone, seed * 1.3, 0.75, seed);
}

export function inkWashBlob(
  ink: InkLayers,
  points: [number, number][],
  tone = 0.3,
  jitter = 3,
  seed = 0,
) {
  rawInkWash(ink.wet, points, tone, jitter, seed);
}

const distantMountainCache = new Map<
  string,
  { wet: HTMLCanvasElement; dry: HTMLCanvasElement | null }
>();

export function inkMountainRange(
  ink: InkLayers & { width: number; height: number },
  o: {
    peaks: [number, number, number][];
    baseY: number;
    tone?: number;
    depth?: number;
    mist?: number;
    rim?: number;
    rimWidth?: number;
    rough?: number;
    seed?: number;
    textured?: boolean;
    fromX?: number;
    toX?: number;
    offset?: [number, number];
    scale?: number;
    center?: [number, number];
  },
) {
  const seed = o.seed ?? 3;
  const tone = o.tone ?? 0.3;
  const fromX = o.fromX ?? -1e9;
  const toX = o.toX ?? 1e9;
  const key = JSON.stringify([
    ink.width,
    ink.height,
    o.peaks,
    o.baseY,
    tone,
    o.depth,
    o.mist,
    o.rim,
    o.rimWidth,
    o.rough,
    seed,
    fromX,
    toX,
    Boolean(o.textured),
  ]);
  let layer = distantMountainCache.get(key);
  if (!layer) {
    const ridge = ridgeCurve(o.peaks, o.baseY, seed, o.rough ?? 30);
    const mask =
      fromX > -1e9 || toX < 1e9
        ? (x: number) => clamp((x - fromX) / 160) * clamp((toX - x) / 160)
        : undefined;
    const wet = document.createElement("canvas");
    wet.width = ink.width;
    wet.height = ink.height;
    const wetCtx = wet.getContext("2d")!;
    wetCtx.drawImage(
      buildMountainBody(
        {
          W: ink.width,
          H: ink.height,
          ridge,
          depth: o.depth ?? 260,
          tone,
          rim: o.rim ?? 0.7,
          rimWidth: o.rimWidth ?? 16,
          mist: o.mist ?? 0.8,
          seed,
          mask,
        },
        key,
      ),
      0,
      0,
    );
    let dry: HTMLCanvasElement | null = null;
    if (o.textured) {
      dry = document.createElement("canvas");
      dry.width = ink.width;
      dry.height = ink.height;
      const col = document.createElement("canvas");
      col.width = 1;
      col.height = 1;
      drawMountainCun(
        { wet: wetCtx, dry: dry.getContext("2d")!, color: col.getContext("2d")! },
        { x0: Math.max(0, fromX), x1: Math.min(ink.width, toX), ridge, tone: tone * 0.8, seed },
      );
    }
    if (distantMountainCache.size >= 16) distantMountainCache.clear();
    layer = { wet, dry };
    distantMountainCache.set(key, layer);
  }
  const dx = o.offset?.[0] ?? 0;
  const dy = o.offset?.[1] ?? 0;
  const s = o.scale ?? 1;
  const [cx, cy] = o.center ?? [ink.width / 2, o.baseY];
  const blit = (dst: CanvasRenderingContext2D, src: HTMLCanvasElement | null) => {
    if (!src) return;
    dst.save();
    if (dx !== 0 || dy !== 0 || s !== 1) {
      dst.translate(cx + dx, cy + dy);
      dst.scale(s, s);
      dst.translate(-cx, -cy);
    }
    dst.drawImage(src, 0, 0);
    dst.restore();
  };
  blit(ink.wet, layer.wet);
  blit(ink.dry, layer.dry);
}

export function inkRipple(
  ink: InkLayers,
  x: number,
  y: number,
  r: number,
  alpha = 1,
  seed = 1,
  squash = 0.2,
) {
  drawRipple(ink, x, y, r, alpha, seed, squash);
}

export function inkSeal(
  ink: InkLayers & { palette: Palette },
  x: number,
  y: number,
  size: number,
  glyphs?: string,
  alpha = 1,
  seed = 3,
) {
  drawVermilionSeal(ink.color, x, y, size, hexToRgbTuple(ink.palette.accent), alpha, seed, glyphs);
}

// ── Draw Slots ──

function InkGlyph({
  ch,
  fontSize,
  weight,
  color,
  k,
  palette,
  seed,
}: {
  ch: string;
  fontSize: number;
  weight: number;
  color: string;
  k: number;
  palette: Palette;
  seed: number;
}) {
  const fontSpec = `${weight} ${fontSize}px ${SERIF}`;
  const bleed = Math.max(1.4, fontSize * 0.045);
  const pad = Math.ceil(bleed * 3 + 2);
  const c0 = measureCtx();
  c0.font = fontSpec;
  const m = c0.measureText(ch);
  const gw = m.width;
  const lineH = fontSize * 1.1;
  const baseline =
    (lineH - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
  const W = Math.ceil(gw + pad * 2);
  const H = Math.ceil(lineH + pad * 2);
  return (
    <span style={{ display: "inline-block", position: "relative" }}>
      {ch}
      {k > 0 ? (
        <InkCanvasElement
          w={W}
          h={H}
          x={-pad}
          y={-pad}
          deps={[ch, fontSize, weight, color, k, palette, seed]}
          draw={(c) => {
            const img = cachedCompositeBlock(
              `ch|${ch}|${fontSize}|${weight}|${color}|${k}|${seed % 9}`,
              W,
              H,
              (set) => {
                const wet = 0.22 + (1 - k) * 0.6;
                for (const [ctx, a] of [
                  [set.layers.wet, wet],
                  [set.layers.dry, 1 - wet * 0.6],
                ] as const) {
                  ctx.globalAlpha = clamp(k * a * 0.95);
                  ctx.fillStyle = "rgb(0,0,0)";
                  ctx.font = fontSpec;
                  ctx.textBaseline = "alphabetic";
                  ctx.fillText(ch, pad, pad + baseline);
                }
                return {
                  inkColor: color,
                  bleed,
                  rim: 0.9,
                  paperOffset: [(seed % 9) * 173 + 11, (seed % 5) * 97, 1],
                };
              },
              palette,
            );
            c.drawImage(img, 0, 0);
          }}
        />
      ) : null}
    </span>
  );
}

function InkText({
  text,
  fontSize,
  color,
  progress,
  palette,
  seed = 1,
  weight,
}: HeadlineSlotProps & { weight: number }) {
  const chars = [...text];
  const count = chars.filter((c) => c.trim()).length;
  const fontSpec = `${weight} ${fontSize}px ${SERIF}`;
  let idx = 0;
  return (
    <span
      style={{
        display: "inline-block",
        whiteSpace: weight >= 700 ? "pre" : "pre-wrap",
        font: fontSpec,
        lineHeight: 1.1,
        color: "transparent",
      }}
    >
      {chars.map((ch, i) => {
        if (ch === "\n") return <br key={i} />;
        if (!ch.trim()) return <span key={i}>{ch}</span>;
        const start = (idx++ / Math.max(1, count)) * 0.6;
        const k = Math.round(clamp((progress - start) / 0.4) * 24) / 24;
        return (
          <InkGlyph
            key={i}
            ch={ch}
            fontSize={fontSize}
            weight={weight}
            color={color}
            k={k}
            palette={palette}
            seed={seed * 31 + i}
          />
        );
      })}
    </span>
  );
}

/** Vermilion dry-brush emphasis stroke sweeping beneath key content. */
export function VermilionEmphasis({ width, height, progress, palette, seed = 1 }: EmphasisSlotProps) {
  if (progress <= 0) return null;
  const color = palette.accent;
  const thick = clamp(height * 0.26, 8, 34);
  const pad = Math.ceil(thick * 2 + 10);
  const W = Math.ceil(width + pad * 2);
  const H = Math.ceil(height + pad * 2);
  const q = Math.round(clamp(progress) * 32) / 32;
  return (
    <InkCanvasElement
      w={W}
      h={H}
      x={-pad}
      y={-pad}
      deps={[q, width, height, color, palette, seed]}
      draw={(c) => {
        c.drawImage(
          cachedCompositeBlock(
            `vermilion|${q}|${Math.round(width)}|${Math.round(height)}|${color}|${seed}`,
            W,
            H,
            (set) => {
              const y0 = pad + height * 1.02;
              const x0 = pad - width * 0.03;
              const x1 = pad + width * 1.04;
              const pts: StrokePoint[] = [
                [x0, y0 + thick * 0.1, 0.9],
                [lerp(x0, x1, 0.3), y0 + thick * 0.15, 1.1],
                [lerp(x0, x1, 0.7), y0 - thick * 0.15, 1],
                [x1, y0 - thick * 0.6, 0.5],
              ];
              drawStroke(
                set.layers,
                buildStroke(pts, {
                  width: thick,
                  tone: 0.95,
                  dry: 0.5,
                  wet: 0.4,
                  profile: "taper",
                  bristles: 44,
                  seed: seed * 7 + 3,
                }),
                easeOutCubic(q),
              );
              return {
                inkColor: color,
                bleed: thick * 0.16,
                rim: 0.7,
                paperOffset: [seed * 211, 37, 1],
              };
            },
            palette,
          ),
          0,
          0,
        );
      }}
    />
  );
}

/** Pale wet-ink wash card with pooled dark rim and visible bristle streaks. */
export function InkWashCard({ width, height, progress, palette, seed = 1 }: CardSlotProps) {
  if (progress <= 0) return null;
  const pad = Math.ceil(Math.min(width, height) * 0.08 + 14);
  const W = Math.ceil(width + pad * 2);
  const H = Math.ceil(height + pad * 2);
  const q = Math.round(clamp(progress) * 24) / 24;
  return (
    <InkCanvasElement
      w={W}
      h={H}
      x={-pad}
      y={-pad}
      deps={[q, width, height, palette, seed]}
      draw={(c) => {
        c.drawImage(
          cachedCompositeBlock(
            `card|${q}|${Math.round(width)}|${Math.round(height)}|${seed}`,
            W,
            H,
            (set) => {
              const right = pad - width * 0.02 + width * 1.04 * easeOutCubic(q);
              const jit = Math.max(3, Math.min(width, height) * 0.025);
              rawInkWash(
                set.layers.wet,
                [
                  [pad - width * 0.02, pad + height * 0.02],
                  [right, pad - height * 0.01],
                  [right + jit * 2, pad + height * 0.5],
                  [right, pad + height * 1.01],
                  [pad - width * 0.01, pad + height * 0.98],
                ],
                INK_TONES.pale * 0.75,
                jit,
                seed,
              );
              const y = pad + height * 0.5;
              drawStroke(
                set.layers,
                buildStroke(
                  [
                    [pad - width * 0.02, y + height * 0.04, 0.9],
                    [pad + width * 0.5, y - height * 0.03, 1],
                    [pad + width * 1.02, y + height * 0.02, 0.85],
                  ],
                  {
                    width: height * 1.02,
                    tone: INK_TONES.pale * 0.3,
                    dry: 0.55,
                    wet: 0.9,
                    wetBristles: true,
                    bodyWeight: 0,
                    profile: "robe",
                    bristles: 56,
                    seed: seed * 17,
                  },
                ),
                easeOutCubic(q),
              );
              return {
                bleed: Math.max(4, Math.min(width, height) * 0.025),
                rim: 1.4,
                paperOffset: [seed * 97 + 5, seed * 41, 1],
              };
            },
            palette,
          ),
          0,
          0,
        );
      }}
    />
  );
}

const shapeIds = new WeakMap<VectorShape, number>();
let nextShapeId = 1;

/** Calligraphic vector graphic renderer: brush-painted strokes, wet ink fills, and vermilion accents. */
export function InkWashGraphic({
  shape,
  width,
  height,
  progress,
  palette,
  seed = 1,
}: GraphicSlotProps) {
  if (progress <= 0) return null;
  if (!shapeIds.has(shape)) shapeIds.set(shape, nextShapeId++);
  const id = shapeIds.get(shape)!;
  const [fx, fy, fw, fh] = shape.viewBox;
  const k = Math.min(width / fw, height / fh);
  const sw = Math.max(1.6, (shape.strokeWidth ?? 2) * k * 1.35);
  const pad = Math.ceil(sw * 2 + 8);
  const W = Math.ceil(width + pad * 2);
  const H = Math.ceil(height + pad * 2);
  const q = Math.round(clamp(progress) * 32) / 32;
  const ox = pad + (width - fw * k) / 2 - fx * k;
  const oy = pad + (height - fh * k) / 2 - fy * k;
  return (
    <InkCanvasElement
      w={W}
      h={H}
      x={-pad}
      y={-pad}
      deps={[q, id, width, height, palette, seed]}
      draw={(c) => {
        c.drawImage(
          cachedCompositeBlock(
            `shape|${id}|${q}|${Math.round(width)}|${Math.round(height)}|${seed}|${palette.accent}`,
            W,
            H,
            (set) => {
              const lineP = easeOutCubic(clamp(q / 0.75));
              const fillP = clamp((q - 0.25) / 0.6);
              const lineStrokes: PreparedStroke[][] = shape.layers.map((l, i) => {
                if (l.role !== "stroke") return [];
                const tf = l.transform ?? [1, 0, 0, 1, 0, 0];
                const T = (x: number, y: number): [number, number] => [
                  ox + (tf[0] * x + tf[2] * y + tf[4]) * k,
                  oy + (tf[1] * x + tf[3] * y + tf[5]) * k,
                ];
                return sampleSvgPath(l.d).map((seg, j) =>
                  buildStroke(
                    seg.points.map(([x, y]) => T(x, y)),
                    {
                      width: sw,
                      tone: INK_TONES.thick,
                      dry: 0.42,
                      wet: 0.3,
                      profile: seg.closed ? "even" : "taper",
                      seed: seed * 1000 + i * 37 + j,
                    },
                  ),
                );
              });
              const totalLen = lineStrokes.flat().reduce((a, s) => a + s.len + 20, 0) || 1;
              let walked = 0;
              shape.layers.forEach((l, i) => {
                if (l.role === "stroke") {
                  for (const s of lineStrokes[i]) {
                    drawStroke(set.layers, s, (lineP * totalLen - walked) / ((s.len + 20) * 1.15));
                    walked += s.len + 20;
                  }
                  return;
                }
                if (fillP <= 0) return;
                const tf = l.transform ?? [1, 0, 0, 1, 0, 0];
                const path = new Path2D(l.d);
                const fillLayer = (
                  ctx: CanvasRenderingContext2D,
                  a: number,
                  op: GlobalCompositeOperation = "source-over",
                  col = "rgb(0,0,0)",
                ) => {
                  ctx.save();
                  ctx.setTransform(k, 0, 0, k, ox, oy);
                  ctx.transform(...tf);
                  ctx.globalAlpha = clamp(a);
                  ctx.globalCompositeOperation = op;
                  ctx.fillStyle = col;
                  ctx.fill(path, l.evenOdd ? "evenodd" : "nonzero");
                  ctx.restore();
                };
                const punch = () => {
                  for (const ctx of [set.layers.wet, set.layers.dry, set.layers.color]) {
                    fillLayer(ctx, fillP, "destination-out");
                  }
                };
                if (l.role === "fill") {
                  punch();
                  fillLayer(set.layers.wet, 0.13 * fillP);
                } else if (l.role === "ink") {
                  punch();
                  fillLayer(set.layers.wet, 0.12 * fillP);
                  fillLayer(set.layers.dry, 0.88 * fillP);
                } else if (l.role === "light") {
                  punch();
                } else if (l.role === "accent") {
                  punch();
                  fillLayer(
                    set.layers.color,
                    0.85 * fillP,
                    "source-over",
                    `rgb(${hexToRgbTuple(palette.accent).join(",")})`,
                  );
                }
              });
              return {
                bleed: Math.max(2.5, sw * 0.5),
                rim: 0.85,
                paperOffset: [id * 131 + 7, seed * 59, 1],
              };
            },
            palette,
          ),
          0,
          0,
        );
      }}
    />
  );
}

function XuanBackdrop({ width, height, palette }: BackdropSlotProps) {
  return <XuanPaper palette={palette} width={width} height={height} />;
}

export const drawSlots: StyleDrawSlots = {
  headline: (p) => <InkText {...p} weight={700} />,
  caption: (p) => <InkText {...p} weight={500} />,
  emphasis: (p) => <VermilionEmphasis {...p} />,
  card: (p) => <InkWashCard {...p} />,
  backdrop: (p) => <XuanBackdrop {...p} />,
  graphic: (p) => <InkWashGraphic {...p} />,
};
