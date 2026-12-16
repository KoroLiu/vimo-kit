import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  DEFAULT_PALETTE,
  FONT_STACKS,
  Subtitle,
  blurPx,
  contractEasing,
  fontWeight,
  glowStrength,
  markSubtitleHighlight,
  useContract,
  useDrawSlots,
  type Palette,
  type SubtitleProps,
} from "@vimo-kit/runtime/public";

export { Subtitle, markSubtitleHighlight, type SubtitleProps };

export interface TitleCardProps {
  title: string;
  en?: string;
  subtitle?: string;
  color?: string;
  /** Font weight, defaults to 300; use 800-900 for bold display titles. */
  weight?: number;
  fontSize?: number;
  /** Glow RGB triplet string, e.g. "232,194,122". */
  glow?: string;
  /** Letter spacing gap in pixels between characters. */
  gap?: number;
  /** CSS font-family stack. */
  font?: string;
  /** Subtitle text color. */
  subColor?: string;
  /** Active palette used by DrawSlots headline/caption renderers. */
  palette?: Palette;
}

/**
 * Display title card: characters focus in from soft blur, followed by an expanding rule
 * and subtitle. Respects StyleContract typography/glow/blur and DrawSlots headline/caption.
 */
export const TitleCard: React.FC<TitleCardProps> = ({
  title,
  en,
  subtitle,
  color = "#F2E3C0",
  weight = 300,
  fontSize = 140,
  glow = "232,194,122",
  gap = 36,
  font = FONT_STACKS.serif,
  subColor = "rgba(242,237,228,0.8)",
  palette = DEFAULT_PALETTE,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const chars = Array.from(title);
  const line = interpolate(frame, [fps * 0.8, fps * 1.8], [0, 1], {
    ...CLAMP,
    easing: contractEasing(contract, Easing.inOut(Easing.cubic)),
  });
  const sub = interpolate(frame, [fps * 1.6, fps * 2.4], [0, 1], CLAMP);
  const headlineProgress = interpolate(
    frame,
    [0, Math.max(1, (chars.length - 1) * 5 + fps * 1.2)],
    [0, 1],
    CLAMP,
  );

  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      {slots.headline({
        text: title,
        fontSize,
        color,
        palette,
        progress: headlineProgress,
        fallback: (
          <div style={{ display: "flex", gap }}>
            {chars.map((ch, i) => {
              const start = i * 5;
              const p = interpolate(frame, [start, start + fps * 1.2], [0, 1], {
                ...CLAMP,
                easing: contractEasing(contract, Easing.out(Easing.cubic)),
              });
              return (
                <span
                  key={i}
                  style={{
                    fontFamily: font,
                    fontWeight: fontWeight(contract, weight),
                    fontSize,
                    color,
                    opacity: p,
                    filter: `blur(${(1 - p) * blurPx(contract, 14)}px)`,
                    transform: `translateY(${(1 - p) * 18}px)`,
                    textShadow:
                      contract.glow > 0
                        ? `0 0 ${30 * p}px rgba(${glow},${+glowStrength(contract, 0.45).toFixed(3)})`
                        : "none",
                  }}
                >
                  {ch}
                </span>
              );
            })}
          </div>
        ),
      })}
      <div
        style={{
          marginTop: 28,
          width: 520 * line,
          height: 1,
          background: `linear-gradient(90deg, transparent, ${color}, transparent)`,
        }}
      />
      {en ? (
        <div
          style={{
            marginTop: 18,
            opacity: sub,
            fontFamily: "Georgia, serif",
            letterSpacing: "0.5em",
            fontSize: 20,
            color: "rgba(242,227,192,0.7)",
          }}
        >
          {en}
        </div>
      ) : null}
      {subtitle ? (
        <div
          style={{
            marginTop: 14,
            opacity: slots.has("caption") ? 1 : sub,
            fontFamily: font,
            fontSize: 30,
            color: subColor,
            letterSpacing: "0.1em",
          }}
        >
          {slots.caption({
            text: subtitle,
            fontSize: 30,
            color: palette.ink,
            palette,
            progress: sub,
            fallback: subtitle,
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export interface CountUpProps {
  from?: number;
  to: number;
  frames?: number;
  format?: (n: number) => string;
  style?: React.CSSProperties;
}

/** Smoothly counts a number from `from` to `to` using contract easing and tabular numerals. */
export const CountUp: React.FC<CountUpProps> = ({ from = 0, to, frames, format, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const contract = useContract();
  const n = interpolate(frame, [0, frames ?? fps * 1.5], [from, to], {
    ...CLAMP,
    easing: contractEasing(contract, Easing.out(Easing.cubic)),
  });
  const text = format ? format(n) : Math.round(n).toLocaleString("en-US");
  return <span style={{ fontVariantNumeric: "tabular-nums", ...style }}>{text}</span>;
};
