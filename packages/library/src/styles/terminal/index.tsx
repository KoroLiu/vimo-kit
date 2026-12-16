// Terminal style brush: monospace character grid as pixels, typing cursor, ASCII shading, TUI panels.
import React from "react";
import {
  FONT_STACKS,
  fontWeight,
  useContract,
  useTimeSeconds,
  type AxisSlotProps,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type PointSlotProps,
  type ShapeRole,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const MONO = FONT_STACKS.mono;

/** Monospace block cursor blinking every 0.5s unless `solid` is true. */
export function BlockCursor({
  fontSize,
  color,
  solid = false,
}: {
  fontSize: number;
  color: string;
  solid?: boolean;
}) {
  const t = useTimeSeconds();
  const on = solid || Math.floor(t * 2) % 2 === 0;
  return (
    <span
      style={{
        display: "inline-block",
        width: fontSize * 0.6,
        height: fontSize * 1.05,
        background: color,
        opacity: on ? 1 : 0,
        verticalAlign: "text-bottom",
      }}
    />
  );
}

/**
 * Type a single command or output line character by character.
 * The prompt (e.g. "$ ") renders immediately; the cursor stays solid while typing and blinks once done.
 */
export function TypeLine({
  text,
  start = 0,
  charsPerSecond = 22,
  x,
  y,
  fontSize,
  palette,
  color,
  prompt = "",
  showCursor = true,
}: {
  text: string;
  start?: number;
  charsPerSecond?: number;
  x: number;
  y: number;
  fontSize: number;
  palette: Palette;
  color?: string;
  prompt?: string;
  showCursor?: boolean;
}) {
  const t = useTimeSeconds();
  const chars = [...text];
  const n = Math.max(0, Math.min(chars.length, Math.floor((t - start) * charsPerSecond)));
  const done = n >= chars.length;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        font: `500 ${fontSize}px ${MONO}`,
        color: color ?? palette.ink,
        whiteSpace: "pre",
        lineHeight: 1.3,
      }}
    >
      {prompt ? <span style={{ color: palette.accent }}>{prompt}</span> : null}
      {chars.slice(0, n).join("")}
      {showCursor && t >= start ? (
        <BlockCursor fontSize={fontSize} color={palette.accent} solid={!done} />
      ) : null}
    </div>
  );
}

/** ASCII luminance ramp from dark to bright. */
export const SHADE_CHARS = " .:-=+*#%@";

export function shadeChar(luminance: number): string {
  const i = Math.max(0, Math.min(SHADE_CHARS.length - 1, Math.floor(luminance * SHADE_CHARS.length)));
  return SHADE_CHARS[i];
}

/**
 * Render a `cols x rows` ASCII luminance field driven by `luminance(col, row, seconds)`.
 */
export function AsciiArt({
  luminance,
  cols,
  rows,
  x,
  y,
  fontSize,
  palette,
  color,
}: {
  luminance: (col: number, row: number, seconds: number) => number;
  cols: number;
  rows: number;
  x: number;
  y: number;
  fontSize: number;
  palette: Palette;
  color?: string;
}) {
  const t = useTimeSeconds();
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) line += shadeChar(luminance(c, r, t));
    lines.push(line);
  }
  return (
    <pre
      style={{
        position: "absolute",
        left: x,
        top: y,
        margin: 0,
        font: `600 ${fontSize}px ${MONO}`,
        lineHeight: 1,
        letterSpacing: fontSize * 0.05,
        color: color ?? palette.ink,
      }}
    >
      {lines.join("\n")}
    </pre>
  );
}

/** Format an ASCII progress bar such as "[#########           ]  45%". */
export function progressBarText(progress: number, width = 20): string {
  const p = Math.max(0, Math.min(1, progress));
  const n = Math.round(p * width);
  return `[${"#".repeat(n)}${" ".repeat(width - n)}] ${String(Math.round(p * 100)).padStart(3, " ")}%`;
}

/** Stream log lines one by one from `start`, keeping up to `maxVisible` lines with the newest highlighted. */
export function LogStream({
  lines,
  start = 0,
  secondsPerLine = 0.25,
  x,
  y,
  fontSize,
  palette,
  maxVisible = 8,
}: {
  lines: string[];
  start?: number;
  secondsPerLine?: number;
  x: number;
  y: number;
  fontSize: number;
  palette: Palette;
  maxVisible?: number;
}) {
  const t = useTimeSeconds();
  const n = Math.max(0, Math.min(lines.length, Math.floor((t - start) / secondsPerLine) + 1));
  const visible = lines.slice(Math.max(0, n - maxVisible), n);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        font: `400 ${fontSize}px ${MONO}`,
        lineHeight: 1.35,
        whiteSpace: "pre",
        color: palette.muted,
      }}
    >
      {visible.map((line, i) => (
        <div
          key={n - visible.length + i}
          style={{ color: i === visible.length - 1 ? palette.ink : palette.muted }}
        >
          {line}
        </div>
      ))}
    </div>
  );
}

/** TUI bordered panel with an optional title badge and clipped inner viewport. */
export function TerminalWindow({
  x,
  y,
  width,
  height,
  title,
  palette,
  fontSize = 28,
  children,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
  palette: Palette;
  fontSize?: number;
  children?: React.ReactNode;
}) {
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        height,
        border: `2px solid ${palette.muted}`,
        background: palette.surface,
      }}
    >
      {title ? (
        <div
          style={{
            position: "absolute",
            left: fontSize,
            top: -fontSize * 0.7,
            padding: `0 ${fontSize * 0.4}px`,
            background: palette.bg,
            color: palette.accent,
            font: `700 ${fontSize}px ${MONO}`,
          }}
        >
          {title}
        </div>
      ) : null}
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>{children}</div>
    </div>
  );
}

// ── Draw slots ──

const splitTyped = (text: string, p: number) => {
  const chars = [...text];
  const n = p <= 0 ? 0 : Math.min(chars.length, Math.ceil(p * chars.length));
  return [chars.slice(0, n).join(""), chars.slice(n).join("")] as const;
};

function TerminalHeadline({ text, fontSize, color, progress: p }: HeadlineSlotProps) {
  const contract = useContract();
  const [typed, rest] = splitTyped(text, p);
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        whiteSpace: "pre",
        font: `${fontWeight(contract, 900)} ${fontSize}px ${MONO}`,
        color,
        lineHeight: 1,
      }}
    >
      {typed}
      {p > 0 ? <BlockCursor fontSize={fontSize * 0.82} color={color} solid={p < 1} /> : null}
      <span style={{ visibility: "hidden" }}>{rest}</span>
    </span>
  );
}

function TerminalCaption({ text, fontSize, color, progress: p }: CaptionSlotProps) {
  const [typed, rest] = splitTyped(text, p);
  return (
    <span style={{ whiteSpace: "pre-wrap", font: `400 ${fontSize * 0.92}px ${MONO}`, color }}>
      {typed}
      <span style={{ visibility: "hidden" }}>{rest}</span>
    </span>
  );
}

const SELECTION_STEPS = 10;

function InvertHighlight({ progress: p, palette }: EmphasisSlotProps) {
  if (p <= 0) return null;
  const step = Math.ceil(Math.min(1, p) * SELECTION_STEPS) / SELECTION_STEPS;
  return (
    <div
      style={{
        position: "absolute",
        inset: "-4px -8px",
        width: `calc(${(step * 100).toFixed(1)}% + 16px)`,
        background: palette.ink,
        mixBlendMode: "difference",
        pointerEvents: "none",
      }}
    />
  );
}

const REFRESH_ROWS = 8;

function TerminalCard({ width, height, progress: p, palette }: CardSlotProps) {
  if (p <= 0) return null;
  const scanned = Math.ceil(Math.min(1, p) * REFRESH_ROWS) / REFRESH_ROWS;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        clipPath: `inset(0 0 ${((1 - scanned) * 100).toFixed(2)}% 0)`,
      }}
    >
      <TerminalWindow x={0} y={0} width={width} height={height} palette={palette} />
    </div>
  );
}

function TerminalBackdrop({ width, height, palette }: BackdropSlotProps) {
  const inset = 22;
  return (
    <div
      style={{
        position: "absolute",
        left: inset,
        top: inset,
        width: width - inset * 2,
        height: height - inset * 2,
        border: `1px solid ${palette.muted}`,
        opacity: 0.35,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 18,
          top: -12,
          padding: "0 8px",
          background: palette.bg,
          color: palette.muted,
          font: `400 18px ${MONO}`,
        }}
      >
        ~/
      </div>
    </div>
  );
}

function AsciiAxis({ x1, y1, x2, y2, ticks, fontSize, color, progress: p }: AxisSlotProps) {
  const horizontal = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
  const length = Math.hypot(x2 - x1, y2 - y1);
  const cell = fontSize * (horizontal ? 0.6 : 1.1);
  const count = Math.max(2, Math.round(length / cell));
  const shown = p <= 0 ? 0 : Math.ceil(Math.min(1, p) * count);
  const isTick = (i: number) => ticks.some((k) => Math.round(k.at * (count - 1)) === i);
  const glyphs: React.ReactNode[] = [];
  for (let i = 0; i < shown; i++) {
    const k = i / (count - 1);
    const x = x1 + (x2 - x1) * k;
    const y = y1 + (y2 - y1) * k;
    glyphs.push(
      <text
        key={i}
        x={x}
        y={y}
        fill={color}
        fontFamily={MONO}
        fontSize={fontSize}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {isTick(i) ? "┼" : horizontal ? "─" : "│"}
      </text>,
    );
  }
  return (
    <g>
      {glyphs}
      {ticks.map((k, i) =>
        k.label && p >= k.at ? (
          <text
            key={`l${i}`}
            x={x1 + (x2 - x1) * k.at + (horizontal ? 0 : -fontSize)}
            y={y1 + (y2 - y1) * k.at + (horizontal ? fontSize * 1.3 : 0)}
            fill={color}
            fontFamily={MONO}
            fontSize={fontSize * 0.8}
            textAnchor={horizontal ? "middle" : "end"}
            dominantBaseline="central"
          >
            {k.label}
          </text>
        ) : null,
      )}
    </g>
  );
}

function AsciiPoint({ x, y, r, color, progress: p, active, palette }: PointSlotProps) {
  if (p <= 0) return null;
  return (
    <text
      x={x}
      y={y}
      fill={active ? palette.accent : color}
      fontFamily={MONO}
      fontWeight={active ? 700 : 400}
      fontSize={Math.max(10, r * (active ? 3.2 : 2.6))}
      textAnchor="middle"
      dominantBaseline="central"
      opacity={Math.min(1, p)}
    >
      {active ? "@" : shadeChar(0.35 + 0.6 * Math.min(1, p))}
    </text>
  );
}

// ── Vector shape to ASCII grid sampler (self-contained) ──

const gridCache = new Map<string, (ShapeRole | "")[][]>();

function sampleShapeGrid(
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

  if (typeof document === "undefined") {
    return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ""));
  }

  const [x0, y0, W, H] = shape.viewBox;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) {
    return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ""));
  }

  const smallGrid = Math.min(cols, rows) < 18;
  ctx.lineWidth = (shape.strokeWidth ?? 2) * (smallGrid ? 1.45 : 1.15);
  const paths = shape.layers.map((layer) => {
    const path = new Path2D();
    path.addPath(new Path2D(layer.d), layer.transform ? new DOMMatrix(layer.transform) : undefined);
    return { layer, path };
  });

  const k = Math.min(width / W, height / H);
  const ox = (width - W * k) / 2;
  const oy = (height - H * k) / 2;
  const subPoints: Array<[number, number]> = [
    [0.5, 0.5],
    [0.24, 0.24],
    [0.76, 0.24],
    [0.24, 0.76],
    [0.76, 0.76],
  ];

  const probe = (x: number, y: number): ShapeRole | "" => {
    let hitRole: ShapeRole | "" = "";
    for (const { layer, path } of paths) {
      const inside =
        layer.role === "stroke"
          ? ctx.isPointInStroke(path, x, y)
          : ctx.isPointInPath(path, x, y, layer.evenOdd ? "evenodd" : "nonzero");
      if (inside) hitRole = layer.role;
    }
    return hitRole;
  };

  const grid: (ShapeRole | "")[][] = [];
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

const ROLE_CHARS: Record<ShapeRole | "", string> = {
  ink: "#",
  stroke: "+",
  fill: ":",
  light: " ",
  accent: "@",
  "": " ",
};

function AsciiGraphic({ shape, width, height, progress: p, palette }: GraphicSlotProps) {
  if (p <= 0) return null;
  const shortSide = Math.min(width, height);
  const fontSize = Math.max(6.5, Math.min(26, shortSide / 17));
  const cols = Math.max(6, Math.floor(width / (fontSize * 0.6)));
  const rows = Math.max(6, Math.floor(height / fontSize));
  const grid = sampleShapeGrid(shape, cols, rows, width, height);
  const revealed = Math.min(1, p) * rows * cols;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        font: `600 ${fontSize}px/${height / rows}px ${MONO}`,
        color: palette.ink,
        whiteSpace: "pre",
      }}
    >
      {grid.map((row, r) => {
        const runs: Array<{ text: string; tone: "normal" | "muted" | "accent" }> = [];
        row.forEach((role, c) => {
          const visible = r * cols + c < revealed;
          const ch = visible ? ROLE_CHARS[role] : " ";
          const tone = !visible
            ? "normal"
            : role === "accent"
              ? "accent"
              : role === "fill"
                ? "muted"
                : "normal";
          if (runs.length && runs[runs.length - 1].tone === tone) {
            runs[runs.length - 1].text += ch;
          } else {
            runs.push({ text: ch, tone });
          }
        });
        return (
          <div key={r} style={{ height: height / rows, letterSpacing: width / cols - fontSize * 0.6 }}>
            {runs.map((run, i) => (
              <span
                key={i}
                style={
                  run.tone === "accent"
                    ? { color: palette.accent }
                    : run.tone === "muted"
                      ? { color: palette.muted }
                      : undefined
                }
              >
                {run.text}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export const drawSlots: StyleDrawSlots = {
  headline: (p) => <TerminalHeadline {...p} />,
  caption: (p) => <TerminalCaption {...p} />,
  emphasis: (p) => <InvertHighlight {...p} />,
  card: (p) => <TerminalCard {...p} />,
  backdrop: (p) => <TerminalBackdrop {...p} />,
  axis: (p) => <AsciiAxis {...p} />,
  point: (p) => <AsciiPoint {...p} />,
  graphic: (p) => <AsciiGraphic {...p} />,
};
