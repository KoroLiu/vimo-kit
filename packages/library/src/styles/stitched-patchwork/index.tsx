// Stitched Patchwork style: procedural woven linen canvas, raw-edged cloth patches,
// dashed running-stitch contours, hollow outlined headlines, and backstitch emphasis seams.
import type React from "react";
import { useLayoutEffect, useRef, useState } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import {
  FONT_STACKS,
  fbmNoise,
  seededRandom,
  tintTowardWhite,
  type AxisSlotProps,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type PointSlotProps,
  type StyleDrawSlots,
} from "@vimo-kit/runtime/public";

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));

const revealStyle = (p: number): React.CSSProperties => ({
  visibility: p <= 0 ? "hidden" : "visible",
  clipPath: `inset(0 ${(1 - clamp01(p)) * 100}% 0 0)`,
});

function StaticCanvas({
  w,
  h,
  draw,
  progress = 1,
}: {
  w: number;
  h: number;
  draw: (c: CanvasRenderingContext2D) => void;
  progress?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [handle] = useState(() => delayRender("stitched-patchwork-canvas"));
  useLayoutEffect(() => {
    try {
      const c = ref.current?.getContext("2d");
      if (c) {
        c.clearRect(0, 0, w, h);
        draw(c);
      }
      continueRender(handle);
    } catch (e) {
      cancelRender(e as Error);
    }
  }, [w, h, draw, handle]);
  return (
    <canvas
      ref={ref}
      width={Math.max(1, Math.ceil(w))}
      height={Math.max(1, Math.ceil(h))}
      style={{ position: "absolute", inset: 0, width: w, height: h, ...revealStyle(progress) }}
    />
  );
}

/** Woven linen canvas backdrop with warp/weft threads and slub knots. */
export function LinenBackdrop(p: BackdropSlotProps) {
  const W = p.width;
  const H = p.height;
  return (
    <StaticCanvas
      w={W}
      h={H}
      draw={(c) => {
        c.fillStyle = p.palette.bg;
        c.fillRect(0, 0, W, H);
        const step = 5;
        c.lineWidth = 1;
        for (let x = 0; x < W; x += step) {
          const v = fbmNoise(x * 0.03, 0, 11);
          c.strokeStyle = tintTowardWhite(p.palette.muted, 0.1 + v * 0.14);
          c.beginPath();
          c.moveTo(x, 0);
          c.lineTo(x, H);
          c.stroke();
        }
        c.setLineDash([step * 0.9, step * 0.9]);
        for (let y = 0; y < H; y += step) {
          const v = fbmNoise(0, y * 0.03, 23);
          c.lineDashOffset = (Math.floor(y / step) % 2) * step * 0.9;
          c.strokeStyle = tintTowardWhite(p.palette.bg, 0.55 + v * 0.3);
          c.beginPath();
          c.moveTo(0, y);
          c.lineTo(W, y);
          c.stroke();
        }
        c.setLineDash([]);
        c.strokeStyle = tintTowardWhite(p.palette.muted, 0.32);
        c.lineWidth = 1.6;
        for (let i = 0; i < 90; i++) {
          const x = seededRandom(`slub-x-${i}`) * W;
          const y = seededRandom(`slub-y-${i}`) * H;
          const len = 6 + seededRandom(`slub-l-${i}`) * 14;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + len, y + (seededRandom(`slub-d-${i}`) - 0.5) * 2);
          c.stroke();
        }
      }}
    />
  );
}

function frayedRectPath(w: number, h: number, seed = 1, jitter = 1.4): string {
  const seg = 24;
  const pts: string[] = [];
  const walk = (x0: number, y0: number, x1: number, y1: number, tag: string) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / seg));
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const x = x0 + (x1 - x0) * f + (seededRandom(`${seed}${tag}${i}a`) - 0.5) * jitter * 2;
      const y = y0 + (y1 - y0) * f + (seededRandom(`${seed}${tag}${i}b`) - 0.5) * jitter * 2;
      pts.push(`${pts.length === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
    }
  };
  walk(0, 0, w, 0, "top");
  walk(w, 0, w, h, "right");
  walk(w, h, 0, h, "bottom");
  walk(0, h, 0, 0, "left");
  return `${pts.join("")}Z`;
}

function drawWeaveTexture(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  dark: string,
) {
  const step = 5;
  c.lineWidth = 1;
  for (let x = 0; x < w; x += step) {
    c.strokeStyle = tintTowardWhite(dark, 0.12 + fbmNoise(x * 0.05, 7, 31) * 0.12);
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, h);
    c.stroke();
  }
  c.setLineDash([step * 0.9, step * 0.9]);
  for (let y = 0; y < h; y += step) {
    c.lineDashOffset = (Math.floor(y / step) % 2) * step * 0.9;
    c.strokeStyle = tintTowardWhite(color, 0.5 + fbmNoise(3, y * 0.05, 37) * 0.3);
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
  }
  c.setLineDash([]);
}

function sewClothPatch(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  dark: string,
  thread: string,
  seed = 1,
  density = 1,
) {
  const outer = new Path2D(frayedRectPath(w, h, seed));
  c.save();
  c.translate(2, 3);
  c.fillStyle = tintTowardWhite(dark, 0.34);
  c.fill(new Path2D(frayedRectPath(w, h, seed)));
  c.restore();

  c.fillStyle = color;
  c.fill(outer);
  c.save();
  c.clip(outer);
  drawWeaveTexture(c, w, h, color, dark);
  c.restore();

  c.strokeStyle = tintTowardWhite(dark, 0.8);
  c.lineWidth = 1.1;
  c.stroke(outer);

  c.save();
  c.translate(9, 9);
  c.setLineDash([7 * density, 6 * density]);
  c.lineWidth = 2.2;
  c.lineCap = "round";
  c.strokeStyle = tintTowardWhite(thread, 0.78);
  c.stroke(new Path2D(frayedRectPath(Math.max(1, w - 18), Math.max(1, h - 18), seed + 7, 0.9)));
  c.restore();
  c.setLineDash([]);
}

/** Stitched fabric patch card with frayed edge and inset running-stitch contour. */
export function FabricPatchCard(p: CardSlotProps) {
  return (
    <StaticCanvas
      w={p.width}
      h={p.height}
      progress={p.progress}
      draw={(c) =>
        sewClothPatch(
          c,
          p.width,
          p.height,
          p.palette.surface,
          p.palette.muted,
          p.palette.ink,
          p.seed ?? 1,
        )
      }
    />
  );
}

/** Hollow outlined embroidered headline letting the linen weave show through. */
export function EmbroideredHeadline(p: HeadlineSlotProps) {
  const sw = Math.max(1.5, p.fontSize * 0.022);
  return (
    <span
      style={{
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        lineHeight: 1.15,
        fontWeight: 800,
        display: "inline-block",
        color: p.color,
        position: "relative",
        isolation: "isolate",
        ...revealStyle(p.progress),
      }}
    >
      <span
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          color: p.palette.accent,
          opacity: 0.45,
          transform: `translate(${sw}px, ${sw * 1.1}px)`,
        }}
      >
        {p.text}
      </span>
      <span
        style={{
          position: "relative",
          color: "transparent",
          WebkitTextStroke: `${sw}px ${p.color}`,
        }}
      >
        {p.text}
      </span>
    </span>
  );
}

function ClothLabelCaption(p: CaptionSlotProps) {
  return (
    <span
      style={{
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        lineHeight: 1.15,
        fontWeight: 600,
        display: "inline-block",
        color: p.color,
        ...revealStyle(p.progress),
      }}
    >
      {p.text}
    </span>
  );
}

/** Applique fabric graphic renderer with woven horizontal grain and dashed edge stitching. */
export function PatchworkGraphic(p: GraphicSlotProps) {
  return (
    <StaticCanvas
      w={p.width}
      h={p.height}
      progress={p.progress}
      draw={(c) => {
        const [x, y, w, h] = p.shape.viewBox;
        const scale = Math.min(p.width / w, p.height / h);
        c.save();
        c.translate((p.width - w * scale) / 2, (p.height - h * scale) / 2);
        c.scale(scale, scale);
        c.translate(-x, -y);
        p.shape.layers.forEach((layer) => {
          c.save();
          if (layer.transform) c.transform(...layer.transform);
          const d = new Path2D(layer.d);
          const rule: CanvasFillRule = layer.evenOdd ? "evenodd" : "nonzero";
          const col =
            layer.role === "ink"
              ? p.palette.ink
              : layer.role === "light"
                ? p.palette.bg
                : layer.role === "accent"
                  ? p.palette.accent2
                  : p.palette.accent;
          if (layer.role === "stroke") {
            c.setLineDash([7, 5]);
            c.lineWidth = p.shape.strokeWidth ?? 2;
            c.strokeStyle = p.palette.ink;
            c.stroke(d);
            c.restore();
            return;
          }
          c.fillStyle = col;
          c.fill(d, rule);
          c.save();
          c.clip(d, rule);
          c.lineWidth = 1;
          const step = 5;
          for (let yy = y; yy < y + h; yy += step) {
            c.strokeStyle = tintTowardWhite(p.palette.muted, 0.2);
            c.beginPath();
            c.moveTo(x, yy);
            c.lineTo(x + w, yy);
            c.stroke();
          }
          c.restore();
          c.setLineDash([6, 5]);
          c.lineWidth = Math.max(1.6, (p.shape.strokeWidth ?? 2) * 0.9);
          c.lineCap = "round";
          c.strokeStyle = tintTowardWhite(p.palette.ink, 0.72);
          c.stroke(d);
          c.restore();
        });
        c.restore();
      }}
    />
  );
}

/** Backstitch emphasis seam sewn left-to-right with cross-stitch knot and loose thread tail. */
export function StitchEmphasis(p: EmphasisSlotProps) {
  const k = clamp01(p.progress);
  const y = p.height + 8;
  const xTo = p.width * k;
  return (
    <svg
      width={p.width}
      height={p.height}
      style={{
        position: "absolute",
        inset: 0,
        overflow: "visible",
        pointerEvents: "none",
        opacity: k,
      }}
    >
      <path
        d={`M0,${y} H${xTo}`}
        stroke={p.color}
        strokeWidth={4}
        strokeDasharray="9 7"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={`M2,${y + 7} H${Math.max(2, xTo - 6)}`}
        stroke={p.palette.accent2}
        strokeWidth={2.4}
        strokeDasharray="7 8"
        strokeLinecap="round"
        fill="none"
        opacity={0.8}
      />
      {k > 0.75 ? (
        <g stroke={p.color} strokeWidth={3} strokeLinecap="round" fill="none">
          <path d={`M${xTo - 9},${y - 7} L${xTo + 1},${y + 7}`} />
          <path d={`M${xTo + 1},${y - 7} L${xTo - 9},${y + 7}`} />
          <path
            d={`M${xTo + 1},${y} C${xTo + 16},${y - 4} ${xTo + 22},${y + 6} ${xTo + 26},${y + 2}`}
            strokeWidth={2}
          />
        </g>
      ) : null}
    </svg>
  );
}

function StitchAxis(p: AxisSlotProps) {
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * 5;
  const ny = (dx / len) * 5;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const k = clamp01(p.progress);
  return (
    <g visibility={p.progress <= 0 ? "hidden" : "visible"} stroke={p.color} fill={p.palette.ink} strokeWidth={2}>
      <line
        x1={p.x1}
        y1={p.y1}
        x2={p.x1 + dx * k}
        y2={p.y1 + dy * k}
        strokeDasharray="8 5"
      />
      {p.ticks
        .filter((t) => t.at <= k)
        .map((t, i) => (
          <g key={i} transform={`translate(${p.x1 + dx * t.at} ${p.y1 + dy * t.at})`}>
            <path d={`M${-nx},${-ny} L${nx},${ny}`} />
            {t.label ? (
              <text
                x={vertical ? -12 : 0}
                y={vertical ? p.fontSize * 0.35 : p.fontSize + 12}
                stroke="none"
                fontFamily={FONT_STACKS[p.palette.font]}
                fontSize={p.fontSize}
                textAnchor={vertical ? "end" : "middle"}
              >
                {t.label}
              </text>
            ) : null}
          </g>
        ))}
    </g>
  );
}

function StitchPoint(p: PointSlotProps) {
  return (
    <circle
      cx={p.x}
      cy={p.y}
      r={p.r * clamp01(p.progress)}
      fill={p.active ? p.color : p.palette.surface}
      stroke={p.palette.ink}
      strokeWidth={2}
      visibility={p.progress <= 0 ? "hidden" : "visible"}
    />
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <LinenBackdrop {...p} />,
  headline: (p) => <EmbroideredHeadline {...p} />,
  caption: (p) => <ClothLabelCaption {...p} />,
  card: (p) => <FabricPatchCard {...p} />,
  graphic: (p) => <PatchworkGraphic {...p} />,
  emphasis: (p) => <StitchEmphasis {...p} />,
  axis: (p) => <StitchAxis {...p} />,
  point: (p) => <StitchPoint {...p} />,
};
