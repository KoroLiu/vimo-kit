import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  contractEasing,
  contractFont,
  fontWeight,
  getSafeArea,
  radius,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const POINT_IN_SECONDS = 0.45;
const SLIDE_PX = 40;
const DIM_OPACITY = 0.45;
const TITLE_IN_SECONDS = 0.4;
const FIRST_AT_SECONDS = 0.3;

export type BulletPointsData = {
  title?: string;
  points: string[];
};

const visualUnits = (text: string): number => {
  let units = 0;
  for (const ch of text) {
    units += /[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 1.0 : 0.58;
  }
  return Math.max(1, units);
};

export const BulletPoints: React.FC<MotionShotProps<BulletPointsData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
  seconds,
}) => {
  const contract = useContract();
  const draw = useDrawSlots();
  const hasCaptionSlot = draw.has("caption");
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const safe = getSafeArea(aspect);

  const points =
    Array.isArray(data?.points) && data.points.length > 0
      ? data.points.slice(0, 4)
      : ["First key point", "Second key point", "Third key point"];
  const title = data?.title?.trim() || undefined;
  const n = points.length;

  const safeSentences = Array.isArray(sentences) ? sentences : [];
  const revealAt = points.map(
    (_, i) => safeSentences[i]?.start ?? FIRST_AT_SECONDS + (i * Math.max(1, seconds - 1)) / n,
  );
  const current = revealAt.filter((s) => t >= s).length - 1;

  const maxUnits = Math.max(...points.map(visualUnits));
  const baseSize = aspect === "9:16" ? 72 : 62;
  const availWidth = safe.x1 - safe.x0 - 60;
  const size = Math.max(36, Math.min(baseSize, Math.floor((availWidth / Math.max(8, maxUnits)) * 1.15)));
  const titleSize = Math.round(size * 0.65);

  const titleProgress = interpolate(t, [0, TITLE_IN_SECONDS], [0, 1], CLAMP);

  return (
    <AbsoluteFill
      style={{
        fontFamily: contractFont(contract, palette, "body", language),
        paddingTop: safe.y0,
        paddingBottom: aspect === "9:16" ? 1920 - safe.y1 : 1080 - safe.y1,
        paddingLeft: safe.x0,
        paddingRight: safe.x0,
        justifyContent: "center",
        boxSizing: "border-box",
      }}
    >
      {title ? (
        <div
          style={{
            fontSize: titleSize,
            lineHeight: 1.25,
            color: palette.muted,
            letterSpacing: language === "zh" ? "0.14em" : "0.06em",
            marginBottom: 36,
            opacity: hasCaptionSlot ? 1 : titleProgress,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {draw.caption({
            text: title,
            fontSize: titleSize,
            color: palette.muted,
            palette,
            progress: titleProgress,
            fallback: title,
          })}
        </div>
      ) : null}

      {points.map((point, i) => {
        const k = interpolate(t, [revealAt[i], revealAt[i] + POINT_IN_SECONDS], [0, 1], {
          ...CLAMP,
          easing: contractEasing(contract, Easing.out(Easing.cubic)),
        });
        const dim = i < current ? DIM_OPACITY : 1;
        const isCurrent = i === current;
        const textColor = isCurrent ? palette.ink : palette.muted;

        return (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 28,
              marginBottom: i === n - 1 ? 0 : 30,
              opacity: (hasCaptionSlot ? (k > 0 ? 1 : 0) : k) * dim,
              transform: hasCaptionSlot ? undefined : `translateX(${(1 - k) * -SLIDE_PX}px)`,
            }}
          >
            <div
              style={{
                width: 18,
                height: 18,
                marginTop: Math.round(size * 0.42),
                borderRadius: radius(contract, 9),
                background: isCurrent ? palette.accent : palette.muted,
                flex: "none",
              }}
            />
            <div
              style={{
                fontSize: size,
                lineHeight: 1.25,
                fontWeight: fontWeight(contract, 800),
                color: textColor,
                overflowWrap: "break-word",
                wordBreak: "normal",
                minWidth: 0,
              }}
            >
              {draw.caption({
                text: point,
                fontSize: size,
                color: textColor,
                palette,
                seed: i + 1,
                progress: k,
                fallback: point,
              })}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export default BulletPoints;
