import { useId, type CSSProperties, type ReactNode } from "react";
import {
  FONT_STACKS,
  mixHex,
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
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));
const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const easeInOutCubic = (x: number) => {
  const v = clamp01(x);
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
};
const easeOutBack = (x: number, s = 2.0) => {
  const v = clamp01(x) - 1;
  return 1 + (s + 1) * v * v * v + s * v * v;
};
const seg = (p: number, a: number, b: number) => clamp01((p - a) / Math.max(1e-5, b - a));
const FILL_ABS: CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };

// Local self-contained SVG wrapper for vector shapes
function ShapeSvg({
  shape,
  width,
  height,
  defs,
  children,
  style,
}: {
  shape: VectorShape;
  width: number;
  height: number;
  defs?: ReactNode;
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
      {defs ? <defs>{defs}</defs> : null}
      <g>{children}</g>
    </svg>
  );
}

/** Archival technical journal grid paper: fine grid, 5-cell registration crosshairs, double-ruled frame, header strip, and bottom ruler. */
export function JournalBackdrop({ width, height, palette }: BackdropSlotProps) {
  const id = useId();
  const u = Math.min(width, height);
  const fineStep = Math.max(28, Math.round(u * 0.037));
  const majorStep = fineStep * 5;
  const margin = Math.round(u * 0.042);
  const headerH = Math.round(u * 0.052);
  const crosshairs: [number, number][] = [];
  for (let x = fineStep; x < width; x += majorStep) {
    for (let y = fineStep; y < height; y += majorStep) {
      crosshairs.push([x, y]);
    }
  }
  return (
    <svg width={width} height={height} style={FILL_ABS} aria-hidden>
      <defs>
        <pattern id={`${id}-grid`} width={fineStep} height={fineStep} patternUnits="userSpaceOnUse">
          <path
            d={`M ${fineStep} 0 L 0 0 0 ${fineStep}`}
            fill="none"
            stroke={withAlpha(palette.ink, 0.055)}
            strokeWidth={1}
          />
        </pattern>
        <pattern
          id={`${id}-hatch-bar`}
          width={10}
          height={10}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1={0} y1={0} x2={0} y2={10} stroke={withAlpha(palette.muted, 0.35)} strokeWidth={1.2} />
        </pattern>
      </defs>
      <rect width={width} height={height} fill={palette.bg} />
      <rect width={width} height={height} fill={`url(#${id}-grid)`} />
      <g stroke={withAlpha(palette.ink, 0.19)} strokeWidth={1.1}>
        {crosshairs.map(([x, y], i) => (
          <path key={i} d={`M${x - 5} ${y}H${x + 5}M${x} ${y - 5}V${y + 5}`} />
        ))}
      </g>
      <rect
        x={margin}
        y={margin}
        width={width - margin * 2}
        height={height - margin * 2}
        fill="none"
        stroke={withAlpha(palette.ink, 0.72)}
        strokeWidth={1.8}
      />
      <rect
        x={margin + 6}
        y={margin + 6}
        width={width - (margin + 6) * 2}
        height={height - (margin + 6) * 2}
        fill="none"
        stroke={withAlpha(palette.ink, 0.2)}
        strokeWidth={0.8}
      />
      <rect x={margin + 6} y={margin + 6} width={u * 0.08} height={headerH} fill={`url(#${id}-hatch-bar)`} />
      <line
        x1={margin}
        y1={margin + headerH + 6}
        x2={width - margin}
        y2={margin + headerH + 6}
        stroke={withAlpha(palette.ink, 0.6)}
        strokeWidth={1.2}
      />
      <line
        x1={margin + 6 + u * 0.08}
        y1={margin + 6}
        x2={margin + 6 + u * 0.08}
        y2={margin + headerH + 6}
        stroke={withAlpha(palette.ink, 0.45)}
        strokeWidth={1}
      />
      <text
        x={margin + 6 + u * 0.095}
        y={margin + 6 + headerH * 0.56}
        fill={palette.ink}
        fontFamily={FONT_STACKS.mono}
        fontSize={Math.max(12, u * 0.015)}
        fontWeight={600}
        letterSpacing="0.12em"
        dominantBaseline="middle"
      >
        TECHNICAL CUTAWAY · SECTION A-A
      </text>
      <text
        x={width - margin - 18}
        y={margin + 6 + headerH * 0.56}
        fill={palette.muted}
        fontFamily={FONT_STACKS.mono}
        fontSize={Math.max(11, u * 0.013)}
        letterSpacing="0.1em"
        textAnchor="end"
        dominantBaseline="middle"
      >
        SCALE 1:1 · ISO 128
      </text>
      <line
        x1={margin}
        y1={height - margin - headerH * 0.65}
        x2={width - margin}
        y2={height - margin - headerH * 0.65}
        stroke={withAlpha(palette.ink, 0.35)}
        strokeWidth={1}
      />
      {Array.from({ length: 13 }, (_, i) => {
        const tx = margin + 24 + ((width - margin * 2 - 48) * i) / 12;
        const major = i % 3 === 0;
        return (
          <line
            key={i}
            x1={tx}
            y1={height - margin - headerH * 0.65}
            x2={tx}
            y2={height - margin - headerH * 0.65 + (major ? 12 : 6)}
            stroke={withAlpha(palette.ink, major ? 0.55 : 0.28)}
            strokeWidth={major ? 1.3 : 0.9}
          />
        );
      })}
    </svg>
  );
}

/** Crisp left-to-right wipe-revealed engineering journal headline with zero glow. */
export function JournalHeadline(p: HeadlineSlotProps) {
  const prog = easeOutCubic(p.progress);
  if (prog <= 0) return null;
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        fontWeight: 700,
        lineHeight: 1.15,
        letterSpacing: "0.02em",
        color: p.color,
        fontVariantNumeric: "tabular-nums",
        clipPath: `inset(-8% ${((1 - prog) * 100).toFixed(2)}% -8% 0)`,
      }}
    >
      {p.text}
    </span>
  );
}

function JournalCaption(p: CaptionSlotProps) {
  const prog = easeOutCubic(p.progress);
  if (prog <= 0) return null;
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS.mono,
        fontSize: p.fontSize,
        fontWeight: 500,
        lineHeight: 1.4,
        letterSpacing: "0.04em",
        color: p.color,
        clipPath: `inset(-8% ${((1 - prog) * 100).toFixed(2)}% -8% 0)`,
      }}
    >
      {p.text}
    </span>
  );
}

/** Cross-section vector graphic: strict 45-degree ISO 128 hatching, tiered line weights, and sweeping dashed cut plane. */
export function JournalGraphic({ shape, width, height, progress: progRaw, palette }: GraphicSlotProps) {
  const id = useId();
  const prog = clamp01(progRaw);
  if (prog <= 0) return null;
  const [vx, vy, vw, vh] = shape.viewBox;
  const unit = Math.min(vw, vh) / 100;
  const sw = shape.strokeWidth ?? unit * 1.65;
  const sweep = easeInOutCubic(prog);
  const cutX = vx + vw * sweep;
  const hatchGap = Math.max(2.6, unit * 3.8);
  const fineGap = Math.max(2.0, unit * 2.8);
  const paperLight = mixHex(palette.surface, palette.bg, 0.35);

  return (
    <div style={{ position: "relative", width, height }}>
      <ShapeSvg
        shape={shape}
        width={width}
        height={height}
        defs={
          <>
            <pattern
              id={`${id}-h45`}
              width={hatchGap}
              height={hatchGap}
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width={hatchGap} height={hatchGap} fill={paperLight} />
              <line x1={0} y1={0} x2={0} y2={hatchGap} stroke={palette.muted} strokeWidth={Math.max(0.65, unit * 0.72)} />
            </pattern>
            <pattern
              id={`${id}-h45a`}
              width={fineGap}
              height={fineGap}
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <rect width={fineGap} height={fineGap} fill={withAlpha(palette.accent, 0.14)} />
              <line x1={0} y1={0} x2={0} y2={fineGap} stroke={palette.accent} strokeWidth={Math.max(0.75, unit * 0.8)} />
            </pattern>
            <clipPath id={`${id}-sweep`}>
              <rect x={vx - vw * 0.08} y={vy - vh * 0.08} width={vw * (sweep + 0.08)} height={vh * 1.16} />
            </clipPath>
          </>
        }
      >
        <g clipPath={`url(#${id}-sweep)`}>
          {shape.layers.map((layer, i) => {
            const tf = layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined;
            const fr = layer.evenOdd ? ("evenodd" as const) : undefined;
            if (layer.role === "stroke") {
              return (
                <path
                  key={i}
                  d={layer.d}
                  transform={tf}
                  fill="none"
                  stroke={palette.muted}
                  strokeWidth={sw * 0.62}
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                />
              );
            }
            if (layer.role === "light") {
              return (
                <path
                  key={i}
                  d={layer.d}
                  transform={tf}
                  fillRule={fr}
                  fill={palette.bg}
                  stroke={palette.ink}
                  strokeWidth={sw * 1.05}
                  strokeLinejoin="miter"
                />
              );
            }
            if (layer.role === "accent") {
              return (
                <path
                  key={i}
                  d={layer.d}
                  transform={tf}
                  fillRule={fr}
                  fill={`url(#${id}-h45a)`}
                  stroke={palette.accent}
                  strokeWidth={sw * 1.35}
                  strokeLinejoin="miter"
                />
              );
            }
            return (
              <path
                key={i}
                d={layer.d}
                transform={tf}
                fillRule={fr}
                fill={layer.role === "ink" ? palette.ink : `url(#${id}-h45)`}
                stroke={palette.ink}
                strokeWidth={sw * 1.45}
                strokeLinejoin="miter"
              />
            );
          })}
        </g>
        {sweep > 0.02 && sweep < 0.99 ? (
          <g>
            <line
              x1={cutX}
              y1={vy - vh * 0.04}
              x2={cutX}
              y2={vy + vh * 1.04}
              stroke={palette.accent}
              strokeWidth={Math.max(0.9, unit * 1.1)}
              strokeDasharray={`${unit * 3.5} ${unit * 2.2}`}
            />
            <polygon
              points={`${cutX},${vy - vh * 0.04} ${cutX - unit * 3},${vy - vh * 0.08} ${cutX + unit * 3},${vy - vh * 0.08}`}
              fill={palette.accent}
            />
            <polygon
              points={`${cutX},${vy + vh * 1.04} ${cutX - unit * 3},${vy + vh * 1.08} ${cutX + unit * 3},${vy + vh * 1.08}`}
              fill={palette.accent}
            />
          </g>
        ) : null}
      </ShapeSvg>
    </div>
  );
}

/** Center-out double-ended engineering dimension bar with fine ticks, solid arrowheads, and SEC-A index badge. */
export function JournalEmphasis({ width, height, color, progress: progRaw, palette }: EmphasisSlotProps) {
  const p = clamp01(progRaw);
  if (p <= 0) return null;
  const q1 = seg(p, 0, 0.3);
  const q2 = easeInOutCubic(seg(p, 0.15, 0.85));
  const q3 = seg(p, 0.65, 1);
  const y = height + Math.max(12, height * 0.18);
  const mid = width / 2;
  const half = mid * q2;
  const aw = Math.max(9, Math.min(14, height * 0.22));
  const ah = aw * 0.34;
  const tickN = Math.max(6, Math.min(20, Math.round(width / 24)));

  return (
    <svg width={width} height={y + 18} style={{ ...FILL_ABS, overflow: "visible" }}>
      <line x1={0} y1={height * 0.55} x2={0} y2={height * 0.55 + (y + 8 - height * 0.55) * q1} stroke={color} strokeWidth={1.2} />
      <line x1={width} y1={height * 0.55} x2={width} y2={height * 0.55 + (y + 8 - height * 0.55) * q1} stroke={color} strokeWidth={1.2} />
      <line x1={mid - half} y1={y} x2={mid + half} y2={y} stroke={color} strokeWidth={1.6} />
      {Array.from({ length: tickN + 1 }, (_, i) => {
        const f = i / tickN;
        if (Math.abs(f - 0.5) > q2 * 0.5 + 1e-6) return null;
        const tx = width * f;
        const hl = i % 5 === 0 ? 6 : 3.2;
        return <line key={i} x1={tx} y1={y - hl} x2={tx} y2={y + hl} stroke={color} strokeWidth={1} opacity={0.75} />;
      })}
      {q2 >= 0.96 ? (
        <g fill={color}>
          <polygon points={`0,${y} ${aw},${y - ah} ${aw},${y + ah}`} />
          <polygon points={`${width},${y} ${width - aw},${y - ah} ${width - aw},${y + ah}`} />
        </g>
      ) : null}
      {q3 > 0 ? (
        <g opacity={q3}>
          <rect x={mid - 26} y={y - 9} width={52} height={18} fill={palette.bg} />
          <text
            x={mid}
            y={y + 1}
            fill={color}
            fontFamily={FONT_STACKS.mono}
            fontSize={11}
            fontWeight={600}
            textAnchor="middle"
            dominantBaseline="middle"
          >
            SEC·A
          </text>
        </g>
      ) : null}
    </svg>
  );
}

/** Bent leader callout with anchor dot, growing leader, numbered circular badge, and specification text. */
export function SectionCallout({
  x,
  y,
  elbowX,
  elbowY,
  code,
  label,
  spec,
  progress: progRaw,
  palette,
  highlight = false,
  fontSize = 22,
}: {
  x: number;
  y: number;
  elbowX: number;
  elbowY: number;
  code: string;
  label: string;
  spec?: string;
  progress: number;
  palette: Palette;
  highlight?: boolean;
  fontSize?: number;
}) {
  const p = clamp01(progRaw);
  if (p <= 0) return null;
  const col = highlight ? palette.accent : palette.ink;
  const toLeft = elbowX < x;
  const shelfLen = Math.max(36, fontSize * 2.2);
  const endX = elbowX + (toLeft ? -shelfLen : shelfLen);
  const lineProg = easeOutCubic(seg(p, 0, 0.45));
  const badgePop = easeOutBack(seg(p, 0.2, 0.58), 2.1);
  const textProg = easeOutCubic(seg(p, 0.35, 0.85));
  const badgeR = Math.max(12, fontSize * 0.66);
  const badgeX = endX + (toLeft ? -badgeR - 6 : badgeR + 6);
  const textX = badgeX + (toLeft ? -badgeR - 10 : badgeR + 10);

  return (
    <g>
      <circle cx={x} cy={y} r={3.6 * easeOutBack(seg(p, 0, 0.25), 1.8)} fill={col} />
      <circle cx={x} cy={y} r={7.5 * lineProg} fill="none" stroke={col} strokeWidth={1.1} opacity={0.55} />
      <path
        d={`M${x},${y} L${elbowX},${elbowY} L${endX},${elbowY}`}
        fill="none"
        stroke={col}
        strokeWidth={1.45}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - lineProg}
      />
      {seg(p, 0.2, 0.58) > 0 ? (
        <g transform={`translate(${badgeX}, ${elbowY}) scale(${Math.max(0, badgePop).toFixed(3)})`}>
          <circle cx={0} cy={0} r={badgeR} fill={highlight ? palette.accent : palette.bg} stroke={col} strokeWidth={1.8} />
          <text
            x={0}
            y={1}
            fill={highlight ? palette.bg : palette.ink}
            fontFamily={FONT_STACKS.mono}
            fontSize={badgeR * 1.05}
            fontWeight={700}
            textAnchor="middle"
            dominantBaseline="middle"
          >
            {code}
          </text>
        </g>
      ) : null}
      <g opacity={textProg}>
        <text
          x={textX}
          y={elbowY - (spec ? 3 : 0)}
          fill={col}
          fontFamily={FONT_STACKS.sans}
          fontSize={fontSize}
          fontWeight={700}
          textAnchor={toLeft ? "end" : "start"}
          dominantBaseline="middle"
        >
          {label}
        </text>
        {spec ? (
          <text
            x={textX}
            y={elbowY + fontSize * 0.85}
            fill={palette.muted}
            fontFamily={FONT_STACKS.mono}
            fontSize={fontSize * 0.68}
            fontWeight={500}
            textAnchor={toLeft ? "end" : "start"}
            dominantBaseline="middle"
          >
            {spec}
          </text>
        ) : null}
      </g>
    </g>
  );
}

/** Engineering specification title block with heavy outer rules, fine internal grid, and staggered cell reveals. */
export function SpecTitleBlock({
  x,
  y,
  width,
  rows,
  progress: progRaw,
  palette,
  fontSize = 16,
}: {
  x: number;
  y: number;
  width: number;
  rows: [string, string][];
  progress: number;
  palette: Palette;
  fontSize?: number;
}) {
  const p = clamp01(progRaw);
  if (p <= 0) return null;
  const rh = Math.round(fontSize * 2.2);
  const lw = Math.round(Math.min(width * 0.28, fontSize * 6.5));
  const totalH = rows.length * rh;
  const gh = easeOutCubic(seg(p, 0, 0.45));
  const gv = easeOutCubic(seg(p, 0.2, 0.6));

  return (
    <g>
      <rect x={x} y={y} width={width * gh} height={totalH * gv} fill={withAlpha(palette.bg, 0.92)} />
      <g stroke={palette.ink} strokeWidth={2}>
        <line x1={x} y1={y} x2={x + width * gh} y2={y} />
        <line x1={x} y1={y + totalH} x2={x + width * gh} y2={y + totalH} />
        <line x1={x} y1={y} x2={x} y2={y + totalH * gv} />
        <line x1={x + width} y1={y} x2={x + width} y2={y + totalH * gv} />
      </g>
      <g stroke={palette.ink} strokeWidth={1} opacity={0.75}>
        <line x1={x + lw} y1={y} x2={x + lw} y2={y + totalH * gv} />
        {rows.slice(1).map((_, i) => (
          <line
            key={i}
            x1={x}
            y1={y + (i + 1) * rh}
            x2={x + width * easeOutCubic(seg(p, 0.25 + i * 0.08, 0.65 + i * 0.08))}
            y2={y + (i + 1) * rh}
          />
        ))}
      </g>
      {rows.map(([key, value], i) => {
        const by = y + i * rh + rh / 2;
        const tp = easeOutCubic(seg(p, 0.35 + i * 0.14, 0.78 + i * 0.14));
        return (
          <g key={i} opacity={tp}>
            <text
              x={x + 12}
              y={by + 1}
              fill={palette.muted}
              fontFamily={FONT_STACKS.mono}
              fontSize={fontSize * 0.78}
              fontWeight={600}
              letterSpacing="0.1em"
              dominantBaseline="middle"
            >
              {key}
            </text>
            <text
              x={x + lw + 14}
              y={by + 1}
              fill={i === 0 ? palette.ink : palette.muted}
              fontFamily={i === 0 ? FONT_STACKS.sans : FONT_STACKS.mono}
              fontSize={i === 0 ? fontSize : fontSize * 0.88}
              fontWeight={i === 0 ? 700 : 500}
              dominantBaseline="middle"
            >
              {value}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function JournalCard({ width, height, progress: progRaw, palette }: CardSlotProps) {
  const id = useId();
  const p = clamp01(progRaw);
  if (p <= 0) return null;
  const k = easeOutCubic(p);
  const corner = Math.min(24, width * 0.08, height * 0.12);
  return (
    <svg width={width} height={height} style={{ ...FILL_ABS, overflow: "visible" }}>
      <defs>
        <pattern id={`${id}-ch`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={6} stroke={palette.accent} strokeWidth={1.2} />
        </pattern>
      </defs>
      <rect x={0} y={0} width={width} height={height} fill={withAlpha(palette.bg, 0.92 * k)} />
      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        fill="none"
        stroke={palette.ink}
        strokeWidth={2}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - k}
      />
      <rect x={0} y={0} width={corner} height={corner} fill={`url(#${id}-ch)`} opacity={k} />
      <line x1={0} y1={corner} x2={width * k} y2={corner} stroke={withAlpha(palette.ink, 0.25)} strokeWidth={1} />
    </svg>
  );
}

function JournalAxis(p: AxisSlotProps) {
  const k = easeOutCubic(p.progress);
  if (k <= 0) return null;
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const ex = p.x1 + dx * k;
  const ey = p.y1 + dy * k;
  const a = 11;
  return (
    <g>
      <line x1={p.x1} y1={p.y1} x2={ex} y2={ey} stroke={p.color} strokeWidth={1.6} />
      {k >= 0.96 ? (
        <polygon
          points={`${p.x2},${p.y2} ${p.x2 - ux * a + nx * a * 0.35},${p.y2 - uy * a + ny * a * 0.35} ${p.x2 - ux * a - nx * a * 0.35},${p.y2 - uy * a - ny * a * 0.35}`}
          fill={p.color}
        />
      ) : null}
      {p.ticks
        .filter((t) => t.at <= k)
        .map((t, i) => {
          const x = p.x1 + dx * t.at;
          const y = p.y1 + dy * t.at;
          return (
            <g key={i}>
              <line x1={x - nx * 6} y1={y - ny * 6} x2={x + nx * 6} y2={y + ny * 6} stroke={p.color} strokeWidth={1.3} />
              {t.label ? (
                <text
                  x={x - nx * p.fontSize * 1.15}
                  y={y - ny * p.fontSize * 1.15}
                  fill={p.palette.ink}
                  fontFamily={FONT_STACKS.mono}
                  fontSize={p.fontSize * 0.85}
                  fontWeight={500}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {t.label}
                </text>
              ) : null}
            </g>
          );
        })}
    </g>
  );
}

function JournalPoint(p: PointSlotProps) {
  const k = easeOutBack(p.progress, 1.8);
  if (p.progress <= 0) return null;
  const r = p.r * Math.max(0, k);
  const arm = r * 2.6;
  return (
    <g>
      {p.active ? (
        <g stroke={p.palette.accent} strokeWidth={1.4}>
          <circle cx={p.x} cy={p.y} r={r * 1.75} fill={p.palette.bg} />
          <line x1={p.x - arm} y1={p.y} x2={p.x + arm} y2={p.y} />
          <line x1={p.x} y1={p.y - arm} x2={p.x} y2={p.y + arm} />
        </g>
      ) : null}
      <circle cx={p.x} cy={p.y} r={r * 0.72} fill={p.active ? p.palette.accent : p.color} />
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <JournalBackdrop {...p} />,
  headline: (p) => <JournalHeadline {...p} />,
  caption: (p) => <JournalCaption {...p} />,
  emphasis: (p) => <JournalEmphasis {...p} />,
  card: (p) => <JournalCard {...p} />,
  axis: (p) => <JournalAxis {...p} />,
  point: (p) => <JournalPoint {...p} />,
  graphic: (p) => <JournalGraphic {...p} />,
};
