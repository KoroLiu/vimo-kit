import React from "react";
import type { Palette } from "@vimo-kit/runtime/public";

export interface LeaderCalloutProps {
  width: number;
  height: number;
  palette: Palette;
  /** Reveal progress from 0 to 1. */
  progress?: number;
}

/** Technical elbow leader callout: locks a target dot then extends an angled callout line. */
export const LeaderCallout: React.FC<LeaderCalloutProps> = ({
  width,
  height,
  palette,
  progress: raw = 0.8,
}) => {
  const progress = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.8));
  const lead = Math.min(1, progress * 2.5);
  const line = Math.max(0, Math.min(1, (progress - 0.16) / 0.64));
  return (
    <svg width={width} height={height} viewBox="0 0 200 120" fill="none">
      <circle cx="38" cy="86" r={10 * lead} stroke={palette.accent} strokeWidth={2} />
      <circle cx="38" cy="86" r={3 * lead} fill={palette.ink} />
      <path
        d="M38 75L76 37H174"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - line}
        stroke={palette.ink}
        strokeWidth={2}
      />
    </svg>
  );
};
