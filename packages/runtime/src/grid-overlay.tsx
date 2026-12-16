import type React from "react";
import { AbsoluteFill, type CalculateMetadataFunction } from "remotion";
import { DIMENSIONS, getSafeArea, type AspectRatio } from "./types.js";

export const GRID_SIZE = 6;
const COL_LABELS = "ABCDEF";

export type GridOverlayProps = {
  aspect: AspectRatio;
};

/**
 * 6x6 coordinate grid overlay (columns A-F, rows 1-6) with red SUB zone banner.
 * Rendered as a transparent single frame and composited onto contact sheets during `vimo gate`.
 */
export const GridOverlay: React.FC<GridOverlayProps> = ({ aspect }) => {
  const { width, height } = DIMENSIONS[aspect];
  const subtitleTop = getSafeArea(aspect).subtitleTop;
  const cw = width / GRID_SIZE;
  const ch = height / GRID_SIZE;
  const fontSize = Math.round(Math.min(cw, ch) * 0.2);

  const line = (key: string, style: React.CSSProperties) => (
    <div
      key={key}
      style={{
        position: "absolute",
        background: "rgba(255,0,255,0.55)",
        boxShadow: "0 0 0 1px rgba(0,0,0,0.45)",
        ...style,
      }}
    />
  );

  return (
    <AbsoluteFill style={{ background: "transparent" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: subtitleTop,
          width,
          height: height - subtitleTop,
          background: "rgba(255,40,40,0.22)",
        }}
      />
      <div
        style={{
          position: "absolute",
          right: 12,
          top: subtitleTop + 8,
          font: `700 ${fontSize}px monospace`,
          color: "rgba(255,60,60,0.95)",
        }}
      >
        SUB
      </div>
      {Array.from({ length: GRID_SIZE - 1 }, (_, i) =>
        line(`v${i}`, { left: cw * (i + 1) - 1, top: 0, width: 3, height }),
      )}
      {Array.from({ length: GRID_SIZE - 1 }, (_, i) =>
        line(`h${i}`, { top: ch * (i + 1) - 1, left: 0, height: 3, width }),
      )}
      {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, k) => {
        const col = k % GRID_SIZE;
        const row = Math.floor(k / GRID_SIZE);
        return (
          <div
            key={`cell-${k}`}
            style={{
              position: "absolute",
              left: col * cw + 6,
              top: row * ch + 6,
              padding: "0 6px",
              font: `700 ${fontSize}px monospace`,
              lineHeight: 1.2,
              color: "#fff",
              background: "rgba(255,0,255,0.7)",
              borderRadius: 4,
            }}
          >
            {COL_LABELS[col]}
            {row + 1}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export const gridOverlayMetadata: CalculateMetadataFunction<GridOverlayProps> = ({ props }) => {
  const { width, height } = DIMENSIONS[props.aspect];
  return { durationInFrames: 1, fps: 30, width, height };
};
