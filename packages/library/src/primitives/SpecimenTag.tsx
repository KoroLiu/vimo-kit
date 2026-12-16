import { contractFont, useContract, type Palette } from "@vimo-kit/runtime/public";

export interface SpecimenTagProps {
  w: number;
  h: number;
  palette: Palette;
  /** Unfold progress in [0, 1] controlling leader line draw-on and tag reveal. */
  unfold?: number;
  /** Text rendered inside the specimen paper tag. */
  label?: string;
}

/**
 * Extends a leader line from a specimen anchor point and unfolds a paper label tag at the tip.
 */
export function SpecimenTag({
  w,
  h,
  palette,
  unfold: raw = 0.5,
  label = "Sample",
}: SpecimenTagProps) {
  const unfold = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const contract = useContract();

  return (
    <svg width={w} height={h} viewBox="0 0 200 120">
      <circle cx="25" cy="94" r="4" fill={palette.accent} />
      <path
        d="M25 94L71 46H94"
        fill="none"
        stroke={palette.ink}
        strokeWidth="2"
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - Math.min(1, unfold * 1.8)}
      />
      <g opacity={Math.max(0, Math.min(1, (unfold - 0.46) * 2))}>
        <path d="M92 28H182L188 35V62H92Z" fill={palette.surface} stroke={palette.ink} />
        <text
          x="139"
          y="50"
          textAnchor="middle"
          fill={palette.ink}
          fontSize={14}
          fontFamily={contractFont(contract, palette, "body")}
        >
          {label}
        </text>
      </g>
    </svg>
  );
}
