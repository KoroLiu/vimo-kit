import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  YIELD_CARD_STYLE,
  blurPx,
  contractSpring,
  dropShadow,
  glowStrength,
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  withAlpha,
  type Palette,
} from "@vimo-kit/runtime/public";

export interface LiftShadowProps {
  /** Time in seconds when the card lifts off the surface. */
  liftAt: number;
  /** Optional time in seconds when the card settles back down. */
  dropAt?: number;
  width: number;
  height: number;
  cornerRadius?: number;
  /** Peak lift height in pixels. */
  elevation?: number;
  palette: Palette;
  children: React.ReactNode;
}

/** Tactile card lift with physically decoupled contact shadow and ambient shadow spread. */
export const LiftShadow: React.FC<LiftShadowProps> = ({
  liftAt,
  dropAt,
  width,
  height,
  cornerRadius = 24,
  elevation = 40,
  palette,
  children,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = fps / 30;
  const a = liftAt * fps;
  const rise =
    dropAt === undefined
      ? spring({ frame: frame - a, fps, config: contractSpring(contract, { damping: 16, stiffness: 120 }) })
      : interpolate(frame, [a, a + 10 * k], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });
  const fall =
    dropAt === undefined
      ? 0
      : interpolate(frame, [dropAt * fps, dropAt * fps + 8 * k], [0, 1], {
          ...CLAMP,
          easing: Easing.in(Easing.cubic),
        });
  const press =
    dropAt !== undefined && frame >= dropAt * fps + 8 * k && frame < dropAt * fps + 10 * k
      ? 0.985
      : 1;
  const l = Math.max(0, rise * (1 - fall));
  const r = radius(contract, cornerRadius);
  const shadowMode = contract.shape.shadow;
  const soft = shadowMode === "soft";
  const ink = contract.tone === "dark" ? "#000000" : palette.ink;

  return (
    <div style={{ position: "relative", width, height }}>
      {shadowMode !== "none" ? (
        <>
          {soft ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: r,
                background: withAlpha(ink, 0.09 + 0.13 * l),
                filter: `blur(${(14 + 40 * l).toFixed(1)}px)`,
                transform: `translate(${(10 + 40 * l) * (elevation / 40)}px, ${(16 + 60 * l) * (elevation / 40)}px) scale(${1 + 0.06 * l})`,
              }}
            />
          ) : null}
          <div
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: r,
              background: withAlpha(ink, soft ? 0.32 - 0.18 * l : 0.9),
              filter: soft ? `blur(${(3 + 22 * l).toFixed(1)}px)` : undefined,
              transform: `translate(${(2 + 18 * l) * (elevation / 40)}px, ${(4 + 36 * l) * (elevation / 40)}px) scale(${soft ? 0.99 + 0.05 * l : 1})`,
            }}
          />
        </>
      ) : null}
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translateY(${(-elevation * l).toFixed(2)}px) scale(${((1 + 0.02 * l) * press).toFixed(4)})`,
        }}
      >
        {children}
      </div>
    </div>
  );
};

export interface ShimmerSweepProps {
  /** Start time in seconds. */
  start: number;
  width: number;
  height: number;
  cornerRadius?: number;
  /** Sweep duration in seconds. */
  duration?: number;
  palette: Palette;
  children: React.ReactNode;
}

/** One-shot diagonal specular highlight sweep across a card surface (active on dark glowing styles). */
export const ShimmerSweep: React.FC<ShimmerSweepProps> = ({
  start,
  width,
  height,
  cornerRadius = 24,
  duration = 32 / 30,
  palette,
  children,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const glow = Math.min(1, glowStrength(contract, 1));
  const p = interpolate(frame, [start * fps, (start + duration) * fps], [0, 1], {
    ...CLAMP,
    easing: Easing.inOut(Easing.cubic),
  });
  const active = p > 0 && p < 1 && glow > 0 && contract.tone === "dark";
  const pos = -40 + 180 * p;

  return (
    <div style={{ position: "relative", width, height }}>
      {children}
      {active ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: radius(contract, cornerRadius),
            overflow: "hidden",
            mixBlendMode: "screen",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(115deg, ${withAlpha(palette.ink, 0)} ${pos - 22}%, ${withAlpha(palette.ink, 0.14 * glow)} ${pos - 8}%, ${withAlpha(palette.ink, 0.5 * glow)} ${pos}%, ${withAlpha(palette.ink, 0.14 * glow)} ${pos + 8}%, ${withAlpha(palette.ink, 0)} ${pos + 22}%)`,
            }}
          />
        </div>
      ) : null}
    </div>
  );
};

export interface StickerSlapProps {
  /** Time in seconds when the sticker slaps onto the canvas. */
  at: number;
  /** Resting tilt angle in degrees. */
  tilt?: number;
  /** Optional time in seconds when the sticker peels away. */
  peelAt?: number;
  /** Peel exit direction: 1 (right) or -1 (left). */
  direction?: 1 | -1;
  seed?: number;
  palette: Palette;
  children: React.ReactNode;
}

/** Tactile 3-beat sticker slap-on and optional peel-off with stop-motion jitter support. */
export const StickerSlap: React.FC<StickerSlapProps> = ({
  at,
  tilt = 0,
  peelAt,
  direction = 1,
  seed = 1,
  palette,
  children,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  if (t < at) return null;

  const beat = Math.floor((t - at) * 12 + 1e-6);
  const scale = beat === 0 ? 1.14 : beat === 1 ? 0.985 : 1;
  const lifted = beat === 0 ? 1 : 0;
  const jitter = contract.motion.feel === "stepped12" ? 2 : 0;
  const rand = (k: string) => {
    const s = Math.sin((seed * 97 + beat * 13 + k.charCodeAt(0)) * 12.9898) * 43758.5453;
    return s - Math.floor(s) - 0.5;
  };
  let tf = `translate(${rand("x") * 2 * jitter}px, ${rand("y") * 2 * jitter}px) rotate(${tilt + rand("r") * 0.7 * (jitter ? 1 : 0)}deg) scale(${scale})`;

  if (peelAt !== undefined && t > peelAt) {
    const u = t - peelAt;
    const lift = Math.min(1, u / 0.1);
    const fall = Math.max(0, u - 0.1);
    if (fall > 0.9) return null;
    tf = `translate(${direction * 220 * fall}px, ${-18 * lift + 1800 * fall * fall}px) rotate(${tilt + direction * 70 * fall}deg) scale(${1 + 0.05 * lift})`;
  }

  const shadow = dropShadow(contract, palette, {
    y: 5 + lifted * 16,
    blur: 6 + lifted * 14,
    opacity: 0.45 + lifted * 0.1,
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: tf,
        transformOrigin: "50% 50%",
        filter: shadow && shadow !== "none" ? `drop-shadow(${shadow})` : undefined,
      }}
    >
      {children}
    </div>
  );
};

export interface SlotSnapProps {
  /** Time in seconds when the row locks into its slot. */
  at: number;
  width: number;
  height: number;
  seed?: number;
  palette: Palette;
  children: React.ReactNode;
}

/** Perspective drop-in row that snaps into a dashed placeholder slot with a glowing bottom seam. */
export const SlotSnap: React.FC<SlotSnapProps> = ({
  at,
  width,
  height,
  seed = 1,
  palette,
  children,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = fps / 30;
  const landFrame = at * fps;
  const air =
    1 -
    interpolate(frame, [landFrame - 12 * k, landFrame], [0, 1], {
      ...CLAMP,
      easing: Easing.bezier(0.4, 0, 0.75, 0.8),
    });
  const bounce = Math.max(0, Math.min(1, contract.motion.bounce));
  const press =
    frame < landFrame
      ? 0
      : interpolate(frame, [landFrame, landFrame + 3 * k, landFrame + 9 * k], [0, 1, 0], CLAMP) *
        (0.5 + 0.5 * bounce);
  const seam = interpolate(frame, [landFrame, landFrame + 8 * k], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const seamFade = interpolate(frame, [landFrame + 8 * k, landFrame + 20 * k], [1, 0], CLAMP);
  const arrived = frame >= landFrame - 12 * k;
  const speed = air > 0 && air < 1 ? 120 / 12 : 0;
  const blur = blurPx(contract, Math.min(6, speed * 0.4 * air));
  const hasCardSlot = slots.has("card");

  return (
    <div style={{ position: "relative", width, height, perspective: 900 }}>
      {frame < landFrame ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: radius(contract, 14),
            border: `${Math.max(1.5, strokeWidth(contract, 2))}px dashed ${withAlpha(palette.muted, 0.5)}`,
          }}
        />
      ) : null}
      {arrived ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformOrigin: "50% 100%",
            transform: `translateY(${(-120 * air).toFixed(2)}px) rotateX(${(16 * air).toFixed(2)}deg) scale(${(1 + 0.03 * air - 0.015 * press).toFixed(4)}, ${(1 + 0.03 * air - 0.03 * press).toFixed(4)})`,
            opacity: Math.min(1, (1 - air) * 3),
            filter: blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : undefined,
            borderRadius: radius(contract, 14),
            ...(hasCardSlot ? YIELD_CARD_STYLE : {}),
          }}
        >
          {slots.card({
            width,
            height,
            palette,
            seed,
            progress: 1 - air,
            fallback: (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: radius(contract, 14),
                  background: palette.surface,
                }}
              />
            ),
          })}
          <div style={{ position: "absolute", inset: 0 }}>{children}</div>
        </div>
      ) : null}
      {frame >= landFrame && seamFade > 0 ? (
        <div
          style={{
            position: "absolute",
            left: `${50 - 50 * seam}%`,
            right: `${50 - 50 * seam}%`,
            bottom: -1,
            height: Math.max(2, strokeWidth(contract, 2)),
            background: palette.accent,
            opacity: seamFade,
          }}
        />
      ) : null}
    </div>
  );
};
