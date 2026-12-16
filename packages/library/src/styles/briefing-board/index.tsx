// Briefing Board visual style (v2 physical stage), adapted from Lemo-Opuscar styles/briefing-board/demo/kit/board.js (MIT).
// Physical enamel whiteboard stage + magnetic cards/tags + brushed steel ruler + dimension lines + 1.07-turn red marker rings + distressed rubber stamp + exploded diagram.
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
  type RoleColors,
  type StyleDrawSlots,
  type StyleStage,
  type VectorShape,
} from "@vimo-kit/runtime/public";
import { betaEase, clamp, createPrng, dropMotionState, swingMotionState } from "./physics";
import { MagnetPin, MagnetPinSvg, cardElevationShadow, type MagnetColor } from "./primitives";
import { BriefingBoardStageContainer, WhiteboardBackLayer } from "./stage";
import { ExplodedDiagram, type ExplodedDiagramProps, type ExplodedLayout } from "./exploded-view";

export { ExplodedDiagram, MagnetPin, MagnetPinSvg, type ExplodedDiagramProps, type ExplodedLayout, type MagnetColor };

function renderBoardShape(shape: VectorShape, width: number, height: number, progress: number, palette: Palette) {
  const colors: RoleColors = {
    ink: palette.ink,
    stroke: palette.ink,
    fill: mixHex(palette.surface, palette.bg, 0.35),
    light: palette.bg,
    accent: palette.accent,
  };
  const sw = shape.strokeWidth ?? 2;
  const fillOpacity = Math.max(0, Math.min(1, (progress - 0.35) / 0.5));
  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
    >
      <g>
        {shape.layers.map((layer, idx) => {
          const c = colors[layer.role];
          if (!c || c === "none") return null;
          const common = {
            key: idx,
            d: layer.d,
            transform: layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined,
            fillRule: layer.evenOdd ? ("evenodd" as const) : undefined,
          };
          if (layer.role === "stroke") {
            return (
              <path
                {...common}
                fill="none"
                stroke={c}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - Math.min(1, progress * 1.3)}
              />
            );
          }
          return <path {...common} fill={c} opacity={fillOpacity} />;
        })}
      </g>
    </svg>
  );
}

/** v2 physical enamel whiteboard stage supporting both landscape and portrait frames. */
export const stage: StyleStage = {
  wrap: (p) => <BriefingBoardStageContainer {...p} forcePortrait={p.aspect === "9:16"} />,
  portrait: (p) => <BriefingBoardStageContainer {...p} forcePortrait={true} />,
};

export function BriefingBackdrop({ width, height, palette }: BackdropSlotProps) {
  return <WhiteboardBackLayer width={width} height={height} palette={palette} portrait={height > width} />;
}

/** Character-by-character whiteboard marker headline with deterministic micro-tilt and ink edge. */
export function MarkerHeadline({
  text,
  fontSize,
  color,
  progress = 1,
  palette,
  seed = 7,
  fontWeight = 800,
}: {
  text: string;
  fontSize: number;
  color?: string;
  progress?: number;
  palette: Palette;
  seed?: number;
  fontWeight?: number;
}) {
  const p = clamp(progress);
  const chars = [...text];
  const n = Math.max(1, chars.filter((c) => c !== " ").length);
  const r = createPrng(seed * 97 + chars.length * 13);
  const col = color ?? palette.ink;
  let visibleIdx = 0;

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        flexWrap: "wrap",
        fontFamily: FONT_STACKS.sans,
        fontSize,
        fontWeight,
        lineHeight: 1.12,
        letterSpacing: "0.02em",
        color: col,
      }}
    >
      {chars.map((ch, i) => {
        const rot = (r() - 0.5) * 3.0;
        const dy = (r() - 0.5) * fontSize * 0.04;
        const sc = 1 + (r() - 0.5) * 0.04;
        if (ch === " ") {
          return (
            <span key={i} style={{ display: "inline-block", width: fontSize * 0.34 }}>
              {" "}
            </span>
          );
        }
        const ci = clamp(p * n - visibleIdx);
        visibleIdx++;
        const op = ci <= 0 ? 0 : clamp(ci * 2.4) * 0.94;
        const clipRight = ((1 - clamp(ci)) * 100).toFixed(1);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: op,
              transform: `translateY(${dy.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`,
              clipPath: ci < 1 ? `inset(0 ${clipRight}% 0 0)` : undefined,
              textShadow: `0 0 1px ${withAlpha(col, 0.28)}`,
            }}
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
}

/** Hand-sketched 1.07-turn spiral red marker ring around a highlighted figure. */
export function MarkerRing({
  width,
  height,
  color,
  progress = 1,
  palette,
  strokeWidth,
}: {
  width: number;
  height: number;
  color?: string;
  progress?: number;
  palette: Palette;
  strokeWidth?: number;
}) {
  const p = clamp(progress);
  const col = color ?? palette.accent;
  const lw = strokeWidth ?? Math.max(3, Math.min(6, Math.min(width, height) * 0.06));
  const pad = Math.max(12, lw * 2.8);
  const rx = width / 2 + pad * 0.45;
  const ry = height / 2 + pad * 0.38;
  const cx = width / 2 + pad;
  const cy = height / 2 + pad;
  const turn = 1.07 * betaEase(p, 1.6, 2.4);
  const steps = Math.max(2, Math.ceil(64 * turn));
  const pts: string[] = [];
  const a0 = (-104 * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * turn;
    const a = a0 + u * Math.PI * 2;
    const g = 1 + (u - 0.5) * 0.065;
    const px = cx + Math.cos(a) * rx * g;
    const py = cy + Math.sin(a) * ry * g;
    pts.push(`${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`);
  }
  const d = p > 0.01 ? pts.join(" ") : "";

  return (
    <svg
      width={width + pad * 2}
      height={height + pad * 2}
      style={{ position: "absolute", left: -pad, top: -pad, overflow: "visible", pointerEvents: "none" }}
      aria-hidden
    >
      {d && (
        <g style={{ mixBlendMode: "multiply" }}>
          <path d={d} fill="none" stroke={col} strokeWidth={lw} strokeLinecap="round" strokeLinejoin="round" opacity={0.92} />
          <path d={d} fill="none" stroke={palette.surface} strokeWidth={lw * 0.36} strokeLinecap="round" opacity={0.14} />
        </g>
      )}
    </svg>
  );
}

/** Board-mounted vector graphic with drop rebound and directional elevation shadow. */
export function BoardGraphic({
  shape,
  width,
  height,
  palette,
  progress = 1,
}: {
  shape: VectorShape;
  width: number;
  height: number;
  palette: Palette;
  progress?: number;
}) {
  const p = clamp(progress);
  const st = dropMotionState(p, { baseHeight: 6, dropHeight: 40, initialTilt: 1.2 });
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        opacity: st.opacity,
        transform: `rotate(${st.rotation.toFixed(2)}deg) scale(${st.scale.toFixed(3)})`,
        filter: `drop-shadow(${(0.45 * st.z * 0.45).toFixed(1)}px ${(0.8 * st.z * 0.45).toFixed(1)}px 3px ${withAlpha(palette.ink, 0.24)})`,
      }}
    >
      {renderBoardShape(shape, width, height, p, palette)}
    </div>
  );
}

export type MagnetCorner = "top-left" | "top-right" | "top-center" | "bottom-left" | "bottom-right";

/** Heavy paper briefing card that drops onto the board with rebound and 3D corner magnets. */
export function MagneticCard({
  width,
  height,
  palette,
  progress = 1,
  elevation = 12,
  tilt = 0,
  magnets,
  children,
  style,
}: {
  width?: number | string;
  height?: number | string;
  palette: Palette;
  progress?: number;
  elevation?: number;
  tilt?: number;
  magnets?: Array<{ position: MagnetCorner; color?: MagnetColor }>;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const st = dropMotionState(progress, { baseHeight: elevation, dropHeight: 120, initialTilt: 1.8 });
  const pinList = magnets ?? [
    { position: "top-left", color: "blue" },
    { position: "top-right", color: "graphite" },
  ];
  const pinStyle = (pos: MagnetCorner): CSSProperties => {
    if (pos === "top-left") return { position: "absolute", left: 10, top: 8 };
    if (pos === "top-right") return { position: "absolute", right: 10, top: 8 };
    if (pos === "top-center") return { position: "absolute", left: "50%", top: 6, transform: "translateX(-50%)" };
    if (pos === "bottom-left") return { position: "absolute", left: 10, bottom: 8 };
    return { position: "absolute", right: 10, bottom: 8 };
  };

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        opacity: st.opacity,
        transform: `rotate(${(tilt + st.rotation).toFixed(2)}deg) scale(${st.scale.toFixed(3)})`,
        background: `linear-gradient(180deg, ${palette.surface} 0%, ${mixHex(palette.surface, palette.bg, 0.45)} 100%)`,
        border: `1.5px solid ${withAlpha(palette.ink, 0.14)}`,
        borderRadius: 4,
        boxShadow: cardElevationShadow(palette, st.z),
        boxSizing: "border-box",
        ...style,
      }}
    >
      {children}
      {pinList.map((d, i) => (
        <MagnetPin key={i} r={7.5} color={d.color ?? "graphite"} palette={palette} style={pinStyle(d.position)} />
      ))}
    </div>
  );
}

/** Magnetic label pill that swings around its left magnet pin with optional red marker strikethrough. */
export function MagneticTag({
  text,
  palette,
  progress = 1,
  fontSize = 24,
  magnetColor = "graphite",
  strikeProgress = 0,
  tilt = 0,
  textColor,
}: {
  text: string;
  palette: Palette;
  progress?: number;
  fontSize?: number;
  magnetColor?: MagnetColor;
  strikeProgress?: number;
  tilt?: number;
  textColor?: string;
}) {
  const st = swingMotionState(progress, { baseHeight: 10, amplitude: 9 });
  const strikeP = clamp(strikeProgress);
  const padY = Math.round(fontSize * 0.34);
  const padR = Math.round(fontSize * 0.72);
  const padL = Math.round(fontSize * 1.45);
  const mr = Math.max(6, Math.round(fontSize * 0.34));

  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        padding: `${padY}px ${padR}px ${padY}px ${padL}px`,
        background: `linear-gradient(180deg, ${palette.surface} 0%, ${mixHex(palette.surface, palette.bg, 0.4)} 100%)`,
        border: `1.4px solid ${withAlpha(palette.ink, 0.14)}`,
        borderRadius: Math.round(fontSize * 0.24),
        boxShadow: cardElevationShadow(palette, st.z, 0.92),
        opacity: st.opacity,
        transformOrigin: `${Math.round(padL * 0.44)}px 50%`,
        transform: `rotate(${(tilt + st.rotation).toFixed(2)}deg)`,
        fontFamily: FONT_STACKS.sans,
        fontSize,
        fontWeight: 700,
        color: textColor ?? palette.ink,
        letterSpacing: "0.04em",
        whiteSpace: "nowrap",
      }}
    >
      <MagnetPin
        r={mr}
        color={magnetColor}
        palette={palette}
        style={{ position: "absolute", left: Math.round(padL * 0.44 - mr - 7), top: "50%", transform: "translateY(-50%)" }}
      />
      <span>{text}</span>
      {strikeP > 0.01 && (
        <svg
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", pointerEvents: "none" }}
          viewBox="0 0 200 40"
          preserveAspectRatio="none"
          aria-hidden
        >
          <line
            x1="46"
            y1="24"
            x2={46 + (192 - 46) * betaEase(strikeP, 1.4, 2.2)}
            y2={24 - 8 * betaEase(strikeP, 1.4, 2.2)}
            stroke={palette.accent}
            strokeWidth="4.6"
            strokeLinecap="round"
            style={{ mixBlendMode: "multiply" }}
          />
        </svg>
      )}
    </div>
  );
}

/** Brushed steel engineering ruler with 5-stop metal gradient, fine grain, three-tier ticks, and end magnets. */
export function BrushedSteelRuler({
  width,
  height = 36,
  palette,
  progress = 1,
  magnetColor = "graphite",
  tilt = 0,
}: {
  width: number;
  height?: number;
  palette: Palette;
  progress?: number;
  magnetColor?: MagnetColor;
  tilt?: number;
}) {
  const id = useId();
  const st = dropMotionState(progress, { baseHeight: 12, dropHeight: 110, initialTilt: 1.4 });
  const r = createPrng(17);
  const grainLines = Array.from({ length: 18 }, (_, i) => ({
    y: r() * height,
    light: i % 2 === 0,
  }));
  const ticks: Array<{ x: number; len: number }> = [];
  const step = Math.max(8, Math.round(width / 52));
  for (let d = step, idx = 1; d < width - step * 0.6; d += step, idx++) {
    const len = idx % 10 === 0 ? height * 0.44 : idx % 5 === 0 ? height * 0.31 : height * 0.19;
    ticks.push({ x: d, len });
  }
  const mr = Math.max(8, Math.min(13, height * 0.36));
  const inset = Math.max(22, mr * 2.2);

  return (
    <svg
      width={width}
      height={height}
      style={{
        overflow: "visible",
        opacity: st.opacity,
        transform: `rotate(${(tilt + st.rotation).toFixed(2)}deg) scale(${st.scale.toFixed(3)})`,
        filter: `drop-shadow(${(0.45 * st.z * 0.62).toFixed(1)}px ${(0.8 * st.z * 0.62).toFixed(1)}px 4px ${withAlpha(palette.ink, 0.3)})`,
      }}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}-steel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={mixHex(palette.surface, palette.muted, 0.12)} />
          <stop offset="22%" stopColor={mixHex(palette.muted, palette.surface, 0.56)} />
          <stop offset="56%" stopColor={mixHex(palette.muted, palette.surface, 0.38)} />
          <stop offset="85%" stopColor={mixHex(palette.muted, palette.surface, 0.58)} />
          <stop offset="100%" stopColor={mixHex(palette.muted, palette.ink, 0.22)} />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={width} height={height} rx={2} fill={`url(#${id}-steel)`} stroke={withAlpha(palette.ink, 0.36)} strokeWidth={1.4} />
      {grainLines.map((s, i) => (
        <line
          key={i}
          x1={1}
          y1={s.y}
          x2={width - 1}
          y2={s.y}
          stroke={s.light ? withAlpha(palette.surface, 0.24) : withAlpha(palette.ink, 0.12)}
          strokeWidth={1}
        />
      ))}
      {ticks.map((k, i) => (
        <line key={i} x1={k.x} y1={0} x2={k.x} y2={k.len} stroke={mixHex(palette.ink, palette.muted, 0.18)} strokeWidth={1.4} />
      ))}
      <MagnetPinSvg cx={inset} cy={height / 2} r={mr} color={magnetColor} palette={palette} elevation={8} />
      <MagnetPinSvg cx={width - inset} cy={height / 2} r={mr} color={magnetColor} palette={palette} elevation={8} />
    </svg>
  );
}

/** Marker engineering dimension callout with witness lines, dual arrows, and monospace readout. */
export function DimensionLine({
  width,
  reading,
  palette,
  progress = 1,
  color,
  fontSize = 24,
  witnessHeight = 18,
}: {
  width: number;
  reading?: string;
  palette: Palette;
  progress?: number;
  color?: string;
  fontSize?: number;
  witnessHeight?: number;
}) {
  const u = betaEase(clamp(progress), 1.8, 2.2);
  const col = color ?? palette.accent2;
  const xEnd = width * u;
  const yMid = Math.max(12, witnessHeight / 2);

  return (
    <div style={{ position: "relative", width, display: "flex", flexDirection: "column", alignItems: "center" }}>
      {reading && (
        <div
          style={{
            fontFamily: FONT_STACKS.mono,
            fontSize,
            fontWeight: 700,
            color: col,
            opacity: clamp((u - 0.15) * 3),
            marginBottom: 2,
            letterSpacing: "0.02em",
            whiteSpace: "nowrap",
          }}
        >
          {reading}
        </div>
      )}
      <svg width={width} height={witnessHeight + 4} style={{ overflow: "visible" }} aria-hidden>
        <g style={{ mixBlendMode: "multiply" }}>
          <line x1={0} y1={2} x2={0} y2={witnessHeight + 2} stroke={withAlpha(col, 0.65)} strokeWidth={1.6} />
          <line x1={width} y1={2} x2={width} y2={witnessHeight + 2} stroke={withAlpha(col, u > 0.9 ? 0.65 : 0.25)} strokeWidth={1.6} />
          {u > 0.02 && (
            <>
              <line x1={0} y1={yMid + 2} x2={xEnd} y2={yMid + 2} stroke={col} strokeWidth={2.8} strokeLinecap="round" />
              <path d={`M11 ${yMid - 4} L1 ${yMid + 2} L11 ${yMid + 8}`} fill="none" stroke={col} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            </>
          )}
          {u > 0.92 && (
            <path d={`M${width - 11} ${yMid - 4} L${width - 1} ${yMid + 2} L${width - 11} ${yMid + 8}`} fill="none" stroke={col} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          )}
        </g>
      </svg>
    </div>
  );
}

/** Distressed double-bordered rubber verdict stamp with deterministic ink dropouts and impact slam. */
export function RubberStamp({
  text,
  palette,
  progress = 1,
  fontSize = 36,
  tilt = -9,
  color,
  seed = 99,
}: {
  text: string;
  palette: Palette;
  progress?: number;
  fontSize?: number;
  tilt?: number;
  color?: string;
  seed?: number;
}) {
  const id = useId();
  const u = clamp(progress);
  if (u <= 0) return null;
  const col = color ?? palette.accent;
  const sc = 1.18 - 0.18 * (1 - Math.pow(1 - u, 3));
  const op = clamp(u * 2.2) * 0.9;
  const padX = Math.round(fontSize * 0.45);
  const padY = Math.round(fontSize * 0.18);
  const r = createPrng(seed);
  const dropouts = Array.from({ length: 28 }, () => ({
    x: r() * 100,
    y: r() * 100,
    rad: 1.1 + r() * 2.4,
  }));

  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: `${padY}px ${padX}px`,
        color: col,
        fontFamily: FONT_STACKS.sans,
        fontSize,
        fontWeight: 900,
        letterSpacing: "0.08em",
        border: `${Math.max(3, Math.round(fontSize * 0.1))}px solid ${col}`,
        borderRadius: Math.round(fontSize * 0.14),
        boxShadow: `inset 0 0 0 2px ${palette.bg}, inset 0 0 0 4px ${col}`,
        opacity: op,
        transform: `rotate(${tilt}deg) scale(${sc.toFixed(3)})`,
        mixBlendMode: "multiply",
        whiteSpace: "nowrap",
      }}
    >
      <span>{text}</span>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        aria-hidden
      >
        <g id={id}>
          {dropouts.map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r={d.rad} fill={palette.bg} opacity={0.48} />
          ))}
        </g>
      </svg>
    </div>
  );
}

/** Dashed engineering datum reference axis with optional end caps and label. */
export function DatumLine({
  x1,
  y1,
  x2,
  y2,
  palette,
  color,
  progress = 1,
  strokeWidth = 2.2,
  dashArray = "8 6",
  endCaps = false,
  label,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  palette: Palette;
  color?: string;
  progress?: number;
  strokeWidth?: number;
  dashArray?: string;
  endCaps?: boolean;
  label?: string;
}) {
  const u = betaEase(clamp(progress), 1.8, 2.2);
  if (u <= 0.01) return null;
  const col = color ?? palette.accent2;
  const ex = x1 + (x2 - x1) * u;
  const ey = y1 + (y2 - y1) * u;
  const len = Math.max(1, Math.hypot(x2 - x1, y2 - y1));
  const nx = -(y2 - y1) / len;
  const ny = (x2 - x1) / len;
  return (
    <g opacity={0.78 * clamp(u * 2.4)}>
      <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={col} strokeWidth={strokeWidth} strokeDasharray={dashArray} strokeLinecap="round" />
      {endCaps && (
        <>
          <line x1={x1 - nx * 7} y1={y1 - ny * 7} x2={x1 + nx * 7} y2={y1 + ny * 7} stroke={col} strokeWidth={strokeWidth} />
          <line x1={ex - nx * 7} y1={ey - ny * 7} x2={ex + nx * 7} y2={ey + ny * 7} stroke={col} strokeWidth={strokeWidth} opacity={clamp((u - 0.85) * 7)} />
        </>
      )}
      {label && u > 0.7 && (
        <text
          x={(x1 + x2) / 2}
          y={Math.min(y1, y2) - 8}
          fill={col}
          fontFamily={FONT_STACKS.mono}
          fontSize={18}
          fontWeight={700}
          textAnchor="middle"
          opacity={clamp((u - 0.7) * 3.5)}
        >
          {label}
        </text>
      )}
    </g>
  );
}

/** Multi-segment polyline engineering callout arrow with arc-length progressive reveal. */
export function LeaderArrow({
  points,
  palette,
  color,
  progress = 1,
  strokeWidth = 2.4,
  startDot = false,
}: {
  points: Array<[number, number]>;
  palette: Palette;
  color?: string;
  progress?: number;
  strokeWidth?: number;
  startDot?: boolean;
}) {
  const u = betaEase(clamp(progress), 1.9, 2.1);
  if (u <= 0.01 || points.length < 2) return null;
  const col = color ?? palette.ink;
  let totalLen = 0;
  for (let i = 1; i < points.length; i++) {
    totalLen += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  const dash = Math.max(10, Math.ceil(totalLen + 8));
  const d = points.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [px, py] = points[points.length - 2];
  const [ex, ey] = points[points.length - 1];
  const ang = Math.atan2(ey - py, ex - px);
  const ah = 13;
  const ax1 = ex - ah * Math.cos(ang - 0.45);
  const ay1 = ey - ah * Math.sin(ang - 0.45);
  const ax2 = ex - ah * Math.cos(ang + 0.45);
  const ay2 = ey - ah * Math.sin(ang + 0.45);

  return (
    <g opacity={0.88}>
      {startDot && <circle cx={points[0][0]} cy={points[0][1]} r={4} fill={col} opacity={clamp(u * 4)} />}
      <path
        d={d}
        fill="none"
        stroke={col}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dash}
        strokeDashoffset={dash * (1 - u)}
      />
      <path
        d={`M ${ax1.toFixed(1)} ${ay1.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)} L ${ax2.toFixed(1)} ${ay2.toFixed(1)}`}
        fill="none"
        stroke={col}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={clamp((u - 0.84) * 6.5)}
      />
    </g>
  );
}

/** Engineering cutaway viewport box with 20px millimeter grid, corner alignment marks, and figure code header. */
export function CutawayFrame({
  width,
  height,
  palette,
  figCode,
  title,
  progress = 1,
  children,
  style,
}: {
  width: number;
  height: number;
  palette: Palette;
  figCode?: string;
  title?: string;
  progress?: number;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const id = useId();
  const u = clamp(progress);
  const lineColor = mixHex(palette.muted, palette.ink, 0.25);
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        borderRadius: 3,
        background: `linear-gradient(155deg, ${mixHex(palette.surface, palette.bg, 0.25)} 0%, ${mixHex(palette.bg, palette.muted, 0.08)} 100%)`,
        border: `1.5px solid ${withAlpha(lineColor, 0.55)}`,
        boxShadow: `inset 0 1px 0 ${withAlpha(palette.surface, 0.85)}, 2px 4px 10px ${withAlpha(palette.ink, 0.08)}`,
        overflow: "hidden",
        opacity: clamp(u * 2.5),
        ...style,
      }}
    >
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} aria-hidden>
        <defs>
          <pattern id={`${id}-g`} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke={withAlpha(palette.accent2, 0.11)} strokeWidth="0.8" />
          </pattern>
        </defs>
        <rect width={width} height={height} fill={`url(#${id}-g)`} />
        <path
          d={`M 6 14 V 6 H 14 M ${width - 14} 6 H ${width - 6} V 14 M 6 ${height - 14} V ${height - 6} H 14 M ${width - 14} ${height - 6} H ${width - 6} V ${height - 14}`}
          fill="none"
          stroke={withAlpha(palette.ink, 0.45)}
          strokeWidth="1.5"
        />
      </svg>
      {(figCode || title) && (
        <div
          style={{
            position: "absolute",
            left: 12,
            top: 8,
            right: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 16,
            fontWeight: 700,
            pointerEvents: "none",
          }}
        >
          {figCode && <span style={{ fontFamily: FONT_STACKS.mono, color: palette.accent2 }}>{figCode}</span>}
          {title && <span style={{ color: palette.ink }}>{title}</span>}
        </div>
      )}
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {children}
      </div>
    </div>
  );
}

/** Complete 8-slot DrawSlots map for motion templates and vector parts on the briefing board. */
export const drawSlots: StyleDrawSlots = {
  backdrop: BriefingBackdrop,
  headline: ({ text, fontSize, color, progress, palette, seed }: HeadlineSlotProps) => (
    <MarkerHeadline text={text} fontSize={fontSize} color={color} progress={progress} palette={palette} seed={seed} />
  ),
  caption: ({ text, fontSize, color, progress, palette }: CaptionSlotProps) => (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS.sans,
        fontSize,
        fontWeight: 600,
        color,
        opacity: clamp(progress * 1.8),
        letterSpacing: "0.03em",
        textShadow: `0 0 1px ${withAlpha(palette.ink, 0.14)}`,
      }}
    >
      {text}
    </span>
  ),
  emphasis: ({ width, height, color, progress, palette }: EmphasisSlotProps) => (
    <MarkerRing width={width} height={height} color={color} progress={progress} palette={palette} />
  ),
  card: ({ width, height, progress, palette, seed = 1 }: CardSlotProps) => (
    <MagneticCard
      width={width}
      height={height}
      palette={palette}
      progress={progress}
      elevation={10}
      tilt={((seed % 3) - 1) * 0.45}
      magnets={[
        { position: "top-left", color: seed % 2 === 0 ? "red" : "blue" },
        { position: "top-right", color: "graphite" },
      ]}
      style={{ position: "absolute", inset: 0 }}
    />
  ),
  axis: ({ x1, y1, x2, y2, ticks, fontSize, color, progress, palette }: AxisSlotProps) => {
    const u = betaEase(clamp(progress), 1.8, 2.2);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    return (
      <g opacity={clamp(u * 2.5)}>
        <line x1={x1} y1={y1} x2={x1 + dx * u} y2={y1 + dy * u} stroke={color} strokeWidth={2.4} strokeLinecap="round" />
        {ticks.map((t, i) => {
          const px = x1 + dx * t.at;
          const py = y1 + dy * t.at;
          return (
            <g key={i} opacity={u >= t.at * 0.85 ? 1 : 0}>
              <line x1={px} y1={py} x2={px + nx * 8} y2={py + ny * 8} stroke={palette.ink} strokeWidth={1.6} />
              {t.label && (
                <text
                  x={px + nx * (fontSize + 10)}
                  y={py + ny * (fontSize + 10)}
                  fill={palette.muted}
                  fontFamily={FONT_STACKS.mono}
                  fontSize={fontSize}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {t.label}
                </text>
              )}
            </g>
          );
        })}
      </g>
    );
  },
  point: ({ x, y, r, color, active, progress, palette }: PointSlotProps) => {
    const u = clamp(progress);
    if (u <= 0) return null;
    const magnetColor: MagnetColor = active ? "red" : color === palette.accent2 ? "blue" : "graphite";
    return <MagnetPinSvg cx={x} cy={y} r={Math.max(4, r * (0.7 + 0.3 * u))} color={magnetColor} palette={palette} elevation={active ? 12 : 6} />;
  },
  graphic: ({ shape, width, height, progress, palette }: GraphicSlotProps) => (
    <BoardGraphic shape={shape} width={width} height={height} palette={palette} progress={progress} />
  ),
};
