import React, { useId } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  DIMENSIONS,
  contractEasing,
  contractFont,
  fontWeight,
  getSafeArea,
  glowStrength,
  hexToRgb,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

// Tuned timing constants (at 30fps)
const PERIOD = 50;
const SWINGS = 2.25;
const IRIS_FRAMES = 20;
const SHADOW = 0.07;
const R0 = 360;
const FLICKER = [0, 0.55, 0.15, 0.8, 0.45, 1];

export interface SpotlightRevealData {
  word: string;
  kicker?: string;
  sub?: string;
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  outCubic: Easing.bezier(0.215, 0.61, 0.355, 1),
};

const ramp = (f: number, start: number, dur: number, easing: (t: number) => number = EASE.snappy) =>
  interpolate(f, [start, start + Math.max(1e-6, dur)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const rnd = (i: number) => {
  const s = Math.sin(i * 91.7 + 13.1) * 43758.5453;
  return s - Math.floor(s);
};

function visualUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    units += /[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 1.0 : 0.62;
  }
  return Math.max(1, units);
}

export const SpotlightReveal: React.FC<MotionShotProps<SpotlightRevealData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const slots = useDrawSlots();
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");

  const word = data?.word?.trim() || "EXPONENTIAL";
  const kickerText = data?.kicker?.trim() || undefined;
  const subText = data?.sub?.trim() || undefined;

  const anim = (f0: number, s0: number, d0: number, e: (t: number) => number = EASE.snappy) =>
    ramp(f0, s0, d0, contractEasing(contract, e));

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const { width: W, height: H } = DIMENSIONS[aspect];
  const safe = getSafeArea(aspect);
  const safeW = safe.x1 - safe.x0;
  const isPortrait = aspect === "9:16";
  const inkRgb = hexToRgb(palette.ink);
  const accentRgb = hexToRgb(palette.accent);
  const bodyFont = contractFont(contract, palette, "body", language);

  const units = visualUnits(word);
  const size = Math.round(
    Math.max(isPortrait ? 64 : 80, Math.min(isPortrait ? 180 : 220, (safeW * 0.9) / (units * 1.08))),
  );
  const CX = W / 2;
  const CY = isPortrait ? safe.y0 + 420 : safe.y0 + 340;
  const AMP = Math.min(600, safeW * 0.36);
  const LAMP_Y = -160;
  const FLOOR_Y = Math.min(safe.y1 + 20, H - 200);

  // Align pendulum lock-in with the second sentence start if available
  const swingLen = f(PERIOD * SWINGS);
  const want = sentences?.[1] ? sentences[1].start * fps : f(8) + swingLen;
  const SWING_END = Math.max(
    f(8) + swingLen,
    Math.min(want, durationInFrames - f(IRIS_FRAMES + 30)),
  );
  const SWING0 = SWING_END - swingLen;
  const lampAt = Math.max(0, SWING0 - f(4));
  const on =
    frame < lampAt
      ? 0
      : frame >= lampAt + f(6)
        ? 1
        : FLICKER[Math.min(5, Math.floor((frame - lampAt) / k30))];

  const sf = Math.min(Math.max(frame, SWING0), SWING_END);
  const th = -Math.PI / 2 + (2 * Math.PI * (sf - SWING0)) / f(PERIOD);
  const env = 1 - anim(sf, SWING0 + f(PERIOD * 0.75), swingLen - f(PERIOD * 0.75), EASE.smooth);
  const u = Math.sin(th) * env;
  const x = CX + AMP * u;
  const y = CY + 26 - 44 * u * u;

  const iris = anim(frame, SWING_END, f(IRIS_FRAMES), EASE.outCubic);
  const coneFade = 1 - 0.7 * anim(frame, SWING_END, f(IRIS_FRAMES), (t) => t);
  const r0 = R0 * Math.min(1, size / 220);
  const spotRx = mix(r0, W * 0.56, iris);
  const spotRy = mix(r0 * 0.92, 480, iris);
  const breathe =
    1 + 0.04 * Math.sin(frame / 17) * anim(frame, SWING_END + f(IRIS_FRAMES), f(20), EASE.smooth);

  const spotMask = `radial-gradient(ellipse ${spotRx.toFixed(1)}px ${spotRy.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px, #000 0%, rgba(0,0,0,0.92) 42%, rgba(0,0,0,0.35) 72%, transparent 100%)`;
  const maskStyle: React.CSSProperties = { WebkitMaskImage: spotMask, maskImage: spotMask };

  const topHalf = 40;
  const poolHalf = mix(r0 * 1.05, W * 0.68, iris);
  const coneBottom = y + mix(r0 * 0.8, 420, iris);
  const cone = `${CX - topHalf},${LAMP_Y} ${CX + topHalf},${LAMP_Y} ${x + poolHalf},${coneBottom} ${x - poolHalf},${coneBottom}`;

  const motes = Array.from({ length: 56 }, (_, i) => {
    const drift = ((frame * (0.35 + rnd(i + 200) * 0.5)) % 160) / 160;
    const uu = (rnd(i) + 1 - drift * 0.4) % 1;
    const yy = mix(LAMP_Y + 120, coneBottom - 40, uu);
    const k = (yy - LAMP_Y) / Math.max(1, coneBottom - LAMP_Y);
    const xx =
      mix(CX, x, k) +
      (rnd(i + 100) - 0.5) * mix(topHalf, poolHalf, k) * 1.6 +
      Math.sin(frame / 23 + i) * 7;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(frame / (11 + rnd(i + 400) * 9) + i));
    return { xx, yy, r: 0.9 + rnd(i + 300) * 1.8, a: (0.16 + rnd(i + 500) * 0.4) * tw };
  });

  const kickerP = anim(frame, SWING_END + f(7), f(22));
  const subP = anim(frame, SWING_END + f(13), f(22));

  const isDark = contract.tone === "dark";
  const glow = glowStrength(contract, 1);
  const curtain =
    (isDark
      ? `repeating-linear-gradient(90deg, rgba(0,0,0,0.55) 0px, rgba(0,0,0,0) 46px, rgba(${inkRgb},0.10) 70px, rgba(0,0,0,0) 96px, rgba(0,0,0,0.55) 132px),` +
        `repeating-linear-gradient(90deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0.3) 210px, rgba(0,0,0,0) 330px),`
      : `repeating-linear-gradient(90deg, rgba(${inkRgb},0) 0px, rgba(${inkRgb},0.10) 70px, rgba(${inkRgb},0) 132px),`) +
    `linear-gradient(180deg, ${palette.bg} 0%, ${palette.surface} 55%, ${palette.surface} 100%)`;

  const renderCurtain = (opacity: number) => (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        height: FLOOR_Y,
        backgroundImage: curtain,
        opacity,
      }}
    />
  );

  const renderWord = (color: string, style?: React.CSSProperties) => (
    <div
      style={{
        position: "absolute",
        left: safe.x0,
        width: safeW,
        top: CY - size * 0.6,
        height: size * 1.2,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      <div
        style={{
          fontFamily: bodyFont,
          fontSize: size,
          fontWeight: fontWeight(contract, 900),
          letterSpacing: "0.06em",
          lineHeight: 1,
          color,
          whiteSpace: "nowrap",
        }}
      >
        {slots.headline({
          text: word,
          fontSize: size,
          color,
          palette,
          progress: 1,
          fallback: word,
        })}
      </div>
    </div>
  );

  const kickerSize = isPortrait ? 26 : 30;
  const subSize = isPortrait ? 36 : 42;

  return (
    <AbsoluteFill style={{ overflow: "hidden", fontFamily: bodyFont }}>
      {renderCurtain(0.16)}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse 30% 22% at 50% 0%, rgba(${inkRgb},0.08) 0%, rgba(${inkRgb},0) 100%)`,
        }}
      />
      <div style={{ position: "absolute", inset: 0, opacity: on * breathe, ...maskStyle }}>
        {renderCurtain(0.95)}
      </div>

      {isDark ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: FLOOR_Y,
            bottom: 0,
            background: "rgba(0,0,0,0.45)",
          }}
        />
      ) : null}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: FLOOR_Y,
          height: 2,
          background: `linear-gradient(90deg, transparent, rgba(${inkRgb},0.14), transparent)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: on * coneFade * 0.9,
          background: `radial-gradient(ellipse ${(poolHalf * 0.9).toFixed(0)}px 70px at ${x.toFixed(1)}px ${FLOOR_Y + 60}px, rgba(${inkRgb},0.2) 0%, rgba(${inkRgb},0.05) 55%, rgba(${inkRgb},0) 100%)`,
        }}
      />

      {renderWord(palette.ink, { opacity: SHADOW })}

      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: on * coneFade * Math.min(1, glow),
          display: glow > 0 ? undefined : "none",
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <defs>
            <linearGradient
              id={`beam-${uid}`}
              x1="0"
              y1={LAMP_Y}
              x2="0"
              y2={coneBottom}
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0" stopColor={palette.ink} stopOpacity="0.24" />
              <stop offset="0.6" stopColor={palette.ink} stopOpacity="0.06" />
              <stop offset="1" stopColor={palette.ink} stopOpacity="0" />
            </linearGradient>
            <filter id={`soft-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="18" />
            </filter>
            <clipPath id={`clip-${uid}`}>
              <polygon points={cone} />
            </clipPath>
          </defs>
          <polygon points={cone} fill={`url(#beam-${uid})`} filter={`url(#soft-${uid})`} />
          <g clipPath={`url(#clip-${uid})`}>
            {motes.map((m, i) => (
              <circle key={i} cx={m.xx} cy={m.yy} r={m.r} fill={palette.ink} opacity={m.a} />
            ))}
          </g>
        </svg>
      </div>

      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: on * mix(1, 0.55, iris) * breathe,
          background: `radial-gradient(ellipse ${(spotRx * 1.2).toFixed(0)}px ${(spotRy * 1.1).toFixed(0)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px, rgba(${inkRgb},0.14) 0%, rgba(${inkRgb},0.06) 48%, rgba(${inkRgb},0) 100%)`,
        }}
      />
      <div style={{ position: "absolute", inset: 0, opacity: on, ...maskStyle }}>
        {glow > 0
          ? renderWord(palette.ink, { filter: "blur(16px)", opacity: 0.5 * Math.min(1, glow) })
          : null}
        {renderWord(palette.ink)}
      </div>

      {kickerText ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            width: safeW,
            top: CY - size * 0.6 - 84,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 20,
            opacity: kickerP,
            fontSize: kickerSize,
            fontWeight: fontWeight(contract, 650),
            letterSpacing: `${mix(0.42, 0.24, kickerP).toFixed(3)}em`,
            color: palette.accent,
            textAlign: "center",
          }}
        >
          <span style={{ width: mix(0, 64, kickerP), height: 1, background: `rgba(${accentRgb},0.6)`, flexShrink: 0 }} />
          <span style={{ overflowWrap: "break-word", wordBreak: "normal" }}>
            {slots.caption({
              text: kickerText,
              fontSize: kickerSize,
              color: palette.accent,
              palette,
              progress: kickerP,
              fallback: kickerText,
            })}
          </span>
          <span style={{ width: mix(0, 64, kickerP), height: 1, background: `rgba(${accentRgb},0.6)`, flexShrink: 0 }} />
        </div>
      ) : null}

      {subText ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            width: safeW,
            top: CY + size * 0.6 + 44,
            textAlign: "center",
            opacity: slots.has("caption") ? 1 : subP,
            transform: slots.has("caption") ? undefined : `translateY(${mix(18, 0, subP).toFixed(1)}px)`,
            fontSize: subSize,
            fontWeight: fontWeight(contract, 450),
            lineHeight: 1.35,
            color: palette.muted,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {slots.caption({
            text: subText,
            fontSize: subSize,
            color: palette.muted,
            palette,
            seed: 2,
            progress: subP,
            fallback: subText,
          })}
        </div>
      ) : null}

      {isDark ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse 75% 70% at 50% 45%, rgba(0,0,0,0) 36%, rgba(0,0,0,0.62) 100%)",
            pointerEvents: "none",
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

export default SpotlightReveal;
