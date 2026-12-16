import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  blurPx,
  contractEasing,
  contractFont,
  contractSpring,
  fontWeight,
  getSafeArea,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const SP = 24;
const PRE = 5;
const PRE_DEG = 3;
const SWEEP_FROM = 99;
const FLY = 20;
const WORD_EACH = 5;

export interface DialMetricData {
  nums: string[];
  hero: number;
  title: string;
  note?: string;
}

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.56;
  }
  return Math.max(0.6, u);
}

const LAYOUT = {
  "16:9": { R: 700, cx: 960, cy: 1150, num: 110, title: 138, titleY: 690, note: 38 },
  "9:16": { R: 550, cx: 540, cy: 1180, num: 92, title: 110, titleY: 890, note: 36 },
} as const;

export const DialMetric: React.FC<MotionShotProps<DialMetricData>> = ({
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
  const seg = (s: number, d: number, ease: (t: number) => number) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const L = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const safeW = safe.x1 - safe.x0;
  const numFont = contractFont(contract, palette, "number", language);
  const titleFont = contractFont(contract, palette, "title", language);
  const bodyFont = contractFont(contract, palette, "body", language);

  const nums = (data?.nums?.length ? data.nums : ["30", "20", "15", "10", "7", "5", "3"]).slice(0, 9);
  const hero = Math.max(0, Math.min(nums.length - 1, data?.hero ?? Math.floor(nums.length / 2)));
  const titleText = data?.title ?? "seconds";

  const T0 = Math.max(f(10), Math.min((sentences[0]?.start ?? 0.3) * fps + f(6), durationInFrames - f(90)));
  const sweepStart = T0 + f(PRE);
  const sweep = spring({
    frame: frame - sweepStart,
    fps,
    config: contractSpring(contract, { damping: 12, stiffness: 60 }),
  });
  const dialDeg =
    frame < sweepStart
      ? SWEEP_FROM + PRE_DEG * seg(T0, f(PRE), Easing.out(Easing.quad))
      : SWEEP_FROM * (1 - sweep);
  const settleFrame = sweepStart + f(26);
  const fly = seg(settleFrame, f(FLY), Easing.bezier(0.5, 0, 0.15, 1));
  const scatter = seg(settleFrame, f(14), Easing.out(Easing.quad));
  const enter = seg(0, f(10), Easing.out(Easing.quad));

  const heroStr = nums[hero] ?? "";
  const isLatinTitle = !/[\u3000-\u9FFF\uF900-\uFAFF]/.test(titleText);
  const tokens = isLatinTitle ? titleText.trim().split(/\s+/).filter(Boolean) : Array.from(titleText);

  const heroUnits = visualUnits(heroStr);
  const trailUnits = visualUnits(titleText);
  const gapUnits = 0.28;
  const fittedTitleSize = Math.min(L.title, Math.floor((safeW * 0.92) / Math.max(3, heroUnits + gapUnits + trailUnits)));

  const heroW = heroUnits * fittedTitleSize;
  const gapPx = fittedTitleSize * gapUnits;
  const trailW = trailUnits * fittedTitleSize;
  const rowW = heroW + gapPx + trailW;
  const rowLeft = (width - rowW) / 2;
  const slot = { x: rowLeft + heroW / 2, y: L.titleY };

  const arcPoint = (deg: number) => ({
    x: L.cx + L.R * Math.sin((deg * Math.PI) / 180),
    y: L.cy - L.R * Math.cos((deg * Math.PI) / 180),
  });

  const noteProg = seg(settleFrame + f(FLY + 10), f(16), Easing.out(Easing.cubic));

  return (
    <AbsoluteFill style={{ fontFamily: numFont }}>
      <svg width={width} height="100%" style={{ position: "absolute", inset: 0, opacity: enter * (1 - scatter * 0.8) }}>
        {Array.from({ length: 61 }, (_, i) => {
          const d = (i - 30) * 4 + (dialDeg % 4);
          if (Math.abs(d) > 75) return null;
          const a = arcPoint(d);
          const len = i % 6 === 0 ? 26 : 12;
          const k = (L.R - 90 - len) / L.R;
          return (
            <line
              key={i}
              x1={L.cx + (a.x - L.cx) * ((L.R - 90) / L.R)}
              y1={L.cy + (a.y - L.cy) * ((L.R - 90) / L.R)}
              x2={L.cx + (a.x - L.cx) * k}
              y2={L.cy + (a.y - L.cy) * k}
              stroke={palette.muted}
              strokeWidth={Math.max(1, strokeWidth(contract, 1.5))}
              opacity={0.6}
            />
          );
        })}
        <path
          d={`M ${L.cx - 12} ${L.cy - L.R - L.num * 0.75} L ${L.cx + 12} ${L.cy - L.R - L.num * 0.75} L ${L.cx} ${L.cy - L.R - L.num * 0.55} Z`}
          fill={palette.accent}
        />
      </svg>

      {nums.map((s, i) => {
        const deg = (i - hero) * SP + dialDeg;
        const isHero = i === hero;
        if (!isHero && Math.abs(deg) > 75) return null;
        const p = arcPoint(deg);
        const pos = isHero ? { x: p.x + (slot.x - p.x) * fly, y: p.y + (slot.y - p.y) * fly } : p;
        const size = isHero ? L.num + (fittedTitleSize - L.num) * fly : L.num;
        const rot = isHero ? deg * (1 - fly) : deg;
        const speed = Math.abs(
          SWEEP_FROM *
            (spring({
              frame: frame - sweepStart - 1,
              fps,
              config: contractSpring(contract, { damping: 12, stiffness: 60 }),
            }) -
              sweep),
        );
        const blurVal = isHero ? 0 : blurPx(contract, 10) * scatter + Math.min(6, speed * 0.6);

        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: pos.x - 200,
              top: pos.y - size * 0.6,
              width: 400,
              textAlign: "center",
              fontSize: size,
              fontWeight: fontWeight(contract, 800),
              lineHeight: 1.2,
              color: palette.ink,
              opacity: enter * (isHero ? 1 : 1 - scatter),
              transform: `rotate(${rot.toFixed(2)}deg)`,
              filter: blurVal > 0.3 ? `blur(${blurVal.toFixed(2)}px)` : undefined,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {drawSlots.headline({
              text: s,
              fontSize: size,
              color: palette.ink,
              palette,
              seed: i + 1,
              progress: enter,
              fallback: s,
            })}
          </div>
        );
      })}

      <div
        style={{
          position: "absolute",
          left: rowLeft + heroW + gapPx,
          top: L.titleY - fittedTitleSize * 0.6,
          height: fittedTitleSize * 1.2,
          display: "flex",
          alignItems: "center",
          gap: isLatinTitle ? Math.round(fittedTitleSize * 0.24) : 0,
          fontFamily: titleFont,
          fontSize: fittedTitleSize,
          fontWeight: fontWeight(contract, 800),
          lineHeight: 1.2,
          whiteSpace: "nowrap",
        }}
      >
        {tokens.map((tok, i) => {
          const a = seg(settleFrame + f(FLY - 6) + i * f(WORD_EACH), f(12), Easing.out(Easing.cubic));
          const isLast = i === tokens.length - 1;
          const color = isLast && a >= 1 ? palette.accent : palette.ink;
          return (
            <span
              key={i}
              style={{
                opacity: a,
                filter: blurPx(contract, 10) * (1 - a) > 0.2 ? `blur(${(blurPx(contract, 10) * (1 - a)).toFixed(2)}px)` : undefined,
                color,
              }}
            >
              {drawSlots.headline({
                text: tok,
                fontSize: fittedTitleSize,
                color,
                palette,
                seed: i + 20,
                progress: a,
                fallback: tok,
              })}
            </span>
          );
        })}
      </div>

      {data?.note ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            right: width - safe.x1,
            top: L.titleY + fittedTitleSize * 0.78,
            textAlign: "center",
            fontFamily: bodyFont,
            fontSize: L.note,
            lineHeight: 1.25,
            fontWeight: fontWeight(contract, 500),
            color: palette.muted,
            opacity: noteProg,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.caption({
            text: data.note,
            fontSize: L.note,
            color: palette.muted,
            palette,
            progress: noteProg,
            fallback: data.note,
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export default DialMetric;
