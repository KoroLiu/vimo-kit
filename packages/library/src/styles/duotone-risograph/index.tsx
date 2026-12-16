// Duotone Risograph style: two-ink stencil print with fixed plate misregistration,
// multiply overprint overlap, halftone dot screens, and procedural fibrous paper stock.
import type React from "react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import {
  FONT_STACKS,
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

const rng = (n: number) => {
  let x = (n ^ 374761393) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
};

const tileCache = new Map<string, HTMLCanvasElement>();

function parseRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function getGrainTile(hex: string): HTMLCanvasElement {
  const hit = tileCache.get(hex);
  if (hit) return hit;
  const tile = document.createElement("canvas");
  tile.width = 192;
  tile.height = 192;
  const c = tile.getContext("2d")!;
  const im = c.createImageData(192, 192);
  const base = parseRgb(hex);
  for (let y = 0; y < 192; y++) {
    for (let x = 0; x < 192; x++) {
      const i = (y * 192 + x) * 4;
      const tooth = rng(Math.floor(x / 3) + y * 1231);
      const fine = rng(x + y * 191);
      const v = 1 + (tooth - 0.5) * 0.065 + (fine - 0.5) * 0.045;
      im.data[i] = Math.min(255, base[0] * v);
      im.data[i + 1] = Math.min(255, base[1] * v);
      im.data[i + 2] = Math.min(255, base[2] * v);
      im.data[i + 3] = 255;
    }
  }
  c.putImageData(im, 0, 0);
  if (tileCache.size > 48) tileCache.clear();
  tileCache.set(hex, tile);
  return tile;
}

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
  const [handle] = useState(() => delayRender("duotone-risograph-canvas"));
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

/** Fibrous risograph paper stock backdrop. */
export function RisoPaperBackdrop(p: BackdropSlotProps) {
  return (
    <StaticCanvas
      w={p.width}
      h={p.height}
      draw={(c) => {
        const pat = c.createPattern(getGrainTile(p.palette.bg), "repeat");
        if (pat) {
          c.fillStyle = pat;
          c.fillRect(0, 0, p.width, p.height);
        }
      }}
    />
  );
}

/** Misregistered two-ink risograph display headline with multiply overlap. */
export function RisoHeadline(p: HeadlineSlotProps) {
  const offset = Math.max(2, p.fontSize * 0.035);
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
          color: p.palette.accent2,
          opacity: 0.75,
          mixBlendMode: "multiply",
          transform: `translate(${offset}px, ${offset * 0.6}px)`,
        }}
      >
        {p.text}
      </span>
      <span style={{ position: "relative", color: p.color }}>{p.text}</span>
    </span>
  );
}

function RisoCaption(p: CaptionSlotProps) {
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

/** Misregistered risograph card with spot accent bar, halftone footer strip, and paper grain overlay. */
export function RisoCard(p: CardSlotProps) {
  const id = useId();
  return (
    <div style={{ position: "absolute", inset: 0, ...revealStyle(p.progress) }}>
      <svg width={p.width} height={p.height} style={{ position: "absolute", inset: 0, isolation: "isolate" }}>
        <defs>
          <pattern id={id} width={10} height={10} patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
            <circle cx={5} cy={5} r={1.7} fill={p.palette.ink} />
          </pattern>
        </defs>
        <path d={`M5,3 H${p.width - 3} V${p.height - 2} H5Z`} fill={p.palette.accent2} opacity={0.4} />
        <path d={`M0,0 H${p.width - 8} V${p.height - 8} H0Z`} fill={p.palette.bg} />
        <rect x={0} y={0} width={7} height={Math.max(0, p.height - 8)} fill={p.palette.accent} />
        <rect x={0} y={Math.max(0, p.height - 17)} width={Math.max(0, p.width - 8)} height={9} fill={`url(#${id})`} />
      </svg>
      <div style={{ position: "absolute", inset: 0, opacity: 0.23, mixBlendMode: "multiply", pointerEvents: "none" }}>
        <StaticCanvas
          w={p.width}
          h={p.height}
          draw={(c) => {
            const pat = c.createPattern(getGrainTile(p.palette.bg), "repeat");
            if (pat) {
              c.fillStyle = pat;
              c.fillRect(0, 0, p.width, p.height);
            }
          }}
        />
      </div>
    </div>
  );
}

/** Two-ink risograph graphic renderer with grain fills, multiply halftone screen, and offset accent edge. */
export function RisoGraphic(p: GraphicSlotProps) {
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
          c.lineWidth = p.shape.strokeWidth ?? 2;
          c.lineJoin = "round";
          if (layer.role === "stroke") {
            c.strokeStyle = p.palette.ink;
            c.stroke(d);
            c.restore();
            return;
          }
          const pat = c.createPattern(getGrainTile(col), "repeat");
          c.fillStyle = pat ?? col;
          c.fill(d, rule);
          if (layer.role !== "light") {
            c.save();
            c.clip(d, rule);
            c.globalCompositeOperation = "multiply";
            c.globalAlpha = 0.48;
            c.fillStyle = p.palette.accent2;
            const step = Math.max(w, h) / 85;
            for (let yy = y; yy < y + h; yy += step) {
              for (let xx = x; xx < x + w; xx += step) {
                c.beginPath();
                c.arc(
                  xx + ((Math.floor(yy / step) % 2) * step) / 2,
                  yy,
                  step * (0.12 + (0.17 * (xx - x)) / w),
                  0,
                  Math.PI * 2,
                );
                c.fill();
              }
            }
            c.restore();
            c.save();
            c.translate(w * 0.002, h * 0.002);
            c.globalAlpha = 0.25;
            c.strokeStyle = p.palette.accent2;
            c.lineWidth = w / 250;
            c.stroke(d);
            c.restore();
          }
          c.restore();
        });
        c.restore();
      }}
    />
  );
}

/** Dual-plate offset underline emphasis bar. */
export function RisoEmphasis(p: EmphasisSlotProps) {
  return (
    <svg
      width={p.width}
      height={p.height}
      style={{
        position: "absolute",
        inset: 0,
        overflow: "visible",
        pointerEvents: "none",
        opacity: clamp01(p.progress),
      }}
    >
      <path d={`M0,${p.height + 5} H${p.width}`} stroke={p.palette.accent} strokeWidth={7} />
      <path d={`M4,${p.height + 10} H${p.width + 4}`} stroke={p.palette.accent2} strokeWidth={5} />
    </svg>
  );
}

function RisoAxis(p: AxisSlotProps) {
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * 5;
  const ny = (dx / len) * 5;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const k = clamp01(p.progress);
  return (
    <g visibility={p.progress <= 0 ? "hidden" : "visible"} stroke={p.color} fill={p.palette.ink} strokeWidth={2}>
      <line x1={p.x1} y1={p.y1} x2={p.x1 + dx * k} y2={p.y1 + dy * k} />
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

function RisoPoint(p: PointSlotProps) {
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
  backdrop: (p) => <RisoPaperBackdrop {...p} />,
  headline: (p) => <RisoHeadline {...p} />,
  caption: (p) => <RisoCaption {...p} />,
  card: (p) => <RisoCard {...p} />,
  graphic: (p) => <RisoGraphic {...p} />,
  emphasis: (p) => <RisoEmphasis {...p} />,
  axis: (p) => <RisoAxis {...p} />,
  point: (p) => <RisoPoint {...p} />,
};
