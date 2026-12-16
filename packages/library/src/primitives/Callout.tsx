import React from "react";
import { Easing, Freeze, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  contractFont,
  dropShadow,
  fontWeight,
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  withAlpha,
  type Palette,
} from "@vimo-kit/runtime/public";

export { LightRelay, type LightRelayProps } from "./Flyline";

export interface CalloutBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ReticleLockProps {
  box: CalloutBox;
  /** Start time in seconds. */
  start: number;
  label?: string;
  palette: Palette;
}

/** Four corner brackets sweep in from off-frame and snap onto a target box with an optional label. */
export const ReticleLock: React.FC<ReticleLockProps> = ({ box, start, label, palette }) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const k = fps / 30;
  const f0 = start * fps;
  const bounce = Math.max(0, Math.min(1, contract.motion.bounce));
  const fly = interpolate(frame, [f0, f0 + 10 * k], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const tighten = interpolate(
    frame,
    [f0 + 6 * k, f0 + 26 * k, f0 + 32 * k],
    [2.2, 1 - 0.06 * bounce, 1],
    { ...CLAMP, easing: Easing.inOut(Easing.cubic) },
  );
  const snapFrame = f0 + 32 * k;
  const click = frame >= snapFrame && frame < snapFrame + 4 * k ? 0.97 : 1;
  if (frame < f0) return null;

  const cx = box.x + box.w / 2 + (1 - fly) * width * 0.4;
  const cy = box.y + box.h / 2 + (1 - fly) * height * 0.35;
  const w = box.w * tighten * click;
  const h = box.h * tighten * click;
  const arm = Math.min(box.w, box.h) * 0.18;
  const thick = Math.max(3, strokeWidth(contract, 5));
  const locked = interpolate(frame, [snapFrame, snapFrame + 8 * k], [0, 1], CLAMP);
  const tagProg = interpolate(frame, [snapFrame + 2 * k, snapFrame + 12 * k], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.back(1.4 * bounce)),
  });
  const cornerPath = (x: number, y: number, sx: number, sy: number) =>
    `M${x + sx * arm},${y} L${x},${y} L${x},${y + sy * arm}`;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        <path
          d={`M0,0H${width}V${height}H0Z M${box.x},${box.y}V${box.y + box.h}H${box.x + box.w}V${box.y}Z`}
          fill={withAlpha(contract.tone === "dark" ? palette.bg : palette.ink, 0.25 * locked)}
          fillRule="evenodd"
        />
        <g
          fill="none"
          stroke={palette.accent}
          strokeWidth={thick}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={cornerPath(x0, y0, 1, 1)} />
          <path d={cornerPath(x0 + w, y0, -1, 1)} />
          <path d={cornerPath(x0, y0 + h, 1, -1)} />
          <path d={cornerPath(x0 + w, y0 + h, -1, -1)} />
        </g>
        <g
          stroke={palette.accent}
          strokeWidth={Math.max(1.5, strokeWidth(contract, 2))}
          opacity={0.6 * (1 - locked * 0.5)}
        >
          <line x1={cx - 14} x2={cx + 14} y1={cy} y2={cy} />
          <line x1={cx} x2={cx} y1={cy - 14} y2={cy + 14} />
        </g>
      </svg>
      {label && tagProg > 0 ? (
        <div
          style={{
            position: "absolute",
            left: box.x,
            top: box.y - 18,
            transform: `translateY(-100%) scale(${0.8 + 0.2 * tagProg})`,
            transformOrigin: "0 100%",
            opacity: Math.min(1, tagProg * 1.5),
            whiteSpace: "nowrap",
            fontSize: 30,
            fontWeight: fontWeight(contract, 600),
            color: palette.accent,
          }}
        >
          {slots.caption({
            text: label,
            fontSize: 30,
            color: palette.accent,
            palette,
            progress: tagProg,
            fallback: label,
          })}
        </div>
      ) : null}
    </div>
  );
};

const HOP_HEIGHTS = [0.35, 0.6, 0.85, 1.2];
const HOP_DURATIONS = [14, 18, 22, 26];
const HOP_STARTS = [0, 16, 36, 60];

export interface AttentionBounceProps {
  /** Start time in seconds. */
  start: number;
  /** Icon height in pixels. */
  height: number;
  /** Number of consecutive hops (up to 4). */
  hops?: number;
  palette: Palette;
  children: React.ReactNode;
}

/** Escalating squash-and-stretch hops with landing ripples to draw attention to an icon or prop. */
export const AttentionBounce: React.FC<AttentionBounceProps> = ({
  start,
  height,
  hops = 4,
  palette,
  children,
}) => {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = fps / 30;
  const t = (frame - start * fps) / k;
  const bounce = Math.max(0.3, Math.min(1, contract.motion.bounce));

  let y = 0;
  let sx = 1;
  let sy = 1;
  let ripple = -1;
  let rippleScale = 0;

  for (let i = 0; i < Math.min(4, hops); i++) {
    const u = (t - HOP_STARTS[i]) / HOP_DURATIONS[i];
    if (u >= 0 && u < 1) {
      y = -4 * u * (1 - u) * HOP_HEIGHTS[i] * height * bounce;
      const v = Math.abs(1 - 2 * u);
      sy = 1 + (0.12 * v * (i + 1)) / 4;
      sx = 1 - (0.06 * v * (i + 1)) / 4;
    }
    const land = t - (HOP_STARTS[i] + HOP_DURATIONS[i]);
    if (land >= 0 && land < 4) {
      const squash = (1 - land / 4) * (0.08 + (0.12 * i) / 3);
      sx = 1 + squash;
      sy = 1 - squash * 1.3;
    }
    if (land >= 0 && land < 18) {
      ripple = land / 18;
      rippleScale = 0.6 + (0.4 * i) / 3;
    }
  }

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {ripple >= 0 ? (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: 0,
            width: height * 2.2 * rippleScale * (0.5 + ripple),
            height: height * 0.35 * rippleScale * (0.5 + ripple),
            transform: "translate(-50%, 50%)",
            borderRadius: "50%",
            border: `${Math.max(2, strokeWidth(contract, 2))}px solid ${palette.accent}`,
            opacity: 1 - ripple,
          }}
        />
      ) : null}
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translateY(${y.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
          transformOrigin: "50% 100%",
        }}
      >
        {children}
      </div>
    </div>
  );
};

export interface FreezeCircleProps {
  /** Time in seconds to freeze the wrapped scene. */
  freezeAt: number;
  /** Time in seconds to resume playback (defaults to freezeAt + 2). */
  unfreezeAt?: number;
  /** Bounding box of the region to highlight and circle. */
  box: CalloutBox;
  /** Optional callout note text. */
  note?: string;
  /** Optional [x, y] position for the callout note. */
  notePosition?: [number, number];
  /** Slightly lift and scale the highlighted cutout during the freeze. */
  lift?: boolean;
  palette: Palette;
  children: React.ReactNode;
}

/**
 * Freezes the wrapped scene, desaturates the surroundings, lifts the target cutout,
 * draws a hand-drawn circle or crisp frame around it, and points an annotated arrow at it.
 */
export const FreezeCircle: React.FC<FreezeCircleProps> = ({
  freezeAt,
  unfreezeAt,
  box,
  note,
  notePosition,
  lift = true,
  palette,
  children,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const k = fps / 30;
  const f0 = freezeAt * fps;
  const f1 = (unfreezeAt ?? freezeAt + 2) * fps;
  const frozen = frame >= f0 && frame < f1;
  const freezeFrame = Math.round(f0);

  const flash = interpolate(frame, [f0, f0 + 3 * k], [0.55, 0], CLAMP) * (frame >= f0 ? 1 : 0);
  const inkAlpha = (frame < f0 ? 0 : 1) * interpolate(frame, [f1 - 8 * k, f1], [1, 0], CLAMP);
  const bounce = Math.max(0, Math.min(1, contract.motion.bounce));
  const frameIn = interpolate(frame, [f0, f0 + 8 * k], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.back(1.6 * bounce)),
  });
  const dim = interpolate(frame, [f0, f0 + 7 * k], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  }) * inkAlpha;
  const liftProg = lift
    ? interpolate(frame, [f0 + 1 * k, f0 + 10 * k], [0, 1], {
        ...CLAMP,
        easing: Easing.out(Easing.back(1.2 * bounce)),
      }) * inkAlpha
    : 0;
  const circleProg = interpolate(frame, [f0 + 3 * k, f0 + 13 * k], [0, 1], {
    ...CLAMP,
    easing: Easing.inOut(Easing.cubic),
  });
  const arrowProg = interpolate(frame, [f0 + 13 * k, f0 + 22 * k], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const textProg = interpolate(frame, [f0 + 20 * k, f0 + 32 * k], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  const thick = Math.max(4, strokeWidth(contract, 6));
  const cap = contract.shape.radiusScale > 0 ? "round" : "square";
  const join = contract.shape.radiusScale > 0 ? "round" : "miter";
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const rx = box.w / 2 + 24;
  const ry = box.h / 2 + 20;

  const circlePts: string[] = [];
  if (contract.shape.radiusScale <= 0.05) {
    const corners: [number, number][] = [
      [cx - rx, cy - ry],
      [cx + rx, cy - ry],
      [cx + rx, cy + ry],
      [cx - rx, cy + ry],
      [cx - rx, cy - ry - 6],
    ];
    const segCount = 4;
    const travel = circleProg * segCount;
    for (let s = 0; s < segCount; s++) {
      if (travel < s) break;
      const u = Math.min(1, travel - s);
      if (s === 0) circlePts.push(`${corners[0][0].toFixed(1)},${corners[0][1].toFixed(1)}`);
      const x = corners[s][0] + (corners[s + 1][0] - corners[s][0]) * u;
      const y = corners[s][1] + (corners[s + 1][1] - corners[s][1]) * u;
      circlePts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
  } else {
    const n = 90;
    for (let i = 0; i <= n * circleProg; i++) {
      const a = -Math.PI * 0.75 + (i / n) * Math.PI * 2 * 1.08;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const bulge = 1 + 0.05 * Math.sin(a * 3 + 1) + (i / n) * 0.05;
      const x = cx + Math.sign(ca) * Math.pow(Math.abs(ca), 0.8) * rx * bulge;
      const y = cy + Math.sign(sa) * Math.pow(Math.abs(sa), 0.8) * ry * bulge;
      circlePts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
  }

  const [bx, by] = notePosition ?? [
    Math.min(width - 520, box.x + box.w + 120),
    Math.max(140, box.y - 120),
  ];
  const arrowStart: [number, number] = [bx - 20, by + 40];
  const arrowEnd: [number, number] = [cx + rx * 0.75, cy - ry * 0.6];
  const arrowMid: [number, number] = [
    (arrowStart[0] + arrowEnd[0]) / 2,
    Math.min(arrowStart[1], arrowEnd[1]) - 60,
  ];
  const arrowPts = Array.from({ length: Math.max(2, Math.round(20 * arrowProg)) }, (_, i) => {
    const t = i / 19;
    const u = 1 - t;
    return [
      u * u * arrowStart[0] + 2 * u * t * arrowMid[0] + t * t * arrowEnd[0],
      u * u * arrowStart[1] + 2 * u * t * arrowMid[1] + t * t * arrowEnd[1],
    ];
  }).filter((_, i) => i / 19 <= arrowProg);
  const tip = arrowPts[arrowPts.length - 1];
  const prev = arrowPts[Math.max(0, arrowPts.length - 2)];
  const heading = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);

  const qx0 = Math.max(0, box.x - 10);
  const qy0 = Math.max(0, box.y - 10);
  const qx1 = Math.min(width, box.x + box.w + 10);
  const qy1 = Math.min(height, box.y + box.h + 10);
  const liftRadius = radius(contract, 14);
  const noteWidth = Math.max(140, Array.from(note ?? "").length * 36);

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {frozen ? <Freeze frame={freezeFrame}>{children}</Freeze> : children}
      {frozen ? (
        <>
          {dim > 0 ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                clipPath: `polygon(evenodd, 0px 0px, ${width}px 0px, ${width}px ${height}px, 0px ${height}px, 0px 0px, ${qx0}px ${qy0}px, ${qx1}px ${qy0}px, ${qx1}px ${qy1}px, ${qx0}px ${qy1}px, ${qx0}px ${qy0}px)`,
                backdropFilter: `saturate(${(1 - 0.82 * dim).toFixed(3)}) brightness(${(1 - (contract.tone === "dark" ? 0.24 : 0.1) * dim).toFixed(3)})`,
                WebkitBackdropFilter: `saturate(${(1 - 0.82 * dim).toFixed(3)}) brightness(${(1 - (contract.tone === "dark" ? 0.24 : 0.1) * dim).toFixed(3)})`,
                background: withAlpha(contract.tone === "dark" ? palette.bg : palette.ink, 0.2 * dim),
              }}
            />
          ) : null}
          {liftProg > 0.005 ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                transformOrigin: `${cx}px ${cy}px`,
                transform: `translateY(${(-8 * liftProg).toFixed(2)}px) scale(${(1 + 0.045 * liftProg).toFixed(4)})`,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: qx0,
                  top: qy0,
                  width: qx1 - qx0,
                  height: qy1 - qy0,
                  borderRadius: liftRadius,
                  boxShadow: dropShadow(contract, palette, {
                    y: 14 * liftProg,
                    blur: 30,
                    opacity: 0.36 * liftProg,
                  }),
                }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  clipPath: `inset(${qy0}px ${width - qx1}px ${height - qy1}px ${qx0}px round ${liftRadius}px)`,
                }}
              >
                <Freeze frame={freezeFrame}>{children}</Freeze>
              </div>
            </div>
          ) : null}
          {flash > 0 ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: contract.tone === "dark" ? palette.ink : palette.surface,
                opacity: flash,
                pointerEvents: "none",
              }}
            />
          ) : null}
          <svg
            width={width}
            height={height}
            style={{
              position: "absolute",
              inset: 0,
              overflow: "visible",
              opacity: inkAlpha,
              pointerEvents: "none",
            }}
          >
            <g
              stroke={palette.accent}
              strokeWidth={Math.max(3, strokeWidth(contract, 4))}
              strokeLinecap={cap}
              strokeLinejoin={join}
              fill="none"
              transform={`translate(${width / 2} ${height / 2}) scale(${1.04 - 0.04 * frameIn}) translate(${-width / 2} ${-height / 2})`}
              opacity={frameIn}
            >
              {[
                [40, 40, 1, 1],
                [width - 40, 40, -1, 1],
                [40, height - 40, 1, -1],
                [width - 40, height - 40, -1, -1],
              ].map(([x, y, sx, sy], i) => (
                <path key={i} d={`M${x + sx * 70},${y} L${x},${y} L${x},${y + sy * 70}`} />
              ))}
            </g>
            <polyline
              points={circlePts.join(" ")}
              fill="none"
              stroke={palette.accent}
              strokeWidth={thick}
              strokeLinecap={cap}
              strokeLinejoin={join}
            />
            {arrowProg > 0 ? (
              <g
                stroke={palette.accent}
                strokeWidth={thick * 0.8}
                strokeLinecap={cap}
                strokeLinejoin={join}
                fill="none"
              >
                <polyline
                  points={arrowPts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}
                />
                {arrowProg >= 1 ? (
                  <path
                    d={`M${tip[0] + Math.cos(heading + 2.6) * 26},${tip[1] + Math.sin(heading + 2.6) * 26} L${tip[0]},${tip[1]} L${tip[0] + Math.cos(heading - 2.6) * 26},${tip[1] + Math.sin(heading - 2.6) * 26}`}
                  />
                ) : null}
              </g>
            ) : null}
          </svg>
          {note && textProg > 0 ? (
            <div
              style={{
                position: "absolute",
                left: bx,
                top: by,
                opacity: textProg * inkAlpha,
                transform: `translateY(${(1 - textProg) * 20}px)`,
                whiteSpace: "nowrap",
                fontFamily: contractFont(contract, palette, "title"),
                pointerEvents: "none",
              }}
            >
              <div style={{ fontSize: 60, fontWeight: fontWeight(contract, 800), color: palette.accent }}>
                {slots.headline({
                  text: note,
                  fontSize: 60,
                  color: palette.accent,
                  palette,
                  progress: textProg,
                  fallback: note,
                })}
              </div>
              <div style={{ position: "relative", width: noteWidth, height: 18, marginTop: 6 }}>
                {slots.emphasis({
                  width: noteWidth,
                  height: 18,
                  color: palette.accent,
                  palette,
                  progress: textProg,
                  fallback: (
                    <div
                      style={{
                        height: Math.max(3, strokeWidth(contract, 4)),
                        background: palette.accent,
                        width: `${textProg * 100}%`,
                      }}
                    />
                  ),
                })}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
};
