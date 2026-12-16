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
  radius,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const STAGGER = 12;
const PRE = 4;
const FLIP = 16;
const PEAK_DEG = 194;
const LIFT = 60;

export interface FlipCardItem {
  front: string;
  frontNote?: string;
  back: string;
  backNote?: string;
}

export interface FlipRevealData {
  title?: string;
  cards: FlipCardItem[];
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  flip: Easing.bezier(0.55, 0, 0.3, 1),
};

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.56;
  }
  return Math.max(1, u);
}

const LAYOUT = {
  "16:9": { rowW: 1640, maxCardW: 480, cardH: 540, gap: 40, perRow: 4, titleSize: 66, top: 300 },
  "9:16": { rowW: 900, maxCardW: 540, cardH: 410, gap: 36, perRow: 2, titleSize: 62, top: 390 },
} as const;

export const FlipReveal: React.FC<MotionShotProps<FlipRevealData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const drawSlots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width } = useVideoConfig();

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const seg = (s: number, d: number, ease: (t: number) => number = EASE.snappy) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const L = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const bodyFont = contractFont(contract, palette, "body", language);
  const titleFont = contractFont(contract, palette, "title", language);
  const numFont = contractFont(contract, palette, "number", language);

  const cards = (
    data?.cards?.length
      ? data.cards
      : [
          { front: "Item A", back: "10x" },
          { front: "Item B", back: "25x" },
        ]
  ).slice(0, 4);
  const count = cards.length;

  const perRow = Math.min(L.perRow, count);
  const cardW = Math.min(L.maxCardW, (L.rowW - L.gap * (perRow - 1)) / perRow);
  const posOf = (i: number) => {
    const r = Math.floor(i / perRow);
    const inRow = Math.min(perRow, count - r * perRow);
    const total = inRow * cardW + (inRow - 1) * L.gap;
    return { x: (width - total) / 2 + (i % perRow) * (cardW + L.gap), y: L.top + r * (L.cardH + L.gap) };
  };

  const endLimit = durationInFrames - f(PRE + FLIP + 30);
  const firstFlip = Math.max(
    f(24),
    Math.min(sentences[1] ? sentences[1].start * fps : f(36), endLimit - (count - 1) * f(STAGGER)),
  );
  const onePerSentence = sentences.length >= count + 1;
  const starts = cards.map((_, i) =>
    Math.min(
      endLimit,
      onePerSentence ? Math.max(firstFlip + i * f(STAGGER), sentences[i + 1].start * fps) : firstFlip + i * f(STAGGER),
    ),
  );

  const angleAt = (i: number) => {
    const s = starts[i];
    if (frame < s + f(PRE)) return -10 * seg(s, f(PRE), Easing.out(Easing.quad));
    if (frame < s + f(PRE + FLIP)) return -10 + (PEAK_DEG + 10) * seg(s + f(PRE), f(FLIP), EASE.flip);
    const k = spring({
      frame: frame - (s + f(PRE + FLIP)),
      fps,
      config: contractSpring(contract, { damping: 15, stiffness: 190 }),
    });
    return PEAK_DEG - (PEAK_DEG - 180) * k;
  };

  const enterT = seg(0, f(16));
  const push = 1 + 0.03 * seg(0, durationInFrames, EASE.smooth);
  const shade = (deg: number) => `brightness(${(1 - (1 - Math.abs(Math.cos((deg * Math.PI) / 180))) * 0.45).toFixed(3)})`;
  const fitSize = (text: string, capRatio: number) =>
    Math.min(cardW * capRatio, Math.floor((cardW * 0.84) / Math.max(2, visualUnits(text))));

  return (
    <AbsoluteFill style={{ fontFamily: bodyFont, transform: `scale(${push.toFixed(4)})`, transformOrigin: "50% 60%" }}>
      {data?.title ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            right: width - safe.x1,
            top: L.top - L.titleSize * 1.9,
            textAlign: "center",
            fontFamily: titleFont,
            fontSize: L.titleSize,
            lineHeight: 1.15,
            fontWeight: fontWeight(contract, 760),
            color: palette.ink,
            opacity: enterT,
            transform: `translateY(${((1 - enterT) * 24).toFixed(1)}px)`,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.headline({
            text: data.title,
            fontSize: L.titleSize,
            color: palette.ink,
            palette,
            progress: enterT,
            fallback: data.title,
          })}
        </div>
      ) : null}

      {cards.map((card, i) => {
        const p = posOf(i);
        const deg = angleAt(i);
        const lift = Math.max(0, Math.sin((Math.min(180, Math.max(0, deg)) * Math.PI) / 180));
        const land = starts[i] + f(PRE + FLIP);
        const numSpring = spring({
          frame: frame - (land - f(2)),
          fps,
          config: contractSpring(contract, { damping: 18, stiffness: 160 }),
        });
        const labelP = seg(land + f(2), f(14));
        const enter = seg(f(4) + i * f(3), f(16));
        const backSize = fitSize(card.back, 0.34);
        const frontSize = fitSize(card.front, 0.26);

        const faceStyle: React.CSSProperties = {
          position: "absolute",
          inset: 0,
          backfaceVisibility: "hidden",
          borderRadius: radius(contract, 28),
          overflow: "hidden",
        };

        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: p.x,
              top: p.y,
              width: cardW,
              height: L.cardH,
              perspective: 1600,
              opacity: enter,
              transform: `translateY(${((1 - enter) * 30).toFixed(1)}px)`,
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                transformStyle: "preserve-3d",
                transform: `translateZ(${(lift * LIFT).toFixed(1)}px) rotateY(${deg.toFixed(2)}deg)`,
              }}
            >
              <div
                style={{
                  ...faceStyle,
                  filter: shade(deg),
                  boxShadow: dropShadow(contract, palette, { y: 16, blur: 40, opacity: 0.3 }),
                }}
              >
                {drawSlots.card({
                  width: cardW,
                  height: L.cardH,
                  palette,
                  seed: i + 1,
                  progress: enter,
                  fallback: <div style={{ position: "absolute", inset: 0, background: palette.surface }} />,
                })}
                <div
                  style={{
                    position: "absolute",
                    left: 32,
                    top: 28,
                    fontSize: 28,
                    fontWeight: fontWeight(contract, 700),
                    color: palette.muted,
                    letterSpacing: "0.1em",
                  }}
                >
                  {drawSlots.caption({
                    text: `0${i + 1}`,
                    fontSize: 28,
                    color: palette.muted,
                    palette,
                    seed: i + 1,
                    progress: enter,
                    fallback: `0${i + 1}`,
                  })}
                </div>
                <div
                  style={{
                    position: "absolute",
                    left: 24,
                    right: 24,
                    top: "50%",
                    transform: "translateY(-50%)",
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      fontFamily: titleFont,
                      fontSize: frontSize,
                      fontWeight: fontWeight(contract, 760),
                      color: palette.ink,
                      lineHeight: 1.12,
                      overflowWrap: "break-word",
                      wordBreak: "normal",
                    }}
                  >
                    {drawSlots.headline({
                      text: card.front,
                      fontSize: frontSize,
                      color: palette.ink,
                      palette,
                      seed: i + 1,
                      progress: enter,
                      fallback: card.front,
                    })}
                  </div>
                  {card.frontNote ? (
                    <div
                      style={{
                        marginTop: 16,
                        fontSize: 28,
                        lineHeight: 1.22,
                        fontWeight: fontWeight(contract, 520),
                        color: palette.muted,
                        overflowWrap: "break-word",
                        wordBreak: "normal",
                      }}
                    >
                      {drawSlots.caption({
                        text: card.frontNote,
                        fontSize: 28,
                        color: palette.muted,
                        palette,
                        seed: i + 1,
                        progress: enter,
                        fallback: card.frontNote,
                      })}
                    </div>
                  ) : null}
                </div>
              </div>

              <div
                style={{
                  ...faceStyle,
                  transform: "rotateY(180deg)",
                  background: palette.ink,
                  filter: shade(180 - deg),
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: 32,
                    top: 32,
                    width: 14,
                    height: 14,
                    borderRadius: radius(contract, 7),
                    background: palette.accent,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: 20,
                    right: 20,
                    top: "50%",
                    transform: `translateY(-58%) scale(${(1.08 - 0.08 * numSpring).toFixed(4)})`,
                    textAlign: "center",
                    fontFamily: numFont,
                    fontSize: backSize,
                    fontWeight: fontWeight(contract, 820),
                    color: palette.bg,
                    lineHeight: 1.05,
                    whiteSpace: "nowrap",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {drawSlots.headline({
                    text: card.back,
                    fontSize: backSize,
                    color: palette.bg,
                    palette,
                    seed: i + 11,
                    progress: frame >= land - f(2) ? 1 : 0,
                    fallback: card.back,
                  })}
                </div>
                {card.backNote ? (
                  <div
                    style={{
                      position: "absolute",
                      left: 24,
                      right: 24,
                      bottom: 36,
                      textAlign: "center",
                      fontSize: 28,
                      lineHeight: 1.22,
                      fontWeight: fontWeight(contract, 560),
                      color: palette.bg,
                      opacity: 0.82 * labelP,
                      transform: `translateY(${((1 - labelP) * 14).toFixed(1)}px)`,
                      overflowWrap: "break-word",
                      wordBreak: "normal",
                    }}
                  >
                    {card.backNote}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export default FlipReveal;
