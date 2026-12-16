import React, { useId, type CSSProperties, type ReactNode } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  FONT_STACKS,
  mixHex,
  seededRandom,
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
const easeOutExpo = (t: number) => {
  const c = clamp(t);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
};
const easeOutQuint = (t: number) => 1 - Math.pow(1 - clamp(t), 5);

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

function TileMotif({
  kind,
  x,
  y,
  s,
  c1,
  c2,
  rot,
}: {
  kind: number;
  x: number;
  y: number;
  s: number;
  c1: string;
  c2: string;
  rot: number;
}) {
  const cx = x + s / 2;
  const cy = y + s / 2;
  const upright = kind === 3 || kind === 6;
  const tf = upright ? undefined : `rotate(${rot * 90} ${cx} ${cy})`;
  switch (kind) {
    case 0:
      return (
        <g transform={tf}>
          <path d={`M${x},${y} L${x + s},${y} A${s},${s} 0 0,1 ${x},${y + s} Z`} fill={c1} />
          <circle cx={x + s * 0.72} cy={y + s * 0.72} r={s * 0.13} fill={c2} />
        </g>
      );
    case 1:
      return (
        <g transform={tf}>
          <path d={`M${x},${y + s} A${s / 2},${s / 2} 0 0,1 ${x + s},${y + s} Z`} fill={c1} />
          <rect
            x={x + s * 0.14}
            y={y + s * 0.18}
            width={s * 0.72}
            height={s * 0.1}
            rx={s * 0.05}
            fill={c2}
          />
        </g>
      );
    case 2:
      return (
        <g>
          <circle cx={cx} cy={cy} r={s * 0.38} fill={c1} />
          <circle cx={cx} cy={cy} r={s * 0.22} fill={c2} />
          <circle cx={cx} cy={cy} r={s * 0.08} fill={c1} />
        </g>
      );
    case 3:
      return (
        <g fill="none" stroke={c1} strokeWidth={s * 0.11} strokeLinecap="round" strokeLinejoin="round">
          <path d={`M${x + s * 0.24},${y + s * 0.26} L${x + s * 0.46},${cy} L${x + s * 0.24},${y + s * 0.74}`} />
          <path
            d={`M${x + s * 0.5},${y + s * 0.26} L${x + s * 0.72},${cy} L${x + s * 0.5},${y + s * 0.74}`}
            stroke={c2}
          />
        </g>
      );
    case 4:
      return (
        <g>
          <circle cx={cx} cy={cy} r={s * 0.2} fill={c1} />
          {Array.from({ length: 8 }, (_, k) => {
            const a = (k / 8) * Math.PI * 2;
            return (
              <line
                key={k}
                x1={cx + Math.cos(a) * s * 0.29}
                y1={cy + Math.sin(a) * s * 0.29}
                x2={cx + Math.cos(a) * s * 0.41}
                y2={cy + Math.sin(a) * s * 0.41}
                stroke={c2}
                strokeWidth={s * 0.065}
                strokeLinecap="round"
              />
            );
          })}
        </g>
      );
    case 5:
      return (
        <g transform={tf}>
          <rect x={x + s * 0.14} y={y + s * 0.14} width={s * 0.32} height={s * 0.32} rx={s * 0.08} fill={c1} />
          <rect x={x + s * 0.54} y={y + s * 0.54} width={s * 0.32} height={s * 0.32} rx={s * 0.08} fill={c2} />
          <circle cx={x + s * 0.7} cy={y + s * 0.3} r={s * 0.14} fill={c1} />
        </g>
      );
    default:
      return (
        <g>
          <path
            d={`M${cx},${y + s * 0.16} Q${cx + s * 0.24},${cy} ${cx + s * 0.22},${y + s * 0.62} A${s * 0.22},${s * 0.22} 0 1,1 ${cx - s * 0.22},${y + s * 0.62} Q${cx - s * 0.24},${cy} ${cx},${y + s * 0.16} Z`}
            fill={c1}
          />
        </g>
      );
  }
}

/** Modular pictogram tile backdrop with alternating sliding rows and top/bottom chevron strips. */
export function SignageBackdrop({ width, height, palette }: BackdropSlotProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const u = Math.min(width, height);
  const cell = Math.max(72, Math.round(u / 7.5));
  const cols = Math.ceil(width / cell) + 2;
  const rows = Math.ceil(height / cell) + 1;
  const bandH = Math.round(u * 0.082);
  const tone1 = mixHex(palette.bg, palette.surface, 0.58);
  const tone2 = withAlpha(palette.accent2, 0.11);
  const tone3 = withAlpha(palette.accent, 0.14);
  const gridLine = withAlpha(palette.ink, 0.075);

  const chevronStep = Math.round(bandH * 1.15);
  const chevronCount = Math.ceil(width / chevronStep) + 3;
  const topShift = (t * chevronStep * 0.75) % chevronStep;
  const botShift = (t * chevronStep * 0.55) % chevronStep;

  return (
    <div style={{ position: "absolute", inset: 0, background: palette.bg, overflow: "hidden", pointerEvents: "none" }}>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        <g opacity={0.82}>
          {Array.from({ length: rows }, (_, row) => {
            const dir = row % 2 === 0 ? 1 : -1;
            const spd = (14 + (row % 3) * 8) * dir;
            const rawOff = (t * spd) % cell;
            const dx = (((rawOff % cell) + cell) % cell) - cell;
            const y = row * cell;
            return (
              <g key={row} transform={`translate(${dx.toFixed(2)} 0)`}>
                {Array.from({ length: cols }, (_, col) => {
                  const seed = row * 37 + col * 13 + 7;
                  const r = seededRandom(`grid-${seed}`);
                  const x = col * cell;
                  if (r > 0.34) return null;
                  const kind = Math.floor(seededRandom(`kind-${seed}`) * 7);
                  const rot = Math.floor(seededRandom(`rot-${seed}`) * 4);
                  const c1 = seededRandom(`col1-${seed}`) > 0.5 ? tone1 : tone2;
                  const c2 = seededRandom(`col2-${seed}`) > 0.45 ? tone3 : tone1;
                  return <TileMotif key={col} kind={kind} x={x} y={y} s={cell} c1={c1} c2={c2} rot={rot} />;
                })}
              </g>
            );
          })}
        </g>

        <g stroke={gridLine} strokeWidth={1.2}>
          {Array.from({ length: Math.ceil(width / cell) + 1 }, (_, i) => (
            <line key={`v-${i}`} x1={i * cell} y1={bandH} x2={i * cell} y2={height - bandH * 0.72} />
          ))}
          {Array.from({ length: Math.ceil(height / cell) + 1 }, (_, j) => {
            const y = j * cell;
            if (y <= bandH || y >= height - bandH * 0.72) return null;
            return <line key={`h-${j}`} x1={0} y1={y} x2={width} y2={y} />;
          })}
        </g>

        <rect x={0} y={0} width={width} height={bandH} fill={palette.ink} />
        <rect x={0} y={bandH - 5} width={width} height={5} fill={palette.accent} />
        <g transform={`translate(${topShift.toFixed(2)} 0)`}>
          {Array.from({ length: chevronCount }, (_, i) => {
            const cx = (i - 1) * chevronStep;
            const cy = (bandH - 5) / 2;
            const r = bandH * 0.24;
            const active = i % 4 === 0;
            return (
              <path
                key={`tc-${i}`}
                d={`M${cx - r * 0.6},${cy - r} L${cx + r * 0.55},${cy} L${cx - r * 0.6},${cy + r}`}
                fill="none"
                stroke={active ? palette.accent : withAlpha(palette.bg, 0.28)}
                strokeWidth={Math.max(3, bandH * 0.11)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}
        </g>
        <rect x={0} y={0} width={bandH * 1.35} height={bandH - 5} fill={palette.accent2} />
        <path
          d={`M${bandH * 0.42},${(bandH - 5) * 0.5} H${bandH * 0.94} M${bandH * 0.72},${(bandH - 5) * 0.27} L${bandH * 0.96},${(bandH - 5) * 0.5} L${bandH * 0.72},${(bandH - 5) * 0.73}`}
          fill="none"
          stroke={palette.bg}
          strokeWidth={Math.max(3, bandH * 0.1)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <rect x={0} y={height - bandH * 0.55} width={width} height={bandH * 0.55} fill={palette.surface} />
        <line
          x1={0}
          y1={height - bandH * 0.55}
          x2={width}
          y2={height - bandH * 0.55}
          stroke={palette.ink}
          strokeWidth={2.5}
        />
        <g transform={`translate(${(-botShift).toFixed(2)} 0)`}>
          {Array.from({ length: chevronCount }, (_, i) => {
            const cx = i * chevronStep;
            const cy = height - bandH * 0.275;
            const aw = bandH * 0.42;
            return (
              <g key={`bc-${i}`}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={cx + aw}
                  y2={cy}
                  stroke={i % 3 === 0 ? palette.accent2 : withAlpha(palette.ink, 0.24)}
                  strokeWidth={Math.max(2.5, bandH * 0.08)}
                  strokeLinecap="round"
                />
                <path
                  d={`M${cx + aw - bandH * 0.14},${cy - bandH * 0.12} L${cx + aw + bandH * 0.02},${cy} L${cx + aw - bandH * 0.14},${cy + bandH * 0.12}`}
                  fill="none"
                  stroke={i % 3 === 0 ? palette.accent : withAlpha(palette.ink, 0.24)}
                  strokeWidth={Math.max(2.5, bandH * 0.08)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

/** Masked signage headline sliding up with exponential ease-out. */
export function SignageHeadline({ text, fontSize, color, progress, palette }: HeadlineSlotProps) {
  const p = clamp(progress);
  const eased = easeOutExpo(p);
  const dy = (1 - eased) * 112;
  return (
    <span
      style={{
        display: "inline-block",
        overflow: "hidden",
        verticalAlign: "bottom",
        paddingBottom: Math.max(2, fontSize * 0.08),
      }}
    >
      <span
        style={{
          display: "inline-block",
          fontFamily: FONT_STACKS[palette.font],
          fontSize,
          fontWeight: 850,
          lineHeight: 1.12,
          letterSpacing: "-0.025em",
          color,
          fontVariantNumeric: "tabular-nums",
          transform: `translateY(${dy.toFixed(2)}%)`,
          opacity: p <= 0 ? 0 : Math.min(1, p * 4),
        }}
      >
        {text}
      </span>
    </span>
  );
}

function SignageCaption({ text, fontSize, color, progress, palette }: CaptionSlotProps) {
  const p = clamp(progress);
  const eased = easeOutExpo(p);
  return (
    <span style={{ display: "inline-block", overflow: "hidden", verticalAlign: "bottom" }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: Math.max(6, fontSize * 0.28),
          fontFamily: FONT_STACKS[palette.font],
          fontSize,
          fontWeight: 700,
          lineHeight: 1.25,
          letterSpacing: "0.03em",
          color,
          transform: `translateY(${((1 - eased) * 110).toFixed(2)}%)`,
          opacity: p <= 0 ? 0 : Math.min(1, p * 4),
        }}
      >
        <span
          style={{
            display: "inline-block",
            width: Math.max(6, fontSize * 0.28),
            height: Math.max(6, fontSize * 0.28),
            borderRadius: Math.max(2, fontSize * 0.08),
            background: palette.accent,
            flexShrink: 0,
          }}
        />
        <span>{text}</span>
      </span>
    </span>
  );
}

function SignagePlaqueCard({ width, height, progress, palette }: CardSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const e = easeOutQuint(p);
  const rotX = (1 - e) * -58;
  const slideY = (1 - e) * 26;
  const r = Math.min(20, Math.max(10, Math.min(width, height) * 0.06));
  const topBar = Math.min(14, Math.max(7, height * 0.045));
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: r,
        background: mixHex(palette.bg, palette.surface, 0.62),
        border: `2.5px solid ${palette.ink}`,
        overflow: "hidden",
        transformOrigin: "50% 100%",
        transform: `perspective(900px) translateY(${slideY.toFixed(1)}px) rotateX(${rotX.toFixed(2)}deg)`,
        opacity: Math.min(1, p * 3.5),
      }}
    >
      <div style={{ position: "absolute", left: 0, top: 0, right: 0, height: topBar, display: "flex" }}>
        <div style={{ flex: 3, background: palette.accent2 }} />
        <div style={{ flex: 1, background: palette.accent }} />
      </div>
      <div
        style={{
          position: "absolute",
          right: Math.max(10, r * 0.7),
          bottom: Math.max(10, r * 0.7),
          width: 7,
          height: 7,
          borderRadius: "50%",
          background: withAlpha(palette.ink, 0.35),
        }}
      />
    </div>
  );
}

/** Rounded-square pictogram tile with 4x4 construction grid backing. */
export function PictogramGraphic({ shape, width, height, progress, palette }: GraphicSlotProps) {
  const uid = useId();
  const p = clamp(progress);
  if (p <= 0) return null;
  const e = easeOutExpo(p);
  const cardSlide = (1 - e) * 18;
  const iconScale = 0.86 + 0.14 * easeOutQuint(p);
  const [vx, vy, vw, vh] = shape.viewBox;
  const pad = Math.min(vw, vh) * 0.07;
  const r = Math.min(vw, vh) * 0.1;
  const gridStep = Math.min(vw, vh) / 4;

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        transform: `translateY(${cardSlide.toFixed(1)}px)`,
        opacity: Math.min(1, p * 3.5),
      }}
    >
      <ShapeSvg
        shape={{ ...shape, viewBox: [vx - pad, vy - pad, vw + pad * 2, vh + pad * 2] }}
        width={width}
        height={height}
        defs={
          <clipPath id={`${uid}-box`}>
            <rect x={vx - pad} y={vy - pad} width={vw + pad * 2} height={vh + pad * 2} rx={r} />
          </clipPath>
        }
      >
        <g clipPath={`url(#${uid}-box)`}>
          <rect
            x={vx - pad}
            y={vy - pad}
            width={vw + pad * 2}
            height={vh + pad * 2}
            rx={r}
            fill={mixHex(palette.bg, palette.surface, 0.72)}
          />
          <rect
            x={vx - pad}
            y={vy - pad}
            width={vw + pad * 2}
            height={pad * 0.95}
            fill={palette.accent2}
            opacity={0.85}
          />
          <g stroke={withAlpha(palette.ink, 0.1)} strokeWidth={Math.min(vw, vh) * 0.008}>
            {[1, 2, 3].map((k) => (
              <React.Fragment key={k}>
                <line x1={vx + k * gridStep} y1={vy - pad} x2={vx + k * gridStep} y2={vy + vh + pad} />
                <line x1={vx - pad} y1={vy + k * gridStep} x2={vx + vw + pad} y2={vy + k * gridStep} />
              </React.Fragment>
            ))}
          </g>
        </g>
        <rect
          x={vx - pad}
          y={vy - pad}
          width={vw + pad * 2}
          height={vh + pad * 2}
          rx={r}
          fill="none"
          stroke={palette.ink}
          strokeWidth={Math.min(vw, vh) * 0.022}
        />
        <g
          transform={`translate(${vx + vw / 2} ${vy + vh / 2}) scale(${iconScale.toFixed(4)}) translate(${-(vx + vw / 2)} ${-(vy + vh / 2)})`}
        >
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
      </ShapeSvg>
    </div>
  );
}

/** Bold transit arrow underline with anchor block and double chevron tip. */
export function DirectionalUnderline({ width, height, color, progress, palette }: EmphasisSlotProps) {
  const p = clamp(progress);
  if (p <= 0) return null;
  const e = easeOutExpo(p);
  const y = height * 0.9;
  const sw = Math.max(4, Math.min(10, height * 0.14));
  const head = sw * 1.45;
  const tipX = Math.max(head * 1.2, width * e);

  return (
    <svg
      width={width}
      height={height + head * 2}
      style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <rect
        x={0}
        y={y - sw * 0.8}
        width={sw * 1.15}
        height={sw * 1.6}
        rx={sw * 0.25}
        fill={palette.ink}
        opacity={Math.min(1, p * 3)}
      />
      <line
        x1={sw * 1.4}
        y1={y}
        x2={Math.max(sw * 1.4, tipX - head * 0.45)}
        y2={y}
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
      />
      <path
        d={`M${tipX - head},${y - head * 0.85} L${tipX},${y} L${tipX - head},${y + head * 0.85}`}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={`M${tipX - head * 0.15},${y - head * 0.85} L${tipX + head * 0.85},${y} L${tipX - head * 0.15},${y + head * 0.85}`}
        fill="none"
        stroke={palette.ink}
        strokeWidth={sw * 0.72}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={e > 0.2 ? 0.85 : 0}
      />
    </svg>
  );
}

function TransitAxis(p: AxisSlotProps) {
  const k = easeOutExpo(p.progress);
  if (p.progress <= 0) return null;
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const ex = p.x1 + dx * k;
  const ey = p.y1 + dy * k;
  const arr = 9;

  return (
    <g>
      <line x1={p.x1} y1={p.y1} x2={ex} y2={ey} stroke={p.color} strokeWidth={3} strokeLinecap="round" />
      <path
        d={`M${ex - ux * arr + nx * arr * 0.65},${ey - uy * arr + ny * arr * 0.65} L${ex},${ey} L${ex - ux * arr - nx * arr * 0.65},${ey - uy * arr - ny * arr * 0.65}`}
        fill="none"
        stroke={p.color}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {p.ticks
        .filter((item) => item.at <= k)
        .map((item, idx) => {
          const tx = p.x1 + dx * item.at;
          const ty = p.y1 + dy * item.at;
          return (
            <g key={idx}>
              <line
                x1={tx - nx * 5}
                y1={ty - ny * 5}
                x2={tx + nx * 5}
                y2={ty + ny * 5}
                stroke={p.palette.ink}
                strokeWidth={2.5}
                strokeLinecap="round"
              />
              {item.label ? (
                <text
                  x={vertical ? tx - 14 : tx}
                  y={vertical ? ty + p.fontSize * 0.35 : ty + p.fontSize + 12}
                  fill={p.palette.ink}
                  fontFamily={FONT_STACKS[p.palette.font]}
                  fontSize={p.fontSize}
                  fontWeight={700}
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

function StationPoint({ x, y, r, color, active, progress, palette }: PointSlotProps) {
  const e = easeOutExpo(progress);
  if (progress <= 0) return null;
  const rr = r * e;
  return (
    <g>
      {active ? (
        <circle
          cx={x}
          cy={y}
          r={rr * 1.85}
          fill="none"
          stroke={color}
          strokeWidth={Math.max(2, rr * 0.38)}
          opacity={0.45}
        />
      ) : null}
      <circle
        cx={x}
        cy={y}
        r={rr}
        fill={active ? color : palette.bg}
        stroke={palette.ink}
        strokeWidth={Math.max(2, rr * 0.35)}
      />
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <SignageBackdrop {...p} />,
  headline: (p) => <SignageHeadline {...p} />,
  caption: (p) => <SignageCaption {...p} />,
  emphasis: (p) => <DirectionalUnderline {...p} />,
  card: (p) => <SignagePlaqueCard {...p} />,
  axis: (p) => <TransitAxis {...p} />,
  point: (p) => <StationPoint {...p} />,
  graphic: (p) => <PictogramGraphic {...p} />,
};
