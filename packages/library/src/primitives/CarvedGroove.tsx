import type { Palette } from "@vimo-kit/runtime/public";

export interface CarvedGrooveProps {
  w: number;
  h: number;
  palette: Palette;
  /** Chisel advance progress in [0, 1]. */
  cut?: number;
}

/**
 * Renders a tapered woodblock gouge groove that swells and narrows to a sharp point behind the moving blade.
 */
export function CarvedGroove({
  w,
  h,
  palette,
  cut: raw = 0.5,
}: CarvedGrooveProps) {
  const cut = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0.5));
  const tip = 14 + 172 * cut;
  const tipY = 82 - 30 * cut;
  const upper: string[] = [];
  const lower: string[] = [];

  for (let i = 0; i <= 48; i++) {
    const t = (cut * i) / 48;
    const x = 14 + 172 * t;
    const y = 82 - 30 * t;
    const half = 5 * Math.sin(Math.PI * t);
    upper.push(`${x} ${y - half}`);
    lower.push(`${x} ${y + half}`);
  }

  return (
    <svg width={w} height={h} viewBox="0 0 200 120">
      <path d={`M${upper.join("L")}L${lower.reverse().join("L")}Z`} fill={palette.accent} />
      <path d={`M${tip} ${tipY}l11 -14 5 4Z`} fill={palette.ink} />
    </svg>
  );
}
