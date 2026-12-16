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
  glowShadow,
  glowStrength,
  hexToRgb,
  joinShadows,
  radius,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const CRAWL_FRAMES = 38;
const STALL = 8;
const ANTICIP = 5;
const SPRINT_FRAMES = 22;
const OVERSHOOT = 0.35;
const MAJOR_PX = 300;
const PUSH = 1.025;

export interface BreakTheCapData {
  kicker?: string;
  title: [string, string];
  limit: number;
  limitLabel: string;
  target: number;
  targetLabel: string;
  unit: string;
  decimals?: number;
  chip?: string;
  recap?: string;
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  swift: Easing.bezier(0.4, 0, 0.2, 1),
  overshoot: Easing.bezier(0.34, 1.45, 0.64, 1),
  sprint: Easing.bezier(0.55, 0, 0.25, 1),
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function majorStep(target: number): number {
  const raw = Math.max(0.01, target / 7);
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const k of [1, 2, 2.5, 5, 10]) {
    if (k * p >= raw) return k * p;
  }
  return 10 * p;
}

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.56;
  }
  return Math.max(1, u);
}

const LAYOUT = {
  "16:9": { tapeX: 1000, tapeW: 500, cy: 540, top: 0, bottom: 1080, textX: 130, textY: 290, textW: 780, titleSize: 112, label: 30 },
  "9:16": { tapeX: 220, tapeW: 480, cy: 1000, top: 640, bottom: 1360, textX: 80, textY: 220, textW: 920, titleSize: 88, label: 26 },
} as const;

export const BreakTheCap: React.FC<MotionShotProps<BreakTheCapData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const drawSlots = useDrawSlots();
  const hasCardSlot = drawSlots.has("card");
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const ramp = (f0: number, s0: number, d0: number, ease: (t: number) => number = EASE.snappy) =>
    interpolate(f0, [s0, s0 + Math.max(1e-6, d0)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const titlePair: [string, string] =
    Array.isArray(data?.title) && data.title.length >= 2
      ? [data.title[0], data.title[1]]
      : ["Previous Limit", "Shattered."];
  const limit = typeof data?.limit === "number" && data.limit > 0 ? data.limit : 8.848;
  const target = typeof data?.target === "number" && data.target > 0 ? data.target : 13.4;
  const limitLabel = data?.limitLabel ?? "Old Limit";
  const targetLabel = data?.targetLabel ?? "New Peak";
  const unit = data?.unit ?? "km";

  const G = LAYOUT[aspect];
  const { width: W } = DIMENSIONS[aspect];
  const font = contractFont(contract, palette, "body", language);
  const titleFont = contractFont(contract, palette, "title", language);
  const accRgb = hexToRgb(palette.accent);
  const inkRgb = hexToRgb(palette.ink);

  const major = majorStep(Math.max(target, limit));
  const pxPerUnit = MAJOR_PX / major;
  const winH = 148;
  const winW = 390;
  const winX = G.tapeX - 30;
  const tickR = G.tapeX + G.tapeW - 36;
  const numR = G.tapeX + 300;
  const dec = data?.decimals ?? (major < 1 ? 2 : major < 10 ? 1 : 0);

  const stallAt = limit - 320 / pxPerUnit;
  const from = Math.max(0, stallAt - 750 / pxPerUnit);
  const pull = stallAt - 30 / pxPerUnit;
  const over = target + OVERSHOOT * major;

  const C0 = f(10);
  const C1 = C0 + f(CRAWL_FRAMES);
  const want = sentences[1] ? sentences[1].start * fps : C1 + f(STALL + ANTICIP);
  const S0 = Math.max(C1 + f(STALL + ANTICIP), Math.min(want, durationInFrames - f(SPRINT_FRAMES + 60)));
  const A0 = S0 - f(ANTICIP);
  const BREAK = A0 - f(4);
  const S1 = S0 + f(SPRINT_FRAMES);
  const LOCK = S1 + f(27);

  const stiff = 140;
  const lp = Math.log(4 / 24);
  const damp = 2 * (-lp / Math.sqrt(Math.PI * Math.PI + lp * lp)) * Math.sqrt(stiff);

  const valueAt = (g: number): number => {
    if (g <= C0) return from;
    if (g <= C1) return mix(from, stallAt, ramp(g, C0, C1 - C0, EASE.swift));
    if (g <= A0) return stallAt;
    if (g <= S0) return mix(stallAt, pull, ramp(g, A0, S0 - A0, EASE.smooth));
    if (g <= S1) return mix(pull, over, EASE.sprint((g - S0) / Math.max(1e-6, S1 - S0)));
    if (g >= LOCK) return target;
    return mix(
      over,
      target,
      spring({ frame: (g - S1) / k30, fps: 30, config: contractSpring(contract, { stiffness: stiff, damping: damp, mass: 1 }) }),
    );
  };

  const v = valueAt(frame);
  const vy = (valueAt(frame + 0.5) - valueAt(frame - 0.5)) * pxPerUnit;
  const speed = Math.abs(vy);
  const yOf = (u: number) => G.cy + (v - u) * pxPerUnit;

  const minor = major / 4;
  const ticks: React.ReactNode[] = [];
  const majorMarks: Array<{ y: number; label: string }> = [];
  const span = (G.bottom - G.top) / 2 / pxPerUnit + minor;

  for (let i = Math.max(0, Math.floor((v - span) / minor)); i * minor <= v + span; i++) {
    const u = i * minor;
    const y = yOf(u);
    const isMajor = i % 4 === 0;
    ticks.push(
      <div
        key={`t${i}`}
        style={{
          position: "absolute",
          left: tickR - (isMajor ? 140 : 66),
          top: y - (isMajor ? 2 : 1),
          width: isMajor ? 140 : 66,
          height: isMajor ? 4 : 2,
          borderRadius: radius(contract, 2),
          background: isMajor ? palette.ink : `rgba(${inkRgb},0.32)`,
        }}
      />,
    );
    if (isMajor) {
      const formatted = Number(u.toFixed(4)).toLocaleString("en-US");
      majorMarks.push({ y, label: formatted });
      const near = Math.min(1, Math.max(0, (Math.abs(y - G.cy) - winH / 2 - 36) / 30));
      ticks.push(
        <div
          key={`n${i}`}
          style={{
            opacity: near,
            position: "absolute",
            left: numR - 250,
            width: 250,
            top: y - 38,
            height: 76,
            lineHeight: "76px",
            textAlign: "right",
            fontSize: 60,
            fontWeight: fontWeight(contract, 600),
            letterSpacing: "-0.03em",
            color: `rgba(${inkRgb},0.82)`,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {formatted}
        </div>,
      );
    }
  }

  const brk = ramp(frame, BREAK, f(14), EASE.out);
  const oldY = yOf(limit);
  const newY = yOf(target);
  const locked = ramp(frame, LOCK - f(6), f(10), EASE.out);
  const head = ramp(frame, 0, f(20));
  const push = 1 + (PUSH - 1) * ramp(frame, S1, durationInFrames - S1, EASE.smooth);
  const readBlur = Math.min(6, speed * 0.06);
  const blurTape = Math.min(12, speed * 0.12);
  const line2At = S1 + f(15);
  const chipProg = ramp(frame, S1 + f(25), f(14), EASE.overshoot);
  const recapProg = ramp(frame, S1 + f(31), f(16), EASE.out);
  const glowK = Math.min(1, speed / 60);

  const windowShadow = joinShadows(
    contract.glow > 0 ? `inset 0 1px 0 rgba(255,255,255,${+glowStrength(contract, 0.35).toFixed(3)})` : "none",
    dropShadow(contract, palette, { y: 24, blur: 50, spread: -16, opacity: 0.45 }),
    glowShadow(contract, palette.accent, +(30 + 50 * glowK).toFixed(1), 0.18 + 0.32 * glowK),
  );
  const mask = (a: number, b: number) =>
    `linear-gradient(180deg, transparent ${a}%, #000 ${a + 22}%, #000 ${b - 22}%, transparent ${b}%)`;

  const maxTitleUnits = Math.max(visualUnits(titlePair[0]), visualUnits(titlePair[1]));
  const fittedTitleSize = Math.min(G.titleSize, Math.floor((G.textW * 0.96) / Math.max(4, maxTitleUnits)));

  const renderTitleLine = (text: string, start: number, color: string, seed: number) => {
    const chars = Array.from(text);
    const totalDur = f(Math.max(12, Math.min(chars.length, 16) * 2 + 12));
    return drawSlots.headline({
      text,
      fontSize: fittedTitleSize,
      color,
      palette,
      seed,
      progress: ramp(frame, start, totalDur),
      fallback: chars.map((ch, i) => {
        const p = ramp(frame, start + f(i * 1.4), f(14));
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: p,
              transform: `translateY(${((1 - p) * 0.45 * fittedTitleSize).toFixed(1)}px)`,
              color,
            }}
          >
            {ch === " " ? "\u00A0" : ch}
          </span>
        );
      }),
    });
  };

  const valText = v.toFixed(dec);
  const valFontSize = Math.max(64, 124 - Math.max(0, valText.length - 4) * 16);

  return (
    <AbsoluteFill style={{ fontFamily: font, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `scale(${push.toFixed(4)})`,
          transformOrigin: `${((G.tapeX + G.tapeW / 2) / W) * 100}% ${G.cy}px`,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: G.tapeX,
            top: G.top,
            width: G.tapeW,
            height: G.bottom - G.top,
            WebkitMaskImage: mask(0, 100),
            maskImage: mask(0, 100),
            background: `linear-gradient(90deg, rgba(${inkRgb},0.03) 0%, rgba(${inkRgb},0.07) 60%, rgba(${inkRgb},0.04) 100%)`,
            borderLeft: `1px solid rgba(${inkRgb},0.1)`,
            borderRight: `1px solid rgba(${inkRgb},0.1)`,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: G.top,
            height: G.bottom - G.top,
            overflow: "hidden",
            WebkitMaskImage: mask(2, 98),
            maskImage: mask(2, 98),
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: -G.top,
              height: G.bottom,
              filter: blurPx(contract, blurTape) > 0.5 ? `blur(${(blurPx(contract, blurTape) / 3).toFixed(2)}px)` : undefined,
            }}
          >
            {drawSlots.has("axis") ? (
              <svg width={W} height={G.bottom} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
                {drawSlots.axis({
                  x1: tickR,
                  y1: G.bottom,
                  x2: tickR,
                  y2: G.top,
                  ticks: majorMarks
                    .filter((m) => m.y >= G.top && m.y <= G.bottom)
                    .map((m) => ({ at: (G.bottom - m.y) / (G.bottom - G.top), label: m.label })),
                  fontSize: 42,
                  color: palette.ink,
                  palette,
                  progress: 1,
                  fallback: null,
                })}
              </svg>
            ) : (
              ticks
            )}
            {brk < 1 ? (
              <>
                <div
                  style={{
                    position: "absolute",
                    left: G.tapeX - 10 - brk * 80,
                    top: oldY - 1.5,
                    width: G.tapeW / 2 + 10,
                    height: 3,
                    opacity: 1 - brk,
                    backgroundImage: `repeating-linear-gradient(90deg, ${palette.muted} 0 14px, transparent 14px 24px)`,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: G.tapeX + G.tapeW / 2 + brk * 80,
                    top: oldY - 1.5,
                    width: G.tapeW / 2 - 16,
                    height: 3,
                    opacity: 1 - brk,
                    backgroundImage: `repeating-linear-gradient(90deg, ${palette.muted} 0 14px, transparent 14px 24px)`,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: G.tapeX + G.tapeW + 20,
                    top: oldY - 20,
                    opacity: 1 - brk,
                    whiteSpace: "nowrap",
                    fontSize: G.label,
                    fontWeight: fontWeight(contract, 600),
                    letterSpacing: "0.04em",
                    color: palette.muted,
                  }}
                >
                  {limitLabel}
                </div>
              </>
            ) : null}
            <svg width={44} height={56} style={{ position: "absolute", left: tickR + 6, top: newY - 28, overflow: "visible" }}>
              <path d="M 4 28 L 40 6 L 40 50 Z" fill={palette.accent} stroke={palette.accent} strokeWidth={6} strokeLinejoin="round" />
            </svg>
            <div
              style={{
                position: "absolute",
                left: G.tapeX + G.tapeW + 20,
                top: newY - 20,
                whiteSpace: "nowrap",
                fontSize: G.label,
                fontWeight: fontWeight(contract, 700),
                letterSpacing: "0.04em",
                color: palette.accent,
                opacity: 0.55 + 0.45 * locked,
              }}
            >
              {targetLabel}
            </div>
          </div>
        </div>

        <div
          style={{
            position: "absolute",
            left: winX,
            top: G.cy - winH / 2,
            width: winW,
            height: winH,
            borderRadius: radius(contract, 26),
            background: palette.accent,
            boxShadow: windowShadow,
            overflow: "hidden",
            opacity: hasCardSlot ? 1 : head,
            ...(hasCardSlot ? YIELD_CARD_STYLE : {}),
          }}
        >
          {drawSlots.card({ width: winW, height: winH, palette, progress: head, fallback: null })}
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "baseline",
              justifyContent: "flex-end",
              paddingRight: 36,
              paddingTop: 8,
              boxSizing: "border-box",
              color: hasCardSlot ? palette.accent : palette.bg,
              whiteSpace: "nowrap",
              opacity: hasCardSlot ? head : 1,
            }}
          >
            <span
              style={{
                fontSize: valFontSize,
                fontFamily: contractFont(contract, palette, "number", language),
                fontWeight: fontWeight(contract, 700),
                letterSpacing: "-0.04em",
                lineHeight: "136px",
                fontVariantNumeric: "tabular-nums",
                filter: blurPx(contract, readBlur) > 0.4 ? `blur(${readBlur.toFixed(2)}px)` : undefined,
              }}
            >
              {drawSlots.headline({
                text: valText,
                fontSize: valFontSize * (drawSlots.has("headline") ? 0.78 : 1),
                color: hasCardSlot ? palette.accent : palette.bg,
                palette,
                progress: 1,
                fallback: valText,
              })}
            </span>
            <span style={{ fontSize: 40, fontWeight: fontWeight(contract, 600), marginLeft: 10, opacity: 0.78 }}>{unit}</span>
          </div>
          <div
            style={{
              display: hasCardSlot ? "none" : undefined,
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: "45%",
              background: `linear-gradient(180deg, rgba(255,255,255,${glowStrength(contract, 0.16)}), rgba(255,255,255,0))`,
            }}
          />
        </div>

        <div
          style={{
            position: "absolute",
            left: winX + winW - 2,
            top: G.cy - 2,
            width: tickR - (winX + winW) + 2,
            height: 4,
            background: palette.accent,
            opacity: head,
            borderRadius: radius(contract, 2),
          }}
        />
        <svg width={40} height={44} style={{ position: "absolute", left: winX + winW - 6, top: G.cy - 22, overflow: "visible", opacity: head }}>
          <path d="M 2 4 L 30 22 L 2 40 Z" fill={palette.accent} stroke={palette.accent} strokeWidth={4} strokeLinejoin="round" />
        </svg>
      </div>

      <div style={{ position: "absolute", left: G.textX, top: G.textY, width: G.textW }}>
        {data?.kicker ? (
          <div
            style={{
              fontSize: 26,
              fontWeight: fontWeight(contract, 650),
              letterSpacing: "0.14em",
              color: palette.accent,
              opacity: head,
              display: "flex",
              alignItems: "center",
              gap: 14,
              marginBottom: 28,
              whiteSpace: "nowrap",
            }}
          >
            <span style={{ width: 34, height: 3, background: palette.accent, borderRadius: radius(contract, 2) }} />
            {drawSlots.caption({
              text: data.kicker,
              fontSize: 26,
              color: palette.accent,
              palette,
              progress: head,
              fallback: data.kicker,
            })}
          </div>
        ) : null}

        <div style={{ fontFamily: titleFont, fontSize: fittedTitleSize, fontWeight: fontWeight(contract, 750), lineHeight: 1.12, whiteSpace: "nowrap" }}>
          {renderTitleLine(titlePair[0], f(2), palette.ink, 1)}
        </div>
        <div
          style={{
            fontFamily: titleFont,
            fontSize: fittedTitleSize,
            fontWeight: fontWeight(contract, 750),
            lineHeight: 1.12,
            whiteSpace: "nowrap",
            minHeight: fittedTitleSize * 1.12,
          }}
        >
          {renderTitleLine(titlePair[1], line2At, palette.accent, 2)}
        </div>

        <div style={{ marginTop: 32, minHeight: 56, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 20 }}>
          {data?.chip ? (
            <div
              style={{
                height: 56,
                padding: "0 22px",
                borderRadius: radius(contract, 28),
                display: "flex",
                alignItems: "center",
                background: `rgba(${accRgb},0.14)`,
                border: `1px solid rgba(${accRgb},0.4)`,
                color: palette.accent,
                fontSize: 30,
                fontWeight: fontWeight(contract, 700),
                whiteSpace: "nowrap",
                opacity: Math.min(1, chipProg * 1.5),
                transform: `scale(${mix(0.6, 1, chipProg).toFixed(4)})`,
                transformOrigin: "0% 50%",
              }}
            >
              {data.chip}
            </div>
          ) : null}
          {data?.recap ? (
            <div
              style={{
                fontSize: 30,
                fontWeight: fontWeight(contract, 500),
                color: palette.muted,
                opacity: drawSlots.has("caption") ? 1 : recapProg,
                transform: drawSlots.has("caption") ? undefined : `translateX(${mix(-16, 0, recapProg).toFixed(2)}px)`,
                overflowWrap: "break-word",
                wordBreak: "normal",
              }}
            >
              {drawSlots.caption({
                text: data.recap,
                fontSize: 30,
                color: palette.muted,
                palette,
                seed: 3,
                progress: recapProg,
                fallback: data.recap,
              })}
            </div>
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export default BreakTheCap;
