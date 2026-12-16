import React, { useId } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  blurPx,
  contractEasing,
  contractFont,
  fontWeight,
  getSafeArea,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

// Tuned timing constants (at 30fps)
const LAND_FRAMES = 22;
const LINE2_LAG = 4;
const MARK_AT = 32;
const MARK_FRAMES = 10;
const PUSH = 1.015;

export interface MarkerHeadlineData {
  title: string;
  mark: string;
  sub?: string;
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
};

const ramp = (f: number, start: number, dur: number, easing: (t: number) => number = EASE.snappy) =>
  interpolate(f, [start, start + Math.max(1e-6, dur)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STROKE_LEN = 252;
const STROKE_PATH = (() => {
  const rand = mulberry32(77);
  const N = 40;
  const wob = Array.from({ length: N + 1 }, () => rand() - 0.5);
  const top: string[] = [];
  const bot: string[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = t * STROKE_LEN;
    const mid = 19 - t * 9 + Math.sin(t * Math.PI * 1.6 + 0.4) * 2.6 + wob[i] * 1.6;
    const w = Math.max(
      2.2,
      14 +
        Math.sin(t * Math.PI) * 6 -
        Math.max(0, t - 0.86) * 46 -
        Math.max(0, 0.06 - t) * 70 +
        wob[i] * 3,
    );
    top.push(`${x.toFixed(1)},${(mid - w / 2).toFixed(1)}`);
    bot.push(`${x.toFixed(1)},${(mid + w / 2).toFixed(1)}`);
  }
  return `M${top.join("L")}L${bot.reverse().join("L")}Z`;
})();

function visualUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    units += /[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 1.0 : 0.58;
  }
  return Math.max(1, units);
}

export const MarkerHeadline: React.FC<MotionShotProps<MarkerHeadlineData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");

  const title = data?.title?.trim() || "Never Underestimate Doubling";
  const rawMark = data?.mark?.trim() || "";
  const sub = data?.sub?.trim() || undefined;

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const anim = (f0: number, s0: number, d0: number, e: (t: number) => number = EASE.snappy) =>
    ramp(f0, s0, d0, contractEasing(contract, e));

  const safe = getSafeArea(aspect);
  const isPortrait = aspect === "9:16";
  const safeW = safe.x1 - safe.x0;
  const units = visualUnits(title);
  const size = Math.round(
    Math.max(isPortrait ? 52 : 60, Math.min(isPortrait ? 104 : 118, (safeW * 0.92) / units)),
  );

  // Locate target keyword in title (fallback to case-insensitive match, then whole title)
  let at = rawMark ? title.indexOf(rawMark) : -1;
  if (at < 0 && rawMark) {
    at = title.toLowerCase().indexOf(rawMark.toLowerCase());
  }
  const [pre, mk, post] =
    at >= 0 && rawMark
      ? [title.slice(0, at), title.slice(at, at + rawMark.length), title.slice(at + rawMark.length)]
      : ["", title, ""];

  const lineStyle = (delay: number): React.CSSProperties => {
    const e = anim(frame, f(delay), f(LAND_FRAMES));
    const b = blurPx(contract, 8);
    return {
      opacity: Math.min(1, e * 1.4),
      transform: `translateY(${((1 - e) * 36).toFixed(2)}px)`,
      filter: e < 0.999 && b > 0 ? `blur(${((1 - e) * b).toFixed(2)}px)` : undefined,
    };
  };

  const want = sentences?.[1] ? sentences[1].start * fps : f(MARK_AT);
  const markAt = Math.max(f(MARK_AT), Math.min(want, durationInFrames - f(MARK_FRAMES + 20)));
  const draw = interpolate(frame, [markAt, markAt + f(MARK_FRAMES)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const drawE = 1 - Math.pow(1 - draw, 2.2);
  const push = 1 + (PUSH - 1) * anim(frame, 0, Math.max(1, durationInFrames), EASE.smooth);

  // Split headline progress across pre / mark / post segments for style-provided headline brushes
  const titleProgress = anim(frame, 0, f(LAND_FRAMES));
  const segLens = [pre, mk, post].map((x) => Array.from(x).length);
  const totalLen = Math.max(1, segLens[0] + segLens[1] + segLens[2]);
  const renderSegment = (text: string, idx: number) => {
    if (!text) return null;
    const startFrac = segLens.slice(0, idx).reduce((a, b) => a + b, 0) / totalLen;
    const p = Math.max(0, Math.min(1, (titleProgress - startFrac) / (segLens[idx] / totalLen)));
    return slots.headline({
      text,
      fontSize: size,
      color: palette.ink,
      palette,
      seed: idx + 1,
      progress: p,
      fallback: text,
    });
  };

  const bodyFont = contractFont(contract, palette, "body", language);
  const subSize = isPortrait ? 36 : 42;
  const markVisualWidth = visualUnits(mk) * size;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: safe.x0,
          top: safe.y0,
          width: safeW,
          height: safe.y1 - safe.y0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transform: `scale(${push})`,
        }}
      >
        <div
          style={{
            fontFamily: bodyFont,
            fontWeight: fontWeight(contract, 800),
            fontSize: size,
            color: palette.ink,
            textAlign: "center",
            lineHeight: 1.18,
            letterSpacing: "0.02em",
            maxWidth: safeW,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          <div style={{ ...(slots.has("headline") ? {} : lineStyle(0)) }}>
            {renderSegment(pre, 0)}
            <span style={{ position: "relative", display: "inline-block" }}>
              {renderSegment(mk, 1)}
              {slots.has("emphasis")
                ? slots.emphasis({
                    width: markVisualWidth,
                    height: size * 1.15,
                    color: palette.accent,
                    palette,
                    progress: drawE,
                    fallback: null,
                  })
                : null}
              <svg
                width={STROKE_LEN}
                height={44}
                viewBox={`0 0 ${STROKE_LEN} 44`}
                preserveAspectRatio="none"
                style={{
                  position: "absolute",
                  left: -size * 0.1,
                  bottom: -size * 0.17,
                  width: `calc(100% + ${size * 0.2}px)`,
                  height: size * 0.37,
                  overflow: "visible",
                  pointerEvents: "none",
                }}
              >
                <defs>
                  <clipPath id={`r${uid}`}>
                    <rect x={0} y={-20} width={drawE * (STROKE_LEN + 6)} height={84} />
                  </clipPath>
                  <filter
                    id={`d${uid}`}
                    x="-5%"
                    y="-40%"
                    width="110%"
                    height="180%"
                    colorInterpolationFilters="sRGB"
                  >
                    <feTurbulence
                      type="fractalNoise"
                      baseFrequency="0.09 0.5"
                      numOctaves={2}
                      seed={7}
                      result="warp"
                    />
                    <feDisplacementMap
                      in="SourceGraphic"
                      in2="warp"
                      scale={1.8}
                      xChannelSelector="R"
                      yChannelSelector="G"
                      result="rough"
                    />
                    <feTurbulence
                      type="fractalNoise"
                      baseFrequency="0.035 0.9"
                      numOctaves={2}
                      seed={19}
                      result="grain"
                    />
                    <feColorMatrix
                      in="grain"
                      type="matrix"
                      values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -16 11.4"
                      result="holes"
                    />
                    <feComposite in="rough" in2="holes" operator="in" />
                  </filter>
                </defs>
                {draw > 0 && !slots.has("emphasis") && (
                  <g clipPath={`url(#r${uid})`}>
                    <path
                      d={STROKE_PATH}
                      fill={palette.accent}
                      fillOpacity={0.94}
                      filter={`url(#d${uid})`}
                    />
                  </g>
                )}
              </svg>
            </span>
            {renderSegment(post, 2)}
          </div>
          {sub ? (
            <div
              style={{
                ...(slots.has("caption") ? {} : lineStyle(LINE2_LAG)),
                marginTop: size * 0.48,
                fontSize: subSize,
                fontWeight: fontWeight(contract, 500),
                color: palette.muted,
                letterSpacing: "0.02em",
                lineHeight: 1.35,
                whiteSpace: "normal",
                maxWidth: safeW,
                overflowWrap: "break-word",
                wordBreak: "normal",
              }}
            >
              {slots.caption({
                text: sub,
                fontSize: subSize,
                color: palette.muted,
                palette,
                progress: anim(frame, f(LINE2_LAG), f(LAND_FRAMES)),
                fallback: sub,
              })}
            </div>
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export default MarkerHeadline;
