// Colored Pencil Atlas style: warm toothy field-guide paper, directional colored-pencil
// hatching fills, graphite contours with echo strokes, and triple-pass pencil underlines.
import { useId } from "react";
import {
  FONT_STACKS,
  contractFont,
  fontWeight,
  useContract,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type StyleDrawSlots,
} from "@vimo-kit/runtime/public";

/** Textured toothy paper backdrop for field-guide plates. */
export function TexturedPaperBackdrop({ width, height, palette }: BackdropSlotProps) {
  const id = useId();
  return (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width="47" height="39">
          <path
            d="M2 3l6 -1M22 8l4 1M10 28l9 -2M35 30l4 -1M41 14l3 1"
            fill="none"
            stroke={palette.muted}
            strokeWidth="1"
            opacity="0.23"
          />
          <path d="M7 15l3 1M26 34l8 -1" fill="none" stroke={palette.surface} strokeWidth="2" />
        </pattern>
      </defs>
      <rect width={width} height={height} fill={palette.bg} />
      <rect width={width} height={height} fill={`url(#${id})`} />
    </svg>
  );
}

/** Serif field-guide pencil display headline with subtle graphite edge shadow. */
export function PencilHeadline({ text, fontSize, color, palette, progress }: HeadlineSlotProps) {
  const contract = useContract();
  return (
    <span
      style={{
        fontFamily: contractFont(contract, palette, "title"),
        fontWeight: fontWeight(contract, 710),
        fontSize,
        color,
        letterSpacing: "0.035em",
        opacity: progress,
        display: "inline-block",
        clipPath: `inset(0 ${(1 - progress) * 100}% 0 0)`,
        textShadow: `1px 0.7px ${palette.muted}55`,
      }}
    >
      {text}
    </span>
  );
}

/** Directional colored-pencil hatched graphic renderer with graphite outline echo. */
export function HatchedGraphic({ shape, width, height, palette, progress }: GraphicSlotProps) {
  const id = useId();
  const [x, y, vw, vh] = shape.viewBox;
  const sw = shape.strokeWidth ?? 2;
  const colors = {
    fill: palette.accent2,
    ink: palette.ink,
    stroke: palette.ink,
    accent: palette.accent,
    light: palette.bg,
  };
  return (
    <svg width={width} height={height} viewBox={[x, y, vw, vh].join(" ")} opacity={progress}>
      <defs>
        {(["fill", "accent", "ink"] as const).map((role, i) => (
          <pattern
            key={role}
            id={id + role}
            patternUnits="userSpaceOnUse"
            width={sw * 3.6}
            height={sw * 3.6}
            patternTransform={`rotate(${18 + i * 18})`}
          >
            <rect width="100%" height="100%" fill={colors[role]} opacity={role === "ink" ? 0.85 : 0.31} />
            <path
              d={`M0 0v${sw * 3.6}M${sw * 1.6} 0l${sw * 0.22} ${sw * 3.6}`}
              fill="none"
              stroke={colors[role]}
              strokeWidth={sw * 0.45}
            />
          </pattern>
        ))}
      </defs>
      {shape.layers.map((layer, i) => {
        const role = layer.role;
        return (
          <g key={i} transform={layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined}>
            <path
              d={layer.d}
              fillRule={layer.evenOdd ? "evenodd" : "nonzero"}
              fill={role === "stroke" ? "none" : role === "light" ? palette.bg : `url(#${id + role})`}
              stroke={role === "stroke" ? palette.ink : colors[role]}
              strokeLinejoin="round"
              strokeWidth={role === "stroke" ? sw * 0.85 : sw * 0.35}
            />
            {role === "stroke" && (
              <path
                d={layer.d}
                fill="none"
                stroke={palette.muted}
                opacity="0.39"
                strokeWidth={sw * 0.35}
                transform={`translate(${sw * 0.38} ${-sw * 0.32})`}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Triple-pass hand-sketched colored-pencil underline emphasis. */
export function MultiStrokeEmphasis({ width, height, color, progress }: EmphasisSlotProps) {
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
    >
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M3 ${33 + i}Q44 ${29 + i} 96 ${32 + i}`}
          fill="none"
          stroke={color}
          strokeWidth={1.6 - i * 0.35}
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - progress}
        />
      ))}
    </svg>
  );
}

function PencilCaption(p: CaptionSlotProps) {
  return (
    <span
      style={{
        fontFamily: FONT_STACKS[p.palette.font],
        fontSize: p.fontSize,
        color: p.color,
        opacity: p.progress,
      }}
    >
      {p.text}
    </span>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: (p) => <TexturedPaperBackdrop {...p} />,
  headline: (p) => <PencilHeadline {...p} />,
  caption: (p) => <PencilCaption {...p} />,
  graphic: (p) => <HatchedGraphic {...p} />,
  emphasis: (p) => <MultiStrokeEmphasis {...p} />,
};
