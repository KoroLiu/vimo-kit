// Adapted from dark-keynote/demo/engine.js and film.js, LemoLab (MIT).
import type { CSSProperties, ReactNode } from "react";
import {
  FONT_STACKS,
  mixHex,
  withAlpha,
  type BackdropSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type RoleColors,
  type StageProps,
  type StyleDrawSlots,
  type StyleStage,
  type VectorShape,
} from "@vimo-kit/runtime/public";

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const FILL: CSSProperties = { position: "absolute", inset: 0 };

function defaultRoleColors(palette: Palette): RoleColors {
  return {
    ink: palette.ink,
    stroke: palette.ink,
    fill: palette.surface,
    light: palette.bg,
    accent: palette.accent,
  };
}

function renderVectorShape(shape: VectorShape, width: number, height: number, palette: Palette, strokeScale = 1.12) {
  const colors = defaultRoleColors(palette);
  const sw = (shape.strokeWidth ?? 2) * strokeScale;
  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
    >
      <g>
        {shape.layers.map((layer, idx) => {
          const c = colors[layer.role];
          if (!c || c === "none") return null;
          const common = {
            key: idx,
            d: layer.d,
            transform: layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined,
            fillRule: layer.evenOdd ? ("evenodd" as const) : undefined,
          };
          if (layer.role === "stroke") {
            return (
              <path
                {...common}
                fill="none"
                stroke={c}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          }
          return <path {...common} fill={c} />;
        })}
      </g>
    </svg>
  );
}

export function KeynoteBackdrop({ width, height, palette }: BackdropSlotProps) {
  const portrait = height > width;
  const lampY = portrait ? 31 : 40;
  const horizonY = portrait ? 67 : 73;
  const gridLine = (deg: number, step: number, alpha: number) =>
    `repeating-linear-gradient(${deg}deg, ${withAlpha(palette.ink, alpha)} 0 1px, transparent 1px ${step}px)`;

  return (
    <div style={{ ...FILL, overflow: "hidden", background: palette.bg }}>
      <div
        style={{
          ...FILL,
          background: `radial-gradient(ellipse at 78% 12%, ${withAlpha(palette.accent2, 0.13)}, transparent 66%), radial-gradient(ellipse at 47% ${lampY}%, ${palette.surface}, transparent 70%)`,
        }}
      />
      <div
        style={{
          ...FILL,
          backgroundImage: [
            gridLine(0, 48, 0.036),
            gridLine(90, 48, 0.036),
            gridLine(0, 192, 0.04),
            gridLine(90, 192, 0.04),
          ].join(","),
          maskImage: "radial-gradient(ellipse, black, transparent 85%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: `${horizonY}% 0 0`,
          background: `radial-gradient(ellipse 43% 20% at 51% 0%, ${withAlpha(palette.accent2, 0.22)}, transparent), linear-gradient(${withAlpha(palette.muted, 0.07)}, transparent 55%)`,
        }}
      />
    </div>
  );
}

function DarkKeynoteStage({ width, height, palette, coverage, children }: StageProps) {
  return (
    <>
      {coverage === "subject" && <KeynoteBackdrop width={width} height={height} palette={palette} />}
      {children}
    </>
  );
}

export const stage: StyleStage = {
  wrap: DarkKeynoteStage,
  portrait: DarkKeynoteStage,
};

/**
 * Diagonal spotlight reveal deck. Distances along the beam normal are derived from the exhibit bounds,
 * and both reveal and specular masks act strictly on child alpha.
 */
export function SpotlightDeck({
  width,
  height,
  progress,
  palette,
  children,
  tilt = 12,
}: {
  width: number;
  height: number;
  progress: number;
  palette: Palette;
  children: ReactNode;
  tilt?: number;
}) {
  const p = clamp01(progress);
  const angle = 0.62;
  const length = width * Math.cos(angle) + height * Math.sin(angle);
  const soft = length * 0.31;
  const band = length * 0.11;
  const front = -soft + p * (length + 2 * soft);
  const mask = (stops: string) => `linear-gradient(${90 + (angle * 180) / Math.PI}deg,${stops})`;
  const shell: CSSProperties = { position: "relative", width, height, perspective: width * 2.8 };
  const body: CSSProperties = {
    ...FILL,
    transform: `rotateY(${-tilt * (1 - 0.7 * p)}deg) rotateX(3deg)`,
    WebkitBoxReflect: `below 5px linear-gradient(transparent 72%, ${withAlpha(palette.ink, 0.18)})`,
  };

  return (
    <div style={shell}>
      <div style={body}>
        <div style={{ ...FILL, opacity: p === 1 ? 1 : 0.19 }}>{children}</div>
        {p < 1 && (
          <>
            <div
              aria-hidden
              style={{ ...FILL, maskImage: mask(`black ${front - soft}px, transparent ${front}px`) }}
            >
              {children}
            </div>
            <div
              aria-hidden
              style={{
                ...FILL,
                filter: "brightness(2.4)",
                mixBlendMode: "screen",
                opacity: 0.68,
                maskImage: mask(
                  `transparent ${front - band * 1.6}px, black ${front - band * 0.2}px, transparent ${front + band * 0.4}px`,
                ),
              }}
            >
              {children}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function KeynoteHeadline({ text, fontSize, color, progress, palette }: Omit<HeadlineSlotProps, "fallback">) {
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_STACKS[palette.font],
        fontWeight: 750,
        fontSize,
        letterSpacing: "-0.035em",
        lineHeight: 1.12,
        color,
        opacity: clamp01(progress * 2),
      }}
    >
      {text}
    </span>
  );
}

export function KeynoteEmphasis({ width, height, color, progress }: Omit<EmphasisSlotProps, "fallback" | "palette">) {
  return (
    <div
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        width: width * clamp01(progress),
        height: Math.max(2, height * 0.035),
        background: color,
        boxShadow: `0 0 8px ${withAlpha(color, 0.45)}`,
      }}
    />
  );
}

export function KeynoteGraphic({ shape, width, height, palette, progress }: Omit<GraphicSlotProps, "fallback">) {
  return (
    <SpotlightDeck width={width} height={height} palette={palette} progress={progress}>
      {renderVectorShape(shape, width, height, palette, 1.12)}
    </SpotlightDeck>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: KeynoteBackdrop,
  headline: KeynoteHeadline,
  emphasis: KeynoteEmphasis,
  graphic: KeynoteGraphic,
  caption: ({ text, fontSize, color, progress, palette }) => (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontWeight: 520,
        fontSize,
        letterSpacing: "0.055em",
        lineHeight: 1.24,
        color,
        opacity: clamp01(progress),
      }}
    >
      {text}
    </span>
  ),
  card: ({ palette, progress, height }) => (
    <div
      style={{
        ...FILL,
        borderRadius: 8,
        opacity: clamp01(progress),
        background: `linear-gradient(${mixHex(palette.surface, palette.muted, 0.2)}, ${palette.surface} ${Math.min(60, height * 0.35)}px)`,
        border: `1px solid ${withAlpha(palette.muted, 0.48)}`,
        boxShadow: `inset 0 2px 0 ${withAlpha(palette.ink, 0.09)}, 0 7px 16px ${withAlpha(palette.bg, 0.6)}`,
      }}
    />
  ),
  point: ({ x, y, r, color, progress, active, palette }) => (
    <g opacity={clamp01(progress)}>
      <circle cx={x} cy={y} r={r * 1.8} fill={color} opacity={active ? 0.2 : 0.07} />
      <circle cx={x} cy={y} r={r} fill={color} stroke={palette.ink} strokeWidth={0.8} />
    </g>
  ),
  axis: ({ x1, y1, x2, y2, ticks, fontSize, color, progress }) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    return (
      <g>
        <line x1={x1} y1={y1} x2={x1 + dx * clamp01(progress)} y2={y1 + dy * clamp01(progress)} stroke={color} />
        {ticks
          .filter((t) => t.at <= progress)
          .map((t, i) => {
            const x = x1 + dx * t.at;
            const y = y1 + dy * t.at;
            return (
              <g key={i}>
                <path d={`M${x} ${y}l${nx * 6} ${ny * 6}`} stroke={color} />
                {t.label && (
                  <text x={x + nx * 18} y={y + ny * 18} fill={color} fontSize={fontSize} textAnchor="middle">
                    {t.label}
                  </text>
                )}
              </g>
            );
          })}
      </g>
    );
  },
};
