import React from "react";
import { useDrawSlots, type Palette } from "@vimo-kit/runtime/public";
import { DefaultGraphic } from "./RenderShape";
import type { VectorShape } from "./types";

export interface GraphicProps {
  shape: VectorShape;
  width: number;
  height: number;
  /** Entrance progress from 0 to 1, interpreted by the active visual style. */
  progress?: number;
  palette: Palette;
  seed?: number;
  style?: React.CSSProperties;
}

/**
 * Style-aware vector part renderer.
 * Delegates rendering of any `VectorShape` (icons, hands, characters, props) to the active
 * style's `graphic` DrawSlot, falling back to `DefaultGraphic` when not overridden.
 */
export function Graphic({
  shape,
  width,
  height,
  progress = 1,
  palette,
  seed = 1,
  style,
}: GraphicProps) {
  const slots = useDrawSlots();
  const base = { shape, width, height, progress, palette, seed };
  return (
    <div style={{ position: "relative", width, height, ...style }}>
      {slots.graphic({ ...base, fallback: <DefaultGraphic {...base} /> })}
    </div>
  );
}
