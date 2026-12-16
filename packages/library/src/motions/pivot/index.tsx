import React from "react";
import { AbsoluteFill, Easing, interpolate, interpolateColors, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  blurPx,
  contractEasing,
  contractFont,
  fontWeight,
  getSafeArea,
  glowStrength,
  useContract,
  useDrawSlots,
  withAlpha,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const FLIP_DUR = 11;
const OUT_LEAD = 25;
const WORD_OUT = 5;
const GAP = 18;
const WORD_IN = 6;
const SETTLE = 22;

export interface PivotData {
  before: string;
  after: string;
  mark?: string;
  beforeNote?: string;
}

const EASE = {
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
};

const LAYOUT = {
  "16:9": { size: 104, noteSize: 38, maxW: 1520, blobR: 620, blobY: 1080 },
  "9:16": { size: 88, noteSize: 36, maxW: 880, blobR: 560, blobY: 1500 },
} as const;

function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const clean = hex.startsWith("#") ? hex.slice(1) : hex;
    const n = Number.parseInt(clean, 16);
    const [r, g, bl] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

export const Pivot: React.FC<MotionShotProps<PivotData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const drawSlots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const seg = (s: number, d: number, ease: (t: number) => number = EASE.out) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const L = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const titleFont = contractFont(contract, palette, "title", language);
  const bodyFont = contractFont(contract, palette, "body", language);

  const beforeText = data?.before ?? "Everything seemed fixed";
  const afterText = data?.after ?? "Until everything changed.";
  const tokensA = beforeText.split(/\s+/).filter(Boolean);
  const tokensB = afterText.split(/\s+/).filter(Boolean);

  const flipFrame = Math.max(
    f(OUT_LEAD + 12),
    Math.min(
      sentences[1] ? sentences[1].start * fps : durationInFrames * 0.56,
      durationInFrames - f(GAP + Math.min(tokensB.length, 8) * WORD_IN + 36),
    ),
  );
  const flip = seg(flipFrame, f(FLIP_DUR), EASE.smooth);
  const bIn = flipFrame + f(GAP);
  const settleColor = seg(bIn + f(Math.min(tokensB.length, 8) * WORD_IN + SETTLE), f(18), EASE.smooth);

  const inkBefore = palette.ink;
  const inkAfter = palette.bg;
  const accentAfter =
    [palette.accent, palette.accent2, palette.accent3].find((hex) => contrastRatio(hex, palette.ink) >= 4.5) ??
    inkAfter;

  const rise = seg(f(2), Math.max(f(20), flipFrame - f(2)), Easing.out(Easing.cubic));
  const squash = seg(flipFrame, f(FLIP_DUR + 8), Easing.bezier(0.34, 1.56, 0.64, 1));
  const bloomScale = (0.6 + 0.4 * rise) * (1 - 0.06 * squash);
  const bloomOpacity = Math.min(1, glowStrength(contract, 1)) * (1 - 0.45 * flip);
  const tNorm = frame / Math.max(1, durationInFrames);
  const drift = Math.sin(tNorm * Math.PI * 2.2);
  const drift2 = Math.sin(tNorm * Math.PI * 1.6 + 1.1);

  const renderBlob = (dx: number, dy: number, r: number, color: string, alpha: number) => (
    <div
      style={{
        position: "absolute",
        left: width / 2 + dx - r,
        top: L.blobY - (L.blobY - height * 0.55) * rise + dy - r,
        width: r * 2,
        height: r * 2,
        borderRadius: "50%",
        background: `radial-gradient(circle, ${withAlpha(color, alpha)} 0%, ${withAlpha(color, 0)} 68%)`,
        filter: `blur(${blurPx(contract, 60)}px)`,
        transform: `scale(${bloomScale.toFixed(4)})`,
      }}
    />
  );

  const renderWord = (
    word: string,
    index: number,
    inP: number,
    outP: number,
    color: string,
    key: string,
  ) => {
    const op = inP * (1 - outP);
    if (op <= 0.002) return null;
    const b = blurPx(contract, 14) * (1 - inP + outP);
    return (
      <span
        key={key}
        style={{
          display: "inline-block",
          margin: `0 ${Math.round(L.size * 0.14)}px`,
          opacity: op,
          filter: b > 0.2 ? `blur(${b.toFixed(2)}px)` : undefined,
          transform: `translateY(${((1 - inP) * 6 - outP * 18).toFixed(1)}px)`,
          color,
        }}
      >
        {drawSlots.headline({
          text: word,
          fontSize: L.size,
          color,
          palette,
          progress: op,
          seed: index + 1,
          fallback: word,
        })}
      </span>
    );
  };

  const pushBefore = 1 + 0.02 * seg(0, flipFrame, Easing.linear);
  const noteIn = seg(f(16), f(14));
  const noteOut = seg(flipFrame - f(OUT_LEAD), f(15));

  return (
    <AbsoluteFill style={{ fontFamily: titleFont, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: palette.ink, opacity: flip }} />
      <AbsoluteFill style={{ opacity: bloomOpacity }}>
        {renderBlob(-L.blobR * 0.35 + drift * 30, 0, L.blobR, palette.accent, 0.55)}
        {renderBlob(L.blobR * 0.3 + drift2 * 40, L.blobR * 0.15, L.blobR * 0.7, palette.accent2, 0.5)}
        {renderBlob(drift * -20, -L.blobR * 0.2, L.blobR * 0.55, palette.accent3, 0.4)}
      </AbsoluteFill>

      <div
        style={{
          position: "absolute",
          left: (width - L.maxW) / 2,
          width: L.maxW,
          top: safe.y0,
          height: safe.y1 - safe.y0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
        }}
      >
        {frame < flipFrame + f(FLIP_DUR) ? (
          <div
            style={{
              position: "absolute",
              width: "100%",
              fontSize: L.size,
              fontWeight: fontWeight(contract, 760),
              lineHeight: language === "zh" ? 1.22 : 1.14,
              transform: `scale(${pushBefore.toFixed(4)})`,
              overflowWrap: "break-word",
              wordBreak: "normal",
            }}
          >
            {tokensA.map((w, i) =>
              renderWord(
                w,
                i,
                seg(f(4) + i * f(3.5), f(14)),
                seg(flipFrame - f(OUT_LEAD) + i * f(WORD_OUT), f(15), Easing.in(Easing.quad)),
                inkBefore,
                `a-${i}`,
              ),
            )}
            {data?.beforeNote ? (
              <div
                style={{
                  fontFamily: bodyFont,
                  fontSize: L.noteSize,
                  fontWeight: fontWeight(contract, 520),
                  color: palette.muted,
                  marginTop: 28,
                  opacity: noteIn * (1 - noteOut),
                }}
              >
                {drawSlots.caption({
                  text: data.beforeNote,
                  fontSize: L.noteSize,
                  color: palette.muted,
                  palette,
                  progress: noteIn,
                  fallback: data.beforeNote,
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          style={{
            position: "absolute",
            width: "100%",
            fontSize: L.size,
            fontWeight: fontWeight(contract, 820),
            lineHeight: language === "zh" ? 1.22 : 1.14,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {tokensB.map((w, i) => {
            const inP = seg(bIn + i * f(WORD_IN), f(16));
            const color =
              data?.mark && w.toLowerCase().includes(data.mark.toLowerCase())
                ? accentAfter
                : interpolateColors(settleColor, [0, 1], [accentAfter, inkAfter]);
            return renderWord(w, i, inP, 0, color, `b-${i}`);
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export default Pivot;
