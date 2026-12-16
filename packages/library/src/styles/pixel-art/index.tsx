import React, { useLayoutEffect, useRef, type CSSProperties } from "react";
import {
  FONT_STACKS,
  useTimeSeconds,
  type AxisSlotProps,
  type BackdropSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type PointSlotProps,
  type StyleDrawSlots,
} from "@vimo-kit/runtime/public";

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));

const revealStyle = (p: number, fromCenter = false): CSSProperties => ({
  visibility: p <= 0 ? "hidden" : "visible",
  clipPath: fromCenter ? `inset(0 ${(1 - clamp01(p)) * 50}%)` : `inset(0 ${(1 - clamp01(p)) * 100}% 0 0)`,
});

/** Low-resolution canvas that snaps every non-transparent pixel to the nearest active palette color. */
function PixelCanvas({
  width,
  height,
  palette,
  draw,
  inline = false,
  pixelSize = 4,
}: {
  width: number;
  height: number;
  palette: Palette;
  draw: (ctx: CanvasRenderingContext2D) => void;
  inline?: boolean;
  pixelSize?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = Math.max(1, Math.ceil(width / pixelSize));
  const h = Math.max(1, Math.ceil(height / pixelSize));

  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.scale(1 / pixelSize, 1 / pixelSize);
    draw(ctx);
    ctx.restore();

    const swatches = [
      palette.bg,
      palette.surface,
      palette.ink,
      palette.muted,
      palette.accent,
      palette.accent2,
      palette.accent3,
    ].map((hex) => {
      const v = Number.parseInt(hex.slice(1), 16);
      return [(v >> 16) & 255, (v >> 8) & 255, v & 255] as const;
    });

    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 100) {
        data[i + 3] = 0;
        continue;
      }
      let bestDist = Infinity;
      let best = swatches[0];
      for (const s of swatches) {
        const dist = (s[0] - data[i]) ** 2 + (s[1] - data[i + 1]) ** 2 + (s[2] - data[i + 2]) ** 2;
        if (dist < bestDist) {
          bestDist = dist;
          best = s;
        }
      }
      data[i] = best[0];
      data[i + 1] = best[1];
      data[i + 2] = best[2];
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [draw, w, h, palette, pixelSize]);

  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      style={{
        width,
        height,
        imageRendering: "pixelated",
        ...(inline ? { display: "inline-block", verticalAlign: "middle" } : { position: "absolute", inset: 0 }),
      }}
    />
  );
}

/** Crisp pixel-grid backdrop with sparse pixel stars along the top band and corner clusters. */
export function PixelGridBackdrop({ width, height, palette }: BackdropSlotProps) {
  return (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }} shapeRendering="crispEdges">
      <rect width={width} height={height} fill={palette.bg} />
      {Array.from({ length: 45 }, (_, i) => (
        <rect
          key={i}
          x={Math.floor(((i * 173) % width) / 8) * 8}
          y={Math.floor(((i * 97) % (height * 0.14)) / 8) * 8 + 24}
          width={i % 3 ? 4 : 8}
          height={i % 3 ? 4 : 8}
          fill={palette.accent2}
          opacity={0.5}
        />
      ))}
      {Array.from({ length: 24 }, (_, i) => (
        <rect
          key={i}
          x={i < 12 ? 24 + (i % 4) * 12 : width - 72 + (i % 4) * 12}
          y={height - 28 - Math.floor((i % 12) / 4) * 12}
          width={8}
          height={8}
          fill={i % 3 ? palette.surface : palette.accent}
        />
      ))}
    </svg>
  );
}

/** Crisp pixel typography revealed horizontally along a clean wipe. */
export function PixelText({ text, fontSize, color, progress, palette }: HeadlineSlotProps) {
  return (
    <span
      aria-label={text}
      style={{
        fontFamily: `"Fusion Pixel 12px", ${FONT_STACKS[palette.font]}`,
        fontSize,
        lineHeight: 1.2,
        fontWeight: 400,
        display: "inline-block",
        color,
        fontVariantNumeric: "tabular-nums",
        ...revealStyle(progress),
      }}
    >
      {text}
    </span>
  );
}

/** Notched 8px-stepped retro sprite card frame. */
export function PixelCard({ width, height, progress, palette }: CardSlotProps) {
  return (
    <svg
      width={width}
      height={height}
      shapeRendering="crispEdges"
      style={{ position: "absolute", inset: 0, ...revealStyle(progress, true) }}
    >
      <path
        d={`M8,0 H${width - 8} V8 H${width} V${height - 8} H${width - 8} V${height} H8 V${height - 8} H0 V8 H8Z`}
        fill={palette.ink}
      />
      <rect x={8} y={8} width={Math.max(0, width - 16)} height={Math.max(0, height - 16)} fill={palette.surface} />
      <path d={`M12,${height - 12} V12 H${width - 12}`} fill="none" stroke={palette.accent2} strokeWidth={4} />
    </svg>
  );
}

/** Palette-quantized pixel-art rasterizer for layered vector shapes. */
export function PixelGraphic({ shape, width, height, progress, palette }: GraphicSlotProps) {
  return (
    <PixelCanvas
      width={width}
      height={height}
      palette={palette}
      draw={(ctx) => {
        ctx.beginPath();
        ctx.rect(0, 0, width * clamp01(progress), height);
        ctx.clip();
        const [vx, vy, vw, vh] = shape.viewBox;
        const scale = Math.min(width / vw, height / vh);
        ctx.translate((width - vw * scale) / 2, (height - vh * scale) / 2);
        ctx.scale(scale, scale);
        ctx.translate(-vx, -vy);
        for (const layer of shape.layers) {
          ctx.save();
          if (layer.transform) ctx.transform(...layer.transform);
          const path = new Path2D(layer.d);
          ctx.lineWidth = shape.strokeWidth ?? 2;
          if (layer.role === "stroke") {
            ctx.strokeStyle = palette.ink;
            ctx.stroke(path);
          } else {
            ctx.fillStyle =
              layer.role === "ink"
                ? palette.ink
                : layer.role === "light"
                  ? palette.bg
                  : layer.role === "accent"
                    ? palette.accent
                    : palette.accent2;
            ctx.fill(path, layer.evenOdd ? "evenodd" : "nonzero");
          }
          ctx.restore();
        }
      }}
    />
  );
}

/** Blinking 16-bit RPG cursor arrow paired with a stepped pixel underline. */
export function CursorUnderline({ width, height, progress, palette }: EmphasisSlotProps) {
  const t = useTimeSeconds(4);
  const shift = Math.floor(t * 4) % 2 ? 0 : 4;
  return (
    <svg
      width={width}
      height={height}
      shapeRendering="crispEdges"
      style={{
        position: "absolute",
        inset: 0,
        overflow: "visible",
        pointerEvents: "none",
        opacity: clamp01(progress),
      }}
    >
      <path
        d={`M${-24 + shift},${height / 2 - 12} h8 v4 h8 v4 h8 v8 h-8 v4 h-8 v4 h-8Z`}
        fill={palette.accent}
      />
      <path d={`M0,${height + 8} H${Math.floor(width / 4) * 4}`} stroke={palette.accent} strokeWidth={4} />
    </svg>
  );
}

function PixelArtAxis(p: AxisSlotProps) {
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * 5;
  const ny = (dx / len) * 5;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const prog = clamp01(p.progress);
  return (
    <g
      visibility={p.progress <= 0 ? "hidden" : "visible"}
      stroke={p.color}
      fill={p.palette.ink}
      strokeWidth={2}
      shapeRendering="crispEdges"
    >
      <line x1={p.x1} y1={p.y1} x2={p.x1 + dx * prog} y2={p.y1 + dy * prog} />
      {p.ticks
        .filter((k) => k.at <= prog)
        .map((k, i) => (
          <g key={i} transform={`translate(${p.x1 + dx * k.at} ${p.y1 + dy * k.at})`}>
            <path d={`M${-nx},${-ny} L${nx},${ny}`} />
            <text
              x={vertical ? -12 : 0}
              y={vertical ? p.fontSize * 0.35 : p.fontSize + 12}
              stroke="none"
              fontFamily={FONT_STACKS[p.palette.font]}
              fontSize={p.fontSize}
              textAnchor={vertical ? "end" : "middle"}
            >
              {k.label}
            </text>
          </g>
        ))}
    </g>
  );
}

function PixelArtPoint(p: PointSlotProps) {
  const prog = clamp01(p.progress);
  const r = p.r * prog;
  return (
    <rect
      x={p.x - r}
      y={p.y - r}
      width={r * 2}
      height={r * 2}
      fill={p.active ? p.color : p.palette.surface}
      stroke={p.palette.ink}
      shapeRendering="crispEdges"
      visibility={p.progress <= 0 ? "hidden" : "visible"}
    />
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <PixelGridBackdrop {...p} />,
  headline: (p) => <PixelText {...p} />,
  caption: (p) => <PixelText {...p} />,
  card: (p) => <PixelCard {...p} />,
  graphic: (p) => <PixelGraphic {...p} />,
  emphasis: (p) => <CursorUnderline {...p} />,
  axis: (p) => <PixelArtAxis {...p} />,
  point: (p) => <PixelArtPoint {...p} />,
};
