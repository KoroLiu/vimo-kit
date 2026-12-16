import { useLayoutEffect, useRef } from "react";
import type { Palette } from "@vimo-kit/runtime/public";

// Progressively adds odd harmonics and compares against the target square wave outline.
// Copyright 2026 Lemomo (LemoLab), MIT. Port of gates, S, chain, trace, major_step from film.py.

type Ctx = CanvasRenderingContext2D;

export interface SquareWaveCamera {
  x: number;
  y: number;
  z: number;
}

export interface SquareWaveTerm {
  n: number;
  birth: number;
  grow: number;
}

export interface SquareWaveSignal {
  run: number;
  stop: number;
  math: number;
  hz: number;
  radius: number;
  terms: SquareWaveTerm[];
}

export interface SquareWaveTraceProps {
  w: number;
  h: number;
  palette: Palette;
  /** Number of odd harmonic terms in [1, 9] for the SVG preview mode. */
  terms?: number;
  /** Optional camera for the canvas oscilloscope trace mode. */
  camera?: SquareWaveCamera;
  /** Optional signal configuration for the canvas oscilloscope trace mode. */
  signal?: SquareWaveSignal;
  /** Current time in seconds for the canvas oscilloscope trace mode. */
  time?: number;
  /** Horizontal write head position in 1920x1080 world coordinates. */
  writeHead?: number;
}

function signalClock(config: SquareWaveSignal, time: number): number {
  return Math.max(0, Math.min(time - config.run, config.stop - config.run));
}

function gate(term: SquareWaveTerm, time: number): number {
  if (!term.grow) return Number(time >= term.birth);
  const u = Math.max(0, Math.min(1, (time - term.birth) / term.grow));
  return u * u * (3 - 2 * u);
}

function voltage(config: SquareWaveSignal, s: number, time: number): number {
  let v = 0;
  for (const term of config.terms) {
    const writtenAt = time >= config.math || term.birth >= config.stop ? time : s + config.run;
    v += (4 / (Math.PI * term.n)) * gate(term, writtenAt) * Math.sin(2 * Math.PI * config.hz * term.n * s);
  }
  return v;
}

function CanvasLayer({
  w,
  h,
  draw,
}: {
  w: number;
  h: number;
  draw: (g: CanvasRenderingContext2D) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, w, h);
    g.save();
    try {
      draw(g);
    } finally {
      g.restore();
    }
  }, [w, h, draw]);
  return <canvas ref={ref} width={w} height={h} style={{ width: "100%", height: "100%", display: "block" }} />;
}

export function SquareWaveTrace({
  w,
  h,
  palette,
  terms: raw = 5,
  camera,
  signal,
  time = 0,
  writeHead = 490,
}: SquareWaveTraceProps) {
  if (camera && signal && camera.z > 0 && Number.isFinite(camera.z)) {
    return (
      <CanvasLayer
        w={w}
        h={h}
        draw={(g) => {
          const W = 1920;
          const H = 1080;
          const clamp = (x: number) => Math.max(0, Math.min(1, x));
          const project = (c: SquareWaveCamera, x: number, y: number): [number, number] => [
            (x - c.x) * c.z + 960,
            (y - c.y) * c.z + 540,
          ];

          const beam = palette.accent;
          const hot = palette.ink;

          function strokePolyline(ctx: Ctx, pts: number[][], color: string, width: number, alpha = 1) {
            if (pts.length < 2) return;
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.beginPath();
            pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.stroke();
            ctx.globalAlpha = 1;
          }

          function drawPart(ctx: Ctx, c: SquareWaveCamera, cfg: SquareWaveSignal, t: number, head: number) {
            const sn = signalClock(cfg, t);
            const pxPerSecond = 400;
            const [hx] = project(c, head, 0);
            const parts: number[][][] = Array.from({ length: 12 }, () => []);
            const points: number[][] = [];
            const to = Math.min(W + 2, hx + sn * pxPerSecond * c.z);

            // Subdivide at peaks and transitions as well as regular screen-space intervals.
            const sample = (sx: number): [number, number] => {
              const age = (sx - hx) / (pxPerSecond * c.z);
              const s = sn - age;
              const [, sy] = project(c, 0, -cfg.radius * voltage(cfg, s, t));
              return [sx, sy];
            };

            const xs = new Set<number>();
            for (let x = hx; x <= to; x += 2) xs.add(x);
            const count = Math.max(1, cfg.terms.filter((k) => gate(k, t) > 0).length);
            for (
              let k = Math.floor((sn - (to - hx) / (pxPerSecond * c.z)) * 2 * cfg.hz);
              k <= Math.ceil(sn * 2 * cfg.hz);
              k++
            ) {
              const boundary = k / (2 * cfg.hz);
              for (let j = -16; j <= 16; j++) {
                const x = hx + (sn - (boundary + j / (64 * count * cfg.hz))) * pxPerSecond * c.z;
                if (x >= hx && x <= to) xs.add(x);
              }
            }
            for (const x of [...xs].sort((a, b) => a - b)) points.push(sample(x));
            for (let i = 1; i < points.length; i++) {
              const a = points[i - 1];
              const b = points[i];
              const age = clamp((a[0] - hx) / (c.z * pxPerSecond * 6));
              const slope = Math.abs(b[1] - a[1]) / Math.max(0.5, b[0] - a[0]);
              const intensity = (0.38 + 0.62 * (1 - age) ** 1.2) * Math.max(0.6, (1 + slope * slope) ** -0.125);
              parts[Math.max(0, Math.round(intensity * 12) - 1)].push([...a, ...b]);
            }
            parts.forEach((lines, i) => {
              ctx.beginPath();
              lines.forEach(([x, y, xx, yy]) => {
                ctx.moveTo(x, y);
                ctx.lineTo(xx, yy);
              });
              ctx.lineWidth = 3;
              ctx.strokeStyle = beam;
              ctx.globalAlpha = (i + 1) / 12;
              ctx.stroke();
            });
            ctx.globalAlpha = 1;
            if (t < cfg.stop) {
              strokePolyline(
                ctx,
                points.filter((p) => p[0] < hx + 140 * c.z),
                hot,
                1.5,
                0.75,
              );
            }
          }

          g.translate(0, (h - (H * w) / W) / 2);
          g.scale(w / W, w / W);
          drawPart(g, camera, signal, time, writeHead);
        }}
      />
    );
  }

  const clampedTerms = Math.max(1, Math.min(9, Number.isFinite(raw) ? raw : 5));
  const termCount = Math.round(clampedTerms);
  const points = Array.from({ length: 201 }, (_, i) => {
    const phase = (i / 200) * Math.PI * 4;
    let amplitude = 0;
    for (let k = 0; k < termCount; k++) {
      const odd = 2 * k + 1;
      amplitude += Math.sin(odd * phase) / odd;
    }
    return `${8 + i * 0.92},${60 - 30 * (4 / Math.PI) * amplitude}`;
  }).join(" ");

  return (
    <svg width={w} height={h} viewBox="0 0 200 120" fill="none">
      <path d="M8 30h46v60h46V30h46v60h46" stroke={palette.muted} strokeWidth={1.4} strokeDasharray="3 3" />
      <polyline points={points} stroke={palette.accent} strokeWidth={2.6} />
    </svg>
  );
}
