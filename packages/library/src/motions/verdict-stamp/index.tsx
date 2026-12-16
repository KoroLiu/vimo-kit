import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  contractEasing,
  contractFont,
  contractSpring,
  dropShadow,
  fontWeight,
  getSafeArea,
  hexToRgb,
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const STAMP_SPRING = { damping: 7, stiffness: 160 };
const SHAKE_FRAMES = 6;
const SHAKE_PX = 6;
const LEAD_IN_SECONDS = 0.5;
const LEAD_DIM = 0.55;
const STAMP_AT_FALLBACK_SECONDS = 1.2;
const STAMP_AT_FALLBACK_SHARE = 0.4;

export interface VerdictStampData {
  lead: string;
  stamp: string;
}

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.62;
  }
  return Math.max(1, u);
}

export const VerdictStamp: React.FC<MotionShotProps<VerdictStampData>> = ({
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

  const safe = getSafeArea(aspect);
  const safeW = safe.x1 - safe.x0;
  const isPortrait = aspect === "9:16";

  const lead = data?.lead ?? "The claim under review";
  const stamp = data?.stamp ?? "VERIFIED";

  const stampAt =
    sentences[1]?.start ?? Math.min(STAMP_AT_FALLBACK_SECONDS, (durationInFrames / fps) * STAMP_AT_FALLBACK_SHARE);
  const stampFrame = Math.round(stampAt * fps);
  const k = spring({
    frame: Math.max(0, frame - stampFrame),
    fps,
    config: contractSpring(contract, STAMP_SPRING),
  });

  const leadIn = interpolate(frame, [0, fps * LEAD_IN_SECONDS], [0, 1], {
    ...CLAMP,
    easing: contractEasing(contract, Easing.out(Easing.cubic)),
  });
  const shake =
    frame >= stampFrame && frame < stampFrame + SHAKE_FRAMES ? Math.sin(frame * 3) * SHAKE_PX : 0;

  const baseStampSize = isPortrait ? 168 : 204;
  const stampSize = Math.min(baseStampSize, Math.floor((safeW * 0.78) / Math.max(2.4, visualUnits(stamp))));
  const leadSize = isPortrait ? 50 : 60;
  const useStyleStamp = drawSlots.has("headline") || drawSlots.has("card");
  const stampScale = interpolate(k, [0, 1], [2.6, 1]);
  const stampOpacity = Math.min(1, k * 2);

  const styledSize = Math.round(stampSize * 0.84);
  const styledW = Math.min(safeW * 0.9, visualUnits(stamp) * styledSize * 1.15 + styledSize * 0.9);
  const styledH = styledSize * 1.62;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        fontFamily: contractFont(contract, palette, "body", language),
        transform: `translateX(${shake.toFixed(1)}px)`,
      }}
    >
      <div
        style={{
          position: "absolute",
          top: isPortrait ? "26%" : "21%",
          left: safe.x0,
          right: safe.x0,
          fontSize: leadSize,
          lineHeight: 1.22,
          fontWeight: fontWeight(contract, 700),
          color: palette.ink,
          opacity: (drawSlots.has("caption") ? 1 : leadIn) * interpolate(k, [0, 1], [1, LEAD_DIM]),
          transform: drawSlots.has("caption") ? undefined : `translateY(${((1 - leadIn) * 20).toFixed(1)}px)`,
          textAlign: "center",
          overflowWrap: "break-word",
          wordBreak: "normal",
        }}
      >
        {drawSlots.caption({
          text: lead,
          fontSize: leadSize,
          color: palette.ink,
          palette,
          progress: leadIn,
          fallback: lead,
        })}
      </div>

      {frame >= stampFrame ? (
        useStyleStamp ? (
          <div
            style={{
              position: "absolute",
              top: "45%",
              transform: `scale(${stampScale.toFixed(4)}) rotate(-4deg)`,
              opacity: stampOpacity,
            }}
          >
            <div
              style={{
                position: "relative",
                width: styledW,
                height: styledH,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {drawSlots.card({
                width: styledW,
                height: styledH,
                palette,
                progress: Math.max(0, Math.min(1, k)),
                fallback: null,
              })}
              <div style={{ position: "relative" }}>
                {drawSlots.headline({
                  text: stamp,
                  fontSize: styledSize,
                  color: palette.accent,
                  palette,
                  progress: Math.max(0, Math.min(1, k)),
                  fallback: stamp,
                })}
              </div>
            </div>
          </div>
        ) : (
          <div
            style={{
              position: "absolute",
              top: "44%",
              transform: `scale(${stampScale.toFixed(4)}) rotate(-5deg)`,
              opacity: stampOpacity,
              padding: `${Math.round(stampSize * 0.14)}px ${Math.round(stampSize * 0.32)}px`,
              border: `${Math.max(4, strokeWidth(contract, 9))}px solid ${palette.accent3}`,
              borderRadius: radius(contract, 18),
              background: `rgba(${hexToRgb(palette.accent3)},0.12)`,
              boxShadow: dropShadow(contract, palette, { y: 18, blur: 40, opacity: 0.35 }),
              fontFamily: contractFont(contract, palette, "title", language),
              fontSize: stampSize,
              lineHeight: 1.05,
              fontWeight: fontWeight(contract, 900),
              letterSpacing: language === "zh" ? "0.08em" : "0.06em",
              color: palette.accent3,
              textAlign: "center",
              whiteSpace: "nowrap",
            }}
          >
            {stamp}
          </div>
        )
      ) : null}
    </AbsoluteFill>
  );
};

export default VerdictStamp;
