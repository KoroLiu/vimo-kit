import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  DIMENSIONS,
  contractEasing,
  contractFont,
  fontWeight,
  getSafeArea,
  glowShadow,
  hexToRgb,
  radius,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const PER1_ZH = 3.5;
const PER1_EN = 1.8;
const HESITATE = 16;
const PERD_ZH = 2.0;
const PERD_EN = 1.0;
const PER2_ZH = 2.5;
const PER2_EN = 1.4;
const BLINK_END = 20;
const HL_FRAMES = 14;

export interface TypeAndCorrectData {
  lead?: string;
  keep: string;
  wrong: string;
  right: string;
  mark?: string;
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
};

const charWidth = (ch: string) => (ch.charCodeAt(0) < 0x2e80 ? 0.58 : 1.0);

export const TypeAndCorrect: React.FC<MotionShotProps<TypeAndCorrectData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const drawSlots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const k30 = fps / 30;
  const f = (n: number) => n * k30;
  const ramp = (f0: number, s0: number, d0: number, ease: (t: number) => number = EASE.snappy) =>
    interpolate(f0, [s0, s0 + Math.max(1e-6, d0)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, ease),
    });

  const safe = getSafeArea(aspect);
  const { height: H } = DIMENSIONS[aspect];
  const isPortrait = aspect === "9:16";

  const keepStr = data?.keep ?? "It takes ";
  const wrongStr = data?.wrong ?? "1,000,000 tries";
  const rightStr = data?.right ?? "only 42 tries";

  const keep = Array.from(keepStr);
  const wrong = Array.from(wrongStr);
  const right = Array.from(rightStr);
  const text1 = [...keep, ...wrong];
  const text2 = [...keep, ...right];

  const isCjk = /[\u3000-\u9FFF\uF900-\uFAFF]/.test(keepStr + wrongStr + rightStr);
  const per1 = isCjk ? PER1_ZH : PER1_EN;
  const perd = isCjk ? PERD_ZH : PERD_EN;
  const per2 = isCjk ? PER2_ZH : PER2_EN;

  const units = (cs: string[]) => cs.reduce((n, ch) => n + charWidth(ch), 0);
  const safeW = safe.x1 - safe.x0;
  const maxUnits = Math.max(units(text1), units(text2), 1);
  const size = Math.round(Math.min(isPortrait ? 84 : 98, (safeW * 0.93) / maxUnits));

  const finalW = units(text2) * size;
  const widest = maxUnits * size + 18;
  const left = Math.max(safe.x0, Math.min((safe.x0 + safe.x1 - finalW) / 2, safe.x1 - widest));
  const midY = Math.min((safe.y0 + safe.y1) / 2, H / 2);

  const T1 = f(4);
  const typed1 = T1 + Math.max(0, text1.length - 1) * f(per1);
  const want = sentences[1] ? sentences[1].start * fps : typed1 + f(HESITATE);
  const need = wrong.length * f(perd) + f(4) + right.length * f(per2) + f(BLINK_END);
  const DS = Math.max(typed1 + f(HESITATE), Math.min(want, durationInFrames - need));
  const RS = DS + wrong.length * f(perd) + f(4);
  const typed2 = RS + Math.max(0, right.length - 1) * f(per2);
  const OFF = typed2 + f(BLINK_END);

  const n1 = frame < T1 ? 0 : Math.min(text1.length, Math.floor((frame - T1) / f(per1)) + 1);
  const removed = frame < DS ? 0 : Math.min(wrong.length, Math.floor((frame - DS) / f(perd)) + 1);
  const n2 = frame < RS ? 0 : Math.min(right.length, Math.floor((frame - RS) / f(per2)) + 1);
  const shown = [...text1.slice(0, Math.max(keep.length, n1 - removed)).slice(0, n1), ...right.slice(0, n2)];

  const cursorOn = (() => {
    if (frame >= OFF) return false;
    if (frame >= typed2) return Math.floor((frame - typed2) / f(5)) % 2 === 0;
    if (frame >= DS) return true;
    if (frame >= typed1) return Math.floor((frame - typed1) / f(4)) % 2 === 0;
    return true;
  })();

  const markText = data?.mark && rightStr.includes(data.mark) ? data.mark : rightStr;
  const markIdx = Math.max(0, rightStr.indexOf(markText));
  const markBefore = Array.from(rightStr.slice(0, markIdx));
  const hlX = left + units([...keep, ...markBefore]) * size;
  const hlW = units(Array.from(markText)) * size;
  const hl = ramp(frame, Math.ceil(typed2) + 1, f(HL_FRAMES));
  const accRgb = hexToRgb(palette.accent);
  const font = contractFont(contract, palette, "body", language);
  const leadIn = ramp(frame, 0, f(10), EASE.out);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {drawSlots.has("emphasis") ? (
        <div
          style={{
            position: "absolute",
            left: hlX - 10,
            top: midY - size * 0.55,
            width: hlW + 20,
            height: size * 1.1,
          }}
        >
          {drawSlots.emphasis({
            width: hlW + 20,
            height: size * 1.1,
            color: palette.accent,
            palette,
            progress: hl,
            fallback: null,
          })}
        </div>
      ) : hl > 0 ? (
        <div
          style={{
            position: "absolute",
            left: hlX - 10,
            top: midY + size * 0.06,
            width: (hlW + 20) * hl,
            height: size * 0.36,
            borderRadius: radius(contract, 6),
            background: `rgba(${accRgb},0.32)`,
          }}
        />
      ) : null}

      {data?.lead ? (
        <div
          style={{
            position: "absolute",
            left: left + 4,
            top: midY - size * 0.55 - (isPortrait ? 60 : 68),
            maxWidth: safeW,
            fontFamily: font,
            fontSize: isPortrait ? 36 : 42,
            fontWeight: fontWeight(contract, 500),
            color: palette.muted,
            opacity: drawSlots.has("caption") ? 1 : leadIn,
            whiteSpace: "nowrap",
          }}
        >
          {drawSlots.caption({
            text: data.lead,
            fontSize: isPortrait ? 36 : 42,
            color: palette.muted,
            palette,
            progress: leadIn,
            fallback: data.lead,
          })}
        </div>
      ) : null}

      <div
        style={{
          position: "absolute",
          left,
          top: midY - (size * 1.1) / 2,
          display: "flex",
          alignItems: "center",
          height: size * 1.1,
        }}
      >
        {shown.map((ch, i) => (
          <span
            key={i}
            style={{
              display: "inline-block",
              width: charWidth(ch) * size,
              textAlign: "center",
              fontFamily: font,
              fontSize: size,
              fontWeight: fontWeight(contract, 800),
              color: palette.ink,
              lineHeight: 1.1,
            }}
          >
            {ch === " " ? "\u00A0" : ch}
          </span>
        ))}
        {cursorOn ? (
          <span
            style={{
              display: "inline-block",
              width: 6,
              height: size * 0.96,
              marginLeft: 4,
              borderRadius: radius(contract, 3),
              background: palette.accent,
              boxShadow: glowShadow(contract, palette.accent, 12, 0.35),
            }}
          />
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export default TypeAndCorrect;
