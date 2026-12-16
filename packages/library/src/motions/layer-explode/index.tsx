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

const TILT_X = 54;
const TILT_Z = -32;
const GAP_Z = 120;
const STAGGER = 5;
const BACK = 3;
const BACK_DUR = 14;
const LABEL_EACH = 6;

export type LayerItem = { name: string; note?: string };
export type LayerExplodeData = { layers: LayerItem[]; title?: string };

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
};

const LAYOUT = {
  "16:9": {
    pageW: 640,
    pageH: 440,
    cx: 640,
    cy: 600,
    listX: 1160,
    listY: 250,
    listW: 640,
    nameSize: 38,
    noteSize: 26,
    rowH: 106,
    titleSize: 64,
    titleY: 190,
  },
  "9:16": {
    pageW: 520,
    pageH: 350,
    cx: 540,
    cy: 620,
    listX: 96,
    listY: 1040,
    listW: 888,
    nameSize: 32,
    noteSize: 22,
    rowH: 92,
    titleSize: 60,
    titleY: 280,
  },
} as const;

const visualUnits = (text: string): number => {
  let units = 0;
  for (const ch of text) {
    units += /[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 1.0 : 0.58;
  }
  return Math.max(1, units);
};

const FALLBACK_LAYERS: LayerItem[] = [
  { name: "Core", note: "Foundation layer" },
  { name: "Middle", note: "Processing layer" },
  { name: "Surface", note: "Outer interface" },
];

export const LayerExplode: React.FC<MotionShotProps<LayerExplodeData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const draw = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width } = useVideoConfig();
  const k30 = fps / 30;
  const f = (n: number) => n * k30;

  const seg = (s: number, d: number, easing: (t: number) => number = EASE.snappy) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, easing),
    });

  const layout = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const font = contractFont(contract, palette, "body", language);
  const safeSentences = Array.isArray(sentences) ? sentences : [];

  const layers =
    Array.isArray(data?.layers) && data.layers.length >= 2
      ? data.layers.slice(0, 6)
      : FALLBACK_LAYERS;
  const n = layers.length;

  const explodeAt = Math.max(f(20), (safeSentences[0]?.start ?? 0.4) * fps + f(6));
  const labelsStart = explodeAt + f(28);
  const labelsDone = labelsStart + n * f(LABEL_EACH) + f(12);
  const tailTarget = durationInFrames - f(BACK_DUR + (n - 1) * BACK + 30);
  const assembleAt = Math.max(
    labelsDone + f(18),
    Math.min(
      safeSentences.length >= 3 ? safeSentences[safeSentences.length - 1].start * fps : tailTarget,
      tailTarget,
    ),
  );
  const closeAt = assembleAt + (n - 1) * f(BACK) + f(BACK_DUR);

  const lift = (i: number) => {
    const up = spring({
      frame: frame - (explodeAt + i * f(STAGGER)),
      fps,
      config: contractSpring(contract, { damping: 15, stiffness: 120 }),
    });
    const down = seg(assembleAt + (n - 1 - i) * f(BACK), f(BACK_DUR), Easing.in(Easing.cubic));
    return up * (1 - down);
  };

  const prep = seg(explodeAt - f(6), f(6), EASE.smooth) * (1 - seg(explodeAt, f(8)));
  const impact =
    frame >= closeAt
      ? Math.sin(Math.min(1, (frame - closeAt) / f(10)) * Math.PI) *
        Math.exp(-(frame - closeAt) / f(8))
      : 0;
  const orbit =
    seg(explodeAt + f(6), Math.max(1, assembleAt - explodeAt), EASE.smooth) *
    (1 - seg(assembleAt, f(24), EASE.smooth));
  const rz = TILT_Z + 10 * orbit;
  const rx = TILT_X - 4 * orbit;
  const stackHeight = (n - 1) * GAP_Z * Math.max(0, ...layers.map((_, i) => lift(i)));
  const pullBack = 1 - 0.12 * orbit;
  const enter = seg(0, f(18));
  const labelsOut = seg(assembleAt - f(10), f(10), Easing.in(Easing.quad));
  const titleIn = seg(closeAt + f(8), f(18), EASE.out);

  return (
    <AbsoluteFill style={{ fontFamily: font }}>
      {data?.title ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            right: width - safe.x1,
            top: layout.titleY,
            textAlign: "center",
            fontSize: layout.titleSize,
            lineHeight: 1.18,
            fontWeight: fontWeight(contract, 780),
            color: palette.ink,
            opacity: titleIn,
            transform: `translateY(${(1 - titleIn) * 30}px)`,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {draw.headline({
            text: data.title,
            fontSize: layout.titleSize,
            color: palette.ink,
            palette,
            progress: titleIn,
            fallback: data.title,
          })}
        </div>
      ) : null}

      <div
        style={{
          position: "absolute",
          left: layout.cx - layout.pageW / 2,
          top: layout.cy - layout.pageH / 2 + stackHeight * 0.32 + 6 * prep + 10 * impact,
          width: layout.pageW,
          height: layout.pageH,
          perspective: 2400,
          opacity: enter,
          transform: `scale(${(0.9 + 0.1 * enter) * pullBack})`,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformStyle: "preserve-3d",
            transform: `rotateX(${rx}deg) rotateZ(${rz}deg)`,
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: -30,
              borderRadius: radius(contract, 40),
              boxShadow: dropShadow(contract, palette, {
                y: 0,
                blur: 60 + impact * 20,
                opacity: 0.35,
              }),
              opacity: 0.6,
            }}
          />
          {layers.map((ly, i) => {
            const k = 1 - (i / Math.max(1, n)) * 0.32;
            const w = layout.pageW * k;
            const h = layout.pageH * k;
            const z = i * 6 + i * GAP_Z * lift(i);
            const isTop = i === n - 1;
            const plateFontSize = Math.max(
              22,
              Math.min(58, (w * 0.82) / Math.max(2, visualUnits(ly.name))),
            );
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: (layout.pageW - w) / 2,
                  top: (layout.pageH - h) / 2,
                  width: w,
                  height: h,
                  transform: `translateZ(${z}px)`,
                  borderRadius: radius(contract, 22),
                  boxShadow: dropShadow(contract, palette, { y: 10, blur: 30, opacity: 0.25 }),
                }}
              >
                {draw.card({
                  width: w,
                  height: h,
                  palette,
                  seed: i + 1,
                  progress: enter,
                  fallback: (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        borderRadius: radius(contract, 22),
                        background: palette.surface,
                        border: `2px solid ${isTop ? palette.accent : palette.muted}`,
                      }}
                    />
                  ),
                })}
                <div
                  style={{
                    position: "absolute",
                    left: 24,
                    top: 18,
                    fontSize: 44,
                    fontWeight: fontWeight(contract, 800),
                    color: isTop ? palette.accent : palette.muted,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {draw.caption({
                    text: String(i + 1),
                    fontSize: 44,
                    color: isTop ? palette.accent : palette.muted,
                    palette,
                    seed: i + 1,
                    progress: enter,
                    fallback: String(i + 1),
                  })}
                </div>
                <div
                  style={{
                    position: "absolute",
                    left: 16,
                    right: 16,
                    bottom: h * 0.16,
                    textAlign: "center",
                    fontSize: plateFontSize,
                    lineHeight: 1.15,
                    fontWeight: fontWeight(contract, 760),
                    color: palette.ink,
                    opacity: 0.88,
                    overflowWrap: "break-word",
                    wordBreak: "normal",
                  }}
                >
                  {draw.caption({
                    text: ly.name,
                    fontSize: plateFontSize,
                    color: palette.ink,
                    palette,
                    seed: i + 1,
                    progress: enter,
                    fallback: ly.name,
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          left: layout.listX,
          top: layout.listY,
          width: layout.listW,
          opacity: 1 - labelsOut,
        }}
      >
        {layers
          .map((ly, i) => ({ ly, i }))
          .reverse()
          .map(({ ly, i }, row) => {
            const a = seg(labelsStart + row * f(LABEL_EACH), f(12), EASE.out);
            const isTop = i === n - 1;
            const cols = aspect === "9:16" ? 2 : 1;
            const col = row % cols;
            const r = Math.floor(row / cols);
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: col * (layout.listW / cols),
                  top: r * layout.rowH,
                  width: layout.listW / cols - 20,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 16,
                  opacity: a,
                  transform: `translateX(${(1 - a) * 24}px)`,
                }}
              >
                <div
                  style={{
                    width: 4,
                    height: layout.nameSize,
                    marginTop: 4,
                    background: isTop ? palette.accent : palette.muted,
                    transform: `scaleY(${a})`,
                    transformOrigin: "top",
                    flex: "none",
                  }}
                />
                <div
                  style={{
                    fontSize: layout.nameSize * 0.8,
                    fontWeight: fontWeight(contract, 800),
                    color: isTop ? palette.accent : palette.muted,
                    fontVariantNumeric: "tabular-nums",
                    flex: "none",
                    marginTop: 2,
                  }}
                >
                  {i + 1}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: layout.nameSize,
                      fontWeight: fontWeight(contract, 740),
                      color: palette.ink,
                      lineHeight: 1.15,
                      overflowWrap: "break-word",
                      wordBreak: "normal",
                    }}
                  >
                    {draw.caption({
                      text: ly.name,
                      fontSize: layout.nameSize,
                      color: palette.ink,
                      palette,
                      seed: i + 21,
                      progress: a,
                      fallback: ly.name,
                    })}
                  </div>
                  {ly.note ? (
                    <div
                      style={{
                        fontSize: layout.noteSize,
                        fontWeight: fontWeight(contract, 500),
                        color: palette.muted,
                        lineHeight: 1.25,
                        marginTop: 4,
                        overflowWrap: "break-word",
                        wordBreak: "normal",
                      }}
                    >
                      {draw.caption({
                        text: ly.note,
                        fontSize: layout.noteSize,
                        color: palette.muted,
                        palette,
                        seed: i + 21,
                        progress: a,
                        fallback: ly.note,
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
      </div>
    </AbsoluteFill>
  );
};

export default LayerExplode;
