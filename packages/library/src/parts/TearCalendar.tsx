import React from "react";
import { Easing, random } from "remotion";
import {
  cardStyle,
  contractEasing,
  contractFont,
  fontWeight,
  useContract,
  useDrawSlots,
  type Palette,
} from "@vimo-kit/runtime/public";
import { Graphic } from "./Graphic";
import type { VectorShape } from "./types";

const FLY_OUT_PAGES = 2.5;
const MAX_FLYING_PAGES = 4;
const PAGE_HEIGHT_RATIO = 0.9;
const HEADER_HEIGHT_RATIO = 0.22;

const rectPath = (x: number, y: number, w: number, h: number, r = 0): string =>
  r
    ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`
    : `M${x} ${y}h${w}v${h}h${-w}z`;

const HEADER_SHAPE: VectorShape = {
  viewBox: [0, -12, 100, 12 + 100 * HEADER_HEIGHT_RATIO],
  strokeWidth: 1.6,
  layers: [
    { role: "accent", d: rectPath(0, 0, 100, 100 * HEADER_HEIGHT_RATIO) },
    { role: "stroke", d: rectPath(0, 0, 100, 100 * HEADER_HEIGHT_RATIO) },
    ...[28, 72].map((x) => ({
      role: "stroke" as const,
      d: rectPath(x - 2.5, -10, 5, 18, 2.5),
    })),
  ],
};

export interface TearCalendarProps {
  /** Starting integer shown on the first page (e.g. 1991). */
  from: number;
  /** Ending integer shown on the final page (e.g. 2024). */
  to: number;
  /** Flip progress from 0 to 1. */
  progress: number;
  /** Optional unit label below the number (e.g. "YEARS", "DAYS"). */
  unit?: string;
  /** Calendar width in pixels (height is ~1.12x width). */
  width: number;
  palette: Palette;
  /** Entrance progress from 0 to 1 for the binding header and page reveal. */
  enterProgress?: number;
  seed?: number;
  style?: React.CSSProperties;
}

/**
 * Wall tear-off calendar with flying pages, styled through the active theme's
 * `card`, `headline`, `caption`, and `graphic` DrawSlots.
 */
export function TearCalendar({
  from,
  to,
  progress,
  unit,
  width,
  palette,
  enterProgress = 1,
  seed = 1,
  style,
}: TearCalendarProps) {
  const contract = useContract();
  const slots = useDrawSlots();
  const pageHeight = width * PAGE_HEIGHT_RATIO;
  const headerHeight = width * HEADER_HEIGHT_RATIO;
  const totalPages = Math.max(0, Math.round(to - from));
  const flippedFloat =
    totalPages *
    contractEasing(contract, Easing.out(Easing.cubic))(Math.max(0, Math.min(1, progress)));
  const flippedCount = Math.floor(flippedFloat + 1e-6);
  const fontSize = width * 0.26;

  const renderPage = (num: number) => (
    <div style={{ position: "relative", width, height: pageHeight }}>
      {slots.card({
        width,
        height: pageHeight,
        progress: 1,
        palette,
        seed,
        fallback: (
          <div
            style={{
              position: "absolute",
              inset: 0,
              ...cardStyle(contract, palette, {
                background: palette.surface,
                radius: 6,
                shadow: { y: 6, blur: 10, opacity: 0.3 },
              }),
            }}
          />
        ),
      })}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: width * 0.02,
        }}
      >
        {slots.headline({
          text: String(num),
          fontSize,
          color: palette.ink,
          palette,
          progress: 1,
          seed,
          fallback: (
            <span
              style={{
                fontFamily: contractFont(contract, palette, "number"),
                fontWeight: fontWeight(contract, 800),
                fontSize,
                color: palette.ink,
                lineHeight: 1,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {num}
            </span>
          ),
        })}
        {unit
          ? slots.caption({
              text: unit,
              fontSize: width * 0.08,
              color: palette.muted,
              palette,
              progress: 1,
              seed,
              fallback: (
                <span
                  style={{
                    fontFamily: contractFont(contract, palette, "body"),
                    fontSize: width * 0.08,
                    color: palette.muted,
                  }}
                >
                  {unit}
                </span>
              ),
            })
          : null}
      </div>
    </div>
  );

  const flyingPages: React.ReactNode[] = [];
  for (let k = Math.max(0, flippedCount - MAX_FLYING_PAGES); k < flippedCount; k++) {
    const u = (flippedFloat - (k + 1)) / FLY_OUT_PAGES;
    if (u >= 1) continue;
    const dir = random(`tear-calendar-${seed}-${k}`) > 0.5 ? 1 : -1;
    flyingPages.push(
      <div
        key={k}
        style={{
          position: "absolute",
          left: 0,
          top: headerHeight,
          transformOrigin: "50% 0%",
          transform: `translate(${(dir > 0 ? 1 : -0.4) * width * (0.08 + 1.1 * u)}px, ${width * (-0.3 * u + 3 * u * u)}px) rotate(${dir * (12 + 150 * u)}deg)`,
          opacity: 1 - u * u * u,
          zIndex: 2,
        }}
      >
        {renderPage(from + k)}
      </div>,
    );
  }

  return (
    <div style={{ position: "relative", width, height: headerHeight + pageHeight, ...style }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: headerHeight,
          opacity: Math.min(1, enterProgress * 1.5),
        }}
      >
        {renderPage(from + flippedCount)}
      </div>
      {flyingPages}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: -width * 0.12,
          width,
          height: headerHeight + width * 0.12,
          zIndex: 3,
        }}
      >
        <Graphic
          shape={HEADER_SHAPE}
          width={width}
          height={headerHeight + width * 0.12}
          progress={enterProgress}
          palette={palette}
          seed={seed}
        />
      </div>
    </div>
  );
}
