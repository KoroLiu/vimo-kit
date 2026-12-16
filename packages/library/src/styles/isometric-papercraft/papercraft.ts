// Adapted from LemoLab isometric-picture-book/demo/engine.js, kit.js, and plane.js (MIT).
import type { Palette } from "@vimo-kit/runtime/public";

export type Vec3 = [number, number, number];
type Point2D = [number, number];

export interface IsoCamera {
  x: number;
  y: number;
  z: number;
  scale: number;
  cx: number;
  cy: number;
}

interface DrawItem {
  layer: number;
  depth: number;
  order: number;
  draw: () => void;
}

const COS30 = Math.sqrt(3) / 2;

export function blendHex(a: string, b: string, t: number): string {
  const x = Number.parseInt(a.slice(1), 16);
  const y = Number.parseInt(b.slice(1), 16);
  const channel = (shift: number) =>
    Math.round(((x >> shift) & 255) * (1 - t) + ((y >> shift) & 255) * t)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

function polygonNormal(points: readonly Vec3[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  points.forEach(([a, b, c], i) => {
    const [d, e, f] = points[(i + 1) % points.length];
    x += (b - e) * (c + f);
    y += (c - f) * (a + d);
    z += (a - d) * (b + e);
  });
  return [x, y, z];
}

export function foldPoint([x, y, z]: Vec3, hingeX: number, hingeZ: number, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [
    hingeX + (x - hingeX) * c - (z - hingeZ) * s,
    y,
    hingeZ + (x - hingeX) * s + (z - hingeZ) * c,
  ];
}

export class PaperModel {
  private queue: DrawItem[] = [];

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly palette: Palette,
    readonly camera: IsoCamera,
  ) {}

  project([x, y, z]: Vec3): Point2D {
    const m = this.camera;
    const k = m.scale;
    return [
      m.cx + (x - m.x - (y - m.y)) * COS30 * k,
      m.cy + ((x - m.x + y - m.y) * 0.5 - z + m.z) * k,
    ];
  }

  enqueue([x, y, z]: Vec3, draw: () => void, layer = 0): void {
    this.queue.push({ layer, depth: x + y + z, order: this.queue.length, draw });
  }

  flush(): void {
    const batch = this.queue;
    this.queue = [];
    batch.sort((a, b) => a.layer - b.layer || a.depth - b.depth || a.order - b.order);
    for (const item of batch) item.draw();
  }

  line(points: readonly Vec3[], color: string, width = 0.025): void {
    if (!points.length) return;
    const g = this.ctx;
    g.beginPath();
    points.forEach((p, i) => {
      const [px, py] = this.project(p);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.lineWidth = width * this.camera.scale;
    g.strokeStyle = color;
    g.lineJoin = "round";
    g.stroke();
  }

  face(points: readonly Vec3[], color: string, outward?: Vec3, doubleSided = false): void {
    let [x, y, z] = polygonNormal(points);
    if (outward && x * outward[0] + y * outward[1] + z * outward[2] < 0) {
      x = -x;
      y = -y;
      z = -z;
    }
    if (x + y + z < 1e-7 && !doubleSided) return;
    if (x + y + z < 0) {
      x = -x;
      y = -y;
      z = -z;
    }
    const len = Math.hypot(x, y, z) || 1;
    const light = blendHex(color, this.palette.surface, 0.24);
    const dark = blendHex(color, this.palette.ink, 0.21);
    const side = x > y ? dark : color;
    const paperColor = z / len > 0.8 ? light : z / len > 0.42 ? blendHex(light, side, 0.5) : side;
    this.flatFace(points, paperColor);
  }

  flatFace(points: readonly Vec3[], color: string): void {
    const g = this.ctx;
    g.beginPath();
    points.forEach((p, i) => {
      const [px, py] = this.project(p);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.closePath();
    g.fillStyle = color;
    g.fill();
    // Over-stroke adjacent facets by 0.5px to prevent hairline seams between curved shell segments.
    g.lineWidth = 0.5;
    g.strokeStyle = color;
    g.stroke();
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, color: string): void {
    const X = x + w;
    const Y = y + d;
    const Z = z + h;
    this.face(
      [
        [x, Y, z],
        [X, Y, z],
        [X, Y, Z],
        [x, Y, Z],
      ],
      color,
      [0, 1, 0],
    );
    this.face(
      [
        [X, y, z],
        [X, Y, z],
        [X, Y, Z],
        [X, y, Z],
      ],
      color,
      [1, 0, 0],
    );
    this.face(
      [
        [x, y, Z],
        [X, y, Z],
        [X, Y, Z],
        [x, Y, Z],
      ],
      color,
      [0, 0, 1],
    );
  }

  slab(x: number, y: number, z: number, w: number, d: number, color: string): void {
    this.flatFace(
      [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + d, z],
        [x, y + d, z],
      ],
      color,
    );
  }

  paperFigure(
    point: Vec3,
    height: number,
    coatColor: string,
    phase = 0,
    liftBag = 0,
    hasLuggage = true,
  ): void {
    const g = this.ctx;
    const pal = this.palette;
    const [x, y] = this.project(point);
    const h = height * this.camera.scale;
    const stride = Math.sin(phase);
    const shadedCoat = blendHex(coatColor, pal.ink, 0.24);

    g.save();
    g.translate(x, y);
    g.scale(h, h);

    g.fillStyle = blendHex(pal.bg, pal.muted, 0.22);
    g.beginPath();
    g.ellipse(0.09, 0.01, 0.24, 0.047, -0.2, 0, 2 * Math.PI);
    g.fill();

    const limb = (a: Point2D, b: Point2D, width: number, color: string) => {
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.lineWidth = width;
      g.strokeStyle = color;
      g.lineCap = "round";
      g.stroke();
    };

    limb([0.045, -0.48], [0.065 - 0.094 * stride, -0.03], 0.064, pal.muted);
    limb([-0.045, -0.48], [-0.065 + 0.094 * stride, -0.03], 0.066, pal.ink);

    g.fillStyle = coatColor;
    g.beginPath();
    g.roundRect(-0.123, -0.815, 0.246, 0.36, 0.036);
    g.fill();
    g.fillStyle = shadedCoat;
    g.fillRect(0.049, -0.79, 0.066, 0.32);

    const swing = 0.21 * stride - 2.75 * liftBag;
    limb([0.1, -0.77], [0.1 - 0.31 * Math.sin(swing), -0.77 + 0.31 * Math.cos(swing)], 0.054, shadedCoat);
    limb([-0.11, -0.77], [-0.11 + 0.058 * stride, -0.49 - 0.38 * liftBag], 0.053, coatColor);

    g.fillStyle = blendHex(pal.accent3, pal.surface, 0.42);
    g.fillRect(-0.045, -0.867, 0.085, 0.066);
    g.beginPath();
    g.ellipse(0, -0.898, 0.077, 0.09, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = pal.ink;
    g.beginPath();
    g.ellipse(0.009, -0.93, 0.077, 0.064, -0.26, 0, Math.PI * 2);
    g.fill();

    if (hasLuggage) {
      g.translate(liftBag * -0.14, -liftBag * 0.82);
      limb([0.17, -0.57], [0.2, -0.25], 0.018, pal.muted);
      g.fillStyle = pal.accent3;
      g.beginPath();
      g.roundRect(0.12, -0.31, 0.18, 0.275, 0.023);
      g.fill();
      g.fillStyle = blendHex(pal.accent3, pal.ink, 0.22);
      g.fillRect(0.246, -0.299, 0.04, 0.244);
      g.fillStyle = pal.ink;
      g.fillRect(0.14, -0.044, 0.038, 0.038);
      g.fillRect(0.256, -0.044, 0.038, 0.038);
    }

    g.restore();
  }
}
