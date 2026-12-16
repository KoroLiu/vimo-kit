import type { Palette } from "@vimo-kit/runtime/public";

// Adapted from Lemo-Opuscar, styles/instruction-manual/demo/iso.js
// (makeView, turnArrow, arrow2), f9e2042, MIT. Copyright 2026 Lemomo (LemoLab).

export type Vec3 = [number, number, number];
type Point2 = [number, number];

export interface AssemblyTurnCamera {
  cx: number;
  cy: number;
  s: number;
  az?: number;
  el?: number;
}

export interface AssemblyTurnArcProps {
  w: number;
  h: number;
  palette: Palette;
  /** Turn sweep progress in [0, 1]. */
  progress?: number;
  /** Optional isometric projection camera; defaults to a centered 200x120 preview camera. */
  camera?: AssemblyTurnCamera;
  /** 3D center of rotation. */
  center?: Vec3;
  /** 3D rotation axis vector. */
  axis?: Vec3;
  /** 3D reference direction defining zero angle. */
  reference?: Vec3;
  /** Arc radius in world units. */
  radius?: number;
  /** Starting angle in radians. */
  startAngle?: number;
  /** Total sweep angle in radians. */
  sweepAngle?: number;
  /** Arrow ribbon width in SVG units. */
  strokeWidth?: number;
  /** Ratio of tail width to head width in [0, 1]. */
  tailRatio?: number;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function unit(a: Vec3): Vec3 {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}

function projectArc(
  camera: AssemblyTurnCamera,
  center: Vec3,
  axis: Vec3,
  reference: Vec3,
  radius: number,
  start: number,
  sweep: number,
): Point2[] {
  const normal = unit(axis);
  const along = dot(reference, normal);
  const tangent: Vec3 = [
    reference[0] - along * normal[0],
    reference[1] - along * normal[1],
    reference[2] - along * normal[2],
  ];
  if (!Math.hypot(...axis) || Math.hypot(...tangent) < 1e-8) return [];
  const u = unit(tangent);
  const v: Vec3 = [
    normal[1] * u[2] - normal[2] * u[1],
    normal[2] * u[0] - normal[0] * u[2],
    normal[0] * u[1] - normal[1] * u[0],
  ];
  const az = ((camera.az ?? 45) * Math.PI) / 180;
  const el = ((camera.el ?? 35.264) * Math.PI) / 180;
  const ca = Math.cos(az);
  const sa = Math.sin(az);
  const ce = Math.cos(el);
  const se = Math.sin(el);

  return Array.from({ length: 49 }, (_, i) => {
    const angle = start + (sweep * i) / 48;
    const a = radius * Math.cos(angle);
    const b = radius * Math.sin(angle);
    const x = center[0] + a * u[0] + b * v[0];
    const y = center[1] + a * u[1] + b * v[1];
    const z = center[2] + a * u[2] + b * v[2];
    return [camera.cx + camera.s * (x * ca - z * sa), camera.cy + camera.s * (-y * ce + (x * sa + z * ca) * se)];
  });
}

// Resamples by projected distance so the arrowhead keeps uniform width even on a foreshortened arc.
function arrowOutline(points: Point2[], width: number, tail: number): string {
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
  const length = lengths.reduce((sum, n) => sum + n, 0);
  if (length < 0.001) return "";

  function at(distance: number): Point2 {
    let i = 0;
    while (i < lengths.length - 1 && distance > lengths[i]) distance -= lengths[i++];
    const a = points[i];
    const b = points[i + 1];
    const t = lengths[i] ? distance / lengths[i] : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  const count = Math.max(8, Math.ceil(length / 6));
  const bodyLength = Math.max(0, length - width * 1.9);
  const body = Array.from({ length: count + 1 }, (_, i) => at((bodyLength * i) / count));
  const left: Point2[] = [];
  const right: Point2[] = [];

  for (let i = 0; i <= count; i++) {
    const a = body[Math.max(0, i - 1)];
    const b = body[Math.min(count, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const norm = Math.hypot(dx, dy) || 1;
    const r = width * 0.5 * (tail + ((1 - tail) * i) / count);
    left.push([body[i][0] - (dy / norm) * r, body[i][1] + (dx / norm) * r]);
    right.push([body[i][0] + (dy / norm) * r, body[i][1] - (dx / norm) * r]);
  }

  const base = body[count];
  const tip = at(length);
  const dx = tip[0] - base[0];
  const dy = tip[1] - base[1];
  const norm = Math.hypot(dx, dy) || 1;
  const nx = (-dy / norm) * width * 1.15;
  const ny = (dx / norm) * width * 1.15;
  const polygon: Point2[] = [...left, [base[0] + nx, base[1] + ny], tip, [base[0] - nx, base[1] - ny], ...right.reverse()];
  return `M${polygon.map((p) => p.join(" ")).join("L")}Z`;
}

/**
 * Projects a tapered 3D curved turn-arrow arc into 2D isometric space for mechanical assembly diagrams.
 */
export function AssemblyTurnArc({
  w,
  h,
  palette,
  progress: raw = 0.5,
  camera: cameraProp,
  center = [0, 0, 0],
  axis = [0, -1, 0],
  reference = [1, 0, 0],
  radius = 62,
  startAngle = (-148 * Math.PI) / 180,
  sweepAngle = (272 * Math.PI) / 180,
  strokeWidth,
  tailRatio = 0.4,
}: AssemblyTurnArcProps) {
  const progress = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const camera: AssemblyTurnCamera = cameraProp ?? {
    cx: 100,
    cy: 62,
    s: 1,
    az: 0,
    el: (Math.asin(37 / 62) * 180) / Math.PI,
  };
  const width = strokeWidth ?? (cameraProp ? Math.min(w, h) * 0.055 : 3);
  const points = projectArc(camera, center, axis, reference, radius, startAngle, sweepAngle * progress);
  const path = radius > 0 && width > 0 && points.length && progress ? arrowOutline(points, width, tailRatio) : "";

  return (
    <svg width={w} height={h} viewBox={cameraProp ? `0 0 ${w} ${h}` : "0 0 200 120"} fill="none">
      {!cameraProp && <ellipse cx={100} cy={62} rx={62} ry={37} stroke={palette.muted} strokeDasharray="3 6" />}
      {path && (
        <path
          d={path}
          fill={palette.accent}
          stroke={palette.bg}
          strokeWidth={width * 0.6}
          paintOrder="stroke fill"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
