// Briefing Board physics and easing kernel, adapted from Lemo-Opuscar styles/briefing-board/demo/kit/board.js (MIT).
// Deterministic pure math: every frame depends solely on time/progress with zero Math.random or mutable cross-frame state.

export const clamp = (x: number, min = 0, max = 1): number => Math.max(min, Math.min(max, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const spanProgress = (t: number, start: number, end: number): number =>
  clamp((t - start) / Math.max(1e-6, end - start));
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp(t), 3);
export const easeInOutCubic = (t: number): number => {
  const v = clamp(t);
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
};

/** Damped settle curve for magnet snap, adapted from board.js settle(). */
export const dampedSettle = (t: number, freq = 9, decay = 4.5): number =>
  t <= 0 ? 0 : 1 - Math.exp(-decay * t) * Math.cos(freq * t);

/** Deterministic Mulberry32 PRNG, adapted from board.js mulberry(). */
export function createPrng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Upper-left window light shadow offset vector per unit elevation, from board.js LIGHT. */
export const WINDOW_LIGHT_VECTOR: readonly [number, number] = [0.45, 0.8];

const betaLutCache = new Map<string, Float64Array>();

/** Beta easing (velocity proportional to u^a * (1-u)^b, zero start/end velocity and acceleration). */
export function betaEase(u: number, a = 2, b = 2): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const key = `${a},${b}`;
  let lut = betaLutCache.get(key);
  if (!lut) {
    const n = 512;
    lut = new Float64Array(n + 1);
    let sum = 0;
    lut[0] = 0;
    for (let i = 1; i <= n; i++) {
      const m = (i - 0.5) / n;
      sum += Math.pow(m, a) * Math.pow(1 - m, b);
      lut[i] = sum;
    }
    for (let i = 0; i <= n; i++) lut[i] /= sum;
    betaLutCache.set(key, lut);
  }
  const f = u * 512;
  const idx = Math.floor(f);
  return lerp(lut[idx], lut[Math.min(512, idx + 1)], f - idx);
}

/** Physical drop-onto-board motion with subtle rebound before settling flat. */
export function dropMotionState(
  p: number,
  {
    baseHeight = 10,
    dropHeight = 180,
    impactAt = 0.56,
    initialTilt = 2.2,
  }: { baseHeight?: number; dropHeight?: number; impactAt?: number; initialTilt?: number } = {},
): { z: number; opacity: number; rotation: number; scale: number } {
  const u = clamp(p);
  if (u <= 0) return { z: baseHeight + dropHeight, opacity: 0, rotation: initialTilt, scale: 1.08 };
  let z = baseHeight;
  if (u < impactAt) {
    z = baseHeight + dropHeight * (1 - Math.pow(u / impactAt, 2));
  } else {
    const v = (u - impactAt) / Math.max(1e-5, 1 - impactAt);
    z = baseHeight + Math.sin(v * Math.PI) * dropHeight * 0.04 * (1 - v);
  }
  const opacity = clamp(u * 6.5);
  const rotation = (1 - easeOutCubic(u)) * initialTilt;
  const scale = 1 + ((z - baseHeight) / Math.max(1, dropHeight)) * 0.065;
  return { z, opacity, rotation, scale };
}

/** Physical damped swing motion for magnetic tags pivoting around their left magnet pin. */
export function swingMotionState(
  p: number,
  {
    baseHeight = 14,
    amplitude = 11,
    duration = 0.65,
  }: { baseHeight?: number; amplitude?: number; duration?: number } = {},
): { z: number; opacity: number; rotation: number } {
  const u = clamp(p);
  if (u <= 0) return { z: baseHeight + 55, opacity: 0, rotation: amplitude };
  const opacity = clamp(u * 8);
  const t = u * duration;
  const rotation = u >= 1 ? 0 : amplitude * Math.exp(-4.8 * t) * Math.cos(12.5 * t) * (1 - u);
  const z = baseHeight + (1 - easeOutCubic(clamp(u * 3))) * 48;
  return { z, opacity, rotation };
}

/** Subtle handheld stage breathing that smoothly decays to zero by settleSeconds (default 3.2s). */
export function stageMicroBreath(
  t: number,
  settleSeconds = 3.2,
  strength = 1,
): { dx: number; dy: number; roll: number } {
  if (strength <= 0 || t >= settleSeconds) return { dx: 0, dy: 0, roll: 0 };
  const decay = 1 - betaEase(spanProgress(t, Math.max(0.2, settleSeconds - 0.8), settleSeconds), 2, 2);
  const wave = (freq: number, phase: number) => Math.sin(2 * Math.PI * freq * t + phase);
  return {
    dx: strength * decay * (1.8 * wave(0.22, 1.3) + 0.8 * wave(0.45, 4.1)),
    dy: strength * decay * (1.3 * wave(0.18, 5.2) + 0.6 * wave(0.39, 0.4)),
    roll: strength * decay * (0.045 * wave(0.14, 2.6)),
  };
}
