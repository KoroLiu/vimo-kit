import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  DIMENSIONS,
  YIELD_CARD_STYLE,
  blurPx,
  contractEasing,
  contractFont,
  dropShadow,
  fontWeight,
  getSafeArea,
  glowStrength,
  hexToRgb,
  radius,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

// Tuned motion timing constants (calibrated at 30fps)
const DRAW_FRAMES = 42;
const WARN_LEAD_FRAMES = 12;
const SHOCK_FRAMES = 14;
const HANG_FRAMES = 18;
const RESCALE_FRAMES = 14;
const SHOCK_OVER = 0.42;
const KICK_PX = 10;
const HOLD_FRAMES = 36;
const PUSH = 1.018;

export interface ChartOverflowData {
  title: string;
  labels: string[];
  values: number[];
  unit?: string;
  valueText: string;
  note?: string;
}

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
  swift: Easing.bezier(0.4, 0, 0.2, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  exit: Easing.bezier(0.7, 0, 0.84, 0),
  overshoot: Easing.bezier(0.34, 1.45, 0.64, 1),
  shock: Easing.bezier(0.7, 0, 0.36, 1.06),
};

function ramp(f: number, start: number, dur: number, ease: (t: number) => number = EASE.snappy): number {
  return interpolate(f, [start, start + Math.max(1e-6, dur)], [0, 1], { ...CLAMP, easing: ease });
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function niceUpperBound(v: number): number {
  const safeV = Math.max(1e-3, v);
  const p = 10 ** Math.floor(Math.log10(safeV));
  for (const k of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10]) {
    if (k * p >= safeV) return k * p;
  }
  return 10 * p;
}

function formatTick(v: number): string {
  return Number.isInteger(v) ? v.toLocaleString("en-US") : String(Number(v.toFixed(2)));
}

function visualWidth(str: string): number {
  let w = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x2e80) w += 1.0;
    else if (ch === " ") w += 0.35;
    else w += 0.58;
  }
  return w;
}

export const ChartOverflow: React.FC<MotionShotProps<ChartOverflowData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const slots = useDrawSlots();
  const hasCardSlot = slots.has("card");
  const contract = useContract();
  const drive = (f0: number, s0: number, d0: number, e: (t: number) => number = EASE.snappy) =>
    ramp(f0, s0, d0, contractEasing(contract, e));
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const bodyFont = contractFont(contract, palette, "body", language);
  const accent = `rgb(${hexToRgb(palette.accent)})`;

  const title = data?.title || "Breakout Growth";
  const rawValues =
    Array.isArray(data?.values) && data.values.length >= 2
      ? data.values.map((v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 1))
      : [10, 22, 34, 48, 62, 210];
  const rawLabels =
    Array.isArray(data?.labels) && data.labels.length >= rawValues.length
      ? data.labels.slice(0, rawValues.length)
      : rawValues.map((_, i) => `P${i + 1}`);
  const unit = data?.unit;
  const valueText = data?.valueText || formatTick(rawValues[rawValues.length - 1]);
  const note = data?.note;

  const { width: W, height: H } = DIMENSIONS[aspect];
  const safe = getSafeArea(aspect);
  const isPortrait = aspect === "9:16";
  const safeW = safe.x1 - safe.x0;
  const titleSize = Math.min(isPortrait ? 72 : 92, (safeW * 0.94) / Math.max(4, visualWidth(title)));
  const tickSize = isPortrait ? 28 : 32;
  const tickW = isPortrait ? 120 : 150;
  const X0 = safe.x0 + tickW;
  const X1 = safe.x1 - (isPortrait ? 20 : 30);
  const BASE = safe.y1 - tickSize - 26;
  const CEIL = safe.y0 + (isPortrait ? 330 : 220);
  const PH = BASE - CEIL;
  const SHOCK_TOP = Math.max(safe.y0 + titleSize * 0.4, CEIL - SHOCK_OVER * PH);

  const N = rawValues.length;
  const hist = rawValues.slice(0, -1);
  const last = rawValues[N - 1];
  const oldTop = niceUpperBound(Math.max(...hist) * 1.08);
  const newTop = niceUpperBound(Math.max(last * 1.12, oldTop * 1.25));
  const xOf = (i: number) => X0 + (i / Math.max(1, N - 1)) * (X1 - X0);

  // Timeline: historical draw -> breakout on 2nd sentence -> hang -> rescale -> callout
  const DRAW0 = f(14);
  const DRAW1 = DRAW0 + f(DRAW_FRAMES);
  const want = sentences?.[1] ? sentences[1].start * fps : DRAW1 + f(6);
  const latest = durationInFrames - f(SHOCK_FRAMES + HANG_FRAMES + RESCALE_FRAMES + 20 + HOLD_FRAMES);
  const SHOCK0 = Math.max(DRAW1 + f(6), Math.min(want, latest));
  const SHOCK1 = SHOCK0 + f(SHOCK_FRAMES);
  const WARN = SHOCK0 - f(WARN_LEAD_FRAMES);
  const BEAT = SHOCK1 + f(HANG_FRAMES);
  const RESCALE1 = BEAT + f(RESCALE_FRAMES);
  const MARK = RESCALE1 - f(2);

  const rescaleP = drive(frame, BEAT, RESCALE1 - BEAT, EASE.snappy);
  const range = mix(oldTop, newTop, rescaleP);
  const yOf = (val: number) => BASE - (val / range) * PH;

  // Historical curve
  const drawT = drive(frame, DRAW0, DRAW1 - DRAW0, EASE.swift) * Math.max(1, N - 2);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= Math.min(hist.length - 1, Math.floor(drawT)); i++) {
    pts.push([xOf(i), yOf(hist[i])]);
  }
  if (drawT < N - 2 && drawT > Math.floor(drawT)) {
    const i = Math.floor(drawT);
    const frac = drawT - i;
    pts.push([mix(xOf(i), xOf(i + 1), frac), mix(yOf(hist[i]), yOf(hist[i + 1]), frac)]);
  }
  const lineD = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

  // Breakout segment
  const shockT = drive(frame, SHOCK0, SHOCK1 - SHOCK0, EASE.shock);
  const nx = xOf(N - 2);
  const ny = yOf(hist[N - 2]);
  const topY = mix(SHOCK_TOP, yOf(last), rescaleP);
  const hx = mix(nx, X1, Math.min(1, shockT));
  const hy = mix(ny, topY, shockT);
  const shockOn = frame >= SHOCK0;
  const allPts: Array<[number, number]> = shockOn ? [...pts, [hx, hy]] : pts;
  const areaD =
    allPts.length > 1
      ? `M${allPts[0][0]},${BASE} ${allPts.map(([x, y]) => `L${x.toFixed(2)},${y.toFixed(2)}`).join(" ")} L${allPts[allPts.length - 1][0].toFixed(2)},${BASE} Z`
      : "";

  // Ceiling pierce detection
  const ny0 = BASE - (hist[N - 2] / oldTop) * PH;
  const crossX = nx + ((ny0 - CEIL) / Math.max(1, ny0 - SHOCK_TOP)) * (X1 - nx);
  let PIERCE = SHOCK1;
  for (let g = SHOCK0; g <= SHOCK1; g += 0.25) {
    if (mix(ny0, SHOCK_TOP, drive(g, SHOCK0, SHOCK1 - SHOCK0, EASE.shock)) <= CEIL) {
      PIERCE = g;
      break;
    }
  }
  const sinceP = (frame - PIERCE) / k30;
  const pierced = shockOn && hy <= CEIL + 0.5 && rescaleP < 0.02;
  const crack = sinceP >= 0 ? drive(frame, PIERCE, f(8)) * (1 - drive(frame, BEAT, f(14), EASE.smooth)) : 0;
  const kick = sinceP >= 0 && sinceP < 14 ? KICK_PX * Math.exp(-sinceP / 3.4) * Math.sin(sinceP * 1.8) : 0;

  const warn = drive(frame, WARN, f(10), EASE.out) * (1 - drive(frame, BEAT, f(12), EASE.out));
  const hang = shockOn
    ? drive(frame, SHOCK1 - f(4), f(8), EASE.out) * (1 - drive(frame, BEAT, f(14), EASE.out))
    : 0;
  const shockW = mix(12, 7, drive(frame, BEAT, f(16), EASE.out));
  const markS = drive(frame, MARK, f(12), EASE.overshoot);
  const ripple = drive(frame, MARK + f(2), f(20), EASE.out);
  const valS = drive(frame, MARK + f(4), f(14), EASE.overshoot);
  const rule = (d: number) => drive(frame, f(d), f(20));
  const cam = mix(1, PUSH, drive(frame, 0, Math.max(1, durationInFrames), EASE.smooth));

  const tickY = (i: number) => BASE - ((i + 1) / 4) * PH;
  const oldTicks = [1, 2, 3, 4].map((k) => formatTick((oldTop * k) / 4));
  const newTicks = [1, 2, 3, 4].map((k) => formatTick((newTop * k) / 4));

  const gapX = (X1 - X0) / Math.max(1, N - 1);
  const maxLabelVisual = Math.max(...rawLabels.map((s) => visualWidth(s)), 1.5);
  const labelSize = Math.max(18, Math.min(tickSize, (gapX * 0.9) / maxLabelVisual));

  const renderShard = (n: number) => {
    if (sinceP < 0 || sinceP > 32) return null;
    const t = sinceP / 32;
    const dir = n % 2 === 0 ? -1 : 1;
    const sp = [1, 0.75, 0.55][n];
    const x = crossX + dir * (18 + 190 * sp * EASE.out(t));
    const y = CEIL - (170 - n * 40) * EASE.out(t) + 300 * t * t;
    const w = [40, 30, 18][n];
    return (
      <rect
        key={n}
        x={x - w / 2}
        y={y - 2}
        width={w}
        height={4}
        fill={accent}
        opacity={1 - EASE.exit(t)}
        transform={`rotate(${dir * (240 - n * 50) * t} ${x} ${y})`}
      />
    );
  };

  // Value callout card sized via bilingual visual width
  const valFontSize = isPortrait ? 62 : 74;
  const noteFontSize = isPortrait ? 26 : 30;
  const desiredBoxW = Math.max(
    isPortrait ? 260 : 300,
    visualWidth(valueText) * valFontSize + 72,
    note ? visualWidth(note) * noteFontSize + 72 : 0,
  );
  const maxBoxW = Math.max(240, hx - safe.x0 - 52);
  const boxW = Math.min(desiredBoxW, maxBoxW);
  const boxH = note ? (isPortrait ? 132 : 144) : isPortrait ? 94 : 106;
  const boxTop = Math.max(safe.y0, Math.min(hy - boxH / 2, BASE - boxH - 10));
  const titleChars = [...title];

  return (
    <AbsoluteFill style={{ overflow: "hidden", fontFamily: bodyFont }}>
      <div style={{ position: "absolute", inset: 0, transform: `scale(${cam})`, transformOrigin: "60% 45%" }}>
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            top: safe.y0,
            width: safeW,
            fontSize: titleSize,
            fontWeight: fontWeight(contract, 900),
            color: palette.ink,
            lineHeight: 1.15,
            whiteSpace: "nowrap",
          }}
        >
          {slots.headline({
            text: title,
            fontSize: titleSize,
            color: palette.ink,
            palette,
            progress: drive(frame, f(2), f(Math.max(1, titleChars.length - 1) * 2 + 16)),
            fallback: titleChars.map((ch, i) => {
              const t = drive(frame, f(2 + i * 2), f(16), EASE.out);
              return (
                <span
                  key={i}
                  style={{
                    display: "inline-block",
                    opacity: t,
                    transform: `translateY(${((1 - t) * 0.5 * titleSize).toFixed(1)}px)`,
                  }}
                >
                  {ch === " " ? "\u00A0" : ch}
                </span>
              );
            }),
          })}
        </div>
        {unit ? (
          <div
            style={{
              position: "absolute",
              left: safe.x0,
              top: safe.y0 + titleSize * 1.2 + 8,
              fontSize: tickSize * 0.85,
              color: palette.muted,
              opacity: rule(8) * (1 - hang),
            }}
          >
            Unit: {unit}
          </div>
        ) : null}

        <div style={{ position: "absolute", inset: 0, transform: `translateY(${kick.toFixed(2)}px)` }}>
          <div style={{ position: "absolute", left: safe.x0, top: BASE - tickSize - 14, fontSize: tickSize, color: palette.muted, opacity: rule(4) }}>
            0
          </div>
          {oldTicks.map((txt, i) => {
            const sw = drive(frame, BEAT + f((3 - i) * 2), f(12));
            const isTop = i === 3;
            const bPx = blurPx(contract, 3);
            const blur =
              sw > 0.02 && sw < 0.98 && bPx > 0 ? `blur(${(Math.sin(Math.PI * sw) * bPx).toFixed(2)}px)` : undefined;
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: safe.x0,
                  top: tickY(i) - tickSize - 14,
                  width: tickW - 12,
                  height: tickSize * 1.3,
                  fontSize: tickSize,
                  opacity: rule(4 + i * 2),
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    fontWeight: isTop ? Math.round(mix(500, 800, warn)) : 500,
                    color: isTop && warn > 0.02 ? accent : palette.muted,
                    opacity: 1 - sw,
                    transform: `translateY(${(sw * 46).toFixed(2)}px)`,
                    filter: blur,
                  }}
                >
                  {txt}
                </div>
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    color: palette.muted,
                    opacity: sw,
                    transform: `translateY(${((sw - 1) * 46).toFixed(2)}px)`,
                    filter: blur,
                  }}
                >
                  {newTicks[i]}
                </div>
              </div>
            );
          })}

          {rawLabels.map((m, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: xOf(i) - gapX / 2,
                top: BASE + 16,
                width: gapX,
                textAlign: "center",
                fontSize: labelSize,
                fontWeight: i === N - 1 && shockOn ? 800 : 500,
                color: i === N - 1 && shockOn ? accent : palette.muted,
                opacity: drive(frame, f(6 + i), f(12), EASE.out),
                whiteSpace: "nowrap",
              }}
            >
              {m}
            </div>
          ))}

          <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
            <defs>
              <pattern id="chart-overflow-hatch" width={12} height={12} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1={0} y1={0} x2={0} y2={12} stroke={palette.ink} strokeOpacity={0.16} strokeWidth={2} />
              </pattern>
              <filter id="chart-overflow-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="10" />
              </filter>
            </defs>

            {[0, 1, 2].map((i) => (
              <line
                key={`g${i}`}
                x1={safe.x0}
                x2={mix(safe.x0, X1, rule(2 + i * 2))}
                y1={tickY(i)}
                y2={tickY(i)}
                stroke={palette.ink}
                strokeOpacity={0.14}
                strokeWidth={1.5}
              />
            ))}
            {[0, 1, 2, 3].map((n) => {
              const d = drive(frame, BEAT + f(1 + n * 2), f(12));
              const y = BASE - ((2 * n + 1) / 8) * PH;
              return d > 0 ? (
                <line
                  key={`d${n}`}
                  x1={safe.x0}
                  x2={mix(safe.x0, X1, d)}
                  y1={y}
                  y2={y}
                  stroke={palette.ink}
                  strokeOpacity={0.08}
                  strokeWidth={1.5}
                  strokeDasharray="2 8"
                />
              ) : null;
            })}

            {areaD ? <path d={areaD} fill="url(#chart-overflow-hatch)" /> : null}

            {slots.axis({
              x1: safe.x0,
              y1: BASE,
              x2: X1,
              y2: BASE,
              ticks: [],
              fontSize: tickSize,
              color: palette.ink,
              palette,
              progress: rule(0),
              fallback: (
                <line
                  x1={safe.x0}
                  x2={mix(safe.x0, X1, rule(0))}
                  y1={BASE}
                  y2={BASE}
                  stroke={palette.ink}
                  strokeWidth={3}
                />
              ),
            })}

            {(() => {
              const ceilColor = warn > 0.02 ? accent : palette.ink;
              const xr = mix(safe.x0, X1, rule(2));
              const gap = 26 * crack;
              const op = 0.85 + 0.15 * warn;
              if (crack <= 0.001) {
                return <line x1={safe.x0} x2={xr} y1={CEIL} y2={CEIL} stroke={ceilColor} strokeOpacity={op} strokeWidth={3} />;
              }
              return (
                <>
                  <line x1={safe.x0} x2={crossX - gap} y1={CEIL} y2={CEIL} stroke={ceilColor} strokeOpacity={op} strokeWidth={3} />
                  <line x1={crossX + gap} x2={xr} y1={CEIL} y2={CEIL} stroke={ceilColor} strokeOpacity={op} strokeWidth={3} />
                </>
              );
            })()}

            {renderShard(0)}
            {renderShard(1)}
            {renderShard(2)}

            {lineD ? (
              <path
                d={lineD}
                fill="none"
                stroke={palette.ink}
                strokeWidth={6}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}

            {pts.map(([x, y], i) =>
              i < pts.length - (drawT < N - 2 ? 1 : 0) ? (
                <circle key={i} cx={x} cy={y} r={6} fill={palette.bg} stroke={palette.ink} strokeWidth={3.5} />
              ) : null,
            )}
            {frame >= DRAW0 && frame < DRAW1 + 1 && pts.length > 0 ? (
              <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={9} fill={palette.ink} />
            ) : null}

            {frame >= WARN && frame < SHOCK0 + f(6)
              ? (() => {
                  const t = drive(frame, WARN, f(16), EASE.out);
                  return (
                    <circle
                      cx={nx}
                      cy={ny}
                      r={mix(10, 46, t)}
                      fill="none"
                      stroke={accent}
                      strokeWidth={3}
                      opacity={0.7 * (1 - t)}
                    />
                  );
                })()
              : null}

            {shockOn ? (
              <>
                {hang > 0.01 && contract.glow > 0 ? (
                  <line
                    x1={nx}
                    y1={ny}
                    x2={hx}
                    y2={hy}
                    stroke={accent}
                    strokeWidth={shockW + 16}
                    strokeLinecap="round"
                    opacity={glowStrength(contract, 0.35 * hang)}
                    filter="url(#chart-overflow-glow)"
                  />
                ) : null}
                <line x1={nx} y1={ny} x2={hx} y2={hy} stroke={accent} strokeWidth={shockW} strokeLinecap="round" />
                {markS <= 0 ? (
                  <circle cx={hx} cy={hy} r={12} fill={palette.bg} stroke={accent} strokeWidth={5} />
                ) : null}
              </>
            ) : null}

            {pierced && sinceP < 10 ? (
              <circle
                cx={crossX}
                cy={CEIL}
                r={mix(8, 70, drive(frame, PIERCE, f(10), EASE.out))}
                fill="none"
                stroke={accent}
                strokeWidth={2.5}
                opacity={0.8 * (1 - drive(frame, PIERCE, f(10), EASE.out))}
              />
            ) : null}

            {markS > 0 ? (
              <>
                {ripple < 1 ? (
                  <circle
                    cx={hx}
                    cy={hy}
                    r={mix(16, 64, ripple)}
                    fill="none"
                    stroke={accent}
                    strokeWidth={3}
                    opacity={0.6 * (1 - ripple)}
                  />
                ) : null}
                <circle cx={hx} cy={hy} r={15 * markS} fill={accent} stroke={palette.bg} strokeWidth={5 * markS} />
              </>
            ) : null}
          </svg>

          {valS > 0 ? (
            <div
              style={{
                position: "absolute",
                left: hx - 40 - boxW,
                top: boxTop,
                width: boxW,
                height: boxH,
                transform: `scale(${valS.toFixed(4)})`,
                transformOrigin: "100% 50%",
                opacity: Math.min(1, valS * 1.6),
              }}
            >
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: accent,
                  borderRadius: radius(contract, 8),
                  color: palette.bg,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  paddingLeft: 28,
                  paddingRight: 20,
                  boxShadow: dropShadow(contract, palette, { y: 18, blur: 40, spread: -12, opacity: 0.45 }),
                  ...(hasCardSlot ? { ...YIELD_CARD_STYLE, color: accent } : {}),
                }}
              >
                {slots.card({ width: boxW, height: boxH, palette, progress: Math.min(1, valS), fallback: null })}
                <div
                  style={{
                    position: hasCardSlot ? "relative" : undefined,
                    fontSize: valFontSize,
                    fontWeight: fontWeight(contract, 900),
                    lineHeight: 1.05,
                    whiteSpace: "nowrap",
                  }}
                >
                  {slots.headline({
                    text: valueText,
                    fontSize: valFontSize,
                    color: hasCardSlot ? accent : palette.bg,
                    palette,
                    seed: 2,
                    progress: Math.min(1, valS),
                    fallback: valueText,
                  })}
                </div>
                {note ? (
                  <div
                    style={{
                      position: hasCardSlot ? "relative" : undefined,
                      fontSize: noteFontSize,
                      fontWeight: fontWeight(contract, 700),
                      opacity: 0.9 * drive(frame, MARK + f(10), f(10), EASE.out),
                      marginTop: 4,
                      overflowWrap: "break-word",
                      wordBreak: "normal",
                      lineHeight: 1.2,
                    }}
                  >
                    {note}
                  </div>
                ) : null}
              </div>
              <div
                style={{
                  position: "absolute",
                  right: -10,
                  top: Math.min(boxH - 20, Math.max(10, hy - boxTop - 10)),
                  width: 20,
                  height: 20,
                  background: accent,
                  transform: "rotate(45deg)",
                }}
              />
            </div>
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export default ChartOverflow;
