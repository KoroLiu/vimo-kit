import { useId, type ReactNode } from "react";
import { mixHex, type Palette } from "@vimo-kit/runtime/public";

export type Point2D = [number, number];

export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

export const smoothstep = (x: number): number => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

/**
 * Orthographic projection camera shared by horizontal (x, z) planes and vertical height.
 * Also provides an SVG 2D affine matrix for projecting arbitrary top-face artwork.
 */
export function createOrthoCamera(azimuth: number, elevation: number, scale: number, planeScale: number) {
  const s = Math.sin(azimuth);
  const c = Math.cos(azimuth);
  const e = Math.sin(elevation);
  const v = Math.cos(elevation);
  const project = ([x, z]: Point2D, h = 0): Point2D => [
    scale * planeScale * (x * c - z * s),
    scale * ((x * s + z * c) * e * planeScale - h * v),
  ];
  return {
    project,
    depth: ([x, z]: Point2D) => x * s + z * c,
    planeMatrix: (h: number) =>
      `matrix(${scale * planeScale * c} ${scale * planeScale * s * e} ${-scale * planeScale * s} ${scale * planeScale * c * e} 0 ${-scale * h * v})`,
  };
}

export type OrthoProjection = ReturnType<typeof createOrthoCamera>;

const ringPath = (pts: Point2D[]): string => `M${pts.map((q) => q.join(",")).join("L")}Z`;

export interface ExtrudedSolidProps {
  camera: OrthoProjection;
  palette: Palette;
  bottomRing: Point2D[];
  topRing?: Point2D[];
  holes?: Point2D[][];
  baseHeight?: number;
  thickness: number;
  faceColor: string;
  sideColor?: string;
  children?: ReactNode;
}

/**
 * Bottom and top rings are paired clockwise from top-down view to support chamfers and tapers;
 * only viewer-facing side walls are drawn. Holes use evenodd cutout and inverted wall normals.
 */
export function ExtrudedSolid({
  camera,
  palette,
  bottomRing,
  topRing = bottomRing,
  holes = [],
  baseHeight = 0,
  thickness,
  faceColor,
  sideColor = faceColor,
  children,
}: ExtrudedSolidProps) {
  const id = useId();
  const top = baseHeight + thickness;
  const contour = [topRing, ...holes].map(ringPath).join(" ");

  const renderSides = (lo: Point2D[], hi: Point2D[], inside: boolean) =>
    lo.map((a, i) => {
      const j = (i + 1) % lo.length;
      const b = lo[j];
      const p = camera.project(a, baseHeight);
      const q = camera.project(b, baseHeight);
      const r = camera.project(hi[j], top);
      const t = camera.project(hi[i], top);
      const cross = (q[0] - p[0]) * (t[1] - p[1]) - (q[1] - p[1]) * (t[0] - p[0]);
      if (inside ? cross >= 0 : cross <= 0) return null;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const light = ((inside ? -1 : 1) * (-dz * 0.72 - dx * 0.48)) / len;
      const fill = mixHex(sideColor, palette.bg, Math.max(0.12, 0.43 - 0.28 * light));
      return <path key={i} d={ringPath([p, q, r, t])} fill={fill} stroke={fill} strokeWidth={0.5} />;
    });

  return (
    <g>
      {renderSides(bottomRing, topRing, false)}
      {holes.map((hole, i) => (
        <g key={i}>{renderSides(hole, hole, true)}</g>
      ))}
      <g transform={camera.planeMatrix(top)}>
        <defs>
          <linearGradient id={`${id}light`} x1="0" y1="0" x2="1" y2="0.75" gradientUnits="objectBoundingBox">
            <stop stopColor={mixHex(faceColor, palette.ink, 0.18)} />
            <stop offset="0.43" stopColor={faceColor} />
            <stop offset="1" stopColor={mixHex(faceColor, palette.bg, 0.2)} />
          </linearGradient>
          {children && (
            <clipPath id={`${id}clip`}>
              <path d={contour} clipRule="evenodd" />
            </clipPath>
          )}
        </defs>
        <path
          d={contour}
          fill={`url(#${id}light)`}
          fillRule="evenodd"
          stroke={mixHex(faceColor, palette.ink, 0.24)}
          strokeWidth={0.23}
          strokeLinejoin="round"
        />
        {children && <g clipPath={`url(#${id}clip)`}>{children}</g>}
      </g>
    </g>
  );
}
