import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  blurPx,
  contractEasing,
  contractFont,
  fontWeight,
  getSafeArea,
  glowStrength,
  hexToRgb,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

// Tuned motion constants
const PUSH_SCALE = 1.06;
const MAX_SIZE_TALL = 130;
const MAX_SIZE_WIDE = 150;
const TIGHT_FROM_UNITS = 8;

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export interface TitleCardData {
  title: string;
  subtitle?: string;
}

function visualUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    units += /[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 1.0 : 0.58;
  }
  return Math.max(1, units);
}

function isCjkHeavy(text: string): boolean {
  let cjk = 0;
  const chars = Array.from(text);
  for (const ch of chars) {
    if (/[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch)) cjk++;
  }
  return chars.length > 0 && cjk / chars.length >= 0.4;
}

export const TitleCard: React.FC<MotionShotProps<TitleCardData>> = ({
  data,
  palette,
  aspect,
  language,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const title = data?.title?.trim() || "The Hidden Pattern";
  const subtitle = data?.subtitle?.trim() || undefined;

  const safe = getSafeArea(aspect);
  const safeW = safe.x1 - safe.x0;
  const isPortrait = aspect === "9:16";

  const push = interpolate(frame, [0, Math.max(1, durationInFrames)], [1, PUSH_SCALE], CLAMP);

  const units = visualUnits(title);
  const cjkMode = isCjkHeavy(title);
  const letterGap = cjkMode ? (units > TIGHT_FROM_UNITS ? 8 : 22) : units > 12 ? 1 : 3;
  const maxFont = isPortrait ? MAX_SIZE_TALL : MAX_SIZE_WIDE;
  const rawFit = Math.floor((safeW * 0.94 - Math.max(0, units - 1) * letterGap) / units);
  const fontSize = Math.max(isPortrait ? 44 : 52, Math.min(maxFont, rawFit));

  const titleFont = contractFont(contract, palette, "title", language);
  const bodyFont = contractFont(contract, palette, "body", language);
  const inkRgb = hexToRgb(palette.ink);
  const accentRgb = hexToRgb(palette.accent);
  const subColor = `rgba(${inkRgb},0.8)`;

  const chars = Array.from(title);
  const charStep = Math.max(1.5, Math.min(5, (fps * 0.9) / Math.max(1, chars.length)));
  const charDur = fps * 1.2;
  const headlineProgress = interpolate(
    frame,
    [0, Math.max(1, (chars.length - 1) * charStep + charDur)],
    [0, 1],
    CLAMP,
  );

  const line = interpolate(frame, [fps * 0.8, fps * 1.8], [0, 1], {
    ...CLAMP,
    easing: contractEasing(contract, Easing.inOut(Easing.cubic)),
  });
  const sub = interpolate(frame, [fps * 1.6, fps * 2.4], [0, 1], CLAMP);
  const subSize = isPortrait ? 30 : 32;
  const blurMax = blurPx(contract, 14);
  const glowOpacity = +glowStrength(contract, 0.45).toFixed(3);
  const titleWeight = fontWeight(contract, 700);
  const ruleWidth = Math.min(520, safeW * 0.62);

  return (
    <AbsoluteFill style={{ transform: `scale(${push})`, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: safe.x0,
          top: safe.y0,
          width: safeW,
          height: safe.y1 - safe.y0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        <div style={{ maxWidth: safeW, overflowWrap: "break-word", wordBreak: "normal" }}>
          {slots.headline({
            text: title,
            fontSize,
            color: palette.ink,
            palette,
            progress: headlineProgress,
            fallback: (
              <div
                style={{
                  display: "inline-flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  alignItems: "baseline",
                  rowGap: Math.round(fontSize * 0.16),
                  lineHeight: 1.15,
                  letterSpacing: cjkMode ? undefined : `${letterGap}px`,
                }}
              >
                {chars.map((ch, i) => {
                  const start = i * charStep;
                  const p = interpolate(frame, [start, start + charDur], [0, 1], {
                    ...CLAMP,
                    easing: contractEasing(contract, Easing.out(Easing.cubic)),
                  });
                  const b = (1 - p) * blurMax;
                  return (
                    <span
                      key={i}
                      style={{
                        display: "inline-block",
                        marginLeft: cjkMode && i > 0 ? letterGap : 0,
                        fontFamily: titleFont,
                        fontWeight: titleWeight,
                        fontSize,
                        color: palette.ink,
                        opacity: p,
                        filter: b > 0.2 ? `blur(${b.toFixed(2)}px)` : undefined,
                        transform: `translateY(${((1 - p) * 18).toFixed(2)}px)`,
                        textShadow:
                          contract.glow > 0
                            ? `0 0 ${(30 * p).toFixed(1)}px rgba(${accentRgb},${glowOpacity})`
                            : "none",
                      }}
                    >
                      {ch === " " ? "\u00A0" : ch}
                    </span>
                  );
                })}
              </div>
            ),
          })}
        </div>

        <div
          style={{
            marginTop: 28,
            width: ruleWidth * line,
            height: Math.max(1, strokeWidth(contract, 1.5)),
            background: `linear-gradient(90deg, transparent, ${palette.ink}, transparent)`,
          }}
        />

        {subtitle ? (
          <div
            style={{
              marginTop: 18,
              maxWidth: safeW * 0.9,
              opacity: slots.has("caption") ? 1 : sub,
              fontFamily: bodyFont,
              fontSize: subSize,
              fontWeight: fontWeight(contract, 500),
              color: subColor,
              letterSpacing: cjkMode ? "0.1em" : "0.04em",
              lineHeight: 1.35,
              overflowWrap: "break-word",
              wordBreak: "normal",
            }}
          >
            {slots.caption({
              text: subtitle,
              fontSize: subSize,
              color: palette.ink,
              palette,
              progress: sub,
              fallback: subtitle,
            })}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export default TitleCard;
