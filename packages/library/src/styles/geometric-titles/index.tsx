import React, { useId, type CSSProperties, type ReactNode } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  FONT_STACKS,
  mixHex,
  seededRandom,
  valueNoise,
  withAlpha,
  type AxisSlotProps,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type PointSlotProps,
  type RoleColors,
  type StyleDrawSlots,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const CUT_ANGLE = (30 * Math.PI) / 180;
const CUT_DIR: [number, number] = [Math.sin(CUT_ANGLE), -Math.cos(CUT_ANGLE)];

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
  defs,
  style,
}: {
  shape: VectorShape;
  width: number;
  height: number;
  children: ReactNode;
  defs?: ReactNode;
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

/** Deterministic hand-cut rough paper polygon edge with occasional scissor micro-nicks. */
function roughPaperPath(pts: Array<[number, number]>, seed = 1, amp = 1.6, step = 14): string {
  const n = pts.length;
  if (n < 2) return "";
  const out: Array<[number, number]> = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const L = Math.hypot(dx, dy) || 1e-6;
    const nx = -dy / L;
    const ny = dx / L;
    const k = Math.max(1, Math.min(28, Math.round(L / step)));
    for (let j = 0; j < k; j++) {
      const u = j / k;
      const ss = s + u * L;
      const w = j === 0 ? 0.25 : 1;
      let o = (valueNoise(ss / (step * 2.3), seed * 0.73, seed) * 2 - 1) * amp * w;
      o += (valueNoise(ss / (step * 0.6), seed * 1.91, seed + 19) * 2 - 1) * amp * 0.35 * w;
      if (seededRandom(`nick-${seed}-${Math.floor(ss / (step * 3))}`) > 0.96 && j > 0) o -= amp * 1.5;
      out.push([a[0] + dx * u + nx * o, a[1] + dy * u + ny * o]);
    }
    s += L;
  }
  return `M${out.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}Z`;
}

/** Silkscreen paper backdrop with 30-degree diagonal slashes and a rotating geometric iris aperture. */
export function TitleBackdrop({ width, height, palette }: BackdropSlotProps) {
  const uid = useId();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const u = Math.min(width, height);
  const portrait = height > width;

  const irisX = width * (portrait ? 0.66 : 0.72) + Math.sin(t * 0.65) * u * 0.025;
  const irisY = height * (portrait ? 0.34 : 0.46) + Math.cos(t * 0.5) * u * 0.02;
  const irisR = u * (0.29 + 0.022 * Math.sin(t * 1.3));
  const tn = Math.tan(CUT_ANGLE) * (height + 80);

  const slashSlide = Math.sin(t * 0.75) * u * 0.04;
  const slash1X = width * 0.14 + slashSlide;
  const slash1W = u * 0.19;
  const slash2X = width * 0.88 - slashSlide * 0.7;
  const slash2W = u * 0.12;

  const matte1 = roughPaperPath(
    [
      [slash1X, -20],
      [slash1X + slash1W, -20],
      [slash1X + slash1W - tn, height + 40],
      [slash1X - tn, height + 40],
    ],
    101,
    2.4,
    56,
  );
  const matte2 = roughPaperPath(
    [
      [slash2X, -20],
      [slash2X + slash2W, -20],
      [slash2X + slash2W - tn, height + 40],
      [slash2X - tn, height + 40],
    ],
    203,
    2.2,
    56,
  );

  const fibers = Array.from({ length: 46 }, (_, i) => {
    const x = seededRandom(`fx-${i}`) * 240;
    const y = seededRandom(`fy-${i}`) * 240;
    const a = seededRandom(`fa-${i}`) * Math.PI * 2;
    const l = 7 + seededRandom(`fl-${i}`) * 18;
    const cx = x + Math.cos(a + 0.5) * l * 0.5;
    const cy = y + Math.sin(a + 0.5) * l * 0.5;
    return `M${x.toFixed(1)},${y.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${(x + Math.cos(a) * l).toFixed(1)},${(y + Math.sin(a) * l).toFixed(1)}`;
  });
  const specks = Array.from({ length: 78 }, (_, i) => ({
    x: seededRandom(`sx-${i}`) * 240,
    y: seededRandom(`sy-${i}`) * 240,
    r: seededRandom(`sr-${i}`) < 0.85 ? 0.7 + seededRandom(`sr2-${i}`) * 0.9 : 1.7 + seededRandom(`sr2-${i}`) * 1.1,
    a: 0.08 + seededRandom(`sa-${i}`) * 0.14,
  }));

  return (
    <div style={{ position: "absolute", inset: 0, background: palette.bg, overflow: "hidden", pointerEvents: "none" }}>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <pattern id={`${uid}-paper`} width={240} height={240} patternUnits="userSpaceOnUse">
            <rect width={240} height={240} fill="none" />
            {Array.from({ length: 16 }, (_, k) => (
              <rect
                key={`sq-${k}`}
                x={0}
                y={k * 15}
                width={240}
                height={2.5}
                fill={palette.ink}
                opacity={0.018 + (k % 3) * 0.008}
              />
            ))}
            <g stroke={palette.muted} strokeWidth={0.9} fill="none" opacity={0.11}>
              {fibers.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
            {specks.map((s, i) => (
              <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={palette.ink} opacity={s.a} />
            ))}
          </pattern>
        </defs>

        <g opacity={0.22}>
          {Array.from({ length: 18 }, (_, i) => {
            const bx = (i - 4) * (u * 0.14);
            return (
              <line
                key={`dg-${i}`}
                x1={bx}
                y1={-20}
                x2={bx - tn}
                y2={height + 40}
                stroke={palette.accent}
                strokeWidth={i % 3 === 0 ? 2.4 : 1.1}
              />
            );
          })}
        </g>

        <path d={matte1} fill={palette.surface} stroke={palette.bg} strokeWidth={4} />
        <path d={matte2} fill={mixHex(palette.bg, palette.accent, 0.22)} stroke={palette.bg} strokeWidth={4} />

        <g>
          <circle
            cx={irisX}
            cy={irisY}
            r={irisR * 1.44}
            fill="none"
            stroke={withAlpha(palette.accent2, 0.2)}
            strokeWidth={2}
            strokeDasharray="14 10"
          />
          <circle
            cx={irisX}
            cy={irisY}
            r={irisR * 1.16}
            fill="none"
            stroke={withAlpha(palette.accent, 0.34)}
            strokeWidth={4}
          />
          <circle cx={irisX + 4} cy={irisY + 5} r={irisR} fill={withAlpha(palette.bg, 0.7)} />
          <circle
            cx={irisX}
            cy={irisY}
            r={irisR}
            fill={mixHex(palette.surface, palette.bg, 0.45)}
            stroke={palette.bg}
            strokeWidth={5}
          />
          <g transform={`rotate(${(t * 8).toFixed(2)} ${irisX} ${irisY})`} opacity={0.35}>
            {Array.from({ length: 8 }, (_, k) => {
              const a = (k / 8) * Math.PI * 2;
              return (
                <line
                  key={k}
                  x1={irisX + Math.cos(a) * irisR * 0.62}
                  y1={irisY + Math.sin(a) * irisR * 0.62}
                  x2={irisX + Math.cos(a) * irisR * 0.94}
                  y2={irisY + Math.sin(a) * irisR * 0.94}
                  stroke={k % 2 === 0 ? palette.accent : palette.ink}
                  strokeWidth={k % 2 === 0 ? 3.5 : 1.6}
                />
              );
            })}
          </g>
          <g opacity={0.22} fill={palette.accent}>
            <circle cx={irisX} cy={irisY - irisR * 0.14} r={irisR * 0.16} />
            <polygon
              points={`${irisX - irisR * 0.08},${irisY - irisR * 0.02} ${irisX + irisR * 0.08},${irisY - irisR * 0.02} ${irisX + irisR * 0.14},${irisY + irisR * 0.34} ${irisX - irisR * 0.14},${irisY + irisR * 0.34}`}
            />
          </g>
        </g>

        <rect width={width} height={height} fill={`url(#${uid}-paper)`} />
      </svg>
    </div>
  );
}

/** Staggered hand-cut headline with 30-degree silkscreen registration ghost. */
export function CutPaperHeadline({ text, fontSize, color, progress, palette, seed = 1 }: HeadlineSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const e = easeOutCubic(p);
  const ghostShift = (1 - e) * fontSize * 0.34 + Math.max(2.5, fontSize * 0.048);
  const gx = CUT_DIR[0] * ghostShift;
  const gy = CUT_DIR[1] * ghostShift;
  const chars = Array.from(text);

  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        fontFamily: FONT_STACKS[palette.font],
        fontSize,
        fontWeight: 900,
        lineHeight: 1.08,
        letterSpacing: "0.02em",
        fontVariantNumeric: "tabular-nums",
        opacity: Math.min(1, p * 4),
      }}
    >
      <span
        aria-hidden
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          color: withAlpha(palette.accent, 0.62),
          transform: `translate(${gx.toFixed(1)}px, ${gy.toFixed(1)}px)`,
          pointerEvents: "none",
          whiteSpace: "pre",
        }}
      >
        {chars.map((ch, i) => {
          const rot = (seededRandom(`tr-${seed}-${i}`) - 0.5) * 4.2;
          const dy = (seededRandom(`ty-${seed}-${i}`) - 0.5) * fontSize * 0.09;
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                transform: `translateY(${dy.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`,
              }}
            >
              {ch}
            </span>
          );
        })}
      </span>
      <span style={{ position: "relative", color, whiteSpace: "pre" }}>
        {chars.map((ch, i) => {
          const lag = chars.length > 1 ? (i / (chars.length - 1)) * 0.32 : 0;
          const cp = easeOutCubic(clamp((p - lag) / Math.max(0.25, 1 - lag)));
          const rot = (seededRandom(`tr-${seed}-${i}`) - 0.5) * 4.2;
          const dy = (seededRandom(`ty-${seed}-${i}`) - 0.5) * fontSize * 0.09 + (1 - cp) * fontSize * 0.24;
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                transform: `translateY(${dy.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`,
                opacity: cp <= 0 ? 0 : Math.min(1, cp * 2.5),
                textShadow: `2px 3px 0 ${withAlpha(palette.bg, 0.85)}`,
              }}
            >
              {ch}
            </span>
          );
        })}
      </span>
    </span>
  );
}

function SlantedCaption({ text, fontSize, color, progress, palette }: CaptionSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const e = easeOutCubic(p);
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS[palette.font],
        fontSize,
        fontWeight: 700,
        lineHeight: 1.25,
        letterSpacing: "0.05em",
        color,
        transform: `rotate(-0.9deg) translateX(${((1 - e) * -18).toFixed(1)}px)`,
        opacity: Math.min(1, p * 3.5),
        textShadow: `1.5px 2px 0 ${withAlpha(palette.bg, 0.75)}`,
      }}
    >
      {text}
    </span>
  );
}

function CutPaperCard({ width, height, progress, palette, seed = 7 }: CardSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const e = easeOutCubic(p);
  const clipPct = ((1 - e) * 100).toFixed(1);
  const cut = Math.min(34, Math.min(width, height) * 0.16);
  const poly = roughPaperPath(
    [
      [4, 4],
      [width - 4, 2],
      [width - 4 - cut * 0.5, height - 4],
      [2, height - 2],
    ],
    seed * 13 + 5,
    1.8,
    24,
  );
  const accentCorner = roughPaperPath(
    [
      [4, 4],
      [cut * 1.4, 4],
      [4, cut * 1.4],
    ],
    seed * 13 + 9,
    1.1,
    14,
  );

  return (
    <svg
      width={width}
      height={height}
      style={{
        position: "absolute",
        inset: 0,
        overflow: "visible",
        clipPath: `inset(0 ${clipPct}% 0 0)`,
        transform: "rotate(-0.7deg)",
      }}
    >
      <path d={poly} transform="translate(5 6)" fill={withAlpha(palette.bg, 0.72)} />
      <path d={poly} fill={palette.surface} stroke={palette.bg} strokeWidth={3} />
      <path d={accentCorner} fill={palette.accent} stroke={palette.bg} strokeWidth={2} />
      <g transform={`translate(${Math.max(18, width - 24)} 22)`} fill={palette.accent2}>
        <circle cx={0} cy={-4} r={4.5} />
        <polygon points="-2.5,-1 2.5,-1 4,10 -4,10" />
      </g>
    </svg>
  );
}

/** High-contrast silhouette graphic revealed inside a circular iris aperture with 30-degree accent band. */
export function SilhouetteGraphic({ shape, width, height, progress, palette, seed = 3 }: GraphicSlotProps) {
  const uid = useId();
  const p = clamp(progress);
  if (p <= 0) return null;
  const e = easeOutCubic(p);
  const [vx, vy, vw, vh] = shape.viewBox;
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  const rMax = Math.hypot(vw, vh) * 0.62;
  const rOpen = Math.max(0.5, rMax * e);
  const shift = Math.min(vw, vh) * (0.025 + (1 - e) * 0.08);
  const sx = CUT_DIR[0] * shift;
  const sy = CUT_DIR[1] * shift;

  const bandW = vw * 0.34;
  const bandD = roughPaperPath(
    [
      [cx - bandW * 0.4, vy - vh * 0.1],
      [cx + bandW * 0.75, vy - vh * 0.1],
      [cx + bandW * 0.15, vy + vh * 1.1],
      [cx - bandW, vy + vh * 1.1],
    ],
    seed * 23 + 11,
    Math.min(vw, vh) * 0.012,
    Math.min(vw, vh) * 0.14,
  );

  return (
    <div style={{ position: "relative", width, height }}>
      <ShapeSvg
        shape={shape}
        width={width}
        height={height}
        defs={
          <clipPath id={`${uid}-iris`}>
            <circle cx={cx} cy={cy} r={rOpen} />
          </clipPath>
        }
      >
        <g clipPath={`url(#${uid}-iris)`}>
          <circle
            cx={cx}
            cy={cy}
            r={Math.min(vw, vh) * 0.48}
            fill={palette.surface}
            stroke={palette.bg}
            strokeWidth={Math.min(vw, vh) * 0.025}
          />
          <path
            d={bandD}
            fill={palette.accent}
            opacity={0.88}
            stroke={palette.bg}
            strokeWidth={Math.min(vw, vh) * 0.018}
          />
          <g transform={`translate(${sx.toFixed(2)} ${sy.toFixed(2)})`} opacity={0.55}>
            {renderShapeLayers(
              shape,
              {
                ink: palette.bg,
                stroke: palette.bg,
                fill: palette.bg,
                light: "none",
                accent: palette.bg,
              },
              1,
              1.5,
            )}
          </g>
          {renderShapeLayers(
            shape,
            {
              ink: palette.ink,
              stroke: palette.ink,
              fill: palette.accent2,
              light: palette.bg,
              accent: palette.accent,
            },
            e,
            1.25,
          )}
        </g>
        <circle
          cx={cx}
          cy={cy}
          r={Math.min(vw, vh) * 0.51}
          fill="none"
          stroke={withAlpha(palette.ink, 0.32 * e)}
          strokeWidth={Math.min(vw, vh) * 0.012}
          strokeDasharray={`${Math.min(vw, vh) * 0.08} ${Math.min(vw, vh) * 0.05}`}
        />
      </ShapeSvg>
    </div>
  );
}

/** Slanted cut-paper accent ribbon anchored by a geometric keyhole emblem. */
export function KeyholeRibbon({ width, height, color, progress, palette, seed = 5 }: EmphasisSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const e = easeOutCubic(p);
  const y = height * 0.92;
  const barH = Math.max(6, Math.min(12, height * 0.16));
  const curW = Math.max(18, width * e);
  const slant = barH * 0.8;
  const ribbon = roughPaperPath(
    [
      [18, y - barH * 0.45],
      [curW, y - barH * 0.55],
      [curW - slant, y + barH * 0.55],
      [14, y + barH * 0.45],
    ],
    seed * 17 + 3,
    0.9,
    18,
  );

  return (
    <svg
      width={width}
      height={height + barH * 2}
      style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <g
        transform={`translate(6 ${(y - 2).toFixed(1)}) scale(${(barH / 9).toFixed(2)})`}
        opacity={Math.min(1, p * 3)}
      >
        <circle cx={0} cy={-3.2} r={4.2} fill={color} stroke={palette.bg} strokeWidth={1.2} />
        <polygon points="-2.4,-0.5 2.4,-0.5 4.2,9 -4.2,9" fill={color} stroke={palette.bg} strokeWidth={1.1} />
      </g>
      <path d={ribbon} transform="translate(2.5 3)" fill={withAlpha(palette.bg, 0.72)} />
      <path d={ribbon} fill={color} stroke={palette.bg} strokeWidth={1.6} />
    </svg>
  );
}

function SlantedAxis(p: AxisSlotProps) {
  const k = easeOutCubic(p.progress);
  if (p.progress <= 0) return null;
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  const vertical = Math.abs(dy) > Math.abs(dx);
  return (
    <g>
      <line x1={p.x1} y1={p.y1} x2={p.x1 + dx * k} y2={p.y1 + dy * k} stroke={p.color} strokeWidth={2.8} />
      {p.ticks
        .filter((item) => item.at <= k)
        .map((item, idx) => {
          const tx = p.x1 + dx * item.at;
          const ty = p.y1 + dy * item.at;
          return (
            <g key={idx}>
              <line x1={tx - 4} y1={ty + 6} x2={tx + 4} y2={ty - 6} stroke={p.palette.accent} strokeWidth={2.5} />
              {item.label ? (
                <text
                  x={vertical ? tx - 14 : tx}
                  y={vertical ? ty + p.fontSize * 0.35 : ty + p.fontSize + 12}
                  fill={p.palette.ink}
                  fontFamily={FONT_STACKS[p.palette.font]}
                  fontSize={p.fontSize}
                  fontWeight={800}
                  textAnchor={vertical ? "end" : "middle"}
                >
                  {item.label}
                </text>
              ) : null}
            </g>
          );
        })}
    </g>
  );
}

function IrisPoint({ x, y, r, color, active, progress, palette }: PointSlotProps) {
  const e = easeOutCubic(progress);
  if (progress <= 0) return null;
  const rr = r * e;
  return (
    <g>
      {active ? (
        <circle cx={x} cy={y} r={rr * 2.1} fill="none" stroke={color} strokeWidth={2} strokeDasharray="5 3" />
      ) : null}
      <circle cx={x} cy={y} r={rr} fill={active ? color : palette.surface} stroke={palette.ink} strokeWidth={2} />
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <TitleBackdrop {...p} />,
  headline: (p) => <CutPaperHeadline {...p} />,
  caption: (p) => <SlantedCaption {...p} />,
  emphasis: (p) => <KeyholeRibbon {...p} />,
  card: (p) => <CutPaperCard {...p} />,
  axis: (p) => <SlantedAxis {...p} />,
  point: (p) => <IrisPoint {...p} />,
  graphic: (p) => <SilhouetteGraphic {...p} />,
};
