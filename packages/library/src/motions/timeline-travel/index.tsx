import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  DIMENSIONS,
  YIELD_CARD_STYLE,
  blurPx,
  contractEasing,
  contractFont,
  contractSpring,
  dropShadow,
  fontWeight,
  getSafeArea,
  hexToRgb,
  joinShadows,
  overrideCardStyle,
  radius,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const GAP_FRAMES = 30.67;
const CURVE = [0, 0.055, 0.9, 1];
const POP_LEAD = 6;
const ZOOM = 1.28;
const ZOOM_FRAMES = 10;
const PARALLAX = 0.35;

export type TimelineStop = {
  label: string;
  sub?: string;
  title: string;
  desc?: string;
  metric?: string;
  far?: string;
};

export type TimelineTravelData = {
  kicker?: string;
  title?: string;
  stops: TimelineStop[];
};

const LAYOUT = {
  "16:9": { gap: 1400, axisY: 700, farTop: 210, origin: "50% 62%", cardW: 440, cardH: 292 },
  "9:16": { gap: 1000, axisY: 1080, farTop: 560, origin: "50% 56%", cardW: 430, cardH: 296 },
} as const;

const FALLBACK_STOPS: TimelineStop[] = [
  { label: "Stage 1", title: "Initial Launch", desc: "Core foundation established.", far: "01" },
  { label: "Stage 2", title: "Rapid Growth", desc: "Adoption scales across teams.", far: "02" },
  { label: "Stage 3", title: "Full Maturity", desc: "Global milestone reached.", far: "03" },
];

export const TimelineTravel: React.FC<MotionShotProps<TimelineTravelData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const draw = useDrawSlots();
  const hasCardSlot = draw.has("card");
  const hasAxisSlot = draw.has("axis");
  const hasCaptionSlot = draw.has("caption");
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const k30 = fps / 30;
  const f = (n: number) => n * k30;

  const font = contractFont(contract, palette, "body", language);
  const inkRgb = hexToRgb(palette.ink);
  const accRgb = hexToRgb(palette.accent);
  const { width: W, height: H } = DIMENSIONS[aspect];
  const safe = getSafeArea(aspect);
  const layout = LAYOUT[aspect];

  const rawStops = Array.isArray(data?.stops) && data.stops.length >= 2 ? data.stops : FALLBACK_STOPS;
  const stops = rawStops.slice(0, 5);
  const n = stops.length;

  const x0 = W / 2;
  const xs = stops.map((_, i) => x0 + i * layout.gap);
  const worldW = xs[n - 1] + W / 2;
  const cardW = layout.cardW;
  const cardH = layout.cardH;
  const stemH = 36;

  const safeSentences = Array.isArray(sentences) ? sentences : [];
  const travelLen = f(GAP_FRAMES * Math.max(1, n - 1));
  const lastCueFrame =
    safeSentences.length > 1 ? safeSentences[safeSentences.length - 1].start * fps : 0;
  const endFrame = Math.max(
    f(12) + travelLen,
    Math.min(lastCueFrame || 0, durationInFrames - f(ZOOM_FRAMES + 36)),
  );
  const startFrame = endFrame - travelLen;
  const totalDist = Math.max(1, xs[n - 1] - x0);

  const camXAt = (g: number) => {
    const t = interpolate(g, [startFrame, endFrame], [0, 1], CLAMP);
    return (
      interpolate(t, [0, 0.15, 0.88, 1], CURVE, {
        easing: contractEasing(contract, Easing.inOut(Easing.quad)),
      }) * totalDist
    );
  };

  const popOf = (x: number) => {
    for (let g = startFrame; g <= endFrame; g += 0.5) {
      if (camXAt(g) >= x - x0) return g;
    }
    return endFrame;
  };

  const camX = camXAt(frame);
  const vx = Math.abs(camXAt(frame + 0.5) - camXAt(frame - 0.5));
  const zoom = interpolate(frame, [endFrame, endFrame + f(ZOOM_FRAMES)], [1, ZOOM], {
    easing: contractEasing(contract, Easing.out(Easing.cubic)),
    ...CLAMP,
  });
  const headIn = interpolate(frame, [0, f(14)], [0, 1], {
    ...CLAMP,
    easing: contractEasing(contract, Easing.out(Easing.cubic)),
  });
  const blur = Math.min(9, (vx * 0.16) / k30);

  const renderCard = (stop: TimelineStop, hero: boolean) => (
    <div
      style={{
        width: cardW,
        height: cardH,
        boxSizing: "border-box",
        borderRadius: radius(contract, 18),
        padding: "22px 24px",
        background: palette.surface,
        border: `1px solid ${hero ? `rgba(${accRgb},0.45)` : `rgba(${inkRgb},0.1)`}`,
        boxShadow: joinShadows(
          `inset 0 1px 0 rgba(${inkRgb},0.08)`,
          dropShadow(contract, palette, {
            y: hero ? 30 : 16,
            blur: hero ? 60 : 36,
            spread: -14,
            opacity: 0.55,
          }),
        ),
        display: "flex",
        flexDirection: "column",
        fontFamily: font,
        ...overrideCardStyle(contract, palette),
        ...(hasCardSlot ? { ...YIELD_CARD_STYLE, position: "relative", isolation: "isolate" } : {}),
      }}
    >
      {hasCardSlot ? (
        <div style={{ position: "absolute", inset: 0, zIndex: -1 }}>
          {draw.card({
            width: cardW,
            height: cardH,
            palette,
            seed: stop.title.length,
            progress: 1,
            fallback: null,
          })}
        </div>
      ) : null}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            height: 36,
            padding: "0 14px",
            borderRadius: radius(contract, 8),
            background: hero ? palette.accent : `rgba(${inkRgb},0.08)`,
            color: hero ? palette.bg : palette.muted,
            fontSize: 22,
            fontWeight: fontWeight(contract, 650),
            lineHeight: "36px",
            whiteSpace: "nowrap",
          }}
        >
          {stop.label}
        </div>
        {stop.sub ? (
          <div
            style={{
              marginLeft: "auto",
              fontSize: 22,
              color: palette.muted,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {stop.sub}
          </div>
        ) : null}
      </div>
      <div
        style={{
          marginTop: 14,
          fontSize: 32,
          lineHeight: 1.2,
          fontWeight: fontWeight(contract, 700),
          color: palette.ink,
          overflowWrap: "break-word",
          wordBreak: "normal",
        }}
      >
        {draw.caption({
          text: stop.title,
          fontSize: 32,
          color: palette.ink,
          palette,
          progress: 1,
          fallback: stop.title,
        })}
      </div>
      {stop.desc ? (
        <div
          style={{
            marginTop: 8,
            fontSize: 24,
            lineHeight: 1.3,
            color: palette.muted,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {stop.desc}
        </div>
      ) : null}
      {stop.metric ? (
        <div
          style={{
            marginTop: "auto",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 22,
            fontWeight: fontWeight(contract, 600),
            color: hero ? palette.accent : palette.muted,
          }}
        >
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: radius(contract, 4),
              background: hero ? palette.accent : `rgba(${inkRgb},0.35)`,
              flex: "none",
            }}
          />
          <span style={{ overflowWrap: "break-word", wordBreak: "normal" }}>{stop.metric}</span>
        </div>
      ) : null}
    </div>
  );

  return (
    <AbsoluteFill style={{ overflow: "hidden", fontFamily: font }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `scale(${(1 + (zoom - 1) * PARALLAX).toFixed(4)})`,
          transformOrigin: layout.origin,
        }}
      >
        {stops.map((stop, i) => {
          const d = Math.abs(camX - i * layout.gap) / layout.gap;
          const op = Math.max(0, 1 - d / 0.62);
          if (op <= 0 || !stop.far) return null;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x0 + i * layout.gap * PARALLAX - camX * PARALLAX - 500,
                width: 1000,
                top: layout.farTop,
                textAlign: "center",
                fontSize: 280,
                lineHeight: 1,
                fontWeight: fontWeight(contract, 800),
                letterSpacing: "-0.05em",
                color: `rgba(${inkRgb},${(0.06 * op).toFixed(4)})`,
                whiteSpace: "nowrap",
              }}
            >
              {stop.far}
            </div>
          );
        })}
      </div>

      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `scale(${zoom})`,
          transformOrigin: layout.origin,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: worldW,
            height: H,
            transform: `translateX(${(-camX).toFixed(2)}px)`,
            filter:
              blurPx(contract, blur) > 0.5
                ? `blur(${(blurPx(contract, blur) / 3).toFixed(2)}px)`
                : undefined,
          }}
        >
          {hasAxisSlot ? (
            <svg
              width={worldW}
              height={H}
              style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}
            >
              {draw.axis({
                x1: 200,
                y1: layout.axisY,
                x2: worldW - 200,
                y2: layout.axisY,
                ticks: Array.from({ length: (n - 1) * 5 + 1 }, (_, i) => ({
                  at: (x0 + i * (layout.gap / 5) - 200) / Math.max(1, worldW - 400),
                })),
                fontSize: 24,
                color: palette.ink,
                palette,
                progress: 1,
                fallback: null,
              })}
            </svg>
          ) : null}

          <div
            style={{
              display: hasAxisSlot ? "none" : undefined,
              position: "absolute",
              left: 200,
              top: layout.axisY - 1,
              width: worldW - 400,
              height: 2,
              background: `linear-gradient(90deg, rgba(${inkRgb},0) 0%, rgba(${inkRgb},0.25) 4%, rgba(${inkRgb},0.25) 96%, rgba(${inkRgb},0) 100%)`,
            }}
          />

          {Array.from({ length: (n - 1) * 5 + 1 }).map((_, i) =>
            i % 5 === 0 || hasAxisSlot ? null : (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: x0 + i * (layout.gap / 5) - 1,
                  top: layout.axisY - 9,
                  width: 2,
                  height: 18,
                  background: `rgba(${inkRgb},0.2)`,
                  borderRadius: radius(contract, 1),
                }}
              />
            ),
          )}

          {stops.map((stop, i) => {
            const hero = i === n - 1;
            const pop = popOf(xs[i]) - f(POP_LEAD);
            const sp =
              frame < pop
                ? 0
                : spring({
                    frame: frame - pop,
                    fps,
                    config: contractSpring(contract, { damping: 11, stiffness: 160, mass: 0.9 }),
                    durationInFrames: Math.max(1, Math.round(f(26))),
                  });
            const lit = interpolate(frame, [pop, pop + f(6)], [0, 1], CLAMP);
            const dotColor = hero ? palette.accent : palette.ink;

            return (
              <div key={i} style={{ position: "absolute", left: xs[i], top: 0 }}>
                <div
                  style={{
                    position: "absolute",
                    left: -16,
                    top: layout.axisY - 16,
                    width: 32,
                    height: 32,
                    borderRadius: radius(contract, 16),
                    background: hero ? `rgba(${accRgb},0.2)` : `rgba(${inkRgb},0.08)`,
                    transform: `scale(${(0.6 + 0.4 * lit).toFixed(3)})`,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: -8,
                    top: layout.axisY - 8,
                    width: 16,
                    height: 16,
                    borderRadius: radius(contract, 8),
                    boxSizing: "border-box",
                    border: `3px solid ${dotColor}`,
                    background: lit > 0.5 ? dotColor : palette.bg,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: -160,
                    top: layout.axisY + 34,
                    width: 320,
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      fontWeight: fontWeight(contract, 720),
                      fontSize: 38,
                      color: hero ? palette.accent : palette.ink,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {stop.label}
                  </div>
                  {stop.sub ? (
                    <div
                      style={{
                        marginTop: 2,
                        fontSize: 26,
                        fontWeight: fontWeight(contract, 500),
                        color: palette.muted,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {stop.sub}
                    </div>
                  ) : null}
                </div>
                {frame >= pop ? (
                  <>
                    <div
                      style={{
                        position: "absolute",
                        left: -0.5,
                        top: layout.axisY - 8 - stemH * Math.min(1, sp),
                        width: 1,
                        height: stemH * Math.min(1, sp),
                        background: hero ? `rgba(${accRgb},0.5)` : `rgba(${inkRgb},0.25)`,
                      }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        left: -cardW / 2,
                        top: layout.axisY - 8 - stemH - cardH,
                        transform: `scaleY(${sp}) scaleX(${0.85 + 0.15 * sp})`,
                        transformOrigin: "50% 100%",
                        opacity: Math.min(1, sp * 2),
                      }}
                    >
                      {renderCard(stop, hero)}
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {data?.kicker || data?.title ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            right: W - safe.x1,
            top: safe.y0 - 10,
            opacity: hasCaptionSlot ? 1 : headIn,
            transform: hasCaptionSlot
              ? undefined
              : `translateY(${((1 - headIn) * 8).toFixed(2)}px)`,
          }}
        >
          {data.kicker ? (
            <div
              style={{
                fontSize: 28,
                fontWeight: fontWeight(contract, 650),
                letterSpacing: "0.12em",
                color: palette.accent,
                overflowWrap: "break-word",
                wordBreak: "normal",
              }}
            >
              {draw.caption({
                text: data.kicker,
                fontSize: 28,
                color: palette.accent,
                palette,
                progress: headIn,
                fallback: data.kicker,
              })}
            </div>
          ) : null}
          {data.title ? (
            <div
              style={{
                marginTop: 6,
                fontSize: aspect === "9:16" ? 48 : 52,
                lineHeight: 1.15,
                fontWeight: fontWeight(contract, 720),
                color: palette.ink,
                overflowWrap: "break-word",
                wordBreak: "normal",
              }}
            >
              {draw.headline({
                text: data.title,
                fontSize: aspect === "9:16" ? 48 : 52,
                color: palette.ink,
                palette,
                seed: 2,
                progress: headIn,
                fallback: data.title,
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export default TimelineTravel;
