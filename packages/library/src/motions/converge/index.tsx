import React, { useId } from "react";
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
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const APPEAR_EACH = 6;
const DRAW = 34;
const CONV = 52;
const SHRINK_AT = 0.75;
const ERASE = 18;
const PULSE_LOOP = 36;

export interface ConvergeData {
  sources: string[];
  result: string;
  resultNote?: string;
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
};

interface Pt {
  x: number;
  y: number;
}

const evalBezier = (p: Pt[], t: number): Pt => {
  const u = 1 - t;
  return {
    x: u * u * u * p[0].x + 3 * u * u * t * p[1].x + 3 * u * t * t * p[2].x + t * t * t * p[3].x,
    y: u * u * u * p[0].y + 3 * u * u * t * p[1].y + 3 * u * t * t * p[2].y + t * t * t * p[3].y,
  };
};

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.56;
  }
  return Math.max(1, u);
}

const LAYOUT = {
  "16:9": { horizontal: true, x0: 440, x1: 1360, y0: 220, y1: 800, chipH: 74, chipSize: 32, badge: 118, resultSize: 112, noteSize: 36 },
  "9:16": { horizontal: false, x0: 190, x1: 890, y0: 400, y1: 920, chipH: 70, chipSize: 30, badge: 114, resultSize: 96, noteSize: 34 },
} as const;

export const Converge: React.FC<MotionShotProps<ConvergeData>> = ({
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
  const gid = "cv" + useId().replace(/[^a-zA-Z0-9]/g, "");

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const seg = (s: number, d: number, ease: (t: number) => number = EASE.snappy) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const L = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const safeW = safe.x1 - safe.x0;
  const bodyFont = contractFont(contract, palette, "body", language);
  const titleFont = contractFont(contract, palette, "title", language);

  const srcs = (data?.sources?.length ? data.sources : ["Source A", "Source B", "Source C"]).slice(0, 5);
  const count = srcs.length;
  const result = data?.result ?? "Unified Outcome";

  const hub: Pt = L.horizontal ? { x: L.x1, y: (L.y0 + L.y1) / 2 } : { x: width / 2, y: L.y1 };
  const origins: Pt[] = srcs.map((_, i) => {
    const k = count === 1 ? 0.5 : i / (count - 1);
    return L.horizontal
      ? { x: L.x0, y: L.y0 + (L.y1 - L.y0) * k }
      : { x: L.x0 + (L.x1 - L.x0) * k, y: L.y0 + (count > 3 ? (i % 2) * 116 : 0) };
  });

  const curves = origins.map((s) =>
    L.horizontal
      ? [s, { x: s.x + (hub.x - s.x) * 0.5, y: s.y }, { x: s.x + (hub.x - s.x) * 0.6, y: hub.y }, hub]
      : [s, { x: s.x, y: s.y + (hub.y - s.y) * 0.5 }, { x: hub.x, y: s.y + (hub.y - s.y) * 0.6 }, hub],
  );
  const pathD = (p: Pt[]) => `M ${p[0].x} ${p[0].y} C ${p[1].x} ${p[1].y} ${p[2].x} ${p[2].y} ${p[3].x} ${p[3].y}`;

  const drawnAt = f(10) + count * f(APPEAR_EACH) + f(DRAW);
  const convAt = Math.max(
    drawnAt + f(10),
    Math.min(sentences[1] ? sentences[1].start * fps : drawnAt + f(26), durationInFrames - f(CONV + ERASE + 26)),
  );
  const conv = seg(convAt, f(CONV), Easing.inOut(Easing.cubic));
  const mergedAt = convAt + f(CONV);
  const erase = seg(mergedAt + f(4), f(ERASE), Easing.out(Easing.quad));

  const bump =
    frame >= mergedAt - f(4)
      ? spring({ frame: frame - (mergedAt - f(4)), fps, config: contractSpring(contract, { damping: 9, stiffness: 180 }) })
      : 0;
  const settleBump = seg(mergedAt + f(4), f(12), EASE.out);
  const badgeIn = seg(f(6), f(14), Easing.out(Easing.cubic));
  const badgeScale = (0.7 + 0.3 * badgeIn) * (1 + 0.14 * bump * (1 - settleBump));
  const ripple = seg(mergedAt - f(2), f(20), EASE.out);
  const pan = L.horizontal ? seg(mergedAt + f(4), f(24), EASE.smooth) : 0;
  const shiftX = pan * (width / 2 - hub.x);
  const resIn = seg(mergedAt + f(6), f(18), EASE.out);
  const noteIn = seg(mergedAt + f(14), f(16), EASE.out);
  const flowOp = seg(f(16), f(10)) * (1 - seg(convAt + f(CONV * 0.6), f(10)));

  const chipWidth = (s: string) => Math.min(340, Math.max(140, visualUnits(s) * L.chipSize * 1.15 + 54));
  const fittedResultSize = Math.min(L.resultSize, Math.floor((safeW * 0.9) / Math.max(3, visualUnits(result))));

  return (
    <AbsoluteFill style={{ fontFamily: bodyFont }}>
      <div style={{ position: "absolute", inset: 0, transform: `translateX(${shiftX.toFixed(1)}px)` }}>
        <svg width={width} height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <defs>
            <linearGradient
              id={gid}
              gradientUnits="userSpaceOnUse"
              x1={L.horizontal ? L.x0 : 0}
              y1={L.horizontal ? 0 : L.y0}
              x2={L.horizontal ? hub.x : 0}
              y2={L.horizontal ? 0 : hub.y}
            >
              <stop offset="0" stopColor={palette.muted} stopOpacity={0.5} />
              <stop offset="1" stopColor={palette.ink} />
            </linearGradient>
          </defs>

          {curves.map((p, i) => {
            const d = seg(f(10) + i * f(APPEAR_EACH), f(DRAW), EASE.smooth);
            const vis = Math.max(0, d - erase);
            return (
              <path
                key={i}
                d={pathD(p)}
                pathLength={1}
                fill="none"
                stroke={`url(#${gid})`}
                strokeWidth={Math.max(1.5, strokeWidth(contract, 3))}
                strokeLinecap="round"
                strokeDasharray={`${vis} 2`}
                strokeDashoffset={-erase}
              />
            );
          })}

          {flowOp > 0.01
            ? curves.map((p, i) => {
                const ph = (frame / f(PULSE_LOOP) + i * 0.23) % 1;
                return [0, 1, 2, 3, 4, 5].map((j) => {
                  const t = ph - j * 0.025;
                  if (t < 0) return null;
                  const q = evalBezier(p, t);
                  const r = 7 * (1 - j / 7);
                  return (
                    <g key={`${i}-${j}`} opacity={flowOp * (j ? 0.6 * (1 - j / 6) : 1)}>
                      {j === 0 ? (
                        drawSlots.point({
                          x: q.x,
                          y: q.y,
                          r,
                          color: palette.accent,
                          palette,
                          progress: flowOp,
                          active: true,
                          seed: i + 1,
                          fallback: <circle cx={q.x} cy={q.y} r={r} fill={palette.accent} />,
                        })
                      ) : (
                        <circle cx={q.x} cy={q.y} r={r} fill={palette.accent} />
                      )}
                    </g>
                  );
                });
              })
            : null}

          {ripple > 0 && ripple < 1 ? (
            <circle
              cx={hub.x}
              cy={hub.y}
              r={L.badge / 2 + ripple * 90}
              fill="none"
              stroke={palette.accent}
              strokeWidth={Math.max(1.5, strokeWidth(contract, 3))}
              opacity={1 - ripple}
            />
          ) : null}
        </svg>

        <div
          style={{
            position: "absolute",
            left: hub.x - L.badge / 2,
            top: hub.y - L.badge / 2,
            width: L.badge,
            height: L.badge,
            borderRadius: "50%",
            opacity: badgeIn,
            transform: `scale(${badgeScale.toFixed(4)})`,
            boxShadow: dropShadow(contract, palette, { y: 10, blur: 30, opacity: 0.3 }),
            overflow: "hidden",
          }}
        >
          {drawSlots.card({
            width: L.badge,
            height: L.badge,
            palette,
            seed: 9,
            progress: badgeIn,
            fallback: (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: palette.surface,
                  border: `3px solid ${palette.accent}`,
                  borderRadius: "50%",
                }}
              />
            ),
          })}
          <div
            style={{
              position: "absolute",
              inset: L.badge * 0.32,
              borderRadius: "50%",
              background: palette.accent,
              transform: `scale(${(0.6 + 0.4 * conv).toFixed(4)})`,
            }}
          />
        </div>

        {srcs.map((s, i) => {
          const p = curves[i];
          const q = evalBezier(p, conv);
          const shrink =
            conv < SHRINK_AT
              ? 1 - (conv / SHRINK_AT) * (2 / 3)
              : (1 / 3) * (1 - (conv - SHRINK_AT) / (1 - SHRINK_AT));
          if (shrink <= 0.01) return null;
          const w = chipWidth(s);
          const appear = spring({
            frame: frame - (f(4) + i * f(APPEAR_EACH)),
            fps,
            config: contractSpring(contract, { damping: 12, stiffness: 160 }),
          });
          const left = L.horizontal ? q.x - w : q.x - w / 2;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left,
                top: q.y - L.chipH / 2,
                width: w,
                height: L.chipH,
                opacity: Math.min(1, appear * 1.4),
                transform: `scale(${(appear * shrink).toFixed(4)})`,
                transformOrigin: L.horizontal ? "100% 50%" : "50% 50%",
                borderRadius: radius(contract, L.chipH / 2),
                boxShadow: dropShadow(contract, palette, { y: 6, blur: 18, opacity: 0.25 }),
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "0 16px",
                boxSizing: "border-box",
              }}
            >
              {drawSlots.card({
                width: w,
                height: L.chipH,
                palette,
                seed: i + 1,
                progress: appear,
                fallback: (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: radius(contract, L.chipH / 2),
                      background: palette.surface,
                    }}
                  />
                ),
              })}
              <div
                style={{
                  position: "relative",
                  fontSize: L.chipSize,
                  fontWeight: fontWeight(contract, 640),
                  color: palette.ink,
                  whiteSpace: "nowrap",
                }}
              >
                {drawSlots.caption({
                  text: s,
                  fontSize: L.chipSize,
                  color: palette.ink,
                  palette,
                  seed: i + 1,
                  progress: appear,
                  fallback: s,
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          position: "absolute",
          left: safe.x0,
          right: width - safe.x1,
          top: hub.y + L.badge / 2 + 36,
          textAlign: "center",
          opacity: resIn,
          transform: `translateY(${((1 - resIn) * 30).toFixed(1)}px)`,
        }}
      >
        <div
          style={{
            fontFamily: titleFont,
            fontSize: fittedResultSize,
            fontWeight: fontWeight(contract, 820),
            color: palette.ink,
            lineHeight: 1.06,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.headline({
            text: result,
            fontSize: fittedResultSize,
            color: palette.ink,
            palette,
            progress: resIn,
            fallback: result,
          })}
        </div>
        {data?.resultNote ? (
          <div
            style={{
              marginTop: 18,
              fontSize: L.noteSize,
              lineHeight: 1.25,
              fontWeight: fontWeight(contract, 520),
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

export default Converge;
