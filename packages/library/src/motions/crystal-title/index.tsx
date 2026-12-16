import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  contractEasing,
  contractFont,
  fontWeight,
  getSafeArea,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

// Tuned timing constants (at 30fps)
const START = 16;
const DUR = 52;
const TRACK = 0.32;
const FILL = 14;

export interface CrystalTitleData {
  title: string;
  note?: string;
}

const LAYOUT = {
  "16:9": { size: 150, maxW: 1560, note: 40 },
  "9:16": { size: 128, maxW: 880, note: 36 },
} as const;

const complexityCache = new Map<string, { loopRatio: number; thinFactor: number }>();

function measureGlyphComplexity(
  ch: string,
  font: string,
  weight: number,
): { loopRatio: number; thinFactor: number } {
  const key = `${font}|${weight}|${ch}`;
  const cached = complexityCache.get(key);
  if (cached) return cached;

  let perimeterRatio = 5.5;
  if (typeof document !== "undefined" && ch.trim()) {
    const S = 64;
    const F = 52;
    const cv = document.createElement("canvas");
    cv.width = S;
    cv.height = S;
    const ctx = cv.getContext("2d");
    if (ctx) {
      ctx.font = `${weight} ${F}px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgb(0,0,0)";
      ctx.fillText(ch, S / 2, S / 2);
      const d = ctx.getImageData(0, 0, S, S).data;
      let edgePixels = 0;
      for (let y = 1; y < S - 1; y++) {
        for (let x = 1; x < S - 1; x++) {
          const on = d[(y * S + x) * 4 + 3] > 96;
          if (!on) continue;
          if (
            d[(y * S + x - 1) * 4 + 3] <= 96 ||
            d[(y * S + x + 1) * 4 + 3] <= 96 ||
            d[((y - 1) * S + x) * 4 + 3] <= 96 ||
            d[((y + 1) * S + x) * 4 + 3] <= 96
          ) {
            edgePixels++;
          }
        }
      }
      if (edgePixels > 0) perimeterRatio = edgePixels / F;
    }
  }

  const loopRatio = Math.max(1.85, Math.min(3.5, 1.55 + perimeterRatio * 0.14));
  const thinFactor = Math.max(0.56, Math.min(1, 1 - Math.max(0, perimeterRatio - 5.8) * 0.048));
  const res = { loopRatio, thinFactor };
  complexityCache.set(key, res);
  return res;
}

function charCellUnit(ch: string): number {
  if (/[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch)) return 1.0;
  if (ch === " ") return 0.45;
  return 0.68;
}

export const CrystalTitle: React.FC<MotionShotProps<CrystalTitleData>> = ({
  data,
  palette,
  aspect,
  language,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const title = data?.title?.trim() || "DARK MATTER";
  const note = data?.note?.trim() || undefined;

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const seg = (s: number, d: number, e: (t: number) => number) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: contractEasing(contract, e),
    });

  const L = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const titleFont = contractFont(contract, palette, "title", language);
  const bodyFont = contractFont(contract, palette, "body", language);
  const weight = fontWeight(contract, 500);

  const chars = Array.from(title);
  const hasCjk = chars.some((ch) => /[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch));
  const trackRatio = hasCjk ? TRACK : TRACK * 0.68;

  const unitCells = chars.map(charCellUnit);
  const totalUnits =
    unitCells.reduce((sum, u) => sum + u, 0) + Math.max(0, chars.length - 1) * trackRatio;
  const size = Math.min(L.size, L.maxW / Math.max(1, totalUnits));
  const gap = size * trackRatio;
  const cellWidths = unitCells.map((u) => u * size);
  const totalWidth =
    cellWidths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * gap;

  const xStarts: number[] = [];
  let cursor = (width - totalWidth) / 2;
  for (let i = 0; i < chars.length; i++) {
    xStarts.push(cursor);
    cursor += cellWidths[i] + gap;
  }

  const drawProgress = seg(f(START), f(DUR), Easing.inOut(Easing.cubic));
  const solidProgress = seg(f(START + DUR - 4), f(FILL), Easing.out(Easing.quad));
  const lineExpand = seg(f(START + DUR), f(18), Easing.out(Easing.cubic));
  const noteProgress = seg(f(START + DUR + 8), f(18), Easing.out(Easing.cubic));
  const push = 1 + 0.03 * seg(0, f(START + DUR + 60), Easing.inOut(Easing.quad));

  const cy = (safe.y0 + safe.y1) / 2 - size * 0.2;
  const baseStroke = Math.max(1.35, strokeWidth(contract, 2.3));
  const innerTint = Math.max(0, Math.min(1, (drawProgress - 0.65) / 0.35)) * 0.32;

  return (
    <AbsoluteFill style={{ transform: `scale(${push})`, overflow: "hidden" }}>
      {/* Simultaneous outline drawing layer */}
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, opacity: 1 - solidProgress }}>
        {chars.map((ch, i) => {
          if (!ch.trim()) return null;
          const { loopRatio, thinFactor } = measureGlyphComplexity(ch, titleFont, weight);
          const dashLen = size * loopRatio;
          const cx = xStarts[i] + cellWidths[i] / 2;
          return (
            <text
              key={i}
              x={cx}
              y={cy + size * 0.36}
              textAnchor="middle"
              fontFamily={titleFont}
              fontSize={size}
              fontWeight={weight}
              fill={palette.ink}
              fillOpacity={innerTint * (1 - thinFactor * 0.4)}
              stroke={palette.ink}
              strokeWidth={baseStroke * thinFactor}
              strokeDasharray={`${dashLen} ${dashLen * 2}`}
              strokeDashoffset={dashLen * (1 - drawProgress)}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {ch}
            </text>
          );
        })}
      </svg>

      {/* Settled solid glyphs routed through headline DrawSlot */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: cy - size * 0.6,
          height: size * 1.2,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap,
          opacity: solidProgress,
          fontFamily: titleFont,
          fontSize: size,
          fontWeight: weight,
          color: palette.ink,
          lineHeight: 1,
        }}
      >
        {chars.map((ch, i) => (
          <span
            key={i}
            style={{ display: "inline-block", width: cellWidths[i], textAlign: "center" }}
          >
            {ch === " "
              ? "\u00A0"
              : slots.headline({
                  text: ch,
                  fontSize: size,
                  color: palette.ink,
                  palette,
                  seed: i + 1,
                  progress: solidProgress,
                  fallback: ch,
                })}
          </span>
        ))}
      </div>

      <div
        style={{
          position: "absolute",
          left: width / 2 - (totalWidth * lineExpand) / 2,
          top: cy + size * 0.75,
          width: totalWidth * lineExpand,
          height: Math.max(1.5, strokeWidth(contract, 2)),
          background: palette.accent,
        }}
      />

      {note ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            right: width - safe.x1,
            top: cy + size * 0.75 + 34,
            textAlign: "center",
            fontFamily: bodyFont,
            fontSize: L.note,
            fontWeight: fontWeight(contract, 500),
            letterSpacing: hasCjk ? "0.2em" : "0.1em",
            lineHeight: 1.35,
            color: palette.muted,
            opacity: slots.has("caption") ? 1 : noteProgress,
            transform: slots.has("caption")
              ? undefined
              : `translateY(${((1 - noteProgress) * 14).toFixed(2)}px)`,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {slots.caption({
            text: note,
            fontSize: L.note,
            color: palette.muted,
            palette,
            progress: noteProgress,
            fallback: note,
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export default CrystalTitle;
