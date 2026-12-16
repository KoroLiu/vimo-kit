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
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const GROW = 9;
const FLOW_SPEED = 4.6;
const FLOW_PERIOD = 74;
const HOLD = 18;

export interface HubSpokeData {
  center: string;
  centerNote?: string;
  items: string[];
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
};

function visualUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    u += /[\u3000-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1.0 : 0.56;
  }
  return Math.max(1, u);
}

const LAYOUT = {
  "16:9": { cx: 960, cy: 520, rx: 630, ry: 270, cardW: 420, cardH: 215, bigSize: 72, noteSize: 30, chipH: 78, chipSize: 32 },
  "9:16": { cx: 540, cy: 760, rx: 325, ry: 410, cardW: 420, cardH: 225, bigSize: 68, noteSize: 30, chipH: 76, chipSize: 30 },
} as const;

export const HubSpoke: React.FC<MotionShotProps<HubSpokeData>> = ({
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
  const seg = (s: number, d: number, ease: (t: number) => number = EASE.snappy) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const L = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const bodyFont = contractFont(contract, palette, "body", language);
  const titleFont = contractFont(contract, palette, "title", language);

  const center = data?.center ?? "Core Hub";
  const items = (data?.items?.length ? data.items : ["Input A", "Input B", "Input C", "Input D"]).slice(0, 8);
  const count = items.length;

  const tIcon = Math.max(f(18), (sentences[0]?.start ?? 0.3) * fps + f(12));
  const tPipe = Math.max(
    tIcon + f(HOLD),
    Math.min(sentences[1] ? sentences[1].start * fps : tIcon + f(30), durationInFrames - f(GROW + 40)),
  );

  const cardIn = spring({ frame: frame - f(2), fps, config: contractSpring(contract, { damping: 14, stiffness: 140 }) });
  const iconIn = spring({ frame: frame - tIcon, fps, config: contractSpring(contract, { damping: 11, stiffness: 170 }) });
  const grow = seg(tPipe, f(GROW), Easing.out(Easing.cubic));
  const connected = frame >= tPipe + f(GROW);
  const ripple = seg(tPipe + f(GROW), f(16), EASE.out);
  const glowUp = seg(tPipe + f(GROW), f(12));
  const push = 1 + 0.02 * seg(0, durationInFrames, Easing.linear);

  const chipWidth = (s: string) => Math.min(340, Math.max(150, visualUnits(s) * L.chipSize * 1.15 + 56));

  const positions = items.map((_, i) => {
    const a = -Math.PI / 2 + (i / count) * Math.PI * 2 + (count % 2 === 0 ? Math.PI / count : 0);
    return { x: L.cx + Math.cos(a) * L.rx, y: L.cy + Math.sin(a) * L.ry };
  });

  const pipes = positions.map((p, i) => {
    const dx = L.cx - p.x;
    const dy = L.cy - p.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const cardTrim = Math.min(
      Math.abs((L.cardW / 2 + 16) / (ux || 1e-6)),
      Math.abs((L.cardH / 2 + 16) / (uy || 1e-6)),
    );
    const chipHalfW = chipWidth(items[i]) / 2 + 10;
    const chipTrim = Math.min(
      Math.abs(chipHalfW / (ux || 1e-6)),
      Math.abs((L.chipH / 2 + 10) / (uy || 1e-6)),
    );
    const a = { x: p.x + ux * chipTrim, y: p.y + uy * chipTrim };
    const b = { x: L.cx - ux * cardTrim, y: L.cy - uy * cardTrim };
    return { a, b, len: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) };
  });

  const centerSize = Math.min(L.bigSize, Math.floor((L.cardW * 0.86) / Math.max(2, visualUnits(center))));

  return (
    <AbsoluteFill style={{ fontFamily: bodyFont, transform: `scale(${push.toFixed(4)})` }}>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        {pipes.map((g, i) => {
          const curLen = g.len * grow;
          if (curLen <= 0.5) return null;
          const ex = g.a.x + ((g.b.x - g.a.x) * curLen) / g.len;
          const ey = g.a.y + ((g.b.y - g.a.y) * curLen) / g.len;
          return (
            <g key={i}>
              <line
                x1={g.a.x}
                y1={g.a.y}
                x2={ex}
                y2={ey}
                stroke={palette.accent}
                strokeWidth={Math.max(3, strokeWidth(contract, 6))}
                strokeLinecap="round"
                opacity={0.35 + 0.35 * glowUp}
              />
              <line
                x1={g.a.x}
                y1={g.a.y}
                x2={ex}
                y2={ey}
                stroke={palette.accent}
                strokeWidth={Math.max(1.2, strokeWidth(contract, 2))}
                strokeLinecap="round"
              />
              {connected ? (
                <line
                  x1={g.a.x}
                  y1={g.a.y}
                  x2={g.b.x}
                  y2={g.b.y}
                  stroke={palette.accent2}
                  strokeWidth={Math.max(3, strokeWidth(contract, 6))}
                  strokeLinecap="round"
                  strokeDasharray={`16 ${FLOW_PERIOD - 16}`}
                  strokeDashoffset={(-(frame - tPipe) / k30) * FLOW_SPEED}
                  opacity={glowUp}
                />
              ) : null}
              {ripple > 0 && ripple < 1 ? (
                <circle
                  cx={g.b.x}
                  cy={g.b.y}
                  r={6 + ripple * 26}
                  fill="none"
                  stroke={palette.accent}
                  strokeWidth={Math.max(1.2, strokeWidth(contract, 2))}
                  opacity={1 - ripple}
                />
              ) : null}
            </g>
          );
        })}
      </svg>

      <div
        style={{
          position: "absolute",
          left: L.cx - L.cardW / 2,
          top: L.cy - L.cardH / 2,
          width: L.cardW,
          height: L.cardH,
          opacity: Math.min(1, cardIn * 1.5),
          transform: `scale(${(0.85 + 0.15 * cardIn).toFixed(4)})`,
          borderRadius: radius(contract, 28),
          boxShadow: dropShadow(contract, palette, { y: 18, blur: 44, opacity: 0.3 + 0.1 * glowUp }),
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "0 20px",
          boxSizing: "border-box",
        }}
      >
        {drawSlots.card({
          width: L.cardW,
          height: L.cardH,
          palette,
          seed: 1,
          progress: cardIn,
          fallback: (
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: radius(contract, 28),
                background: palette.surface,
                border: `2px solid ${palette.accent}`,
              }}
            />
          ),
        })}
        <div
          style={{
            position: "relative",
            fontFamily: titleFont,
            fontSize: centerSize,
            fontWeight: fontWeight(contract, 800),
            color: palette.ink,
            lineHeight: 1.08,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {drawSlots.headline({
            text: center,
            fontSize: centerSize,
            color: palette.ink,
            palette,
            progress: cardIn,
            fallback: center,
          })}
        </div>
        {data?.centerNote ? (
          <div
            style={{
              position: "relative",
              marginTop: 10,
              fontSize: L.noteSize,
              fontWeight: fontWeight(contract, 520),
              color: palette.muted,
              overflowWrap: "break-word",
              wordBreak: "normal",
            }}
          >
            {drawSlots.caption({
              text: data.centerNote,
              fontSize: L.noteSize,
              color: palette.muted,
              palette,
              progress: cardIn,
              fallback: data.centerNote,
            })}
          </div>
        ) : null}
      </div>

      {items.map((label, i) => {
        const p = positions[i];
        const w = chipWidth(label);
        if (iconIn <= 0.001) return null;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: Math.max(safe.x0, Math.min(safe.x1 - w, p.x - w / 2)),
              top: p.y - L.chipH / 2,
              width: w,
              height: L.chipH,
              opacity: Math.min(1, iconIn * 1.6),
              transform: `scale(${iconIn.toFixed(4)})`,
              borderRadius: radius(contract, L.chipH / 2),
              boxShadow: dropShadow(contract, palette, { y: 6, blur: 18, opacity: 0.25 }),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "0 18px",
              boxSizing: "border-box",
            }}
          >
            {drawSlots.card({
              width: w,
              height: L.chipH,
              palette,
              seed: i + 2,
              progress: iconIn,
              fallback: (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: radius(contract, L.chipH / 2),
                    background: palette.surface,
                    border: `2px solid ${connected ? palette.accent : palette.muted}`,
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
                text: label,
                fontSize: L.chipSize,
                color: palette.ink,
                palette,
                seed: i + 2,
                progress: iconIn,
                fallback: label,
              })}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export default HubSpoke;
