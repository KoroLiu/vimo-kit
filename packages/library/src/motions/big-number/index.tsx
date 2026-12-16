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
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
  type Palette,
  type StyleContract,
} from "@vimo-kit/runtime/public";

const ROLL_MAX_SECONDS = 1.6;
const ROLL_SENTENCE_SHARE = 0.8;
const LABEL_IN_SECONDS = 0.4;
const NOTE_SPRING = { damping: 9, stiffness: 150 };
const NOTE_GAP_SECONDS = 0.2;
const DRIFT_PX = -24;

export interface BigNumberData {
  value: number;
  unit?: string;
  label: string;
  note?: string;
}

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.58;
  }
  return Math.max(1, u);
}

function emphasisBadgeStyle(
  contract: StyleContract,
  palette: Palette,
  bigSize: number,
): React.CSSProperties {
  switch (contract.emphasis) {
    case "invert":
      return { color: palette.bg, background: palette.ink, borderRadius: radius(contract, 14) };
    case "underline":
      return {
        color: palette.ink,
        borderBottom: `${Math.max(2, strokeWidth(contract, 8))}px solid ${palette.accent2}`,
      };
    case "circle":
      return {
        color: palette.ink,
        border: `${Math.max(2, strokeWidth(contract, 5))}px solid ${palette.accent2}`,
        borderRadius: "50%",
        padding: `${bigSize * 0.06}px ${bigSize * 0.2}px`,
      };
    default:
      return { color: palette.bg, background: palette.accent2, borderRadius: radius(contract, 14) };
  }
}

export const BigNumber: React.FC<MotionShotProps<BigNumberData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const drawSlots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;

  const value = typeof data?.value === "number" && Number.isFinite(data.value) ? data.value : 0;
  const label = data?.label ?? "KEY METRIC";
  const unit = data?.unit ?? "";
  const note = data?.note ?? "";

  const safe = getSafeArea(aspect);
  const safeW = safe.x1 - safe.x0;
  const baseBig = aspect === "9:16" ? 210 : 256;

  const decimals = Number.isInteger(value) ? 0 : 1;
  const formatNum = (n: number) =>
    n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  const rollFrames = Math.max(
    1,
    Math.round(fps * Math.min(ROLL_MAX_SECONDS, (sentences[0]?.end ?? ROLL_MAX_SECONDS) * ROLL_SENTENCE_SHARE)),
  );
  const rollProgress = interpolate(frame, [0, rollFrames], [0, 1], {
    ...CLAMP,
    easing: contractEasing(contract, Easing.out(Easing.cubic)),
  });
  const currentNum = value * rollProgress;

  const finalStr = formatNum(value);
  const numUnits = visualUnits(finalStr) + (unit ? visualUnits(unit) * 0.36 + 0.3 : 0);
  const big = Math.min(baseBig, Math.floor((safeW * 0.92) / Math.max(2.2, numUnits)));

  const labelSize = Math.min(Math.round(big * 0.23), Math.floor((safeW * 0.9) / Math.max(4, visualUnits(label))));
  const noteSize = Math.min(Math.round(big * 0.2), Math.floor((safeW * 0.85) / Math.max(4, visualUnits(note || "x"))));

  const labelIn = interpolate(frame, [0, fps * LABEL_IN_SECONDS], [0, 1], {
    ...CLAMP,
    easing: contractEasing(contract, Easing.out(Easing.cubic)),
  });

  const noteAt = sentences[1]?.start ?? rollFrames / fps + NOTE_GAP_SECONDS;
  const noteSpring = spring({
    frame: Math.max(0, Math.round((t - noteAt) * fps)),
    fps,
    config: contractSpring(contract, NOTE_SPRING),
  });
  const drift = interpolate(frame, [0, durationInFrames], [0, DRIFT_PX]);

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        padding: `0 ${safe.x0}px`,
        fontFamily: contractFont(contract, palette, "body", language),
        transform: `translateY(${drift}px)`,
      }}
    >
      <div
        style={{
          maxWidth: safeW,
          textAlign: "center",
          fontSize: labelSize,
          lineHeight: language === "zh" ? 1.25 : 1.18,
          color: palette.muted,
          opacity: drawSlots.has("caption") ? 1 : labelIn,
          letterSpacing: language === "zh" ? "0.1em" : "0.06em",
          marginBottom: 14,
          overflowWrap: "break-word",
          wordBreak: "normal",
        }}
      >
        {drawSlots.caption({
          text: label,
          fontSize: labelSize,
          color: palette.muted,
          palette,
          progress: labelIn,
          fallback: label,
        })}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "center",
          gap: Math.max(10, Math.round(big * 0.06)),
          color: palette.ink,
          maxWidth: safeW,
        }}
      >
        {drawSlots.headline({
          text: finalStr,
          fontSize: big,
          color: palette.accent,
          palette,
          progress: Math.min(1, frame / rollFrames),
          fallback: (
            <span
              style={{
                fontSize: big,
                lineHeight: 1.02,
                fontWeight: fontWeight(contract, 900),
                fontFamily: contractFont(contract, palette, "number", language),
                fontVariantNumeric: "tabular-nums",
                color: palette.accent,
                textShadow: glowShadow(contract, palette.accent, 40, 0.33),
              }}
            >
              {formatNum(currentNum)}
            </span>
          ),
        })}
        {unit ? (
          <span
            style={{
              fontSize: Math.round(big * 0.32),
              fontWeight: fontWeight(contract, 800),
              color: palette.ink,
              whiteSpace: "nowrap",
            }}
          >
            {unit}
          </span>
        ) : null}
      </div>

      {note ? (
        <div
          style={{
            marginTop: 28,
            maxWidth: safeW * 0.9,
            textAlign: "center",
            fontSize: noteSize,
            lineHeight: 1.25,
            fontWeight: fontWeight(contract, 800),
            padding: "8px 24px",
            overflowWrap: "break-word",
            wordBreak: "normal",
            ...(drawSlots.has("emphasis")
              ? { position: "relative", color: palette.ink }
              : emphasisBadgeStyle(contract, palette, big)),
            transform: `scale(${noteSpring.toFixed(4)})`,
            opacity: Math.min(1, noteSpring * 1.5),
          }}
        >
          {note}
          {drawSlots.emphasis({
            width: Math.min(safeW * 0.85, visualUnits(note) * noteSize + 48),
            height: noteSize * 1.5 + 16,
            color: palette.accent2,
            palette,
            progress: Math.min(1, noteSpring),
            fallback: null,
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export default BigNumber;
