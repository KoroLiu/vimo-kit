import React, { type CSSProperties, type ReactNode } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  FONT_STACKS,
  mixHex,
  tintTowardWhite,
  withAlpha,
  type AxisSlotProps,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type PointSlotProps,
  type RoleColors,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOutCubic = (v: number) => 1 - Math.pow(1 - clamp(v), 3);

function renderShapeLayers(
  shape: VectorShape,
  colors: Partial<RoleColors>,
  drawTo = 1,
  strokeScale = 1,
): ReactNode {
  const sw = (shape.strokeWidth ?? 2) * strokeScale;
  const fillOpacity = Math.max(0, Math.min(1, (drawTo - 0.35) / 0.5));
  return shape.layers.map((layer, i) => {
    const color = colors[layer.role];
    if (!color || color === "none") return null;
    const common = {
      key: i,
      d: layer.d,
      transform: layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined,
      fillRule: layer.evenOdd ? ("evenodd" as const) : undefined,
    };
    if (layer.role === "stroke") {
      return (
        <path
          {...common}
          fill="none"
          stroke={color}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - Math.min(1, drawTo * 1.3)}
        />
      );
    }
    return <path {...common} fill={color} opacity={fillOpacity} />;
  });
}

function ShapeSvg({
  shape,
  width,
  height,
  children,
  style,
}: {
  shape: VectorShape;
  width: number;
  height: number;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible", ...style }}
    >
      <g>{children}</g>
    </svg>
  );
}

/** Living retro desktop backdrop with radial wallpaper, micro-grid, system menu bar, and status cells. */
export function DesktopBackdrop({ width, height, palette }: BackdropSlotProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const u = Math.min(width, height);
  const grid = Math.max(20, Math.round(u * 0.024));
  const barH = Math.max(28, Math.round(u * 0.032));
  const menuFont = Math.max(12, Math.round(barH * 0.45));
  const secStr = String(Math.floor(t)).padStart(2, "0");
  const frmStr = String(frame % Math.max(1, Math.round(fps))).padStart(2, "0");
  const driftX = Math.sin(t * 0.55) * width * 0.025;
  const driftY = Math.cos(t * 0.42) * height * 0.018;
  const wallBg = mixHex(palette.bg, palette.surface, 0.28);
  const gridColor = withAlpha(palette.ink, 0.055);
  const cellCount = width > height ? 12 : 8;
  const litCells = Math.min(cellCount, Math.floor((t * 2.4) % (cellCount + 1)) + 1);

  return (
    <div style={{ position: "absolute", inset: 0, background: wallBg, overflow: "hidden", pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: [
            `radial-gradient(${Math.round(width * 0.56)}px ${Math.round(height * 0.48)}px at ${Math.round(width * 0.26 + driftX)}px ${Math.round(height * 0.24 + driftY)}px, ${withAlpha(palette.accent, 0.14)}, transparent 72%)`,
            `radial-gradient(${Math.round(width * 0.62)}px ${Math.round(height * 0.52)}px at ${Math.round(width * 0.78 - driftX)}px ${Math.round(height * 0.72 - driftY)}px, ${withAlpha(palette.accent2, 0.22)}, transparent 74%)`,
            `radial-gradient(${Math.round(width * 0.45)}px ${Math.round(height * 0.42)}px at ${Math.round(width * 0.62)}px ${Math.round(height * 0.18)}px, ${withAlpha(palette.bg, 0.65)}, transparent 70%)`,
          ].join(", "),
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `linear-gradient(to right, ${gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${gridColor} 1px, transparent 1px)`,
          backgroundSize: `${grid}px ${grid}px`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: barH,
          background: withAlpha(tintTowardWhite(palette.bg, 0.7), 0.84),
          borderBottom: `1px solid ${withAlpha(palette.ink, 0.14)}`,
          display: "flex",
          alignItems: "center",
          padding: `0 ${Math.round(u * 0.022)}px`,
          gap: Math.round(u * 0.018),
          fontFamily: FONT_STACKS.mono,
          fontSize: menuFont,
          color: palette.muted,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 800, color: palette.ink }}>
          <span style={{ width: 8, height: 8, background: palette.accent, display: "inline-block" }} />
          OS-VIEW
        </span>
        <span>File</span>
        <span>Edit</span>
        <span>View</span>
        <span>Window</span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", gap: 3, alignItems: "center" }}>
            {Array.from({ length: cellCount }, (_, i) => (
              <span
                key={i}
                style={{
                  width: 5,
                  height: 9,
                  background: i < litCells ? palette.accent : withAlpha(palette.ink, 0.14),
                  display: "inline-block",
                }}
              />
            ))}
          </div>
          <span style={{ color: palette.ink, fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
            00:{secStr}:{frmStr}
          </span>
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: barH,
          bottom: 0,
          width: Math.max(10, Math.round(u * 0.01)),
          borderRight: `1px solid ${withAlpha(palette.ink, 0.1)}`,
          background: withAlpha(palette.surface, 0.55),
        }}
      />
    </div>
  );
}

/** Staggered monospace window headline with blinking block cursor. */
export function WindowHeadline({ text, fontSize, color, progress, palette }: HeadlineSlotProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = clamp(progress);
  const chars = [...text];
  const blink = Math.floor((frame / fps) * 2.5) % 2 === 0;
  const showCaret = p > 0.05 && p < 0.99;

  return (
    <span
      style={{
        display: "inline-flex",
        flexWrap: "wrap",
        alignItems: "baseline",
        fontFamily: FONT_STACKS.mono,
        fontSize,
        fontWeight: 800,
        letterSpacing: "-0.02em",
        lineHeight: 1.18,
        color,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {chars.map((ch, i) => {
        const k = clamp((p * (chars.length + 2.2) - i * 0.85) / 2.2);
        const e = easeOutCubic(k);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: k > 0 ? Math.min(1, k * 1.4) : 0,
              transform: `translateY(${((1 - e) * Math.min(26, fontSize * 0.42)).toFixed(2)}px)`,
            }}
          >
            {ch === " " ? "\u00A0" : ch}
          </span>
        );
      })}
      {showCaret ? (
        <span
          style={{
            display: "inline-block",
            width: Math.max(3, Math.round(fontSize * 0.14)),
            height: Math.round(fontSize * 0.92),
            marginLeft: Math.max(3, Math.round(fontSize * 0.08)),
            background: palette.accent,
            opacity: blink ? 1 : 0.25,
            verticalAlign: "middle",
          }}
        />
      ) : null}
    </span>
  );
}

/** Pixel viewport frame revealing vector shapes via a left-to-right scan line. */
export function ViewportGraphic({ shape, width, height, progress, palette }: GraphicSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const sweep = easeOutCubic(p);
  const grid = Math.max(12, Math.round(Math.min(width, height) * 0.08));
  const bg = tintTowardWhite(palette.bg, 0.35);

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        background: bg,
        border: `2px solid ${palette.ink}`,
        boxShadow: `4px 4px 0 ${withAlpha(palette.ink, 0.18)}`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `linear-gradient(to right, ${withAlpha(palette.accent2, 0.18)} 1px, transparent 1px), linear-gradient(to bottom, ${withAlpha(palette.accent2, 0.18)} 1px, transparent 1px)`,
          backgroundSize: `${grid}px ${grid}px`,
        }}
      />
      {[
        { left: 6, top: 6 },
        { right: 6, top: 6 },
        { left: 6, bottom: 6 },
        { right: 6, bottom: 6 },
      ].map((pos, i) => (
        <span
          key={i}
          style={{
            position: "absolute",
            ...pos,
            width: 5,
            height: 5,
            background: palette.muted,
            opacity: 0.55,
          }}
        />
      ))}
      <div
        style={{
          position: "absolute",
          inset: Math.round(Math.min(width, height) * 0.08),
          clipPath: `inset(0 ${((1 - sweep) * 100).toFixed(2)}% 0 0)`,
        }}
      >
        <ShapeSvg
          shape={shape}
          width={width - Math.round(Math.min(width, height) * 0.16)}
          height={height - Math.round(Math.min(width, height) * 0.16)}
        >
          {renderShapeLayers(
            shape,
            {
              ink: palette.ink,
              stroke: palette.ink,
              fill: palette.surface,
              light: palette.bg,
              accent: palette.accent,
            },
            sweep,
            1.05,
          )}
        </ShapeSvg>
      </div>
      {sweep > 0.02 && sweep < 0.98 ? (
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${(sweep * 100).toFixed(2)}%`,
            width: 2,
            background: palette.accent,
            boxShadow: `0 0 10px ${withAlpha(palette.accent, 0.45)}`,
          }}
        />
      ) : null}
    </div>
  );
}

/** Selection band emphasis paired with a crisp pixel arrow cursor click and ripple. */
export function CursorEmphasis({ width, height, color, progress, palette }: EmphasisSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const select = easeOutCubic(clamp(p * 1.45));
  const clickAt = 0.62;
  const move = easeOutCubic(clamp(p / clickAt));
  const ripple = p >= clickAt ? clamp((p - clickAt) / (1 - clickAt)) : 0;
  const press = p >= clickAt && ripple < 0.28 ? 0.86 : 1;
  const px = width * (0.86 + (1 - move) * 0.28);
  const py = height * (0.72 + (1 - move) * 0.65);

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "visible" }}>
      <div
        style={{
          position: "absolute",
          left: -6,
          top: -3,
          width: (width + 12) * select,
          height: height + 6,
          background: withAlpha(color, 0.13),
          borderBottom: `3px solid ${color}`,
        }}
      />
      {ripple > 0 && ripple < 1 ? (
        <div
          style={{
            position: "absolute",
            left: px - 28 * ripple,
            top: py - 28 * ripple,
            width: 56 * ripple,
            height: 56 * ripple,
            borderRadius: "50%",
            border: `2.5px solid ${withAlpha(color, 1 - ripple)}`,
          }}
        />
      ) : null}
      <svg
        width={26}
        height={32}
        viewBox="0 0 13 16"
        shapeRendering="crispEdges"
        style={{
          position: "absolute",
          left: px - 2,
          top: py - 2,
          transform: `scale(${press})`,
          transformOrigin: "2px 2px",
          opacity: clamp(p * 4),
          filter: `drop-shadow(2px 3px 0 ${withAlpha(palette.ink, 0.28)})`,
        }}
      >
        <path
          d="M1 1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h-4v1h1v2h1v2h-2v-2h-1v-2h-1v-1h-1v1h-1v1h-1v1h-1z"
          fill={palette.bg}
        />
        <path
          d="M2 2h1v1h1v1h1v1h1v1h1v1h1v1h1v1h-4v1h1v2h1v1h-1v-1h-1v-2h-1v-1h-1v1h-1v1h-1z"
          fill={palette.ink}
        />
        <rect x={2} y={2} width={1} height={1} fill={color} />
      </svg>
    </div>
  );
}

/** Retro desktop window container with title bar, three control dots, tabs, and status meter. */
export function PixelWindowFrame({
  x,
  y,
  width,
  height,
  title,
  tabs = [],
  activeTab = 0,
  statusText = "READY",
  statusCells = 8,
  litCells = 6,
  start = 0,
  palette,
  children,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
  tabs?: string[];
  activeTab?: number;
  statusText?: string;
  statusCells?: number;
  litCells?: number;
  start?: number;
  palette: Palette;
  children?: ReactNode;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop =
    frame < start * fps
      ? 0
      : spring({ frame: frame - start * fps, fps, config: { damping: 16, stiffness: 170, mass: 0.7 } });
  if (pop <= 0.01) return null;

  const barH = Math.max(36, Math.round(Math.min(width, height) * 0.075));
  const footerH = Math.max(28, Math.round(barH * 0.72));
  const face = tintTowardWhite(palette.bg, 0.3);
  const borderCol = palette.ink;

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        height,
        background: face,
        border: `2px solid ${borderCol}`,
        borderRadius: 6,
        boxShadow: `6px 6px 0 ${withAlpha(palette.ink, 0.16)}, 0 16px 36px ${withAlpha(palette.ink, 0.12)}`,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        transform: `translateY(${((1 - pop) * 24).toFixed(2)}px) scale(${(0.95 + 0.05 * pop).toFixed(4)})`,
        opacity: clamp(pop * 1.6),
      }}
    >
      <div
        style={{
          height: barH,
          flex: "none",
          background: palette.surface,
          borderBottom: `2px solid ${borderCol}`,
          display: "flex",
          alignItems: "center",
          padding: "0 14px",
          gap: 10,
          fontFamily: FONT_STACKS.mono,
        }}
      >
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {[palette.accent, palette.accent2, palette.muted].map((c, i) => (
            <span
              key={i}
              style={{
                width: 11,
                height: 11,
                borderRadius: 2,
                background: c,
                border: `1.5px solid ${borderCol}`,
                display: "inline-block",
              }}
            />
          ))}
        </div>
        {title ? (
          <span
            style={{
              fontSize: Math.max(13, Math.round(barH * 0.36)),
              fontWeight: 700,
              color: palette.ink,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {title}
          </span>
        ) : null}
        {tabs.length > 0 ? (
          <div
            style={{
              marginLeft: "auto",
              display: "flex",
              gap: 4,
              background: mixHex(palette.surface, palette.bg, 0.45),
              padding: 3,
              borderRadius: 4,
              border: `1px solid ${withAlpha(palette.ink, 0.25)}`,
            }}
          >
            {tabs.map((tab, i) => {
              const on = i === activeTab;
              return (
                <span
                  key={tab}
                  style={{
                    padding: "2px 10px",
                    borderRadius: 3,
                    fontSize: Math.max(12, Math.round(barH * 0.32)),
                    fontWeight: on ? 700 : 500,
                    background: on ? palette.ink : "transparent",
                    color: on ? palette.bg : palette.muted,
                    whiteSpace: "nowrap",
                  }}
                >
                  {tab}
                </span>
              );
            })}
          </div>
        ) : null}
      </div>

      <div style={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden" }}>{children}</div>

      <div
        style={{
          height: footerH,
          flex: "none",
          background: mixHex(palette.surface, palette.bg, 0.35),
          borderTop: `1.5px solid ${withAlpha(palette.ink, 0.3)}`,
          display: "flex",
          alignItems: "center",
          padding: "0 12px",
          gap: 10,
          fontFamily: FONT_STACKS.mono,
          fontSize: Math.max(11, Math.round(footerH * 0.42)),
          color: palette.muted,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: palette.ink, fontWeight: 700 }}>
          <span style={{ width: 7, height: 7, background: palette.accent, display: "inline-block" }} />
          {statusText}
        </span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 4, alignItems: "center" }}>
          {Array.from({ length: statusCells }, (_, i) => (
            <span
              key={i}
              style={{
                width: 9,
                height: 11,
                border: `1px solid ${withAlpha(palette.ink, 0.45)}`,
                background: i < litCells ? palette.accent : withAlpha(palette.bg, 0.7),
                display: "inline-block",
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Crisp pixel arrow cursor following waypoints with click ripples and optional keycap badge. */
export function PixelCursor({
  path,
  clicks = [],
  keycap,
  palette,
}: {
  path: Array<{ x: number; y: number; at: number }>;
  clicks?: number[];
  keycap?: { label: string; at: number };
  palette: Palette;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  if (!path.length) return null;

  let px = path[0].x;
  let py = path[0].y;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (t <= a.at) break;
    const k = easeOutCubic(clamp((t - a.at) / Math.max(0.01, b.at - a.at)));
    px = a.x + (b.x - a.x) * k;
    py = a.y + (b.y - a.y) * k;
  }

  const latest = clicks.filter((c) => t >= c).pop();
  const ripple = latest === undefined ? 1 : clamp((t - latest) / 0.42);
  const press = latest !== undefined && t - latest < 0.14 ? 0.85 : 1;
  const showKey = keycap && t >= keycap.at && t <= keycap.at + 1.1;
  const keyDown = keycap && t >= keycap.at && t < keycap.at + 0.16;

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {ripple < 1 ? (
        <div
          style={{
            position: "absolute",
            left: px - 42 * ripple,
            top: py - 42 * ripple,
            width: 84 * ripple,
            height: 84 * ripple,
            borderRadius: "50%",
            border: `3px solid ${withAlpha(palette.accent, 1 - ripple)}`,
          }}
        />
      ) : null}
      <svg
        width={34}
        height={42}
        viewBox="0 0 13 16"
        shapeRendering="crispEdges"
        style={{
          position: "absolute",
          left: px - 3,
          top: py - 3,
          transform: `scale(${press})`,
          transformOrigin: "3px 3px",
          filter: `drop-shadow(2px 4px 0 ${withAlpha(palette.ink, 0.3)})`,
        }}
      >
        <path
          d="M1 1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h-4v1h1v2h1v2h-2v-2h-1v-2h-1v-1h-1v1h-1v1h-1v1h-1z"
          fill={palette.bg}
        />
        <path
          d="M2 2h1v1h1v1h1v1h1v1h1v1h1v1h1v1h-4v1h1v2h1v1h-1v-1h-1v-2h-1v-1h-1v1h-1v1h-1z"
          fill={palette.ink}
        />
        <rect x={2} y={2} width={1} height={1} fill={palette.accent} />
      </svg>
      {showKey ? (
        <div
          style={{
            position: "absolute",
            left: px + 26,
            top: py + 14 + (keyDown ? 2 : 0),
            background: palette.ink,
            color: palette.bg,
            fontFamily: FONT_STACKS.mono,
            fontSize: 14,
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: 5,
            border: `1.5px solid ${keyDown ? palette.accent : withAlpha(palette.bg, 0.35)}`,
            boxShadow: `0 ${keyDown ? 1 : 3}px 0 ${withAlpha(palette.ink, 0.45)}`,
            whiteSpace: "nowrap",
          }}
        >
          {keycap.label}
        </div>
      ) : null}
    </div>
  );
}

export interface CodeLineItem {
  line: number;
  kind: "cmd" | "add" | "del" | "log";
  text: string;
  start: number;
  duration?: number;
}

/** Monospace command, diff, and log stream with per-character command typing. */
export function CodeStream({
  lines,
  fontSize = 18,
  palette,
}: {
  lines: CodeLineItem[];
  fontSize?: number;
  palette: Palette;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const blink = Math.floor(t * 2.5) % 2 === 0;

  return (
    <div
      style={{
        fontFamily: FONT_STACKS.mono,
        fontSize,
        lineHeight: 1.65,
        color: palette.ink,
        display: "flex",
        flexDirection: "column",
        gap: 3,
      }}
    >
      {lines.map((r) => {
        if (t < r.start) return null;
        const prog = clamp((t - r.start) / Math.max(0.08, r.duration ?? 0.35));
        const chars = [...r.text];
        const visible = r.kind === "cmd" ? chars.slice(0, Math.ceil(prog * chars.length)).join("") : r.text;
        const rowBg =
          r.kind === "add"
            ? withAlpha(palette.accent2, 0.24)
            : r.kind === "del"
              ? withAlpha(palette.accent, 0.18)
              : r.kind === "cmd"
                ? withAlpha(palette.ink, 0.06)
                : "transparent";
        const markerColor = r.kind === "add" ? palette.ink : r.kind === "del" ? palette.accent : palette.muted;
        const glyph = r.kind === "add" ? "+" : r.kind === "del" ? "-" : r.kind === "cmd" ? "$" : ">";

        return (
          <div
            key={r.line}
            style={{
              display: "flex",
              alignItems: "center",
              background: rowBg,
              padding: "2px 10px",
              borderLeft:
                r.kind === "add"
                  ? `3px solid ${palette.accent2}`
                  : r.kind === "del"
                    ? `3px solid ${palette.accent}`
                    : "3px solid transparent",
              opacity: r.kind === "cmd" ? 1 : easeOutCubic(prog),
              whiteSpace: "pre",
              overflow: "hidden",
            }}
          >
            <span
              style={{
                width: fontSize * 1.9,
                color: palette.muted,
                opacity: 0.65,
                textAlign: "right",
                marginRight: 10,
                flex: "none",
              }}
            >
              {String(r.line).padStart(2, "0")}
            </span>
            <span style={{ width: fontSize * 0.9, color: markerColor, fontWeight: 800, flex: "none" }}>
              {glyph}
            </span>
            <span
              style={{
                color: r.kind === "del" ? palette.muted : palette.ink,
                textDecoration: r.kind === "del" ? "line-through" : "none",
                fontWeight: r.kind === "cmd" ? 700 : 500,
              }}
            >
              {visible}
            </span>
            {r.kind === "cmd" && prog < 1 ? (
              <span
                style={{
                  display: "inline-block",
                  width: Math.max(6, Math.round(fontSize * 0.45)),
                  height: Math.round(fontSize * 1.05),
                  marginLeft: 2,
                  background: palette.accent,
                  opacity: blink ? 1 : 0.2,
                }}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function WindowCaption({ text, fontSize, color, progress }: CaptionSlotProps) {
  const p = clamp(progress);
  const chars = [...text];
  const n = p <= 0 ? 0 : Math.min(chars.length, Math.ceil(p * chars.length));
  return (
    <span style={{ fontFamily: FONT_STACKS.mono, fontSize, color, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
      {chars.slice(0, n).join("")}
      <span style={{ visibility: "hidden" }}>{chars.slice(n).join("")}</span>
    </span>
  );
}

function WindowCard({ width, height, progress, palette }: CardSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const k = easeOutCubic(p);
  const barH = Math.max(18, Math.min(28, Math.round(height * 0.12)));
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: tintTowardWhite(palette.bg, 0.35),
        border: `2px solid ${palette.ink}`,
        borderRadius: 5,
        boxShadow: `4px 4px 0 ${withAlpha(palette.ink, 0.16)}`,
        opacity: clamp(p * 2.2),
        transform: `translateY(${((1 - k) * 14).toFixed(2)}px)`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          height: barH,
          background: palette.surface,
          borderBottom: `1.5px solid ${palette.ink}`,
          display: "flex",
          alignItems: "center",
          padding: "0 8px",
          gap: 5,
        }}
      >
        {[palette.accent, palette.accent2, palette.muted].map((c, i) => (
          <span key={i} style={{ width: 6, height: 6, background: c, border: `1px solid ${palette.ink}` }} />
        ))}
        <span
          style={{
            marginLeft: "auto",
            width: Math.max(24, width * 0.18),
            height: 4,
            background: withAlpha(palette.ink, 0.16),
          }}
        />
      </div>
    </div>
  );
}

function PixelAxis({ x1, y1, x2, y2, ticks, fontSize, color, progress }: AxisSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const vertical = Math.abs(y2 - y1) > Math.abs(x2 - x1);
  const gap = Math.max(8, fontSize * 0.48);
  const ex = x1 + (x2 - x1) * easeOutCubic(p);
  const ey = y1 + (y2 - y1) * easeOutCubic(p);
  return (
    <g stroke={color} shapeRendering="crispEdges">
      <line x1={x1} y1={y1} x2={ex} y2={ey} strokeWidth={2} />
      {ticks.map((k, i) => {
        if (k.at > easeOutCubic(p) + 0.02) return null;
        const x = x1 + (x2 - x1) * k.at;
        const y = y1 + (y2 - y1) * k.at;
        return (
          <g key={i}>
            <line
              x1={vertical ? x - 5 : x}
              y1={vertical ? y : y - 5}
              x2={vertical ? x + 5 : x}
              y2={vertical ? y : y + 5}
              strokeWidth={1.6}
            />
            {k.label ? (
              <text
                x={vertical ? x - gap : x}
                y={vertical ? y : y + fontSize * 1.45}
                dominantBaseline={vertical ? "central" : "auto"}
                textAnchor={vertical ? "end" : "middle"}
                fill={color}
                stroke="none"
                fontFamily={FONT_STACKS.mono}
                fontSize={fontSize}
              >
                {k.label}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

function PixelPoint({ x, y, r, color, active, progress, palette }: PointSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const s = Math.max(4, r * 2) * easeOutCubic(p);
  return (
    <g shapeRendering="crispEdges">
      {active ? (
        <rect
          x={x - s * 1.15}
          y={y - s * 1.15}
          width={s * 2.3}
          height={s * 2.3}
          fill={withAlpha(palette.accent, 0.2)}
          stroke={palette.accent}
          strokeWidth={1.5}
        />
      ) : null}
      <rect
        x={x - s / 2}
        y={y - s / 2}
        width={s}
        height={s}
        fill={active ? palette.accent : color}
        stroke={palette.ink}
        strokeWidth={1}
      />
    </g>
  );
}

/** Quantize a normalized 0..1 value into discrete pixel steps. */
export const pixelStep = (t: number, steps = 10) =>
  Math.floor(interpolate(t, [0, 1], [0, steps], CLAMP)) / steps;

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <DesktopBackdrop {...p} />,
  headline: (p) => <WindowHeadline {...p} />,
  caption: (p) => <WindowCaption {...p} />,
  emphasis: (p) => <CursorEmphasis {...p} />,
  card: (p) => <WindowCard {...p} />,
  axis: (p) => <PixelAxis {...p} />,
  point: (p) => <PixelPoint {...p} />,
  graphic: (p) => <ViewportGraphic {...p} />,
};
