import React from "react";
import type { Palette } from "@vimo-kit/runtime/public";
import { avatarShape, HEAD_BOX } from "./Avatar";
import { POSED_BODIES } from "./data/open-peeps-body";
import { Graphic } from "./Graphic";
import type { ShapeLayer, VectorShape } from "./types";

/** All available Open Peeps full-body pose preset keys (37 standing and seated poses). */
export const POSED_PRESETS: string[] = Object.keys(POSED_BODIES);

/** Alignment offset from DiceBear 704 head canvas onto react-peeps full-body canvas. */
const HEAD_OFFSET: [number, number] = [25.6, -144.3];

export interface PosedCharacterShapeOptions {
  pose?: string;
  hair?: string;
  expression?: string;
}

/** Build a full-body Open Peeps VectorShape by combining a preset body with a customizable head. */
export function posedCharacterShape({
  pose = "resting-bw",
  hair,
  expression,
}: PosedCharacterShapeOptions = {}): VectorShape {
  const body = POSED_BODIES[pose] ?? POSED_BODIES["resting-bw"];
  const headLayers: ShapeLayer[] = avatarShape(hair, expression).layers.map((layer) => {
    const v = layer.transform ?? [1, 0, 0, 1, 0, 0];
    return {
      ...layer,
      transform: [
        v[0],
        v[1],
        v[2],
        v[3],
        v[4] + HEAD_OFFSET[0],
        v[5] + HEAD_OFFSET[1],
      ] as ShapeLayer["transform"],
    };
  });

  const headTop = HEAD_BOX[1] + HEAD_OFFSET[1];
  const left = Math.min(body.bodyBox[0], HEAD_BOX[0] + HEAD_OFFSET[0]);
  const top = Math.min(body.bodyBox[1], headTop);
  const right = Math.max(body.bodyBox[2], HEAD_BOX[0] + HEAD_BOX[2] + HEAD_OFFSET[0]);
  const bottom = body.bodyBox[3];
  const pad = 20;

  return {
    viewBox: [left - pad, top - pad, right - left + pad * 2, bottom - top + pad * 2],
    layers: [...body.layers, ...headLayers],
  };
}

export interface PosedCharacterProps extends PosedCharacterShapeOptions {
  width: number;
  height: number;
  palette: Palette;
  progress?: number;
  seed?: number;
  style?: React.CSSProperties;
}

/** Full-body Open Peeps character rendered through the active style's `graphic` DrawSlot. */
export function PosedCharacter({
  width,
  height,
  palette,
  progress = 1,
  seed = 1,
  style,
  ...poseOpts
}: PosedCharacterProps) {
  return (
    <Graphic
      shape={posedCharacterShape(poseOpts)}
      width={width}
      height={height}
      progress={progress}
      palette={palette}
      seed={seed}
      style={style}
    />
  );
}
