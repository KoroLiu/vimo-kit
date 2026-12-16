import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  contractEasing,
  contractFont,
  contractSpring,
  fontWeight,
  getSafeArea,
  glowShadow,
  strokeWidth,
  useContract,
  useDrawSlots,
  withAlpha,
  type MotionShotProps,
  type Palette,
  type StyleContract,
} from "@vimo-kit/runtime/public";

const STAGGER = 4;
const SWEEP = 12;
const OVERSHOOT = 8 / 240;
const STIFF = 120;
const POP_LAG = 32;

export interface GaugeItem {
  name: string;
  value: number;
  max?: number;
  unit?: string;
  display?: string;
}

export interface GaugeData {
  title?: string;
  gauges: GaugeItem[];
}

const EASE_SNAPPY = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_SMOOTH = Easing.bezier(0.65, 0, 0.35, 1);

function returnDamping(travel: number): number {
  const p = Math.min(0.5, OVERSHOOT / Math.max(0.02, travel));
  const lp = Math.log(p);
  return 2 * (-lp / Math.sqrt(Math.PI * Math.PI + lp * lp)) * Math.sqrt(STIFF);
}

function polarToCartesian(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const [sx, sy] = polarToCartesian(cx, cy, r, startDeg);
  const [ex, ey] = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

const DialSvg: React.FC<{
  value: number;
  width: number;
  palette: Palette;
  contract: StyleContract;
  progress: number;
}> = ({ value, width, palette, contract, progress }) => {
  const clamped = Math.max(0, Math.min(1, value));
  const h = (width * 170) / 200;
  const cx = 100;
  const cy = 106;
  const r = 78;
  const startDeg = -120;
  const endDeg = 120;
  const needleDeg = startDeg + clamped * (endDeg - startDeg);
  const [nx, ny] = polarToCartesian(cx, cy, r - 12, needleDeg);
  const [tx, ty] = polarToCartesian(cx, cy, -16, needleDeg);
  const activeEnd = startDeg + Math.max(0.001, clamped) * (endDeg - startDeg);
  const trackW = Math.max(5, strokeWidth(contract, 10));

  return (
    <svg width={width} height={h} viewBox="0 0 200 170" style={{ display: "block", overflow: "visible" }}>
      <path
        d={describeArc(cx, cy, r, startDeg, endDeg)}
        fill="none"
        stroke={withAlpha(palette.ink, 0.16)}
        strokeWidth={trackW}
        strokeLinecap="round"
      />
      {clamped > 0.005 ? (
        <path
          d={describeArc(cx, cy, r, startDeg, activeEnd)}
          fill="none"
          stroke={palette.accent}
          strokeWidth={trackW}
          strokeLinecap="round"
          opacity={progress}
        />
      ) : null}
      {Array.from({ length: 13 }, (_, idx) => {
        const deg = startDeg + (idx / 12) * (endDeg - startDeg);
        const major = idx % 3 === 0;
        const [x1, y1] = polarToCartesian(cx, cy, r - (major ? 18 : 13), deg);
        const [x2, y2] = polarToCartesian(cx, cy, r - 6, deg);
        return (
          <line
            key={idx}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={major ? palette.ink : palette.muted}
            strokeWidth={major ? 2.4 : 1.4}
            strokeLinecap="round"
            opacity={progress * (major ? 0.85 : 0.45)}
          />
        );
      })}
      <line
        x1={tx}
        y1={ty}
        x2={nx}
        y2={ny}
        stroke={palette.ink}
        strokeWidth={Math.max(2.5, strokeWidth(contract, 4.2))}
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r={8.5} fill={palette.accent} stroke={palette.bg} strokeWidth={2.5} />
    </svg>
  );
};

export const Gauge: React.FC<MotionShotProps<GaugeData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const drawSlots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width } = useVideoConfig();

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const seg = (s: number, d: number, ease: (t: number) => number = EASE_SNAPPY) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const safe = getSafeArea(aspect);
  const isPortrait = aspect === "9:16";
  const font = contractFont(contract, palette, "body", language);
  const numFont = contractFont(contract, palette, "number", language);

  const gauges = (data?.gauges?.length ? data.gauges : [{ name: "Score", value: 84, max: 100, unit: "%" }]).slice(
    0,
    3,
  );
  const count = gauges.length;
  const stacked = isPortrait && count === 3;

  const baseW = isPortrait ? 390 : 420;
  const gap = isPortrait ? 44 : 76;
  const w = stacked ? 310 : count === 1 ? Math.round(baseW * 1.25) : count === 2 && isPortrait ? 390 : baseW;
  const h = (w * 170) / 200;
  const valSize = isPortrait ? (stacked ? 72 : 84) : 92;
  const nameSize = isPortrait ? 32 : 34;
  const titleSize = isPortrait ? 58 : 64;
  const titleY = isPortrait ? 210 : 155;
  const topY = isPortrait ? (data?.title ? 340 : 300) : data?.title ? 295 : 230;

  const positions = gauges.map((_, i) => {
    if (stacked) {
      return i === 0
        ? { x: width / 2 - w / 2, y: topY }
        : {
            x: width / 2 + (i === 1 ? -1 : 1) * (w / 2 + gap / 2) - w / 2,
            y: topY + h + valSize + 150,
          };
    }
    const total = count * w + (count - 1) * gap;
    return { x: (width - total) / 2 + i * (w + gap), y: topY };
  });

  const fireAnchor = data?.title && sentences[1] ? sentences[1].start : sentences[0]?.start;
  const fireFrame = Math.max(
    f(12),
    Math.min((fireAnchor ?? 0.4) * fps + f(9), durationInFrames - f(POP_LAG + 30 + (count - 1) * STAGGER)),
  );

  const needleAt = (i: number): number => {
    const g = gauges[i];
    const target = Math.max(0, Math.min(1, g.value / (g.max ?? 100)));
    const s = fireFrame + i * f(STAGGER);
    if (frame <= s) return 0;
    if (frame <= s + f(SWEEP)) return seg(s, f(SWEEP), Easing.out(Easing.cubic));
    const k = spring({
      frame: frame - (s + f(SWEEP)),
      fps,
      config: contractSpring(contract, { stiffness: STIFF, damping: returnDamping(1 - target), mass: 1 }),
    });
    return 1 + (target - 1) * k;
  };

  const enter = seg(0, f(16));
  const titleIn = seg(f(2), f(16));
  const push = 1 + 0.02 * seg(fireFrame, durationInFrames - fireFrame, EASE_SMOOTH);

  return (
    <AbsoluteFill style={{ fontFamily: font, transform: `scale(${push.toFixed(4)})` }}>
      {data?.title ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            right: width - safe.x1,
            top: titleY,
            textAlign: "center",
            fontSize: titleSize,
            lineHeight: 1.15,
            fontFamily: contractFont(contract, palette, "title", language),
            fontWeight: fontWeight(contract, 760),
            color: palette.ink,
            opacity: titleIn,
            transform: `translateY(${((1 - titleIn) * 24).toFixed(1)}px)`,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.headline({
            text: data.title,
            fontSize: titleSize,
            color: palette.ink,
            palette,
            progress: titleIn,
            fallback: data.title,
          })}
        </div>
      ) : null}

      {gauges.map((g, i) => {
        const pos = positions[i];
        const pop = spring({
          frame: frame - (fireFrame + i * f(STAGGER) + f(POP_LAG)),
          fps,
          config: contractSpring(contract, { damping: 11, stiffness: 190 }),
        });
        const readout = g.display ?? String(Math.round(g.value));
        const nameIn = seg(f(6) + i * f(3), f(14));
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: pos.x,
              top: pos.y,
              width: w,
              opacity: enter,
              transform: `translateY(${((1 - enter) * 24).toFixed(1)}px)`,
            }}
          >
            <DialSvg value={needleAt(i)} width={w} palette={palette} contract={contract} progress={enter} />
            <div
              style={{
                marginTop: 6,
                textAlign: "center",
                minHeight: valSize * 1.05,
                fontSize: valSize,
                fontFamily: numFont,
                fontWeight: fontWeight(contract, 820),
                color: palette.accent,
                lineHeight: 1,
                fontVariantNumeric: "tabular-nums",
                textShadow: glowShadow(contract, palette.accent, 24, 0.25),
                opacity: Math.min(1, pop * 1.5),
                transform: `scale(${(0.7 + 0.3 * pop).toFixed(4)})`,
              }}
            >
              {drawSlots.headline({
                text: readout,
                fontSize: valSize,
                color: palette.accent,
                palette,
                seed: i + 1,
                progress: pop,
                fallback: readout,
              })}
              {g.unit ? (
                <span style={{ fontSize: Math.round(valSize * 0.38), marginLeft: 8, color: palette.muted }}>
                  {drawSlots.caption({
                    text: g.unit,
                    fontSize: Math.round(valSize * 0.38),
                    color: palette.muted,
                    palette,
                    seed: i + 1,
                    progress: pop,
                    fallback: g.unit,
                  })}
                </span>
              ) : null}
            </div>
            <div
              style={{
                marginTop: 18,
                textAlign: "center",
                fontSize: nameSize,
                lineHeight: 1.2,
                fontWeight: fontWeight(contract, 600),
                color: palette.muted,
                opacity: nameIn,
                overflowWrap: "break-word",
                wordBreak: "normal",
              }}
            >
              {drawSlots.caption({
                text: g.name,
                fontSize: nameSize,
                color: palette.muted,
                palette,
                seed: i + 1,
                progress: nameIn,
                fallback: g.name,
              })}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export default Gauge;
