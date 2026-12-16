import React, { type CSSProperties, type ReactNode } from "react";
import type { GraphicSlotProps, Palette } from "@vimo-kit/runtime/public";
import type { RoleColors, ShapeLayer, ShapeRole, VectorShape } from "./types";

/** Default role-to-color mapping: ink/stroke use ink, fill uses surface, light uses bg, accent uses accent. */
export const defaultRoleColors = (palette: Palette): RoleColors => ({
  ink: palette.ink,
  stroke: palette.ink,
  fill: palette.surface,
  light: palette.bg,
  accent: palette.accent,
});

const toMatrix = (v?: ShapeLayer["transform"]): string | undefined =>
  v ? `matrix(${v.join(" ")})` : undefined;

export interface ShapePathProps {
  shape: VectorShape;
  colors: Partial<RoleColors>;
  /** 0..1: stroke layers draw in by pathLength, solid layers fade in; defaults to 1. */
  drawProgress?: number;
  /** Multiplier for strokeWidth (e.g. thinner for blueprint, thicker for crayon). */
  strokeScale?: number;
  /** When set, renders "fill" layers as stroked outlines instead of solid fills (wireframe mode). */
  fillStroke?: number;
  /** Optional allowlist of roles to render. */
  only?: ShapeRole[];
}

/** Render each layer of a VectorShape as an SVG <path>. Roles mapped to "none" or omitted are skipped. */
export function ShapePath({
  shape,
  colors,
  drawProgress = 1,
  strokeScale = 1,
  fillStroke,
  only,
}: ShapePathProps): ReactNode {
  const strokeW = (shape.strokeWidth ?? 2) * strokeScale;
  const solidOpacity = Math.max(0, Math.min(1, (drawProgress - 0.35) / 0.5));
  return shape.layers.map((layer, i) => {
    const color = colors[layer.role];
    if (!color || color === "none" || (only && !only.includes(layer.role))) return null;
    const common = {
      key: i,
      d: layer.d,
      transform: toMatrix(layer.transform),
      fillRule: layer.evenOdd ? ("evenodd" as const) : undefined,
    };
    if (layer.role === "stroke" || (fillStroke && layer.role === "fill")) {
      const w = layer.role === "stroke" ? strokeW : fillStroke!;
      return (
        <path
          {...common}
          fill="none"
          stroke={color}
          strokeWidth={w}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - Math.min(1, drawProgress * 1.3)}
        />
      );
    }
    return <path {...common} fill={color} opacity={solidOpacity} />;
  });
}

export interface ShapeSvgProps {
  shape: VectorShape;
  width: number;
  height: number;
  children: ReactNode;
  defs?: ReactNode;
  style?: CSSProperties;
  /** Props applied to the wrapping <g> (filters, transforms). */
  g?: React.SVGProps<SVGGElement>;
}

/** Full-box SVG container preserving aspect ratio and centering the VectorShape viewBox. */
export function ShapeSvg({ shape, width, height, children, defs, style, g }: ShapeSvgProps) {
  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible", ...style }}
    >
      {defs ? <defs>{defs}</defs> : null}
      <g {...g}>{children}</g>
    </svg>
  );
}

/** Default fallback renderer for the `graphic` DrawSlot: draws strokes progressively and fades in fills. */
export function DefaultGraphic({
  shape,
  width,
  height,
  progress,
  palette,
}: Omit<GraphicSlotProps, "fallback">) {
  if (progress <= 0) return null;
  return (
    <ShapeSvg shape={shape} width={width} height={height}>
      {ShapePath({ shape, colors: defaultRoleColors(palette), drawProgress: progress })}
    </ShapeSvg>
  );
}

// ── Grid sampling (for ASCII / terminal-style rendering) ──

const gridCache = new Map<string, (ShapeRole | "")[][]>();

/**
 * Fit `shape` into a `width x height` pixel box (matching preserveAspectRatio="xMidYMid meet"),
 * then sample a `rows x cols` grid using 5-point supersampling via Canvas2D hit-testing.
 * Returns a [row][col] matrix of the topmost ShapeRole (or "" for empty).
 */
export function sampleGrid(
  shape: VectorShape,
  cols: number,
  rows: number,
  width: number,
  height: number,
): (ShapeRole | "")[][] {
  let hash = 0;
  for (const ch of JSON.stringify(shape)) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const key = `${cols}x${rows}:${width}x${height}:${hash}`;
  const hit = gridCache.get(key);
  if (gridCache.size > 400) gridCache.clear();
  if (hit) return hit;

  const [x0, y0, W, H] = shape.viewBox;
  const ctx = document.createElement("canvas").getContext("2d")!;
  const smallGrid = Math.min(cols, rows) < 18;
  ctx.lineWidth = (shape.strokeWidth ?? 2) * (smallGrid ? 1.45 : 1.15);
  const paths = shape.layers.map((layer) => {
    const p = new Path2D();
    p.addPath(new Path2D(layer.d), layer.transform ? new DOMMatrix(layer.transform) : undefined);
    return { layer, p };
  });

  const grid: (ShapeRole | "")[][] = [];
  const k = Math.min(width / W, height / H);
  const ox = (width - W * k) / 2;
  const oy = (height - H * k) / 2;
  const subPoints: [number, number][] = [
    [0.5, 0.5],
    [0.24, 0.24],
    [0.76, 0.24],
    [0.24, 0.76],
    [0.76, 0.76],
  ];

  const probe = (x: number, y: number): ShapeRole | "" => {
    let found: ShapeRole | "" = "";
    for (const { layer, p } of paths) {
      const inside =
        layer.role === "stroke"
          ? ctx.isPointInStroke(p, x, y)
          : ctx.isPointInPath(p, x, y, layer.evenOdd ? "evenodd" : "nonzero");
      if (inside) found = layer.role;
    }
    return found;
  };

  for (let r = 0; r < rows; r++) {
    const row: (ShapeRole | "")[] = [];
    for (let c = 0; c < cols; c++) {
      const hits = subPoints.map(([u, v]) =>
        probe(x0 + (((c + u) * width) / cols - ox) / k, y0 + (((r + v) * height) / rows - oy) / k),
      );
      const center = hits[0];
      let resolved: ShapeRole | "" = "";
      if (center === "light") {
        resolved = "light";
      } else if (hits.includes("accent")) {
        resolved = "accent";
      } else if (center === "ink" || center === "stroke") {
        resolved = center;
      } else {
        const inkCount = hits.filter((m) => m === "ink").length;
        const strokeCount = hits.filter((m) => m === "stroke").length;
        const fillCount = hits.filter((m) => m === "fill").length;
        if (inkCount >= 2) resolved = "ink";
        else if (strokeCount >= (smallGrid ? 1 : 2)) resolved = "stroke";
        else if (fillCount >= 2 || center === "fill") resolved = "fill";
      }
      row.push(resolved);
    }
    grid.push(row);
  }
  gridCache.set(key, grid);
  return grid;
}

/**
 * Scale all coordinate values in an SVG path `d` string by factor `k`
 * (arc radii and endpoints are scaled; rotation angle and large-arc/sweep flags are preserved).
 * Useful when embedding a smaller VectorShape inside a larger one without scaling stroke width.
 */
export function scalePath(d: string, k: number): string {
  const out: string[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/g;
  let cmd = "";
  let argIdx = 0;
  let i = 0;
  while (i < d.length) {
    const c = d[i];
    if (/[\s,]/.test(c)) {
      i++;
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      cmd = c;
      argIdx = 0;
      out.push(c);
      i++;
      continue;
    }
    if ((cmd === "a" || cmd === "A") && (argIdx % 7 === 3 || argIdx % 7 === 4)) {
      out.push(c);
      argIdx++;
      i++;
      continue;
    }
    re.lastIndex = i;
    const m = re.exec(d);
    if (!m || m.index !== i || !m[2]) {
      throw new Error(`scalePath: unexpected token at "${d.slice(i, i + 12)}"`);
    }
    const n = Number(m[2]);
    out.push(
      String(
        (cmd === "a" || cmd === "A") && argIdx % 7 === 2 ? n : Math.round(n * k * 1000) / 1000,
      ),
    );
    argIdx++;
    i = re.lastIndex;
  }
  return out.join(" ");
}
