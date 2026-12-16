import React from "react";
import { random } from "remotion";
import type { Palette } from "@vimo-kit/runtime/public";
import { HAIR_STYLES } from "./Avatar";
import { characterShape, OUTFITS, SKIN_TONES } from "./Character";
import { Graphic } from "./Graphic";

const DIMMED_OPACITY = 0.22;
const ACCENT_CYCLE = ["accent", "accent2", "accent3"] as const;

export interface CrowdRowProps {
  /** Number of characters in the row (default 9). */
  count?: number;
  /** Per-index dim factor (0 = active/lit, 1 = dimmed/eliminated). */
  dimmed?: (index: number) => number;
  width: number;
  height: number;
  palette: Palette;
  /** Staggered left-to-right entrance progress (0..1). */
  progress?: number;
  /** Randomize hair, body type, outfit, and accent per person (default true). */
  varied?: boolean;
  seed?: number;
  style?: React.CSSProperties;
}

/**
 * Row of standing vector characters for visualizing ratios, cohorts, attrition, or "N out of M".
 * Each character renders through the active style's `graphic` DrawSlot.
 */
export function CrowdRow({
  count = 9,
  dimmed = () => 0,
  width,
  height,
  palette,
  progress = 1,
  varied = true,
  seed = 1,
  style,
}: CrowdRowProps) {
  const cellWidth = width / count;
  const charHeight = Math.min(height, (cellWidth * 0.92 * 540) / 320);
  const charWidth = (charHeight * 320) / 540;

  const pick = <T,>(list: readonly T[], i: number, tag: string): T =>
    list[Math.floor(random(`crowd-row-${seed}-${i}-${tag}`) * list.length)];

  return (
    <div style={{ position: "relative", width, height, ...style }}>
      {new Array(count).fill(0).map((_, i) => {
        const itemProgress = Math.max(0, Math.min(1, progress * count - i));
        if (itemProgress <= 0) return null;
        const d = Math.max(0, Math.min(1, dimmed(i)));
        const accentKey = varied ? pick(ACCENT_CYCLE, i, "accent") : "accent";
        const localPalette =
          accentKey !== "accent" ? { ...palette, accent: palette[accentKey] } : palette;
        const shape = characterShape({
          pose: "stand",
          hair: varied ? pick(HAIR_STYLES, i, "hair") : "short2",
          expression: d > 0.5 ? "tired" : "calm",
          bodyType: varied ? pick(["medium", "slim", "broad"] as const, i, "body") : "medium",
          outfit: varied ? pick(OUTFITS, i, "outfit") : "tshirt",
          colorScheme: varied ? pick(SKIN_TONES, i, "scheme") : "default",
        });
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: cellWidth * i + (cellWidth - charWidth) / 2,
              top: height - charHeight,
              width: charWidth,
              height: charHeight,
              opacity: 1 - d * (1 - DIMMED_OPACITY),
            }}
          >
            <Graphic
              shape={shape}
              width={charWidth}
              height={charHeight}
              progress={itemProgress}
              palette={localPalette}
              seed={seed * 100 + i}
            />
          </div>
        );
      })}
    </div>
  );
}
