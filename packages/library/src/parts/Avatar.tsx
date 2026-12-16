import { EXPRESSION_LAYERS, HAIR_LAYERS } from "./data/open-peeps";
import type { ShapeLayer, VectorShape } from "./types";

/** All available Open Peeps hair style keys (48 variants). */
export const HAIR_STYLES: string[] = Object.keys(HAIR_LAYERS);

/** All available Open Peeps facial expression keys (30 variants). */
export const EXPRESSIONS: string[] = Object.keys(EXPRESSION_LAYERS);

/** Placement transforms on the DiceBear 704x704 canvas and cropped head viewBox. */
const HAIR_TRANSFORM: ShapeLayer["transform"] = [1, 0, 0, 1, 156, 62];
const EXPRESSION_TRANSFORM: ShapeLayer["transform"] = [1, 0, 0, 1, 315, 248];
export const HEAD_BOX: VectorShape["viewBox"] = [96, 30, 520, 560];

/** Build an Open Peeps head VectorShape from a hair style and facial expression. */
export function avatarShape(hair = "short1", expression = "calm"): VectorShape {
  const withTransform = (layers: ShapeLayer[], transform: ShapeLayer["transform"]) =>
    layers.map((layer) => ({ ...layer, transform }));
  return {
    viewBox: HEAD_BOX,
    layers: [
      ...withTransform(HAIR_LAYERS[hair] ?? HAIR_LAYERS.short1, HAIR_TRANSFORM),
      ...withTransform(EXPRESSION_LAYERS[expression] ?? EXPRESSION_LAYERS.calm, EXPRESSION_TRANSFORM),
    ],
  };
}
