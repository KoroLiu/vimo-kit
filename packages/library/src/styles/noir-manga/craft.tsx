// Local self-contained manga craft primitives: screentone dot patterns, radial impact speed lines,
// and speech-bubble callout boxes for Noir Manga custom shots and draw slots.
import type React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_STACKS, type Palette } from "@vimo-kit/runtime/public";

/** Staggered halftone screentone SVG pattern definition. */
export function ScreentonePattern({
  id,
  color,
  step = 9,
}: {
  id: string;
  color: string;
  step?: number;
}) {
  return (
    <pattern id={id} width={step} height={step} patternUnits="userSpaceOnUse">
      <circle cx={step * 0.25} cy={step * 0.25} r={step * 0.12} fill={color} />
      <circle cx={step * 0.75} cy={step * 0.75} r={step * 0.12} fill={color} />
    </pattern>
  );
}

/** 12fps stepped radial manga speed-line burst framing a focal zone. */
export function MangaSpeedLines({
  width,
  height,
  color,
  rays = 36,
  innerRadiusRatio = 0.32,
  opacity = 0.85,
}: {
  width: number;
  height: number;
  color: string;
  rays?: number;
  innerRadiusRatio?: number;
  opacity?: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const step = Math.floor((frame / fps) * 12);
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.hypot(cx, cy) * 1.15;
  const minR = Math.min(width, height) * innerRadiusRatio;

  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity }}
    >
      {Array.from({ length: rays }, (_, i) => {
        const angle = (i * Math.PI * 2) / rays + (step % 3) * 0.018;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const jitter = ((i * 7 + step * 3) % 5) * 0.04;
        const r0 = minR * (0.9 + jitter);
        const halfW = 1.6 + ((i + step) % 3) * 1.1;
        return (
          <path
            key={i}
            d={`M${(cx + dx * r0).toFixed(1)},${(cy + dy * r0).toFixed(1)} L${(cx + dx * maxR - dy * halfW).toFixed(1)},${(cy + dy * maxR + dx * halfW).toFixed(1)} L${(cx + dx * maxR + dy * halfW).toFixed(1)},${(cy + dy * maxR - dx * halfW).toFixed(1)} Z`}
            fill={color}
          />
        );
      })}
    </svg>
  );
}

/** Crisp monochrome manga speech bubble with pointed tail and hard ink border. */
export function MangaSpeechBubble({
  text,
  palette,
  fontSize = 24,
  tail = "bottom-left",
  style,
}: {
  text: string;
  palette: Palette;
  fontSize?: number;
  tail?: "bottom-left" | "bottom-right" | "none";
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        position: "relative",
        display: "inline-block",
        background: palette.bg,
        color: palette.ink,
        border: `3px solid ${palette.ink}`,
        borderRadius: 24,
        padding: "14px 22px",
        fontFamily: FONT_STACKS[palette.font],
        fontSize,
        fontWeight: 700,
        lineHeight: 1.35,
        boxShadow: `4px 4px 0 ${palette.ink}`,
        ...style,
      }}
    >
      {text}
      {tail !== "none" ? (
        <svg
          width={24}
          height={18}
          viewBox="0 0 24 18"
          style={{
            position: "absolute",
            bottom: -17,
            left: tail === "bottom-left" ? 26 : undefined,
            right: tail === "bottom-right" ? 26 : undefined,
            transform: tail === "bottom-right" ? "scaleX(-1)" : undefined,
          }}
        >
          <path d="M2,0 L20,0 L4,16 Z" fill={palette.bg} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />
          <line x1={3} y1={0} x2={18} y2={0} stroke={palette.bg} strokeWidth={4} />
        </svg>
      ) : null}
    </div>
  );
}
