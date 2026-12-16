import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  glowStrength,
  useContract,
  useDrawSlots,
  withAlpha,
  type Palette,
} from "@vimo-kit/runtime/public";

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface FlowLandscapeProps {
  palette: Palette;
  speed?: number;
  lines?: number;
}

/** Perspective horizon of flowing data streams converging toward a vanishing point. */
export const FlowLandscape: React.FC<FlowLandscapeProps> = ({
  palette,
  speed = 1,
  lines = 26,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  if (slots.has("backdrop")) return null;

  const horizon = H * 0.42;
  const focusX = W * 0.5;
  const travel = ((frame / fps) * 0.35 * speed) % 1;

  const streamLines: React.ReactNode[] = [];
  for (let i = 0; i < lines; i++) {
    const u = (i / Math.max(1, lines - 1)) * 2 - 1;
    const bend = (hash(i) - 0.5) * 0.6;
    const pts: string[] = [];
    for (let k = 0; k <= 40; k++) {
      const z = k / 40;
      const depth = Math.pow(1 - z, 2.2);
      const x =
        focusX + (u * W * 1.3 + Math.sin(z * 5 + i + travel * Math.PI * 2) * bend * W * 0.12) * depth;
      const y = horizon + (H - horizon) * depth * 1.15;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const isMain = Math.abs(u) < 0.12;
    streamLines.push(
      <polyline
        key={i}
        points={pts.join(" ")}
        fill="none"
        stroke={isMain ? palette.accent : i % 3 === 0 ? palette.accent2 : palette.muted}
        strokeOpacity={isMain ? 0.85 : 0.45}
        strokeWidth={isMain ? 2.5 : 1.2}
      />,
    );
  }

  const crossLines = Array.from({ length: 14 }, (_, j) => {
    const z = 1 - ((j / 14 + travel) % 1);
    const depth = Math.pow(1 - z, 2.2);
    const y = horizon + (H - horizon) * depth * 1.15;
    return (
      <line
        key={`h${j}`}
        x1={0}
        x2={W}
        y1={y}
        y2={y}
        stroke={palette.muted}
        strokeOpacity={0.05 + 0.12 * depth}
        strokeWidth={1}
      />
    );
  });

  const glow = glowStrength(contract, 1);

  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
      <defs>
        <linearGradient id="vimo-flow-landscape-fog" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={palette.bg} stopOpacity={1} />
          <stop offset="0.5" stopColor={palette.bg} stopOpacity={0} />
        </linearGradient>
        <radialGradient id="vimo-flow-landscape-glow">
          <stop offset="0" stopColor={palette.accent} stopOpacity={0.3 * Math.min(1, glow)} />
          <stop offset="1" stopColor={palette.accent} stopOpacity={0} />
        </radialGradient>
      </defs>
      {crossLines}
      {streamLines}
      <rect
        x={0}
        y={horizon - 2}
        width={W}
        height={(H - horizon) * 0.5}
        fill="url(#vimo-flow-landscape-fog)"
      />
      {glow > 0 ? (
        <ellipse
          cx={focusX}
          cy={horizon}
          rx={W * 0.3}
          ry={H * 0.08}
          fill="url(#vimo-flow-landscape-glow)"
        />
      ) : null}
    </svg>
  );
};

const GRADIENT_MODES = ["linear", "radial", "conic"] as const;

export interface GradientDriftProps {
  palette: Palette;
  /** Timestamps [linearToRadialSec, radialToConicSec] where gradient modes cross-fade. */
  switches?: [number, number];
}

/** Smoothly cross-fading backdrop transitioning across linear, radial, and conic gradients. */
export const GradientDrift: React.FC<GradientDriftProps> = ({
  palette,
  switches = [2.2, 4.4],
}) => {
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  if (slots.has("backdrop")) return null;

  const t = frame / fps;
  const endSec = durationInFrames / fps;
  const fade = 0.45;
  const weight = (i: number) => {
    const start = i === 0 ? -1 : switches[i - 1];
    const stop = i === 2 ? endSec + 1 : switches[i];
    const a = Math.min(1, Math.max(0, (t - start + fade / 2) / fade));
    const b = Math.min(1, Math.max(0, (stop + fade / 2 - t) / fade));
    return Math.min(a, b);
  };
  const seg = (start: number, stop: number) =>
    Math.min(1, Math.max(0, (t - start) / Math.max(0.1, stop - start)));
  const smoothstep = (x: number) => x * x * (3 - 2 * x);

  const angle = 18 + 180 * smoothstep(seg(0, switches[0]));
  const q = smoothstep(seg(switches[0] - fade, switches[1]));
  const cx = 24 + 44 * q;
  const cy = 72 - 34 * q;
  const r = 48 + 32 * q;
  const spin = 250 * (1 - Math.pow(1 - seg(switches[1] - fade, endSec), 3));

  const layers: Record<(typeof GRADIENT_MODES)[number], string> = {
    linear: `linear-gradient(${angle}deg, ${withAlpha(palette.accent2, 0.55)} 0%, ${withAlpha(palette.accent, 0.45)} 50%, ${withAlpha(palette.accent3, 0.35)} 100%)`,
    radial: `radial-gradient(circle at ${cx}% ${cy}%, ${withAlpha(palette.accent, 0.6)} 0%, ${withAlpha(palette.accent2, 0.25)} ${r * 0.5}%, ${withAlpha(palette.bg, 0)} ${r}%)`,
    conic: `conic-gradient(from ${spin}deg at 62% 45%, ${withAlpha(palette.accent, 0.5)}, ${withAlpha(palette.accent2, 0.5)}, ${withAlpha(palette.accent3, 0.45)}, ${withAlpha(palette.accent, 0.5)})`,
  };

  return (
    <div style={{ position: "absolute", inset: 0, background: palette.bg, overflow: "hidden" }}>
      {GRADIENT_MODES.map((mode, i) => (
        <div
          key={mode}
          style={{
            position: "absolute",
            inset: mode === "conic" ? "-20%" : 0,
            background: layers[mode],
            opacity: weight(i),
            filter: mode === "conic" ? "blur(60px)" : undefined,
          }}
        />
      ))}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse 75% 70% at 50% 50%, ${withAlpha(palette.bg, 0)} 40%, ${withAlpha(palette.bg, 0.75)} 100%)`,
        }}
      />
    </div>
  );
};

export interface WordTunnelProps {
  words: string[];
  palette: Palette;
  cycles?: number;
}

/** Seamless looping depth tunnel of flying keywords rendered through the `caption` DrawSlot. */
export const WordTunnel: React.FC<WordTunnelProps> = ({ words, palette, cycles = 2 }) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { width: W, height: H, durationInFrames } = useVideoConfig();
  const t = frame / Math.max(1, durationInFrames);
  const focal = 4400;
  const lifeOpacity = (u: number) => {
    const xs = [0, 0.25, 0.6, 0.85, 1];
    const ys = [0, 1, 0.5, 0.2, 0];
    for (let i = 1; i < xs.length; i++) {
      if (u <= xs[i]) {
        return ys[i - 1] + ((ys[i] - ys[i - 1]) * (u - xs[i - 1])) / (xs[i] - xs[i - 1]);
      }
    }
    return 0;
  };
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const glow = glowStrength(contract, 1);

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      {glow > 0 && contract.tone === "dark" ? (
        <div
          style={{
            position: "absolute",
            left: W / 2 - 300,
            top: H / 2 - 300,
            width: 600,
            height: 600,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${withAlpha(palette.accent, 0.25 * Math.min(1, glow))}, ${withAlpha(palette.accent, 0)} 70%)`,
          }}
        />
      ) : null}
      {words.map((word, i) => {
        const u = (t * cycles + i / Math.max(1, words.length)) % 1;
        const z = -7000 + 10200 * u;
        const s = focal / (focal - z);
        if (s <= 0 || s > 6) return null;
        const angle = i * goldenAngle;
        const spread = (0.5 + u * 1.35) * Math.min(W, H) * 0.42;
        const x = W / 2 + Math.cos(angle) * spread * s * 0.3;
        const y = H / 2 + Math.sin(angle) * spread * s * 0.22;
        const fontSize = 40;
        const blur = contract.motion.blur
          ? Math.max(0, (s - 2.2) * 3) + Math.max(0, (0.5 - s) * 6)
          : 0;
        const accentWord = i % 5 === 0;
        const color = accentWord ? palette.accent : palette.ink;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              transform: `translate(-50%, -50%) scale(${s.toFixed(3)})`,
              opacity: lifeOpacity(u),
              filter: blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : undefined,
              whiteSpace: "nowrap",
              fontSize,
              color,
            }}
          >
            {slots.caption({
              text: word,
              fontSize,
              color,
              palette,
              seed: i + 1,
              progress: 1,
              fallback: word,
            })}
          </div>
        );
      })}
    </div>
  );
};

export interface BokehBreathProps {
  palette: Palette;
  count?: number;
  /** Optional time in seconds when the ambient drift decelerates to rest. */
  settleAt?: number;
}

/** Soft drifting ambient bokeh orbs for dark-tone glowing styles. */
export const BokehBreath: React.FC<BokehBreathProps> = ({ palette, count = 3, settleAt }) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const glow = glowStrength(contract, 1);
  if (contract.tone !== "dark" || glow <= 0) return null;

  const sec = frame / fps;
  const tide =
    settleAt === undefined || sec < settleAt
      ? sec
      : settleAt + (2 / Math.PI) * Math.sin(Math.min(1, sec - settleAt) * (Math.PI / 2));
  const colors = [palette.accent, palette.accent2, palette.accent3];
  const diameters = [1200, 1000, 760];

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        pointerEvents: "none",
        mixBlendMode: "screen",
      }}
    >
      {Array.from({ length: count }, (_, i) => {
        const x = W * (0.25 + 0.5 * hash(i + 1)) + Math.sin(tide * 0.31 + i * 2.1) * W * 0.12;
        const y = H * (0.3 + 0.4 * hash(i + 7)) + Math.cos(tide * 0.27 + i * 1.3) * H * 0.1;
        const pulse = 0.75 + 0.25 * Math.sin(tide * 0.9 + i);
        const d = diameters[i % 3] * (H / 1080);
        const col = colors[i % 3];
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - d / 2,
              top: y - d / 2,
              width: d,
              height: d,
              borderRadius: "50%",
              background: `radial-gradient(circle, ${withAlpha(col, 0.38 * pulse * Math.min(1, glow))} 0%, ${withAlpha(col, 0.12 * pulse * Math.min(1, glow))} 40%, ${withAlpha(col, 0)} 70%)`,
            }}
          />
        );
      })}
    </div>
  );
};
