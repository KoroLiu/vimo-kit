import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  blurPx,
  contractEasing,
  contractFont,
  contractSpring,
  fontWeight,
  useContract,
  type Palette,
} from "@vimo-kit/runtime/public";

export interface OdometerProps {
  /** Starting non-negative integer. */
  from?: number;
  /** Target non-negative integer. */
  to: number;
  fontSize?: number;
  color?: string;
  palette: Palette;
  /** `differential`: each digit spins independently; `carry`: mechanical carry on 9->0 rollovers. */
  mode?: "differential" | "carry";
  startSec?: number;
  durationSec?: number;
  /** Optional external 0..1 progress override. */
  progress?: number;
  thousandsSeparator?: boolean;
  prefix?: string;
  suffix?: string;
}

const CARRY_THRESHOLD = 0.88;
const CARRY_FRAMES = 24;
const REVEAL_START = 0.4;
const REVEAL_OFFSET = 0.3;

function digitDistance(from: number, to: number, place: number): number {
  const weight = 10 ** place;
  const up = to >= from;
  const diff = Math.abs(to - from);
  const startDigit = Math.floor(from / weight) % 10;
  const endDigit = Math.floor(to / weight) % 10;
  const fullTurns = Math.floor(diff / (weight * 10));
  const rem = up ? (endDigit - startDigit + 10) % 10 : (startDigit - endDigit + 10) % 10;
  const total = fullTurns * 10 + rem;
  return up ? total : -total;
}

function mod10(v: number): number {
  return ((v % 10) + 10) % 10;
}

function carryPosition(current: number, place: number, springFn: (t: number) => number): number {
  if (current <= 0) return 0;
  if (place === 0) return mod10(current);
  const digit = Math.floor(current / 10 ** place) % 10;
  const frac = current / 10 ** place - Math.floor(current / 10 ** place);
  if (frac <= CARRY_THRESHOLD) return digit;
  return mod10(digit + springFn((frac - CARRY_THRESHOLD) / (1 - CARRY_THRESHOLD)));
}

/** Mechanical rolling odometer counter supporting differential spin and carry-over modes. */
export const Odometer: React.FC<OdometerProps> = ({
  from = 0,
  to,
  fontSize = 112,
  color,
  palette,
  mode = "differential",
  startSec = 0,
  durationSec = 1.8,
  progress,
  thousandsSeparator = true,
  prefix,
  suffix,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const startVal = Math.max(0, Math.round(from));
  const endVal = Math.max(0, Math.round(to));
  const curve = contractEasing(contract, Easing.out(Easing.poly(4)));

  const evalProgress = (f: number) =>
    progress !== undefined
      ? Math.max(0, Math.min(1, progress))
      : interpolate(f / fps, [startSec, startSec + Math.max(0.1, durationSec)], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: curve,
        });

  const e = evalProgress(frame);
  const current = Math.max(0, startVal + e * (endVal - startVal));
  const maxVal = Math.max(startVal, endVal);
  const digits = String(maxVal).length;
  const cellHeight = Math.round(fontSize * 1.12);

  const springCfg = contractSpring(contract, { damping: 24, stiffness: 180, mass: 0.9 });
  const springFull = spring({ frame: CARRY_FRAMES, fps, config: springCfg }) || 1;
  const springFn = (t: number) => spring({ frame: t * CARRY_FRAMES, fps, config: springCfg }) / springFull;

  const columns: React.ReactNode[] = [];
  for (let place = 0; place < digits; place++) {
    const threshold = 10 ** place;
    const reveal =
      place === 0 || startVal >= threshold
        ? 1
        : interpolate(current, [threshold * REVEAL_START, threshold], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: contractEasing(contract, Easing.inOut(Easing.sin)),
          });

    if (thousandsSeparator && place > 0 && place % 3 === 0) {
      columns.unshift(
        <span
          key={`sep-${place}`}
          style={{
            display: "inline-block",
            width: "0.3em",
            height: cellHeight,
            lineHeight: `${cellHeight}px`,
            textAlign: "center",
            opacity: reveal,
          }}
        >
          ,
        </span>,
      );
    }

    const startDigit = Math.floor(startVal / threshold) % 10;
    const dist = digitDistance(startVal, endVal, place);
    const val = mode === "carry" ? carryPosition(current, place, springFn) : mod10(startDigit + e * dist);
    const frameDelta =
      progress !== undefined ? 0 : Math.abs(evalProgress(frame + 1) - e) * Math.abs(dist) * cellHeight;
    const motionBlur = frameDelta > 6 ? blurPx(contract, Math.min(3.5, frameDelta * 0.04)) : 0;

    columns.unshift(
      <span
        key={`d-${place}`}
        style={{
          display: "inline-block",
          overflow: "hidden",
          height: cellHeight,
          width: "0.62em",
          verticalAlign: "top",
          textAlign: "center",
          opacity: reveal,
          transform: `translateY(${(1 - reveal) * fontSize * REVEAL_OFFSET}px)`,
        }}
      >
        <span
          style={{
            display: "flex",
            flexDirection: "column",
            transform: `translateY(${-val * cellHeight}px)`,
            filter: motionBlur > 0 ? `blur(${motionBlur.toFixed(2)}px)` : undefined,
          }}
        >
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d, i) => (
            <span key={i} style={{ height: cellHeight, lineHeight: `${cellHeight}px` }}>
              {d}
            </span>
          ))}
        </span>
      </span>,
    );
  }

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        fontSize,
        fontWeight: fontWeight(contract, 800),
        color: color ?? palette.ink,
        fontFamily: contractFont(contract, palette, "number"),
        fontVariantNumeric: "tabular-nums",
        letterSpacing: "-0.02em",
        lineHeight: 1,
      }}
    >
      {prefix ? (
        <span
          style={{
            fontSize: "0.62em",
            marginRight: "0.1em",
            color: palette.muted,
            fontWeight: fontWeight(contract, 600),
          }}
        >
          {prefix}
        </span>
      ) : null}
      <span style={{ display: "inline-flex", alignItems: "flex-start" }}>{columns}</span>
      {suffix ? (
        <span
          style={{
            fontSize: "0.46em",
            marginLeft: "0.12em",
            color: palette.muted,
            fontWeight: fontWeight(contract, 600),
          }}
        >
          {suffix}
        </span>
      ) : null}
    </span>
  );
};
