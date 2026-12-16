import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  blurPx,
  contractEasing,
  contractFont,
  dropShadow,
  fontWeight,
  getSafeArea,
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const PRE = 4;
const FLING = 12;
const OVERSHOOT = 0.76;
const LAND = 0.7;
const SCRUB = 48;
const END_AT = 0.44;

export interface BeforeAfterSide {
  label: string;
  big: string;
  note?: string;
}

export interface BeforeAfterData {
  before: BeforeAfterSide;
  after: BeforeAfterSide;
  title?: string;
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
};

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.56;
  }
  return Math.max(1, u);
}

const LAYOUT = {
  "16:9": { cardW: 1420, cardH: 590, cardY: 255, bigSize: 184, labelSize: 38, noteSize: 36, titleY: 148, titleSize: 56 },
  "9:16": { cardW: 900, cardH: 800, cardY: 410, bigSize: 152, labelSize: 36, noteSize: 34, titleY: 255, titleSize: 58 },
} as const;

export const BeforeAfter: React.FC<MotionShotProps<BeforeAfterData>> = ({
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
  const seg = (s: number, d: number, ease: (t: number) => number = EASE.snappy) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const L = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const bodyFont = contractFont(contract, palette, "body", language);
  const numFont = contractFont(contract, palette, "number", language);
  const titleFont = contractFont(contract, palette, "title", language);
  const x0 = (width - L.cardW) / 2;

  const beforeSide: BeforeAfterSide = data?.before ?? { label: "BEFORE", big: "20 hrs", note: "Legacy process" };
  const afterSide: BeforeAfterSide = data?.after ?? { label: "AFTER", big: "4.5 hrs", note: "Modern workflow" };

  const tPre = Math.max(f(10), (sentences[0]?.start ?? 0.3) * fps + f(6));
  const tFling = tPre + f(PRE);
  const tLand = tFling + f(FLING);
  const tScrub = Math.max(
    tLand + f(24),
    Math.min(sentences[1] ? sentences[1].start * fps : tLand + f(30), durationInFrames - f(SCRUB + 20)),
  );

  const bounce = contract.motion.curve === "linear" ? 0 : contract.motion.bounce;
  const peak = bounce > 0 ? LAND + (OVERSHOOT - LAND) * Math.min(1, bounce) : LAND;

  let pos = 0.08 - 0.015 * seg(tPre, f(PRE), EASE.smooth);
  if (frame >= tFling) pos = 0.065 + (peak - 0.065) * seg(tFling, f(FLING), Easing.out(Easing.cubic));
  if (frame >= tLand) pos = peak + (LAND - peak) * seg(tLand, f(12), EASE.out);
  if (frame >= tScrub) pos = LAND + (END_AT - LAND) * seg(tScrub, f(SCRUB), EASE.smooth);

  const speed = frame >= tFling && frame < tLand ? ((peak - 0.065) / f(FLING)) * L.cardW : 0;
  const barX = x0 + pos * L.cardW;
  const enter = seg(0, f(14));
  const drift = 1 + 0.012 * seg(f(20), durationInFrames - f(20), EASE.smooth);

  const renderCard = (side: BeforeAfterSide, isAfter: boolean) => {
    const zoneLeft = isAfter ? 0 : END_AT * L.cardW;
    const zoneW = isAfter ? END_AT * L.cardW : (1 - END_AT) * L.cardW;
    const bigSize = Math.min(L.bigSize, Math.floor((zoneW - 72) / Math.max(2, visualUnits(side.big))));
    const noteSize = Math.min(L.noteSize, Math.floor((zoneW - 64) / Math.max(6, visualUnits(side.note || "x") * 0.65)));

    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          ...(isAfter
            ? {}
            : { filter: `grayscale(0.85) contrast(0.72) blur(${blurPx(contract, 1.5)}px)`, opacity: 0.85 }),
        }}
      >
        {isAfter ? (
          <div style={{ position: "absolute", inset: 0, borderRadius: radius(contract, 28), background: palette.bg }} />
        ) : null}
        {drawSlots.card({
          width: L.cardW,
          height: L.cardH,
          palette,
          seed: isAfter ? 2 : 1,
          progress: enter,
          fallback: (
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: radius(contract, 28),
                background: palette.surface,
                boxShadow: dropShadow(contract, palette, { y: 20, blur: 50, opacity: 0.35 }),
              }}
            />
          ),
        })}
        <div
          style={{
            position: "absolute",
            left: zoneLeft + 44,
            width: zoneW - 88,
            top: 44,
            fontSize: L.labelSize,
            fontWeight: fontWeight(contract, 700),
            color: isAfter ? palette.accent : palette.muted,
            letterSpacing: "0.08em",
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.caption({
            text: side.label,
            fontSize: L.labelSize,
            color: isAfter ? palette.accent : palette.muted,
            palette,
            progress: enter,
            seed: isAfter ? 2 : 1,
            fallback: side.label,
          })}
        </div>
        <div
          style={{
            position: "absolute",
            left: zoneLeft + 24,
            width: zoneW - 48,
            top: L.cardH * 0.31,
            textAlign: "center",
            fontFamily: numFont,
            fontSize: bigSize,
            fontWeight: fontWeight(contract, 800),
            color: isAfter ? palette.ink : palette.muted,
            lineHeight: 1.05,
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
          }}
        >
          {drawSlots.headline({
            text: side.big,
            fontSize: bigSize,
            color: isAfter ? palette.ink : palette.muted,
            palette,
            progress: enter,
            seed: isAfter ? 2 : 1,
            fallback: side.big,
          })}
        </div>
        {side.note ? (
          <div
            style={{
              position: "absolute",
              left: zoneLeft + 32,
              width: zoneW - 64,
              top: L.cardH * 0.31 + bigSize * 1.24,
              textAlign: "center",
              fontSize: noteSize,
              lineHeight: 1.25,
              fontWeight: fontWeight(contract, 520),
              color: palette.muted,
              overflowWrap: "break-word",
              wordBreak: "normal",
            }}
          >
            {drawSlots.caption({
              text: side.note,
              fontSize: noteSize,
              color: palette.muted,
              palette,
              progress: enter,
              seed: isAfter ? 2 : 1,
              fallback: side.note,
            })}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <AbsoluteFill style={{ fontFamily: bodyFont, transform: `scale(${drift.toFixed(4)})` }}>
      {data?.title ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            right: width - safe.x1,
            top: L.titleY,
            textAlign: "center",
            fontFamily: titleFont,
            fontSize: L.titleSize,
            lineHeight: 1.15,
            fontWeight: fontWeight(contract, 760),
            color: palette.ink,
            opacity: enter,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.caption({
            text: data.title,
            fontSize: L.titleSize,
            color: palette.ink,
            palette,
            progress: enter,
            fallback: data.title,
          })}
        </div>
      ) : null}

      <div
        style={{
          position: "absolute",
          left: x0,
          top: L.cardY,
          width: L.cardW,
          height: L.cardH,
          opacity: enter,
          transform: `translateY(${((1 - enter) * 30).toFixed(1)}px)`,
        }}
      >
        {renderCard(beforeSide, false)}
        <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${((1 - pos) * 100).toFixed(2)}% 0 0)` }}>
          {renderCard(afterSide, true)}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          left: barX - Math.max(1.5, strokeWidth(contract, 2)),
          top: L.cardY - 20,
          width: Math.max(3, strokeWidth(contract, 4)),
          height: L.cardH + 40,
          background: palette.ink,
          opacity: enter,
          boxShadow: dropShadow(contract, palette, { y: 0, blur: 16, opacity: 0.35 }),
        }}
      />
      <div
        style={{
          position: "absolute",
          left: barX - 34,
          top: L.cardY + L.cardH / 2 - 34,
          width: 68,
          height: 68,
          borderRadius: radius(contract, 34),
          background: palette.ink,
          color: palette.bg,
          opacity: enter,
          transform: `scaleX(${(1 + Math.min(0.5, speed / 400)).toFixed(3)})`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 28,
          fontWeight: fontWeight(contract, 700),
          boxShadow: dropShadow(contract, palette, { y: 6, blur: 18, opacity: 0.4 }),
        }}
      >
        {"< >"}
      </div>
    </AbsoluteFill>
  );
};

export default BeforeAfter;
