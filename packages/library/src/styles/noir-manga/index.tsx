// Noir Manga style: high-contrast monochrome comic ink outlines, halftone screentone dots,
// hard-shadow comic panels, speech bubbles, and radial speed-line emphasis.
import { useId } from "react";
import {
  FONT_STACKS,
  type AxisSlotProps,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type CardSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type PointSlotProps,
  type StyleDrawSlots,
} from "@vimo-kit/runtime/public";
import { MangaSpeechBubble, MangaSpeedLines, ScreentonePattern } from "./craft.js";

export { MangaSpeechBubble, MangaSpeedLines, ScreentonePattern };

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));
const clipReveal = (p: number) => ({
  visibility: p <= 0 ? ("hidden" as const) : ("visible" as const),
  clipPath: `inset(-5% ${(1 - clamp01(p)) * 100}% -5% 0)`,
});

/** Crisp white manga paper backdrop with diagonal corner screentone shading. */
export function ScreentonePaperBackdrop({ width, height, palette }: BackdropSlotProps) {
  const id = useId();
  return (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      <defs>
        <ScreentonePattern id={id} color={palette.ink} />
      </defs>
      <rect width={width} height={height} fill={palette.bg} />
      <path
        d={`M0,0 H${width * 0.24} L0,${height * 0.26}Z M${width},${height} H${width * 0.8} L${width},${height * 0.76}Z`}
        fill={`url(#${id})`}
        opacity={0.25}
      />
    </svg>
  );
}

/** Heavy skewed black-ink manga display headline. */
export function MangaHeadline(p: HeadlineSlotProps) {
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        fontWeight: 900,
        lineHeight: 1.15,
        color: p.color,
        letterSpacing: "-0.035em",
        transform: "skewX(-3deg)",
        WebkitTextStroke: `${Math.max(0.35, p.fontSize * 0.006)}px ${p.color}`,
        ...clipReveal(p.progress),
      }}
    >
      {p.text}
    </span>
  );
}

/** Crisp manga dialogue caption text. */
export function MangaDialogueCaption(p: CaptionSlotProps) {
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        fontWeight: 600,
        lineHeight: 1.35,
        color: p.color,
        ...clipReveal(p.progress),
      }}
    >
      {p.text}
    </span>
  );
}

/** Double-ruled monochrome manga panel frame with hard ink drop shadow and corner screentone. */
export function MangaPanelCard(p: CardSlotProps) {
  const id = useId();
  return (
    <svg
      width={p.width}
      height={p.height}
      style={{ position: "absolute", inset: 0, overflow: "visible", ...clipReveal(p.progress) }}
    >
      <defs>
        <ScreentonePattern id={id} color={p.palette.ink} />
      </defs>
      <path d={`M4,5 H${p.width - 1} V${p.height - 1} H4Z`} fill={p.palette.ink} />
      <path
        d={`M0,0 H${p.width - 5} V${p.height - 6} H0Z`}
        fill={p.palette.bg}
        stroke={p.palette.ink}
        strokeWidth={3}
      />
      <path
        d={`M2,2 L${p.width - 8},-1 M${p.width - 3},1 L${p.width - 6},${p.height - 9}`}
        fill="none"
        stroke={p.palette.ink}
        strokeWidth={0.8}
      />
      <path
        d={`M${p.width * 0.55},${p.height - 7} L${p.width - 6},${p.height * 0.35} V${p.height - 7}Z`}
        fill={`url(#${id})`}
        opacity={0.45}
      />
    </svg>
  );
}

/** Radial impact speed-line emphasis burst surrounding key callouts. */
export function ImpactBurstEmphasis(p: EmphasisSlotProps) {
  const cx = p.width / 2;
  const cy = p.height / 2;
  return (
    <svg
      width={p.width}
      height={p.height}
      style={{
        position: "absolute",
        inset: 0,
        overflow: "visible",
        pointerEvents: "none",
        opacity: clamp01(p.progress),
      }}
    >
      {Array.from({ length: 18 }, (_, i) => {
        const a = (i * Math.PI * 2) / 18;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const rx = p.width * 0.6;
        const ry = p.height * 0.65;
        return (
          <path
            key={i}
            d={`M${cx + dx * rx},${cy + dy * ry} L${cx + dx * (rx + 22) - dy * 2},${cy + dy * (ry + 22) + dx * 2} L${cx + dx * (rx + 22) + dy * 2},${cy + dy * (ry + 22) - dx * 2}Z`}
            fill={p.color}
          />
        );
      })}
    </svg>
  );
}

/** Monochrome manga graphic renderer with bold ink outlines, screentone fills, and diagonal hatching. */
export function MangaGraphic(p: GraphicSlotProps) {
  const id = useId();
  const step = Math.max(p.shape.viewBox[2], p.shape.viewBox[3]) / 40;
  return (
    <svg
      width={p.width}
      height={p.height}
      viewBox={p.shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible", ...clipReveal(p.progress) }}
    >
      <defs>
        <ScreentonePattern id={id} color={p.palette.ink} step={step} />
        <pattern
          id={`${id}-hatch`}
          width={step}
          height={step}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(35)"
        >
          <path d={`M0,0 V${step}`} stroke={p.palette.ink} strokeWidth={step * 0.1} />
        </pattern>
      </defs>
      {p.shape.layers.map((l, i) => (
        <g
          key={i}
          transform={l.transform ? `matrix(${l.transform.join(" ")})` : undefined}
          fillRule={l.evenOdd ? "evenodd" : "nonzero"}
        >
          <path
            d={l.d}
            fill={
              l.role === "stroke"
                ? "none"
                : l.role === "ink"
                  ? p.palette.ink
                  : l.role === "accent"
                    ? p.palette.surface
                    : p.palette.bg
            }
            stroke={l.role === "light" ? "none" : p.palette.ink}
            strokeWidth={(p.shape.strokeWidth ?? 2) * 1.25}
            strokeLinejoin="round"
          />
          {(l.role === "fill" || l.role === "accent") && (
            <path d={l.d} fill={`url(#${l.role === "fill" ? id : `${id}-hatch`})`} opacity={0.7} />
          )}
        </g>
      ))}
    </svg>
  );
}

function MangaAxis(p: AxisSlotProps) {
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const k = clamp01(p.progress);
  return (
    <g stroke={p.color} fill={p.color} strokeWidth={3} opacity={k}>
      <line x1={p.x1} y1={p.y1} x2={p.x1 + dx * k} y2={p.y1 + dy * k} />
      {p.ticks
        .filter((t) => t.at <= k)
        .map((t, i) => {
          const x = p.x1 + dx * t.at;
          const y = p.y1 + dy * t.at;
          return (
            <g key={i}>
              <line x1={x - nx * 6} y1={y - ny * 6} x2={x + nx * 6} y2={y + ny * 6} />
              {t.label ? (
                <text
                  x={x + (vertical ? -12 : 0)}
                  y={y + (vertical ? p.fontSize * 0.35 : p.fontSize + 12)}
                  stroke="none"
                  textAnchor={vertical ? "end" : "middle"}
                  fontFamily={FONT_STACKS[p.palette.font]}
                  fontSize={p.fontSize}
                >
                  {t.label}
                </text>
              ) : null}
            </g>
          );
        })}
    </g>
  );
}

function MangaPoint(p: PointSlotProps) {
  return (
    <circle
      cx={p.x}
      cy={p.y}
      r={p.r * clamp01(p.progress)}
      fill={p.active ? p.color : p.palette.bg}
      stroke={p.color}
      strokeWidth={2.5}
    />
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <ScreentonePaperBackdrop {...p} />,
  headline: (p) => <MangaHeadline {...p} />,
  caption: (p) => <MangaDialogueCaption {...p} />,
  card: (p) => <MangaPanelCard {...p} />,
  graphic: (p) => <MangaGraphic {...p} />,
  emphasis: (p) => <ImpactBurstEmphasis {...p} />,
  axis: (p) => <MangaAxis {...p} />,
  point: (p) => <MangaPoint {...p} />,
};
