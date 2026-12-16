import React from "react";
import { Easing } from "remotion";
import type { Palette } from "@vimo-kit/runtime/public";
import { avatarShape, HEAD_BOX } from "./Avatar";
import { Graphic } from "./Graphic";
import { scalePath } from "./RenderShape";
import type { ShapeLayer, ShapeRole, VectorShape } from "./types";

type Point = [number, number];
type Matrix = [number, number, number, number, number, number];

const mulMat = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

const rotateAround = (deg: number, cx: number, cy: number): Matrix => {
  const rad = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(rad), Math.sin(rad)];
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
};

const transformPoint = (m: Matrix, [x, y]: Point): Point => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

const unitDir = (deg: number): Point => [
  Math.sin((deg * Math.PI) / 180),
  Math.cos((deg * Math.PI) / 180),
];

const stepFrom = (p: Point, deg: number, len: number): Point => {
  const [dx, dy] = unitDir(deg);
  return [p[0] + dx * len, p[1] + dy * len];
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const fmtPt = (q: Point) => `${round1(q[0])} ${round1(q[1])}`;

/** Place a local-space sub-part (+y pointing along `deg`) at `origin`, optionally mirrored and scaled. */
const placePart = (origin: Point, deg: number, flip = false, scale = 1): Matrix => {
  const [s, c] = unitDir(deg);
  const k = flip ? -1 : 1;
  return [c * k * scale, -s * k * scale, s * scale, c * scale, origin[0], origin[1]];
};

/**
 * Smooth tapered tube along a polyline with per-vertex widths and round or flat caps.
 * Used for limbs, sleeves, and trouser legs so joints bend seamlessly.
 */
function buildTube(
  points: Point[],
  widths: number[],
  {
    startCap = "round",
    endCap = "round",
    openStart = false,
  }: { startCap?: "round" | "flat"; endCap?: "round" | "flat"; openStart?: boolean } = {},
): string {
  const n = points.length;
  const dirAt = (i: number): Point => {
    const [a, b] = i < n - 1 ? [points[i], points[i + 1]] : [points[i - 1], points[i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const normals: Point[] = points.map((_, i) => {
    const d = dirAt(i);
    if (i === 0 || i === n - 1) return [-d[1], d[0]];
    const d0 = dirAt(i - 1);
    const m: Point = [-(d0[1] + d[1]), d0[0] + d[0]];
    const l = Math.hypot(m[0], m[1]) || 1;
    const miter = Math.min(1.5, 1 / Math.max(0.3, (m[0] * -d[1] + m[1] * d[0]) / l));
    return [(m[0] / l) * miter, (m[1] / l) * miter];
  });
  const left = points.map(
    (p, i): Point => [p[0] + (normals[i][0] * widths[i]) / 2, p[1] + (normals[i][1] * widths[i]) / 2],
  );
  const right = points.map(
    (p, i): Point => [p[0] - (normals[i][0] * widths[i]) / 2, p[1] - (normals[i][1] * widths[i]) / 2],
  );
  const catmull = (q: Point[]) => {
    let d = "";
    for (let i = 0; i < q.length - 1; i++) {
      const [p0, p1, p2, p3] = [
        q[Math.max(0, i - 1)],
        q[i],
        q[i + 1],
        q[Math.min(q.length - 1, i + 2)],
      ];
      d += `C${fmtPt([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6])} ${fmtPt([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6])} ${fmtPt(p2)}`;
    }
    return d;
  };
  const cap = (from: Point, to: Point, dir: Point, r: number, kind: "round" | "flat") =>
    kind === "flat"
      ? `L${fmtPt(to)}`
      : `C${fmtPt([from[0] + dir[0] * r * 1.33, from[1] + dir[1] * r * 1.33])} ${fmtPt([to[0] + dir[0] * r * 1.33, to[1] + dir[1] * r * 1.33])} ${fmtPt(to)}`;

  const endDir = dirAt(n - 1);
  const startDir = dirAt(0);
  const body = `M${fmtPt(left[0])}${catmull(left)}${cap(left[n - 1], right[n - 1], endDir, widths[n - 1] / 2, endCap)}${catmull([...right].reverse())}`;
  return openStart
    ? body
    : `${body}${cap(right[0], left[0], [-startDir[0], -startDir[1]], widths[0] / 2, startCap)}Z`;
}

// ── Hands: local space has wrist at (0, 0), fingers toward +y, thumb on -x ──

export type HandShape = "relaxed" | "open" | "point" | "fist" | "grip";
export const HAND_SHAPES: HandShape[] = ["relaxed", "open", "point", "fist", "grip"];

const HANDS: Record<HandShape, { blocks: string[]; lines: string[] }> = {
  relaxed: {
    blocks: [
      "M-7.5 -1C-9 6 -10 13 -9.5 20C-9 27 -5 32 0.5 32C5.5 32 9 28 9.5 22C10 15 9 7 7.5 -1Z",
      "M-8 5C-12.5 8 -13.5 14 -11.5 18.5C-10 21.5 -7 21 -6 18Z",
    ],
    lines: ["M-4 25.5C-1 28 4 28 8 24.5", "M-6.5 10C-6 13.5 -6 16 -6.5 18"],
  },
  open: {
    blocks: [
      "M-9 -2C-11 6 -12 12 -11 19L11 19C12 12 11 6 9 -2Z",
      buildTube([[-8, 15], [-9.5, 27]], [6.4, 5.8]),
      buildTube([[-2.8, 16], [-3.2, 31]], [6.4, 6]),
      buildTube([[2.6, 16], [3.4, 30.5]], [6.4, 6]),
      buildTube([[7.8, 14], [10.2, 25]], [6, 5.4]),
      buildTube([[-8, 5], [-16, 13]], [7.4, 6.4]),
    ],
    lines: ["M-5.5 18L-5.8 21", "M0 18.5L0.1 21.5", "M5.2 18L5.6 21"],
  },
  point: {
    blocks: [
      "M-9 -1C-10.5 6 -10.5 13 -8.5 18C-6 21.5 5 21.5 8.5 18C10.5 13 10 6 8.5 -1Z",
      buildTube([[-5.5, 13], [-6, 37]], [7, 6.2]),
      "M-9.5 5C-13 9 -12 14.5 -7 15.5C-4 16 -3 13.5 -5 11.5Z",
    ],
    lines: ["M0.5 15.5L0.8 20.5", "M4.8 14.5L5.2 19.5", "M-9 11C-7 13 -5 13.5 -4 13"],
  },
  fist: {
    blocks: [
      "M-9.5 -1C-11 6 -11.5 13 -10 18.5C-8 23 -3 24.5 1 24.5C6 24.5 9.5 22 10.2 17.5C11 11.5 10.5 5.5 8.5 -1Z",
    ],
    lines: [
      "M-5 18.5L-5 23.5",
      "M-0.5 19L-0.5 24.3",
      "M4 18.5L4.3 23.5",
      "M-10.5 9C-6.5 12.5 -1.5 13 2.5 10.5",
    ],
  },
  grip: {
    blocks: [
      "M-9.5 -1C-11 6 -11.5 13 -10.5 18C-9 22.5 -4 25 1 25C6 25 9.5 22.5 10.2 18C11 12 10.5 5.5 8.5 -1Z",
    ],
    lines: ["M-4.5 19L-4.5 24", "M0 19.5L0 24.8", "M4.5 19L4.7 24"],
  },
};

/** Thumb overlay rendered in front of a held prop to show a convincing grip. */
const GRIP_THUMB = "M-9 7C-13 11 -12.5 19 -7 23C-4 25 -1.5 23 -3 20C-5.5 16 -6 11 -5 8Z";

// ── Shoe: ankle at (0, 0), toe toward +x ──

const SHOE = {
  block: "M-10 -6C-11.5 2 -12 9 -10.5 14L22 14C27 14 28.5 9 25 5.5C19 1.5 11 0 8 -6Z",
  lines: ["M-11 9.5L27 9.5", "M4 -1C6 1 8 1.5 10 1"],
};

/** Body proportion presets: half-widths for shoulder/waist/hip, limb thickness scale, and belly protrusion. */
export const BODY_TYPE_MAP = {
  medium: { shoulder: 50, waist: 40, hip: 44, thick: 1, belly: 0 },
  slim: { shoulder: 40, waist: 26, hip: 31, thick: 0.68, belly: 0 },
  broad: { shoulder: 72, waist: 70, hip: 66, thick: 1.7, belly: 16 },
} as const;

export type BodyType = keyof typeof BODY_TYPE_MAP;
export const BODY_TYPES = Object.keys(BODY_TYPE_MAP) as BodyType[];

interface OutfitSpec {
  top: ShapeRole;
  sleeve: "short" | "long";
  bottom: ShapeRole;
  bottomKind: "pants" | "shorts" | "skirt";
  shoes: ShapeRole;
  jacket?: ShapeRole;
  hoodie?: boolean;
}

export const OUTFIT_MAP: Record<string, OutfitSpec> = {
  tshirt: { top: "light", sleeve: "short", bottom: "ink", bottomKind: "pants", shoes: "light" },
  jacket: {
    top: "light",
    sleeve: "long",
    bottom: "ink",
    bottomKind: "pants",
    shoes: "ink",
    jacket: "ink",
  },
  hoodie: {
    top: "accent",
    sleeve: "long",
    bottom: "light",
    bottomKind: "pants",
    shoes: "light",
    hoodie: true,
  },
  skirt: { top: "accent", sleeve: "short", bottom: "ink", bottomKind: "skirt", shoes: "ink" },
  shorts: { top: "ink", sleeve: "short", bottom: "light", bottomKind: "shorts", shoes: "light" },
};

export const OUTFITS: string[] = Object.keys(OUTFIT_MAP);

/** Semantic color-role distribution schemes for outfits (keeps parts palette-agnostic). */
export type OutfitColorScheme = "default" | "inverted" | "contrast" | "muted";
export const SKIN_TONES: OutfitColorScheme[] = ["default", "inverted", "contrast", "muted"];

function applyOutfitScheme(outfit: OutfitSpec, scheme: string = "default"): OutfitSpec {
  if (scheme === "inverted") {
    return outfit.jacket
      ? {
          ...outfit,
          top: outfit.jacket,
          jacket: outfit.top,
          bottom: outfit.top,
          shoes: outfit.bottom,
        }
      : { ...outfit, top: outfit.bottom, bottom: outfit.top, shoes: outfit.top };
  }
  if (scheme === "contrast") {
    return outfit.jacket
      ? { ...outfit, top: "light", jacket: "accent", bottom: "ink", shoes: "accent" }
      : {
          ...outfit,
          top: "accent",
          bottom: outfit.top === "accent" ? "ink" : "light",
          shoes: "accent",
        };
  }
  if (scheme === "muted") {
    return outfit.jacket
      ? { ...outfit, top: "light", jacket: "fill", bottom: "ink", shoes: "ink" }
      : { ...outfit, top: "light", bottom: "fill", shoes: "ink" };
  }
  return outfit;
}

export interface CharacterPose {
  leftArm: [number, number];
  rightArm: [number, number];
  leftLeg: [number, number];
  rightLeg: [number, number];
  bodyTilt?: number;
  headTilt?: number;
  leftHand?: HandShape;
  rightHand?: HandShape;
  handInFront?: "left" | "right" | "both";
  handFlip?: "left" | "right" | "both";
  armForeshorten?: [number, number];
  sitDepth?: number;
  sideProfile?: number;
}

/** Articulated skeleton pose library (angles in degrees: 0 = straight down, 90 = right, -90 = left, 180 = up). */
export const POSE_MAP: Record<string, CharacterPose> = {
  stand: { leftArm: [-7, 9], rightArm: [7, -9], leftLeg: [-3, 0], rightLeg: [3, 0] },
  point: {
    leftArm: [-6, 5],
    rightArm: [96, -6],
    leftLeg: [-3, 0],
    rightLeg: [5, 0],
    bodyTilt: 3,
    headTilt: 4,
    rightHand: "point",
    handFlip: "right",
  },
  "raise-hand": {
    leftArm: [-6, 5],
    rightArm: [160, 10],
    leftLeg: [-3, 0],
    rightLeg: [3, 0],
    headTilt: -3,
    rightHand: "open",
  },
  shrug: {
    leftArm: [-30, -70],
    rightArm: [30, 70],
    leftLeg: [-4, 0],
    rightLeg: [4, 0],
    headTilt: 8,
    leftHand: "open",
    rightHand: "open",
  },
  hips: {
    leftArm: [-45, 84],
    rightArm: [45, -84],
    leftLeg: [-7, 0],
    rightLeg: [7, 0],
    leftHand: "fist",
    rightHand: "fist",
  },
  think: {
    leftArm: [-4, 72],
    rightArm: [-5, 192],
    leftLeg: [-3, 0],
    rightLeg: [3, 0],
    headTilt: 9,
    bodyTilt: -2,
    leftHand: "fist",
    rightHand: "fist",
    handInFront: "right",
    armForeshorten: [0.85, 0.76],
  },
  phone: {
    leftArm: [-6, 6],
    rightArm: [6, 142],
    leftLeg: [-3, 0],
    rightLeg: [3, 0],
    headTilt: 7,
    rightHand: "grip",
    handInFront: "right",
    armForeshorten: [1, 0.82],
  },
  "hold-up": {
    leftArm: [-6, 6],
    rightArm: [62, 92],
    leftLeg: [-3, 0],
    rightLeg: [4, 0],
    bodyTilt: -2,
    headTilt: -3,
    rightHand: "grip",
  },
  "hold-both": {
    leftArm: [-50, 138],
    rightArm: [50, -138],
    leftLeg: [-4, 0],
    rightLeg: [4, 0],
    headTilt: 4,
    leftHand: "grip",
    rightHand: "grip",
    handInFront: "both",
    armForeshorten: [0.92, 0.92],
  },
  cheer: {
    leftArm: [-148, -14],
    rightArm: [148, 14],
    leftLeg: [-9, 0],
    rightLeg: [9, 0],
    headTilt: -4,
    leftHand: "fist",
    rightHand: "fist",
  },
  walk: {
    leftArm: [-16, 16],
    rightArm: [14, -18],
    leftLeg: [-20, 12],
    rightLeg: [20, 4],
    bodyTilt: 2,
  },
  "side-walk": {
    leftArm: [26, 26],
    rightArm: [-24, 24],
    leftLeg: [-24, -14],
    rightLeg: [26, -12],
    bodyTilt: -3,
    headTilt: -2,
    sideProfile: 0.72,
  },
  run: {
    leftArm: [46, 68],
    rightArm: [-44, 76],
    leftLeg: [-34, -48],
    rightLeg: [44, -52],
    bodyTilt: -12,
    headTilt: -5,
    leftHand: "fist",
    rightHand: "fist",
    armForeshorten: [0.92, 0.92],
    sideProfile: 0.56,
  },
  sit: {
    leftArm: [-14, 52],
    rightArm: [14, -52],
    leftLeg: [-56, 56],
    rightLeg: [56, -56],
    headTilt: 2,
    sitDepth: 1,
  },
};

export const POSES: string[] = Object.keys(POSE_MAP);

const lerpPose = (a: CharacterPose, b: CharacterPose, t: number): CharacterPose => {
  const mix = (x: number, y: number) => x + (y - x) * t;
  const mixPair = (x: [number, number], y: [number, number]): [number, number] => [
    mix(x[0], y[0]),
    mix(x[1], y[1]),
  ];
  const base = t < 0.5 ? a : b;
  return {
    ...base,
    leftArm: mixPair(a.leftArm, b.leftArm),
    rightArm: mixPair(a.rightArm, b.rightArm),
    leftLeg: mixPair(a.leftLeg, b.leftLeg),
    rightLeg: mixPair(a.rightLeg, b.rightLeg),
    bodyTilt: mix(a.bodyTilt ?? 0, b.bodyTilt ?? 0),
    headTilt: mix(a.headTilt ?? 0, b.headTilt ?? 0),
    armForeshorten: mixPair(a.armForeshorten ?? [1, 1], b.armForeshorten ?? [1, 1]),
    sitDepth: mix(a.sitDepth ?? 0, b.sitDepth ?? 0),
    sideProfile: mix(a.sideProfile ?? 0, b.sideProfile ?? 0),
  };
};

export interface CharacterShapeOptions {
  pose?: string;
  /** Optional starting pose to interpolate from using `morph` (0..1). */
  fromPose?: string;
  /** Pose transition progress (0..1) when `fromPose` is set. */
  morph?: number;
  hair?: string;
  expression?: string;
  /** Time in seconds for procedural walk / side-walk / run stride cycles. */
  stepTime?: number;
  bodyType?: BodyType | string;
  outfit?: string;
  colorScheme?: OutfitColorScheme | string;
  /** Optional VectorShape prop held in hand (e.g. PROP_ICONS["device-mobile"]). */
  holding?: VectorShape;
  holdingHand?: "left" | "right" | "both";
  holdingSize?: number;
  facingLeft?: boolean;
}

/**
 * Generate an articulated character VectorShape (320x540 viewBox) with customizable head,
 * body type, outfit, color scheme, pose interpolation, stride cycle, and held prop.
 */
export function characterShape({
  pose = "stand",
  fromPose,
  morph = 1,
  hair,
  expression,
  stepTime,
  bodyType = "medium",
  outfit = "tshirt",
  colorScheme = "default",
  holding,
  holdingHand,
  holdingSize = 64,
  facingLeft = false,
}: CharacterShapeOptions = {}): VectorShape {
  const target = POSE_MAP[pose] ?? POSE_MAP.stand;
  let p = fromPose
    ? lerpPose(
        POSE_MAP[fromPose] ?? POSE_MAP.stand,
        target,
        Easing.inOut(Easing.cubic)(Math.max(0, Math.min(1, morph))),
      )
    : target;

  let strideBounce = 0;
  if (stepTime !== undefined && pose === "walk") {
    const s = Math.sin((stepTime / 0.8) * Math.PI * 2);
    p = {
      ...p,
      leftArm: [p.leftArm[0] * s, p.leftArm[1]],
      rightArm: [p.rightArm[0] * s, p.rightArm[1]],
      leftLeg: [p.leftLeg[0] * s, p.leftLeg[1]],
      rightLeg: [p.rightLeg[0] * s, p.rightLeg[1]],
    };
  } else if (stepTime !== undefined && pose === "side-walk") {
    const s = Math.sin((stepTime / 0.72) * Math.PI * 2);
    strideBounce = -Math.abs(s) * 5;
    p = {
      ...p,
      leftArm: [26 * s, 26],
      rightArm: [-26 * s, 26],
      leftLeg: [-25 * s, -12 - 8 * Math.max(0, -s)],
      rightLeg: [25 * s, -12 - 8 * Math.max(0, s)],
    };
  } else if (stepTime !== undefined && pose === "run") {
    const phase = (stepTime / 0.48) * Math.PI * 2;
    const s = Math.sin(phase);
    strideBounce = -Math.abs(Math.cos(phase)) * 14;
    p = {
      ...p,
      leftArm: [2 + 44 * s, 72],
      rightArm: [2 - 44 * s, 72],
      leftLeg: [5 - 39 * s, -50],
      rightLeg: [5 + 39 * s, -50],
    };
  }

  const body = BODY_TYPE_MAP[bodyType as BodyType] ?? BODY_TYPE_MAP.medium;
  const wear = applyOutfitScheme(OUTFIT_MAP[outfit] ?? OUTFIT_MAP.tshirt, colorScheme);
  const gripHand: "left" | "right" | "both" =
    holdingHand ?? (p.handInFront === "both" || pose === "hold-both" ? "both" : "right");

  const k = body.thick;
  const sit = p.sitDepth ?? 0;
  const side = p.sideProfile ?? 0;
  const narrow = 1 - 0.34 * side;
  const cx = 120;
  const dropY = 82 * sit + strideBounce;
  const hipY = 300 + dropY;
  const torsoMat: Matrix = rotateAround(-(p.bodyTilt ?? 0), cx, hipY);
  const upperPt = (pt: Point) => transformPoint(torsoMat, [pt[0], pt[1] + dropY]);
  const tilt = -(p.bodyTilt ?? 0);

  const layers: ShapeLayer[] = [];
  const pushPart = (role: ShapeRole, d: string, transform?: Matrix) => {
    layers.push(
      { role: "stroke", d, ...(transform ? { transform } : {}) },
      { role, d, ...(transform ? { transform } : {}) },
    );
  };
  const pushSilhouette = (blocks: { d: string; transform?: Matrix }[], role: ShapeRole) => {
    for (const b of blocks) layers.push({ role: "stroke", d: b.d, ...(b.transform ? { transform: b.transform } : {}) });
    for (const b of blocks) layers.push({ role, d: b.d, ...(b.transform ? { transform: b.transform } : {}) });
  };
  const pushLine = (d: string, transform?: Matrix) =>
    layers.push({ role: "stroke", d, ...(transform ? { transform } : {}) });

  // ── Legs & shoes ──
  const thighLen = 104 - 38 * sit;
  const calfLen = 98 - 16 * sit;
  const drawLeg = (hip: Point, [a1, a2]: [number, number], isLeft: boolean) => {
    const knee = stepFrom(hip, a1, thighLen);
    const ankle = stepFrom(knee, a1 + a2, calfLen);
    const legW = [38 * k, 29 * k, 23 * k];
    if (wear.bottomKind === "pants") {
      pushPart(wear.bottom, buildTube([hip, knee, ankle], [legW[0], legW[1], 25 * k], { endCap: "flat" }));
    } else {
      pushPart("fill", buildTube([hip, knee, ankle], [legW[0] * 0.86, legW[1] * 0.82, legW[2] * 0.82]));
      if (wear.bottomKind === "shorts") {
        pushPart(
          wear.bottom,
          buildTube([hip, stepFrom(hip, a1, Math.min(58, thighLen * 0.72))], [legW[0] + 4, legW[0] + 2], {
            endCap: "flat",
          }),
        );
      }
    }
    const footDeg = a1 + a2;
    const shoeFlip = side > 0.45 ? false : isLeft;
    const shoeMat = placePart([ankle[0], ankle[1] + 2], footDeg, shoeFlip, 1.3 * k ** 0.4);
    pushPart(wear.shoes, SHOE.block, shoeMat);
    for (const d of SHOE.lines) pushLine(d, shoeMat);
  };

  const hipHalf = body.hip * narrow;
  const shoulderHalf = body.shoulder * narrow;
  const waistHalf = body.waist * narrow;
  const hemHalf = Math.max(hipHalf, waistHalf) + 2;
  const belly = body.belly;
  const leftShoulder: Point = [cx - shoulderHalf + 9 * narrow, 162];
  const rightShoulder: Point = [cx + shoulderHalf - 9 * narrow, 162];

  // ── Arms & held prop ──
  let leftHandMat: Matrix | null = null;
  let rightHandMat: Matrix | null = null;

  const drawHeldProp = (center: Point) => {
    if (!holding) return;
    const [x0, y0, w, h] = holding.viewBox;
    const ratio = holdingSize / Math.max(w, h);
    const shift: Matrix = [1, 0, 0, 1, center[0] - (x0 + w / 2) * ratio, center[1] - (y0 + h / 2) * ratio];
    for (const l of holding.layers) {
      const m = l.transform
        ? mulMat(shift, [
            l.transform[0],
            l.transform[1],
            l.transform[2],
            l.transform[3],
            l.transform[4] * ratio,
            l.transform[5] * ratio,
          ])
        : shift;
      layers.push({ ...l, d: scalePath(l.d, ratio), transform: m });
    }
  };

  const drawArm = (
    shoulderPt: Point,
    [a1, a2]: [number, number],
    isLeft: boolean,
    handKind: HandShape = "relaxed",
  ) => {
    const start = upperPt(shoulderPt);
    const elbow = stepFrom(start, a1 + tilt, 80 * (p.armForeshorten ?? [1, 1])[isLeft ? 0 : 1]);
    const wrist = stepFrom(elbow, a1 + a2 + tilt, 72);
    const wristDeg = a1 + a2 + tilt;
    const thumbX = -Math.cos((wristDeg * Math.PI) / 180);
    let flip = (thumbX > 0) !== (wrist[0] < cx);
    if (p.handFlip === "both" || p.handFlip === (isLeft ? "left" : "right")) flip = !flip;
    const handMat = placePart(wrist, wristDeg, flip, 1.35 * k ** 0.35);
    if (isLeft) leftHandMat = handMat;
    else rightHandMat = handMat;

    const armTube = buildTube([start, elbow, wrist], [25 * k, 18.5 * k, 14.5 * k]);
    const singleHold = Boolean(holding && gripHand === (isLeft ? "left" : "right"));
    const bothHold = Boolean(holding && gripHand === "both");
    const activeHand: HandShape = singleHold || bothHold ? "grip" : handKind;

    pushSilhouette([{ d: armTube }, ...HANDS[activeHand].blocks.map((d) => ({ d, transform: handMat }))], "fill");

    const sleeveRole = wear.jacket ?? wear.top;
    const pushSleeve = (fillD: string, strokeD: string) =>
      layers.push({ role: "stroke", d: strokeD }, { role: sleeveRole, d: fillD });

    if (wear.sleeve === "long") {
      const cuff = stepFrom(elbow, a1 + a2 + tilt, 60);
      const sleeveTube = buildTube([stepFrom(start, a1 + tilt + 180, 4), elbow, cuff], [31 * k, 24 * k, 21 * k], {
        endCap: "flat",
      });
      pushSleeve(sleeveTube, sleeveTube);
      const seam = stepFrom(cuff, a1 + a2 + tilt + 180, 8);
      const across = unitDir(a1 + a2 + tilt + 90);
      const r = 10.5 * k;
      pushLine(
        `M${fmtPt([seam[0] - across[0] * r, seam[1] - across[1] * r])}L${fmtPt([seam[0] + across[0] * r, seam[1] + across[1] * r])}`,
      );
    } else {
      const seg: Point[] = [stepFrom(start, a1 + tilt + 180, 2), stepFrom(start, a1 + tilt, 36)];
      const sleeveTube = buildTube(seg, [29 * k, 27 * k], { endCap: "flat" });
      pushSleeve(sleeveTube, sleeveTube);
    }

    const detailMat = mulMat(handMat, [0.5, 0, 0, 0.5, 0, 0]);
    for (const d of HANDS[activeHand].lines) {
      pushLine(d.replace(/-?\d+(\.\d+)?/g, (n) => String(Number(n) * 2)), detailMat);
    }
    if (singleHold) {
      drawHeldProp(transformPoint(handMat, [0, 20]));
      pushPart("fill", GRIP_THUMB, handMat);
    }
  };

  const renderArm = (which: "left" | "right") =>
    which === "left"
      ? drawArm(leftShoulder, p.leftArm, true, p.leftHand)
      : drawArm(rightShoulder, p.rightArm, false, p.rightHand);

  const leftArmBehind = side > 0.45 && p.handInFront !== "left" && p.handInFront !== "both";
  if (leftArmBehind) renderArm("left");

  drawLeg([cx - hipHalf * 0.45, hipY], p.leftLeg, true);
  drawLeg([cx + hipHalf * 0.45, hipY], p.rightLeg, false);

  // ── Pelvis / skirt ──
  const [hipLeft, hipRight] = [cx - hipHalf, cx + hipHalf];
  if (wear.bottomKind === "skirt") {
    const skirtBottom = 392 + dropY - 26 * sit;
    const skirtMid = 404 + dropY - 26 * sit;
    pushPart(
      wear.bottom,
      `M${fmtPt(upperPt([hipLeft + 2, 276]))}L${fmtPt(upperPt([hipRight - 2, 276]))}C${fmtPt([hipRight + 8 + 14 * sit, 320 + dropY])} ${fmtPt([hipRight + 18 + 20 * sit, 360 + dropY - 16 * sit])} ${fmtPt([hipRight + 24 + 22 * sit, skirtBottom])}Q${fmtPt([cx, skirtMid])} ${fmtPt([hipLeft - 24 - 22 * sit, skirtBottom])}C${fmtPt([hipLeft - 18 - 20 * sit, 360 + dropY - 16 * sit])} ${fmtPt([hipLeft - 8 - 14 * sit, 320 + dropY])} ${fmtPt(upperPt([hipLeft + 2, 276]))}Z`,
    );
  } else {
    pushPart(
      wear.bottom,
      `M${fmtPt([hipLeft + 1, 278 + dropY])}L${fmtPt([hipRight - 1, 278 + dropY])}C${fmtPt([hipRight + 2, 296 + dropY])} ${fmtPt([hipRight + 2, 312 + dropY])} ${fmtPt([hipRight, 324 + dropY])}L${fmtPt([cx + 8, 330 + dropY])}Q${fmtPt([cx, 340 + dropY])} ${fmtPt([cx - 8, 330 + dropY])}L${fmtPt([hipLeft, 324 + dropY])}C${fmtPt([hipLeft - 2, 312 + dropY])} ${fmtPt([hipLeft - 2, 296 + dropY])} ${fmtPt([hipLeft + 1, 278 + dropY])}Z`,
    );
    pushLine(`M${fmtPt([cx + side * 8, 286 + dropY])}L${fmtPt([cx + side * 8, 326 + dropY])}`);
  }

  // ── Neck & hoodie collar ──
  pushPart("fill", buildTube([upperPt([cx, 110]), upperPt([cx, 156])], [24 * k ** 0.5, 26 * k ** 0.5]));
  if (wear.hoodie) {
    pushPart(
      wear.top,
      buildTube([upperPt([cx - 26 * narrow, 142]), upperPt([cx, 152]), upperPt([cx + 26 * narrow, 142])], [16, 18, 16]),
    );
  }

  // ── Torso & jacket / hoodie details ──
  const rightBelly = belly * (1 + 0.25 * side);
  const leftBelly = belly * (1 - 0.35 * side);
  const torsoD =
    `M${fmtPt(upperPt([cx - 15 * narrow, 140]))}Q${fmtPt(upperPt([cx + 4 * side, 156]))} ${fmtPt(upperPt([cx + 15 * narrow, 140]))}` +
    `C${fmtPt(upperPt([cx + 30 * narrow, 141]))} ${fmtPt(upperPt([cx + shoulderHalf - 8, 144]))} ${fmtPt(upperPt([cx + shoulderHalf - 2, 152]))}` +
    `C${fmtPt(upperPt([cx + shoulderHalf + 4, 160]))} ${fmtPt(upperPt([cx + shoulderHalf + 2, 176]))} ${fmtPt(upperPt([cx + shoulderHalf - 2, 190]))}` +
    `C${fmtPt(upperPt([cx + waistHalf + 2 + rightBelly, 222]))} ${fmtPt(upperPt([cx + waistHalf + rightBelly, 252]))} ${fmtPt(upperPt([cx + hemHalf, 300]))}` +
    `Q${fmtPt(upperPt([cx, 308]))} ${fmtPt(upperPt([cx - hemHalf, 300]))}` +
    `C${fmtPt(upperPt([cx - waistHalf - leftBelly, 252]))} ${fmtPt(upperPt([cx - waistHalf - 2 - leftBelly, 222]))} ${fmtPt(upperPt([cx - shoulderHalf + 2, 190]))}` +
    `C${fmtPt(upperPt([cx - shoulderHalf - 2, 176]))} ${fmtPt(upperPt([cx - shoulderHalf - 4, 160]))} ${fmtPt(upperPt([cx - shoulderHalf + 2, 152]))}` +
    `C${fmtPt(upperPt([cx - shoulderHalf + 8, 144]))} ${fmtPt(upperPt([cx - 30 * narrow, 141]))} ${fmtPt(upperPt([cx - 15 * narrow, 140]))}Z`;
  pushPart(wear.top, torsoD);
  pushLine(
    `M${fmtPt(upperPt([cx - 14 * narrow, 143]))}Q${fmtPt(upperPt([cx + 4 * side, 160]))} ${fmtPt(upperPt([cx + 14 * narrow, 143]))}`,
  );

  if (wear.jacket) {
    const lapel = (dir: 1 | -1) => {
      const g = dir === 1 ? rightBelly : leftBelly;
      return (
        `M${fmtPt(upperPt([cx + dir * 15 * narrow, 140]))}C${fmtPt(upperPt([cx + dir * 30 * narrow, 141]))} ${fmtPt(upperPt([cx + dir * (shoulderHalf - 8), 144]))} ${fmtPt(upperPt([cx + dir * (shoulderHalf - 2), 152]))}` +
        `C${fmtPt(upperPt([cx + dir * (shoulderHalf + 4), 160]))} ${fmtPt(upperPt([cx + dir * (shoulderHalf + 2), 176]))} ${fmtPt(upperPt([cx + dir * (shoulderHalf - 2), 190]))}` +
        `C${fmtPt(upperPt([cx + dir * (waistHalf + 2 + g), 222]))} ${fmtPt(upperPt([cx + dir * (waistHalf + g), 252]))} ${fmtPt(upperPt([cx + dir * (hemHalf + 2), 306]))}` +
        `L${fmtPt(upperPt([cx + dir * 13 * narrow, 310]))}L${fmtPt(upperPt([cx + dir * 10 * narrow, 200]))}L${fmtPt(upperPt([cx + dir * 24 * narrow, 168]))}Z`
      );
    };
    pushPart(wear.jacket, lapel(-1));
    pushPart(wear.jacket, lapel(1));
  }

  if (wear.hoodie) {
    pushLine(
      `M${fmtPt(upperPt([cx - 22 * narrow, 252]))}L${fmtPt(upperPt([cx + 22 * narrow, 252]))}L${fmtPt(upperPt([cx + 28 * narrow, 286]))}L${fmtPt(upperPt([cx - 28 * narrow, 286]))}Z`,
    );
    pushLine(
      `M${fmtPt(upperPt([cx - 6 * narrow + 4 * side, 158]))}L${fmtPt(upperPt([cx - 8 * narrow + 4 * side, 196]))}M${fmtPt(upperPt([cx + 6 * narrow + 4 * side, 158]))}L${fmtPt(upperPt([cx + 8 * narrow + 4 * side, 196]))}`,
    );
  }

  if (!leftArmBehind && p.handInFront !== "left" && p.handInFront !== "both") renderArm("left");
  if (p.handInFront !== "right" && p.handInFront !== "both") renderArm("right");

  // ── Head (Open Peeps avatar scaled to ~124px width) ──
  const headScale = 124 / HEAD_BOX[2];
  const headPlace: Matrix = [
    headScale,
    0,
    0,
    headScale,
    58 + 6 * side - headScale * HEAD_BOX[0],
    4 + dropY - headScale * HEAD_BOX[1],
  ];
  const headPivot = upperPt([cx, 130]);
  const headMat = mulMat(rotateAround(-(p.headTilt ?? 0), headPivot[0], headPivot[1]), torsoMat);
  layers.push(
    ...avatarShape(hair, expression).layers.map((l) => ({
      ...l,
      transform: mulMat(headMat, mulMat(headPlace, l.transform ?? [1, 0, 0, 1, 0, 0])),
    })),
  );

  if (p.handInFront === "both") {
    renderArm("left");
    renderArm("right");
  } else if (p.handInFront) {
    renderArm(p.handInFront);
  }

  if (holding && gripHand === "both" && leftHandMat && rightHandMat) {
    const leftPalm = transformPoint(leftHandMat, [0, 16]);
    const rightPalm = transformPoint(rightHandMat, [0, 16]);
    drawHeldProp([(leftPalm[0] + rightPalm[0]) / 2, (leftPalm[1] + rightPalm[1]) / 2]);
    pushPart("fill", GRIP_THUMB, leftHandMat);
    pushPart("fill", GRIP_THUMB, rightHandMat);
  }

  const finalLayers = facingLeft
    ? layers.map((l) => ({
        ...l,
        transform: mulMat([-1, 0, 0, 1, cx * 2, 0], l.transform ?? [1, 0, 0, 1, 0, 0]),
      }))
    : layers;

  return { viewBox: [-40, -10, 320, 540], strokeWidth: 3.6, layers: finalLayers };
}

export interface CharacterProps extends CharacterShapeOptions {
  width: number;
  height: number;
  palette: Palette;
  progress?: number;
  seed?: number;
  /** Override the primary accent color used on clothing with palette.accent2 or palette.accent3. */
  accentKey?: "accent" | "accent2" | "accent3";
  style?: React.CSSProperties;
}

/** Articulated vector character rendered through the active style's `graphic` DrawSlot. */
export function Character({
  width,
  height,
  palette,
  progress = 1,
  seed = 1,
  accentKey,
  style,
  ...poseOpts
}: CharacterProps) {
  const localPalette =
    accentKey && accentKey !== "accent" ? { ...palette, accent: palette[accentKey] } : palette;
  return (
    <Graphic
      shape={characterShape(poseOpts)}
      width={width}
      height={height}
      progress={progress}
      palette={localPalette}
      seed={seed}
      style={style}
    />
  );
}
