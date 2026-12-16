import { useId } from "react";
import { useCurrentFrame } from "remotion";
import {
  FONT_STACKS,
  mixHex,
  tintTowardWhite,
  withAlpha,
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

const TAU = Math.PI * 2;
const clamp01 = (p: number) => Math.max(0, Math.min(1, p));
const inv = (a: number) => Math.tan(a) - a;

function ptsToPath(pts: [number, number][], close = true): string {
  if (!pts.length) return "";
  const head = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  const body = pts
    .slice(1)
    .map(([x, y]) => `L${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
  return close ? `${head} ${body} Z` : `${head} ${body}`;
}

/** Chaikin corner-cutting subdivision for smooth spoke cutout windows. */
function chaikin(pts: [number, number][], iterations = 2): [number, number][] {
  let p = pts;
  for (let n = 0; n < iterations; n++) {
    const q: [number, number][] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      q.push(
        [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
        [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
      );
    }
    p = q;
  }
  return p;
}

/**
 * Involute spur gear profile generator.
 * `z` = tooth count, `m` = module, `pa` = pressure angle in degrees (default 20).
 * Tooth 0 is centered strictly at 0 radians.
 */
export function involuteGearProfile(
  z: number,
  m: number,
  options: { pa?: number; add?: number; ded?: number; backlash?: number; steps?: number } = {},
) {
  const pa = ((options.pa ?? 20) * Math.PI) / 180;
  const ha = options.add ?? 1;
  const hf = options.ded ?? 1.25;
  const back = options.backlash ?? 0.04;
  const rp = (m * z) / 2;
  const rb = rp * Math.cos(pa);
  const ra = rp + ha * m;
  const rf = Math.max(m * 0.8, rp - hf * m);
  const psi = Math.PI / (2 * z) - back / z;
  const flankAng = (r: number) => psi + inv(pa) - inv(Math.acos(Math.min(1, rb / r)));
  const r0 = Math.max(rb, rf);
  const steps = options.steps ?? 5;
  let rTip = ra;
  if (flankAng(ra) < 0.002) {
    let lo = r0;
    let hi = ra;
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2;
      if (flankAng(mid) > 0.002) lo = mid;
      else hi = mid;
    }
    rTip = lo;
  }
  const pts: [number, number][] = [];
  const pushPolar = (r: number, a: number) => pts.push([r * Math.cos(a), r * Math.sin(a)]);
  for (let i = 0; i < z; i++) {
    const c = (i * TAU) / z;
    if (r0 > rf) pushPolar(rf, c - flankAng(r0));
    for (let k = 0; k <= steps; k++) {
      const r = r0 + (rTip - r0) * (k / steps) ** 1.4;
      pushPolar(r, c - flankAng(r));
    }
    pushPolar(rTip, c);
    for (let k = steps; k >= 0; k--) {
      const r = r0 + (rTip - r0) * (k / steps) ** 1.4;
      pushPolar(r, c + flankAng(r));
    }
    if (r0 > rf) pushPolar(rf, c + flankAng(r0));
    const a1 = c + flankAng(r0);
    const a2 = c + TAU / z - flankAng(r0);
    for (let k = 1; k < 3; k++) pushPolar(rf, a1 + ((a2 - a1) * k) / 3);
  }
  return { d: ptsToPath(pts, true), rp, ra, rf, rb, z, m };
}

/** Swiss club-tooth escapement wheel profile. */
function clubWheelPath(z: number, rTip: number, rRoot: number): string {
  const pts: [number, number][] = [];
  const p = TAU / z;
  const pushPolar = (r: number, ang: number) => pts.push([r * Math.cos(ang), r * Math.sin(ang)]);
  for (let i = 0; i < z; i++) {
    const a = i * p;
    pushPolar(rRoot, a - 0.52 * p);
    for (let k = 1; k <= 4; k++) {
      const u = k / 4;
      pushPolar(rRoot + (rTip - rRoot) * 0.92 * u, a - 0.52 * p + 0.4 * p * u ** 0.7);
    }
    pushPolar(rTip * 0.98, a - 0.08 * p);
    pushPolar(rTip, a + 0.04 * p);
    for (let k = 1; k <= 3; k++) {
      const u = k / 3;
      pushPolar(rTip - (rTip - rRoot) * u, a + 0.04 * p - 0.1 * p * u);
    }
    for (let k = 1; k < 3; k++) pushPolar(rRoot, a - 0.06 * p + (0.42 * p * k) / 3);
  }
  return ptsToPath(pts, true);
}

/** Sector cutout windows between gear spokes, rounded via Chaikin subdivision. */
function spokeWindowPaths(n: number, rHub: number, rRim: number, halfW: number): string[] {
  if (rRim <= rHub + halfW * 1.4) return [];
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i * TAU) / n;
    const a1 = a0 + TAU / n;
    const ao = Math.asin(Math.min(0.85, halfW / rRim));
    const ai = Math.asin(Math.min(0.92, halfW / rHub));
    if (a1 - ao <= a0 + ao + 0.06 || a1 - ai <= a0 + ai + 0.06) continue;
    const poly: [number, number][] = [];
    const segs = 16;
    for (let k = 0; k <= segs; k++) {
      const a = a0 + ao + ((a1 - ao - (a0 + ao)) * k) / segs;
      poly.push([rRim * Math.cos(a), rRim * Math.sin(a)]);
    }
    for (let k = 0; k <= 8; k++) {
      const a = a1 - ai - ((a1 - ai - (a0 + ai)) * k) / 8;
      poly.push([rHub * Math.cos(a), rHub * Math.sin(a)]);
    }
    out.push(ptsToPath(chaikin(poly, 2), true));
  }
  return out;
}

/** Exact anti-phase meshing angle (radians) for a driven gear: zero interference, ratio = -z1/z2. */
export function meshingPhase(
  z1: number,
  z2: number,
  theta1Rad: number,
  centerAngleRad: number,
): number {
  return -(z1 / z2) * theta1Rad + centerAngleRad * (1 + z1 / z2) + Math.PI * (1 + 1 / z2);
}

/**
 * SVG involute spur gear (or Swiss club-tooth escapement wheel) with tone-on-tone darkened outline,
 * dashed pitch circle, Chaikin spoke windows, and jewel bearing hub.
 */
export function InvoluteGear({
  cx,
  cy,
  z,
  m,
  angle = 0,
  color,
  palette,
  spokes = 5,
  clubTooth = false,
  showPitchCircle = true,
  progress = 1,
}: {
  cx: number;
  cy: number;
  z: number;
  m: number;
  /** Rotation angle in radians */
  angle?: number;
  /** Primary fill color from palette */
  color: string;
  palette: Palette;
  spokes?: number;
  /** Render a Swiss club-tooth escapement wheel when true */
  clubTooth?: boolean;
  showPitchCircle?: boolean;
  progress?: number;
}) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const g = involuteGearProfile(z, m);
  const outerD = clubTooth ? clubWheelPath(z, g.ra, g.rf) : g.d;
  const rRim = g.rf * 0.84;
  const rHub = Math.max(m * 1.4, g.rf * 0.34);
  const rHole = rHub * 0.42;
  const holes = spokes > 0 ? spokeWindowPaths(spokes, rHub, rRim, Math.max(m * 0.42, g.rf * 0.085)) : [];
  const holeCircle = `M${rHole.toFixed(2)},0 A${rHole.toFixed(2)},${rHole.toFixed(2)} 0 1,0 ${(-rHole).toFixed(2)},0 A${rHole.toFixed(2)},${rHole.toFixed(2)} 0 1,0 ${rHole.toFixed(2)},0 Z`;
  const compoundD = [outerD, ...holes, holeCircle].join(" ");
  // Tone-on-tone darkened outline: mix part color 52% toward palette.ink
  const ownOutline = mixHex(color, palette.ink, 0.52);
  const bevelLight = tintTowardWhite(color, 0.52);
  const deg = (angle * 180) / Math.PI;
  const sw = Math.max(1.15, m * 0.16);

  return (
    <g transform={`translate(${cx.toFixed(2)} ${cy.toFixed(2)})`} opacity={p}>
      {/* Subtle flat offset shadow indicating stacked plate thickness */}
      <g transform={`translate(2.5 3.5) rotate(${deg.toFixed(3)})`} opacity={0.18}>
        <path d={compoundD} fill={palette.ink} fillRule="evenodd" />
      </g>
      {/* Rotating gear body */}
      <g transform={`rotate(${deg.toFixed(3)})`}>
        <path
          d={compoundD}
          fill={color}
          fillRule="evenodd"
          stroke={ownOutline}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        <circle cx={0} cy={0} r={rRim * 1.03} fill="none" stroke={bevelLight} strokeWidth={sw * 0.75} opacity={0.75} />
        <circle cx={0} cy={0} r={rHub * 0.88} fill="none" stroke={ownOutline} strokeWidth={sw * 0.7} opacity={0.65} />
        <line x1={-rHub * 0.55} y1={0} x2={rHub * 0.55} y2={0} stroke={ownOutline} strokeWidth={sw * 0.6} opacity={0.55} />
        <line x1={0} y1={-rHub * 0.55} x2={0} y2={rHub * 0.55} stroke={ownOutline} strokeWidth={sw * 0.6} opacity={0.55} />
      </g>
      {/* Jewel / brass pivot cap */}
      <circle cx={0} cy={0} r={rHole * 0.78} fill={palette.bg} stroke={ownOutline} strokeWidth={sw * 0.9} />
      <circle cx={0} cy={0} r={rHole * 0.36} fill={palette.accent} />
      {/* Dashed pitch circle (rp = m * z / 2) */}
      {showPitchCircle && (
        <circle
          cx={0}
          cy={0}
          r={g.rp}
          fill="none"
          stroke={ownOutline}
          strokeWidth={Math.max(0.9, m * 0.09)}
          strokeDasharray={`${(m * 0.65).toFixed(1)} ${(m * 0.55).toFixed(1)}`}
          opacity={0.55}
        />
      )}
    </g>
  );
}

/** Concentric graduated dial ring with major/minor ticks, degree labels, and optional vernier pointer. */
export function DialScaleRing({
  cx,
  cy,
  r,
  divisions = 36,
  majorStep = 3,
  pointerAngle,
  palette,
  progress = 1,
  formatLabel,
}: {
  cx: number;
  cy: number;
  r: number;
  divisions?: number;
  majorStep?: number;
  pointerAngle?: number;
  palette: Palette;
  progress?: number;
  formatLabel?: (index: number) => string;
}) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const visibleTicks = Math.ceil(divisions * p);

  return (
    <g transform={`translate(${cx.toFixed(2)} ${cy.toFixed(2)})`} opacity={p}>
      <circle cx={0} cy={0} r={r} fill="none" stroke={withAlpha(palette.ink, 0.35)} strokeWidth={1.3} />
      <circle cx={0} cy={0} r={r - 12} fill="none" stroke={withAlpha(palette.accent2, 0.32)} strokeWidth={0.9} strokeDasharray="4 4" />
      {Array.from({ length: visibleTicks }, (_, i) => {
        const a = (i / divisions) * TAU - Math.PI / 2;
        const isMajor = i % majorStep === 0;
        const len = isMajor ? 13 : 6;
        const x1 = Math.cos(a) * (r - len);
        const y1 = Math.sin(a) * (r - len);
        const x2 = Math.cos(a) * r;
        const y2 = Math.sin(a) * r;
        const label = isMajor ? (formatLabel ? formatLabel(i) : `${Math.round((i / divisions) * 360)}°`) : "";
        return (
          <g key={i}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={isMajor ? palette.ink : palette.muted}
              strokeWidth={isMajor ? 1.6 : 0.9}
              opacity={isMajor ? 0.85 : 0.55}
            />
            {label && (
              <text
                x={Math.cos(a) * (r + 16)}
                y={Math.sin(a) * (r + 16) + 4}
                textAnchor="middle"
                fill={palette.muted}
                fontFamily={FONT_STACKS.mono}
                fontSize={12}
                fontWeight={600}
              >
                {label}
              </text>
            )}
          </g>
        );
      })}
      {pointerAngle !== undefined && (
        <g transform={`rotate(${((pointerAngle * 180) / Math.PI).toFixed(2)})`}>
          <line x1={0} y1={-r + 16} x2={0} y2={-r - 4} stroke={palette.accent} strokeWidth={2.4} strokeLinecap="round" />
          <polygon points={`0,${-r + 14} -5,${-r + 24} 5,${-r + 24}`} fill={palette.accent} />
        </g>
      )}
    </g>
  );
}

/** 45-degree elbow engineering callout with anchor ring, leader path, title, and monospace readout. */
export function ElbowCallout({
  x,
  y,
  elbowX,
  elbowY,
  shelfLength = 120,
  title,
  readout,
  color,
  palette,
  progress = 1,
}: {
  x: number;
  y: number;
  elbowX: number;
  elbowY: number;
  shelfLength?: number;
  title: string;
  readout?: string;
  color?: string;
  palette: Palette;
  progress?: number;
}) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const dir = elbowX >= x ? 1 : -1;
  const endX = elbowX + dir * shelfLength;
  const col = color ?? palette.accent;
  const lineCol = mixHex(col, palette.ink, 0.35);
  const d = `M${x.toFixed(1)},${y.toFixed(1)} L${elbowX.toFixed(1)},${elbowY.toFixed(1)} L${endX.toFixed(1)},${elbowY.toFixed(1)}`;
  const textX = dir > 0 ? elbowX + 8 : elbowX - 8;
  const anchor = dir > 0 ? "start" : "end";

  return (
    <g opacity={clamp01(p * 2.5)}>
      <circle cx={x} cy={y} r={5.5} fill={palette.bg} stroke={col} strokeWidth={1.8} />
      <circle cx={x} cy={y} r={2.2} fill={col} />
      <path
        d={d}
        fill="none"
        stroke={lineCol}
        strokeWidth={1.5}
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset={1 - p}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g opacity={clamp01((p - 0.35) / 0.5)}>
        <text x={textX} y={elbowY - 8} textAnchor={anchor} fill={palette.ink} fontFamily={FONT_STACKS[palette.font]} fontSize={16} fontWeight={700}>
          {title}
        </text>
        {readout && (
          <text x={textX} y={elbowY + 16} textAnchor={anchor} fill={col} fontFamily={FONT_STACKS.mono} fontSize={14} fontWeight={700}>
            {readout}
          </text>
        )}
      </g>
    </g>
  );
}

/** Warm vellum engineering sheet with concentric graduation tracks, radial guides, and rotating vernier arc. */
export function CutawayBackdrop({ width, height, palette }: BackdropSlotProps) {
  const frame = useCurrentFrame();
  const u = Math.min(width, height);
  const cx = width > height ? width * 0.28 : width * 0.5;
  const cy = width > height ? height * 0.5 : height * 0.34;
  const rot = (frame * 0.14) % 360;
  const pad = Math.round(u * 0.032);

  return (
    <div style={{ position: "absolute", inset: 0, background: palette.bg, overflow: "hidden", pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(circle at ${((cx / width) * 100).toFixed(1)}% ${((cy / height) * 100).toFixed(1)}%, ${tintTowardWhite(palette.bg, 0.35)}, transparent 56%), radial-gradient(ellipse at 85% 90%, ${withAlpha(palette.surface, 0.6)}, transparent 65%)`,
        }}
      />
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <g stroke={withAlpha(palette.muted, 0.11)} strokeWidth={0.8}>
          {Array.from({ length: Math.ceil(width / 64) }, (_, i) => (
            <line key={`vx${i}`} x1={i * 64} y1={0} x2={i * 64} y2={height} />
          ))}
          {Array.from({ length: Math.ceil(height / 64) }, (_, i) => (
            <line key={`hy${i}`} x1={0} y1={i * 64} x2={width} y2={i * 64} />
          ))}
        </g>
        <g transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)})`} fill="none">
          {[0.24, 0.36, 0.52, 0.72].map((k, idx) => (
            <circle
              key={k}
              r={u * k}
              stroke={idx % 2 === 0 ? withAlpha(palette.accent2, 0.24) : withAlpha(palette.muted, 0.18)}
              strokeWidth={idx === 1 ? 1.2 : 0.9}
              strokeDasharray={idx === 2 ? "6 6" : undefined}
            />
          ))}
          <g transform={`rotate(${rot.toFixed(2)})`}>
            <circle r={u * 0.44} stroke={withAlpha(palette.accent, 0.28)} strokeWidth={1.6} strokeDasharray="34 18 6 18" />
          </g>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * TAU) / 8;
            return (
              <line
                key={i}
                x1={Math.cos(a) * u * 0.12}
                y1={Math.sin(a) * u * 0.12}
                x2={Math.cos(a) * u * 0.76}
                y2={Math.sin(a) * u * 0.76}
                stroke={withAlpha(palette.muted, 0.14)}
                strokeWidth={0.85}
                strokeDasharray="4 8"
              />
            );
          })}
        </g>
        <rect x={pad} y={pad} width={width - pad * 2} height={height - pad * 2} fill="none" stroke={withAlpha(palette.ink, 0.26)} strokeWidth={1.3} />
        <rect x={pad + 5} y={pad + 5} width={width - (pad + 5) * 2} height={height - (pad + 5) * 2} fill="none" stroke={withAlpha(palette.muted, 0.18)} strokeWidth={0.8} />
      </svg>
    </div>
  );
}

/** Mechanical diagram headline with a copper-accent left datum bar. */
export function CutawayHeadline({ text, fontSize, color, progress, palette }: HeadlineSlotProps) {
  const p = clamp01(progress);
  return (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontSize,
        fontWeight: 700,
        lineHeight: 1.18,
        letterSpacing: "0.04em",
        display: "inline-block",
        color,
        opacity: clamp01(p * 2.2),
        clipPath: `inset(0 ${((1 - p) * 100).toFixed(2)}% 0 0)`,
        fontVariantNumeric: "tabular-nums",
        borderLeft: `${Math.max(3, Math.round(fontSize * 0.08))}px solid ${palette.accent}`,
        paddingLeft: Math.round(fontSize * 0.24),
      }}
    >
      {text}
    </span>
  );
}

/** Color-coded mechanical cutaway vector graphic with tone-on-tone outlines, 45-degree hatching, and datum crosshair. */
export function CutawayGraphic({ shape, width, height, palette, progress }: GraphicSlotProps) {
  const uid = useId().replace(/:/g, "");
  const p = clamp01(progress);
  if (p <= 0) return null;
  const [bx, by, bw, bh] = shape.viewBox;
  const unit = Math.min(bw, bh) / 100;
  const sw = (shape.strokeWidth ?? unit * 1.45) * 1.05;
  const hatch = unit * 4.8;
  const colors = {
    light: palette.bg,
    ink: palette.ink,
    stroke: palette.ink,
    fill: palette.accent2,
    accent: palette.accent,
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      style={{
        display: "block",
        overflow: "visible",
        opacity: clamp01(p * 2.4),
        clipPath: `inset(0 ${((1 - p) * 100).toFixed(2)}% 0 0)`,
      }}
    >
      <defs>
        <pattern id={`${uid}-hatch`} patternUnits="userSpaceOnUse" width={hatch} height={hatch} patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={hatch} stroke={withAlpha(palette.ink, 0.22)} strokeWidth={unit * 0.7} />
        </pattern>
      </defs>
      <g opacity={0.32} stroke={palette.muted} strokeWidth={unit * 0.65} strokeDasharray={`${unit * 3} ${unit * 2.5}`}>
        <line x1={bx} y1={by + bh / 2} x2={bx + bw} y2={by + bh / 2} />
        <line x1={bx + bw / 2} y1={by} x2={bx + bw / 2} y2={by + bh} />
        <circle cx={bx + bw / 2} cy={by + bh / 2} r={Math.min(bw, bh) * 0.42} fill="none" />
      </g>
      {shape.layers.map((layer, i) => {
        const isLine = layer.role === "stroke";
        const c = colors[layer.role];
        const isFace = layer.role === "fill" || layer.role === "accent";
        const ownOutline = mixHex(c, palette.ink, 0.52);
        const pathProps = {
          d: layer.d,
          fillRule: layer.evenOdd ? ("evenodd" as const) : ("nonzero" as const),
        };
        return (
          <g key={i} transform={layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined} strokeLinejoin="round" strokeLinecap="round">
            <path
              {...pathProps}
              fill={isLine ? "none" : c}
              stroke={isLine ? palette.ink : ownOutline}
              strokeWidth={sw}
            />
            {isFace && <path {...pathProps} fill={`url(#${uid}-hatch)`} opacity={layer.role === "fill" ? 0.62 : 0.35} />}
          </g>
        );
      })}
    </svg>
  );
}

/** Dual-rail engineering dimension underline with hollow origin ring and pointer tip. */
export function CutawayEmphasis({ width, height, color, progress, palette }: EmphasisSlotProps) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const y = height * 0.9;
  const curW = width * p;
  const ownOutline = mixHex(color, palette.ink, 0.45);
  return (
    <svg width={width} height={height + 10} style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}>
      <line x1={0} y1={y - 7} x2={0} y2={y + 5} stroke={ownOutline} strokeWidth={1.6} />
      <line x1={0} y1={y} x2={curW} y2={y} stroke={color} strokeWidth={2.4} />
      <line x1={0} y1={y + 4} x2={curW * 0.92} y2={y + 4} stroke={withAlpha(palette.accent2, 0.65)} strokeWidth={1} strokeDasharray="5 3" />
      <circle cx={0} cy={y} r={3.5} fill={palette.bg} stroke={color} strokeWidth={1.8} />
      {p > 0.15 && (
        <g transform={`translate(${curW.toFixed(1)} ${y.toFixed(1)})`}>
          <line x1={0} y1={-7} x2={0} y2={5} stroke={ownOutline} strokeWidth={1.6} />
          <polygon points="0,0 -7,-3.6 -7,3.6" fill={color} />
        </g>
      )}
    </svg>
  );
}

function CutawayCard({ progress, palette }: CardSlotProps) {
  const p = clamp01(progress);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: p,
        background: `linear-gradient(160deg, ${tintTowardWhite(palette.bg, 0.45)}, ${withAlpha(palette.surface, 0.88)})`,
        border: `1.5px solid ${mixHex(palette.accent2, palette.ink, 0.42)}`,
        boxShadow: `inset 0 0 0 4px ${withAlpha(palette.bg, 0.72)}, inset 0 0 0 5px ${withAlpha(palette.muted, 0.28)}`,
      }}
    />
  );
}

function MechanicalAxis({ x1, y1, x2, y2, ticks, fontSize, color, progress, palette }: AxisSlotProps) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const vertical = Math.abs(y2 - y1) > Math.abs(x2 - x1);
  const ex = x1 + (x2 - x1) * p;
  const ey = y1 + (y2 - y1) * p;
  return (
    <g opacity={p}>
      <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={color} strokeWidth={1.8} />
      {ticks
        .filter((k) => k.at <= p)
        .map((k, i) => {
          const kx = x1 + (x2 - x1) * k.at;
          const ky = y1 + (y2 - y1) * k.at;
          return (
            <g key={i}>
              <line
                x1={vertical ? kx - 5 : kx}
                y1={vertical ? ky : ky - 5}
                x2={vertical ? kx + 5 : kx}
                y2={vertical ? ky : ky + 5}
                stroke={color}
                strokeWidth={1.4}
              />
              <circle cx={kx} cy={ky} r={2.2} fill={palette.bg} stroke={palette.accent} strokeWidth={1.2} />
              {k.label && (
                <text
                  x={vertical ? kx - 12 : kx}
                  y={vertical ? ky + fontSize * 0.35 : ky + fontSize + 12}
                  fill={palette.ink}
                  fontFamily={FONT_STACKS.mono}
                  fontSize={fontSize}
                  textAnchor={vertical ? "end" : "middle"}
                >
                  {k.label}
                </text>
              )}
            </g>
          );
        })}
    </g>
  );
}

function ReticlePoint({ x, y, r, color, active, progress, palette }: PointSlotProps) {
  const p = clamp01(progress);
  if (p <= 0) return null;
  const rr = r * p;
  const ring = mixHex(color, palette.ink, 0.45);
  return (
    <g>
      <circle cx={x} cy={y} r={rr * 1.65} fill="none" stroke={ring} strokeWidth={1} strokeDasharray="2 2" opacity={0.65} />
      <circle cx={x} cy={y} r={rr} fill={active ? color : palette.bg} stroke={ring} strokeWidth={1.6} />
      <circle cx={x} cy={y} r={rr * 0.35} fill={active ? palette.bg : color} />
    </g>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <CutawayBackdrop {...p} />,
  headline: (p) => <CutawayHeadline {...p} />,
  caption: (p) => (
    <span
      style={{
        fontFamily: FONT_STACKS.mono,
        fontSize: p.fontSize,
        fontWeight: 500,
        color: p.color,
        opacity: clamp01(p.progress),
        letterSpacing: "0.03em",
        lineHeight: 1.4,
      }}
    >
      {p.text}
    </span>
  ),
  emphasis: (p) => <CutawayEmphasis {...p} />,
  card: (p) => <CutawayCard {...p} />,
  axis: (p) => <MechanicalAxis {...p} />,
  point: (p) => <ReticlePoint {...p} />,
  graphic: (p) => <CutawayGraphic {...p} />,
};
