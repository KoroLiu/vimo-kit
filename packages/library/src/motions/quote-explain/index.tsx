import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  YIELD_CARD_STYLE,
  contractEasing,
  contractFont,
  dropShadow,
  fontWeight,
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  withAlpha,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const PARK = 31;
const PARK_SCALE = 0.92;
const SCROLL = 0.7;
const DEAL = 11;
const MARK_LAG = 10;
const MARK = 13;

export interface QuoteExplainPoint {
  text: string;
  ref?: number;
  note?: string;
}

export interface QuoteExplainData {
  source?: string;
  lines: string[];
  points: QuoteExplainPoint[];
}

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.56;
  }
  return Math.max(1, u);
}

const LAYOUT = {
  "16:9": { dw: 820, dh: 650, docX: 130, docY: 155, lineSize: 30, lineH: 60, pillX: 1060, pillW: 720, pillH: 90, pillY: 255, pillGap: 168, pillSize: 36, note: 28, horizontal: true },
  "9:16": { dw: 900, dh: 510, docX: 90, docY: 230, lineSize: 28, lineH: 54, pillX: 110, pillW: 860, pillH: 86, pillY: 810, pillGap: 145, pillSize: 34, note: 26, horizontal: false },
} as const;

export const QuoteExplain: React.FC<MotionShotProps<QuoteExplainData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const drawSlots = useDrawSlots();
  const hasCardSlot = drawSlots.has("card");
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width } = useVideoConfig();

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const seg = (s: number, d: number, ease: (t: number) => number) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const L = LAYOUT[aspect];
  const font = contractFont(contract, palette, "body", language);
  const pts = (data?.points?.length ? data.points : [{ text: "Key takeaway", ref: 0 }]).slice(0, 3);
  const lines = (data?.lines?.length ? data.lines : ["Primary source excerpt line."]).slice(0, 9);

  const park = seg(f(10), f(PARK), Easing.inOut(Easing.cubic));
  const dealAt: number[] = [];
  pts.forEach((_, i) => {
    const target = sentences[i + 1] ? sentences[i + 1].start * fps : i ? dealAt[i - 1] + f(39) : f(45);
    const earliest = i ? dealAt[i - 1] + f(30) : f(10 + PARK + 4);
    const latest = durationInFrames - f(30) - (pts.length - 1 - i) * f(24);
    dealAt.push(Math.max(earliest, Math.min(target, latest)));
  });

  const centerX = (width - L.dw) / 2;
  const docX = L.horizontal ? centerX + (L.docX - centerX) * park : L.docX;
  const docY = L.horizontal ? L.docY : 380 + (L.docY - 380) * park;
  const docScale = 1 - (1 - PARK_SCALE) * park;

  const viewTop = 28;
  const viewBottomPad = data?.source ? 66 : 28;
  const viewH = L.dh - viewTop - viewBottomPad;
  const contentH = lines.length * L.lineH;
  const maxScroll = Math.max(0, contentH + 32 - viewH);
  const topPad = Math.max(16, (viewH - contentH) / 2);

  let scrollY = -Math.min(maxScroll, (frame / k30) * SCROLL);
  pts.forEach((p, i) => {
    if (p.ref === undefined || p.ref < 0 || p.ref >= lines.length) return;
    const nextDeal = i + 1 < pts.length ? dealAt[i + 1] : durationInFrames + f(100);
    const weight =
      seg(dealAt[i] - f(12), f(16), Easing.inOut(Easing.quad)) *
      (1 - seg(nextDeal - f(12), f(12), Easing.inOut(Easing.quad)));
    if (weight <= 0) return;
    const lineY = topPad + p.ref * L.lineH;
    const minScroll = Math.min(0, viewH - L.lineH - 8 - lineY);
    const maxAllowedScroll = Math.max(-maxScroll, 8 - lineY);
    const clampedScroll = Math.max(minScroll, Math.min(maxAllowedScroll, scrollY));
    scrollY = scrollY + (clampedScroll - scrollY) * weight;
  });

  const enter = seg(0, f(10), Easing.out(Easing.quad));
  const maxLineUnits = Math.max(...lines.map((l) => visualUnits(l)), 10);
  const fittedLineSize = Math.min(L.lineSize, Math.floor((L.dw - 108) / maxLineUnits));

  const lineAnchor = (j: number) => ({
    x: docX + L.dw * docScale - 36,
    y: docY + (viewTop + topPad + j * L.lineH + scrollY + L.lineH / 2) * docScale,
  });

  return (
    <AbsoluteFill style={{ fontFamily: font }}>
      <div
        style={{
          position: "absolute",
          left: docX,
          top: docY,
          width: L.dw,
          height: L.dh,
          transform: `scale(${docScale.toFixed(4)})`,
          transformOrigin: "0 0",
          opacity: enter,
          borderRadius: radius(contract, 24),
          overflow: "hidden",
          boxShadow: dropShadow(contract, palette, { y: 18, blur: 50, opacity: 0.3 }),
          ...(hasCardSlot ? YIELD_CARD_STYLE : {}),
        }}
      >
        {drawSlots.card({
          width: L.dw,
          height: L.dh,
          palette,
          seed: 1,
          progress: enter,
          fallback: (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: palette.surface,
                borderRadius: radius(contract, 24),
              }}
            />
          ),
        })}

        <div style={{ position: "absolute", left: 44, right: 44, top: viewTop, height: viewH, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, transform: `translateY(${scrollY.toFixed(1)}px)` }}>
            {lines.map((line, j) => {
              const markP = pts.reduce(
                (m, p, i) =>
                  p.ref === j ? Math.max(m, seg(dealAt[i] + f(MARK_LAG), f(MARK), Easing.out(Easing.quad))) : m,
                0,
              );
              return (
                <div
                  key={j}
                  style={{
                    position: "relative",
                    height: L.lineH,
                    marginTop: j === 0 ? topPad : 0,
                    display: "flex",
                    alignItems: "center",
                    fontSize: fittedLineSize,
                    color: markP > 0 ? palette.ink : palette.muted,
                    fontWeight: fontWeight(contract, markP > 0 ? 600 : 450),
                    whiteSpace: "nowrap",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      left: -6,
                      top: L.lineH * 0.2,
                      height: L.lineH * 0.6,
                      width: `calc(${(markP * 100).toFixed(2)}% + 12px)`,
                      background: withAlpha(palette.accent, 0.28),
                      borderRadius: radius(contract, 4),
                    }}
                  />
                  <span style={{ position: "relative" }}>
                    {drawSlots.caption({
                      text: line,
                      fontSize: fittedLineSize,
                      color: markP > 0 ? palette.ink : palette.muted,
                      palette,
                      seed: j + 1,
                      progress: enter,
                      fallback: line,
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {data?.source ? (
          <div
            style={{
              position: "absolute",
              left: 44,
              right: 44,
              bottom: 22,
              fontSize: 22,
              color: palette.muted,
              opacity: 0.82,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {drawSlots.caption({
              text: data.source,
              fontSize: 22,
              color: palette.muted,
              palette,
              progress: enter,
              fallback: data.source,
            })}
          </div>
        ) : null}
      </div>

      <svg width={width} height="100%" style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}>
        {pts.map((p, i) => {
          if (p.ref === undefined || p.ref < 0 || p.ref >= lines.length) return null;
          const nextDeal = i + 1 < pts.length ? dealAt[i + 1] : durationInFrames + f(100);
          const a =
            seg(dealAt[i] + f(MARK_LAG), f(MARK), Easing.out(Easing.quad)) *
            (1 - seg(nextDeal - f(6), f(6), Easing.linear));
          if (a <= 0) return null;
          const from = lineAnchor(p.ref);
          const to = L.horizontal
            ? { x: L.pillX, y: L.pillY + i * L.pillGap + L.pillH / 2 }
            : { x: L.pillX + 40, y: L.pillY + i * L.pillGap };
          const mx = (from.x + to.x) / 2;
          return (
            <path
              key={i}
              d={`M ${from.x} ${from.y} C ${mx} ${from.y} ${mx} ${to.y} ${to.x} ${to.y}`}
              fill="none"
              stroke={palette.accent}
              strokeWidth={Math.max(1.5, strokeWidth(contract, 2))}
              pathLength={1}
              strokeDasharray={`${a} 1`}
            />
          );
        })}
      </svg>

      {pts.map((p, i) => {
        const pop = seg(dealAt[i], f(DEAL), Easing.out(Easing.back(1.6)));
        if (pop <= 0) return null;
        const nextDeal = i + 1 < pts.length ? dealAt[i + 1] : durationInFrames + f(100);
        const noteOp =
          seg(dealAt[i] + f(9), f(10), Easing.out(Easing.quad)) *
          (1 - seg(nextDeal - f(6), f(6), Easing.linear));
        const y = L.pillY + i * L.pillGap;
        const pillFontSize = Math.min(L.pillSize, Math.floor((L.pillW - 72) / Math.max(4, visualUnits(p.text))));

        return (
          <React.Fragment key={i}>
            <div
              style={{
                position: "absolute",
                left: L.pillX,
                top: y,
                width: L.pillW,
                height: L.pillH,
                borderRadius: radius(contract, L.pillH / 2),
                transform: `scale(${pop.toFixed(4)})`,
                transformOrigin: "0 50%",
                opacity: Math.min(1, pop * 2),
                display: "flex",
                alignItems: "center",
                padding: "0 32px",
                boxSizing: "border-box",
                boxShadow: dropShadow(contract, palette, { y: 8, blur: 24, opacity: 0.25 }),
                ...(hasCardSlot ? YIELD_CARD_STYLE : {}),
              }}
            >
              {drawSlots.card({
                width: L.pillW,
                height: L.pillH,
                palette,
                seed: i + 5,
                progress: pop,
                fallback: (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: radius(contract, L.pillH / 2),
                      background: palette.surface,
                      border: `${Math.max(1.5, strokeWidth(contract, 2))}px solid ${palette.accent}`,
                    }}
                  />
                ),
              })}
              <div
                style={{
                  position: "relative",
                  fontSize: pillFontSize,
                  fontWeight: fontWeight(contract, 760),
                  color: palette.ink,
                  whiteSpace: "nowrap",
                }}
              >
                {drawSlots.caption({
                  text: p.text,
                  fontSize: pillFontSize,
                  color: palette.ink,
                  palette,
                  seed: i + 5,
                  progress: pop,
                  fallback: p.text,
                })}
              </div>
            </div>
            {p.note ? (
              <div
                style={{
                  position: "absolute",
                  left: L.pillX + 32,
                  top: y + L.pillH + 12,
                  width: L.pillW - 32,
                  fontSize: L.note,
                  lineHeight: 1.25,
                  fontWeight: fontWeight(contract, 500),
                  color: palette.muted,
                  opacity: noteOp,
                  overflowWrap: "break-word",
                  wordBreak: "normal",
                }}
              >
                {drawSlots.caption({
                  text: p.note,
                  fontSize: L.note,
                  color: palette.muted,
                  palette,
                  seed: i + 5,
                  progress: noteOp,
                  fallback: p.note,
                })}
              </div>
            ) : null}
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};

export default QuoteExplain;
