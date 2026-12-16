import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  YIELD_CARD_STYLE,
  contractEasing,
  contractFont,
  dropShadow,
  fontWeight,
  getSafeArea,
  overrideCardStyle,
  radius,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const STAGGER = 3;
const FLIP = 5;
const DIM = 0.18;
const HOLD = 36;
const COLLAPSE_DUR = 18;
const RESULT_LAG = 8;

export interface PickOneData {
  question: string;
  options: string[];
  pick: number;
  result: string;
  resultNote?: string;
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
};

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.58;
  }
  return Math.max(1, u);
}

const LAYOUT = {
  "16:9": { qY: 205, qSize: 72, chipH: 94, chipSize: 36, rowW: 1520, rowY: 420, rowGap: 118, perRow: 3, resultY: 565, resultSize: 156, noteSize: 38, topY: 310 },
  "9:16": { qY: 295, qSize: 64, chipH: 100, chipSize: 36, rowW: 880, rowY: 560, rowGap: 126, perRow: 2, resultY: 770, resultSize: 144, noteSize: 36, topY: 485 },
} as const;

export const PickOne: React.FC<MotionShotProps<PickOneData>> = ({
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
  const ramp = (s: number, d: number, ease: (t: number) => number = EASE.snappy) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });
  const linear = (s: number, d: number) => interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], CLAMP);

  const L = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const bodyFont = contractFont(contract, palette, "body", language);
  const titleFont = contractFont(contract, palette, "title", language);

  const question = data?.question ?? "Which option wins?";
  const opts = (data?.options?.length ? data.options : ["Option A", "Option B", "Option C"]).slice(0, 6);
  const pick = Math.max(0, Math.min(opts.length - 1, data?.pick ?? 0));
  const result = data?.result ?? opts[pick];

  const shown = f(8) + opts.length * f(STAGGER) + f(14);
  const pressFrame = Math.max(
    shown + f(10),
    Math.min(sentences[1] ? sentences[1].start * fps : shown + f(30), durationInFrames - f(HOLD + COLLAPSE_DUR + 30)),
  );
  const collapseFrame = pressFrame + f(HOLD);
  const resultFrame = collapseFrame + f(RESULT_LAG);

  const chipWidth = (s: string) =>
    Math.min(L.rowW / Math.min(opts.length, L.perRow) - 16, Math.max(180, visualUnits(s) * L.chipSize * 1.15 + 84));

  const rows: number[][] = [];
  opts.forEach((_, i) => (i % L.perRow === 0 ? rows.push([i]) : rows[rows.length - 1].push(i)));
  const posOf = (i: number) => {
    const r = rows.findIndex((row) => row.includes(i));
    const row = rows[r];
    const total = row.reduce((acc, k) => acc + chipWidth(opts[k]), 0) + 22 * (row.length - 1);
    let x = (width - total) / 2;
    for (const k of row) {
      if (k === i) break;
      x += chipWidth(opts[k]) + 22;
    }
    return { x, y: L.rowY + r * L.rowGap };
  };

  const qIn = ramp(0, f(14));
  const flip = linear(pressFrame + k30, f(FLIP));
  const pressFlash = frame >= pressFrame && frame < pressFrame + k30 ? 1 : 0;
  const bounce = frame >= pressFrame ? Math.sin(Math.min(1, (frame - pressFrame) / f(9)) * Math.PI) * 0.04 : 0;
  const dimT = ramp(pressFrame + k30, f(9), Easing.out(Easing.quad));
  const gone = ramp(collapseFrame, f(9));
  const col = ramp(collapseFrame, f(COLLAPSE_DUR), EASE.smooth);
  const resIn = ramp(resultFrame, f(16), EASE.out);
  const noteIn = ramp(resultFrame + f(8), f(14), EASE.out);
  const drift = 1 + 0.015 * ramp(f(20), durationInFrames - f(20), EASE.smooth);

  const safeW = safe.x1 - safe.x0;
  const fittedResSize = Math.min(L.resultSize, Math.floor((safeW * 0.9) / Math.max(3, visualUnits(result))));

  return (
    <AbsoluteFill style={{ fontFamily: bodyFont, transform: `scale(${drift.toFixed(4)})` }}>
      <div
        style={{
          position: "absolute",
          left: safe.x0,
          right: width - safe.x1,
          top: L.qY - 30 * col,
          textAlign: "center",
          opacity: qIn * (1 - 0.6 * col),
          transform: `translateY(${((1 - qIn) * 24).toFixed(1)}px)`,
        }}
      >
        <div
          style={{
            fontFamily: titleFont,
            fontSize: L.qSize,
            fontWeight: fontWeight(contract, 760),
            color: palette.ink,
            lineHeight: 1.15,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.headline({
            text: question,
            fontSize: L.qSize,
            color: palette.ink,
            palette,
            progress: qIn,
            fallback: question,
          })}
        </div>
      </div>

      {opts.map((opt, i) => {
        const p = posOf(i);
        const w = chipWidth(opt);
        const enter = ramp(f(8) + i * f(STAGGER), f(16));
        const isPick = i === pick;
        const on = isPick ? flip : 0;
        const cx = (width - w) / 2;
        const x = isPick ? p.x + (cx - p.x) * col : p.x;
        const y = isPick ? p.y + (L.topY - p.y) * col : p.y;
        const s = isPick ? (1 + bounce) * (1 - 0.12 * col) : 1;
        const op = isPick ? enter : enter * (1 - (1 - DIM) * dimT) * (1 - gone);
        if (op <= 0.002) return null;

        const bg = pressFlash && isPick ? palette.muted : on > 0.5 ? palette.ink : palette.surface;
        const fg = on > 0.5 ? palette.bg : palette.ink;
        const ringP = ramp(pressFrame + f(4), f(12));

        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: w,
              height: L.chipH,
              opacity: op,
              transform: `translateY(${((1 - enter) * 30).toFixed(1)}px) scale(${s.toFixed(4)})`,
              borderRadius: radius(contract, L.chipH / 2),
              background: bg,
              boxShadow: dropShadow(contract, palette, {
                y: isPick ? 10 + 18 * col : 6,
                blur: isPick ? 24 + 30 * col : 16,
                opacity: 0.25 + 0.2 * col,
              }),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "0 20px",
              boxSizing: "border-box",
              ...(on > 0.5 ? {} : overrideCardStyle(contract, palette)),
              ...(hasCardSlot && on <= 0.5 ? YIELD_CARD_STYLE : {}),
            }}
          >
            {on <= 0.5
              ? drawSlots.card({ width: w, height: L.chipH, palette, seed: i + 1, progress: enter, fallback: null })
              : null}
            <div
              style={{
                position: "relative",
                fontSize: L.chipSize,
                fontWeight: fontWeight(contract, on > 0.5 ? 720 : 560),
                color: fg,
                whiteSpace: "nowrap",
              }}
            >
              {on > 0.5
                ? opt
                : drawSlots.caption({
                    text: opt,
                    fontSize: L.chipSize,
                    color: fg,
                    palette,
                    seed: i + 1,
                    progress: enter,
                    fallback: opt,
                  })}
            </div>
            {isPick && on > 0.5 ? (
              <div style={{ position: "absolute", inset: -10 }}>
                {drawSlots.emphasis({
                  width: w + 20,
                  height: L.chipH + 20,
                  color: palette.accent,
                  palette,
                  progress: ringP,
                  fallback: (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        borderRadius: radius(contract, (L.chipH + 20) / 2),
                        border: `3px solid ${palette.accent}`,
                        opacity: ringP,
                      }}
                    />
                  ),
                })}
              </div>
            ) : null}
          </div>
        );
      })}

      <div
        style={{
          position: "absolute",
          left: safe.x0,
          right: width - safe.x1,
          top: L.resultY,
          textAlign: "center",
          opacity: resIn,
          transform: `translateY(${((1 - resIn) * 40).toFixed(1)}px)`,
        }}
      >
        <div
          style={{
            fontFamily: titleFont,
            fontSize: fittedResSize,
            fontWeight: fontWeight(contract, 800),
            color: palette.accent,
            lineHeight: 1.04,
            fontVariantNumeric: "tabular-nums",
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.headline({
            text: result,
            fontSize: fittedResSize,
            color: palette.accent,
            palette,
            progress: resIn,
            fallback: result,
          })}
        </div>
        {data?.resultNote ? (
          <div
            style={{
              marginTop: 24,
              fontSize: L.noteSize,
              lineHeight: 1.25,
              fontWeight: fontWeight(contract, 560),
              color: palette.muted,
              opacity: noteIn,
              overflowWrap: "break-word",
              wordBreak: "normal",
            }}
          >
            {drawSlots.caption({
              text: data.resultNote,
              fontSize: L.noteSize,
              color: palette.muted,
              palette,
              progress: noteIn,
              fallback: data.resultNote,
            })}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export default PickOne;
