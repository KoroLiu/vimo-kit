// Paper Cutout style: traditional folk paper-cut silhouettes, symmetrical openwork rosettes,
// dyed fibrous paper grain, knife-cut letterforms, and layered drop shadows.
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

const revealStyle = (p: number, center = false): React.CSSProperties => ({
  visibility: p <= 0 ? "hidden" : "visible",
  clipPath: center
    ? `inset(0 ${(1 - clamp01(p)) * 50}%)`
    : `inset(0 ${(1 - clamp01(p)) * 100}% 0 0)`,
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

function getPaperTile(hex: string): HTMLCanvasElement {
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
  const [handle] = useState(() => delayRender("paper-cutout-canvas"));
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

/** Eight-fold symmetrical openwork rosette with connecting paper bridges. */
export function PaperRosette({
  x,
  y,
  r,
  color,
}: {
  x: number;
  y: number;
  r: number;
  color: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 100})`} fill={color}>
      <path
        fillRule="evenodd"
        d="M100,0 A100,100 0 1,1 -100,0 A100,100 0 1,1 100,0 M92,0 A92,92 0 1,0 -92,0 A92,92 0 1,0 92,0"
      />
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 45})`}>
          <path
            fillRule="evenodd"
            d="M0,0 Q-55,-48 0,-96 Q55,-48 0,0 M0,-20 Q28,-49 0,-78 Q-28,-49 0,-20"
          />
          <path d="M-7,-12 L-3,-95 L3,-95 L7,-12Z" />
          <path d="M17,-47 Q42,-85 65,-69 Q53,-42 17,-47Z" />
        </g>
      ))}
      <circle r={12} />
    </g>
  );
}

/** Fibrous paper backdrop with corner openwork rosettes and folded corner brackets. */
export function CutoutBackdrop(p: BackdropSlotProps) {
  return (
    <>
      <StaticCanvas
        w={p.width}
        h={p.height}
        draw={(c) => {
          const pat = c.createPattern(getPaperTile(p.palette.bg), "repeat");
          if (pat) {
            c.fillStyle = pat;
            c.fillRect(0, 0, p.width, p.height);
          }
        }}
      />
      <svg width={p.width} height={p.height} style={{ position: "absolute", inset: 0 }}>
        <g opacity={0.19}>
          <PaperRosette x={45} y={50} r={p.width * 0.18} color={p.palette.accent} />
          <PaperRosette
            x={p.width - 45}
            y={p.height - 55}
            r={p.width * 0.22}
            color={p.palette.accent}
          />
        </g>
        <path
          d={`M28,${p.height * 0.32} V28 H${p.width * 0.32} M${p.width - 28},${p.height * 0.68} V${p.height - 28} H${p.width * 0.68}`}
          fill="none"
          stroke={p.palette.accent}
          strokeWidth={7}
        />
      </svg>
    </>
  );
}

/** Knife-cut headline with alternating slight letter tilts and layered paper shadow. */
export function CutoutHeadline(p: HeadlineSlotProps) {
  return (
    <span
      style={{
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        lineHeight: 1.15,
        fontWeight: 900,
        display: "inline-block",
        color: p.color,
        filter: `drop-shadow(2px 3px 0 ${p.palette.surface})`,
        ...revealStyle(p.progress),
      }}
    >
      {Array.from(p.text).map((ch, i) => (
        <span key={i} style={{ display: "inline-block", transform: `rotate(${i % 2 ? 1 : -1}deg)` }}>
          {ch}
        </span>
      ))}
    </span>
  );
}

/** Openwork diamond-border paper frame card unfolding symmetrically from center. */
export function CutoutCard(p: CardSlotProps) {
  const id = useId();
  return (
    <div style={{ position: "absolute", inset: 0, ...revealStyle(p.progress, true) }}>
      <svg width={p.width} height={p.height} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <pattern id={id} width={28} height={28} patternUnits="userSpaceOnUse">
            <path d="M0,0 H28 V28 H0Z M5,9 L14,3 L23,9 L14,15Z" fill={p.palette.accent} fillRule="evenodd" />
          </pattern>
        </defs>
        <rect x={2} y={4} width={Math.max(0, p.width - 4)} height={Math.max(0, p.height - 6)} fill={p.palette.surface} />
        <rect width={p.width} height={p.height} fill={`url(#${id})`} />
        <rect x={8} y={19} width={Math.max(0, p.width - 16)} height={Math.max(0, p.height - 38)} fill={p.palette.bg} />
        <path
          d={`M8,17 H${p.width - 8} M8,${p.height - 17} H${p.width - 8}`}
          stroke={p.palette.accent}
          strokeWidth={3}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, opacity: 0.23, mixBlendMode: "multiply", pointerEvents: "none" }}>
        <StaticCanvas
          w={p.width}
          h={p.height}
          draw={(c) => {
            const pat = c.createPattern(getPaperTile(p.palette.bg), "repeat");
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

/** Layered dyed-paper graphic renderer with crisp knife cuts and cast paper drop shadow. */
export function CutoutGraphic(p: GraphicSlotProps) {
  return (
    <StaticCanvas
      w={p.width}
      h={p.height}
      progress={p.progress}
      draw={(c) => {
        const [x, y, w, h] = p.shape.viewBox;
        const scale = Math.min(p.width / w, p.height / h);
        const sheet = document.createElement("canvas");
        sheet.width = Math.max(1, Math.ceil(p.width));
        sheet.height = Math.max(1, Math.ceil(p.height));
        const s = sheet.getContext("2d")!;
        s.translate((p.width - w * scale) / 2, (p.height - h * scale) / 2);
        s.scale(scale, scale);
        s.translate(-x, -y);
        p.shape.layers.forEach((layer) => {
          s.save();
          if (layer.transform) s.transform(...layer.transform);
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
          s.lineWidth = (p.shape.strokeWidth ?? 2) * 1.15;
          s.lineJoin = "miter";
          if (layer.role === "stroke") {
            s.strokeStyle = p.palette.bg;
            s.stroke(d);
            s.restore();
            return;
          }
          const pat = s.createPattern(getPaperTile(col), "repeat");
          s.fillStyle = pat ?? col;
          s.fill(d, rule);
          s.restore();
        });
        c.save();
        c.shadowColor = p.palette.muted;
        c.shadowBlur = 3;
        c.shadowOffsetX = 1.5;
        c.shadowOffsetY = 3;
        c.drawImage(sheet, 0, 0);
        c.restore();
        c.drawImage(sheet, 0, 0);
      }}
    />
  );
}

/** Folk rosette medallion + crisp horizontal bar emphasis. */
export function RosetteEmphasis(p: EmphasisSlotProps) {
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
      <PaperRosette x={-15} y={p.height / 2} r={Math.min(28, p.height * 0.35)} color={p.palette.accent} />
      <path d={`M4,${p.height + 8} H${p.width - 4}`} stroke={p.palette.accent} strokeWidth={5} />
    </svg>
  );
}

function CutoutAxis(p: AxisSlotProps) {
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

function CutoutPoint(p: PointSlotProps) {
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
  backdrop: (p) => <CutoutBackdrop {...p} />,
  headline: (p) => <CutoutHeadline {...p} />,
  caption: (p: CaptionSlotProps) => <CutoutHeadline {...p} />,
  card: (p) => <CutoutCard {...p} />,
  graphic: (p) => <CutoutGraphic {...p} />,
  emphasis: (p) => <RosetteEmphasis {...p} />,
  axis: (p) => <CutoutAxis {...p} />,
  point: (p) => <CutoutPoint {...p} />,
};
