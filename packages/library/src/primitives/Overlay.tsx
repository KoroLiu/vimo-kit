import React from "react";
import { interpolate } from "remotion";
import {
  blurPx,
  contractFont,
  dropShadow,
  fontWeight,
  radius,
  useContract,
  type Palette,
} from "@vimo-kit/runtime/public";

export interface ChipProps {
  palette: Palette;
  /** Spring entrance progress from 0 to 1. */
  progress: number;
  style: React.CSSProperties;
  children: React.ReactNode;
  color?: string;
}

/** Frosted pill badge that pops in with a contract-aware border, blur, and shadow. */
export const Chip: React.FC<ChipProps> = ({
  palette,
  progress,
  style,
  children,
  color = palette.accent,
}) => {
  const contract = useContract();
  return (
    <div
      style={{
        position: "absolute",
        padding: "12px 26px",
        borderRadius: radius(contract, 22),
        background: contract.shape.card === "solid" ? palette.surface : "transparent",
        backdropFilter: `blur(${blurPx(contract, 8)}px)`,
        border: `3px solid ${color}`,
        color: palette.ink,
        fontFamily: contractFont(contract, palette, "body"),
        fontWeight: fontWeight(contract, 900),
        fontSize: 34,
        whiteSpace: "nowrap",
        boxShadow: dropShadow(contract, palette, { y: 14, blur: 34, opacity: 0.2 }),
        scale: String(progress),
        opacity: Math.min(1, progress * 1.6),
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export interface CountPanelProps {
  palette: Palette;
  /** Panel entrance progress from 0 to 1. */
  progress: number;
  label: string;
  value: number;
  unit?: string;
  /** Conclusion badge entrance progress from 0 to 1. */
  done: number;
  doneText: string;
  color?: string;
  size?: number;
  style?: React.CSSProperties;
}

/** Counter card displaying a live numeric readout and a verdict badge once settled. */
export const CountPanel: React.FC<CountPanelProps> = ({
  palette,
  progress,
  label,
  value,
  unit = "",
  done,
  doneText,
  color = palette.accent,
  size = 92,
  style,
}) => {
  const contract = useContract();
  return (
    <div
      style={{
        position: "absolute",
        padding: "22px 30px",
        borderRadius: radius(contract, 28),
        background: contract.shape.card === "solid" ? palette.surface : "transparent",
        backdropFilter: `blur(${blurPx(contract, 10)}px)`,
        boxShadow: dropShadow(contract, palette, { y: 20, blur: 50, opacity: 0.2 }),
        border: `3px solid ${color}`,
        fontFamily: contractFont(contract, palette, "body"),
        scale: String(progress),
        opacity: Math.min(1, progress * 1.5),
        transformOrigin: "0% 50%",
        ...style,
      }}
    >
      <div style={{ fontSize: size * 0.33, fontWeight: fontWeight(contract, 800), color: palette.muted }}>
        {label}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
        <span
          style={{
            fontFamily: contractFont(contract, palette, "number"),
            fontSize: size,
            fontWeight: fontWeight(contract, 900),
            color,
            letterSpacing: -2,
          }}
        >
          {Math.round(value).toLocaleString("en-US")}
        </span>
        <span style={{ fontSize: size * 0.39, fontWeight: fontWeight(contract, 900), color: palette.ink }}>
          {unit}
        </span>
      </div>
      <div
        style={{
          fontSize: size * 0.37,
          fontWeight: fontWeight(contract, 900),
          color: palette.bg,
          background: color,
          borderRadius: radius(contract, 14),
          padding: "4px 16px",
          display: "inline-block",
          scale: String(done),
          transformOrigin: "0% 50%",
        }}
      >
        {doneText}
      </div>
    </div>
  );
};

export interface VerdictStampProps {
  palette: Palette;
  /** Spring slam progress from 0 to 1. */
  progress: number;
  text: string;
  color?: string;
  size?: number;
  style?: React.CSSProperties;
  font?: string;
  paper?: string;
}

/** High-impact rubber stamp overlay that slams onto the frame with slight rotation. */
export const VerdictStamp: React.FC<VerdictStampProps> = ({
  palette,
  progress,
  text,
  color = palette.accent3,
  size = 230,
  style,
  font,
  paper = palette.ink,
}) => {
  const contract = useContract();
  const hasFill = contract.shape.card === "solid";
  return (
    <div
      style={{
        position: "absolute",
        textAlign: "center",
        fontFamily: font ?? contractFont(contract, palette, "title"),
        fontWeight: fontWeight(contract, 900),
        fontSize: size,
        lineHeight: 1,
        color,
        border: `${Math.round(size * 0.06)}px solid ${color}`,
        borderRadius: radius(contract, size * 0.17),
        padding: `${size * 0.11}px ${size * 0.12}px ${size * 0.15}px`,
        background: hasFill ? paper : "transparent",
        backdropFilter: hasFill && blurPx(contract, 6) > 0 ? "blur(6px)" : undefined,
        rotate: `${-8 + (1 - progress) * 18}deg`,
        scale: String(interpolate(progress, [0, 1], [2.6, 1])),
        opacity: Math.min(1, progress * 2),
        boxShadow:
          contract.shape.shadow === "soft"
            ? `0 30px 80px ${color}59`
            : dropShadow(contract, { ink: color }, { y: 30, blur: 80, opacity: 0.35 }),
        letterSpacing: 10,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {text}
    </div>
  );
};

export interface FlipTitleProps {
  palette: Palette;
  /** Flip transition progress from 0 (`before`) to 1 (`after`). */
  progress: number;
  before: React.ReactNode;
  after: React.ReactNode;
  size?: number;
}

/** Vertical cross-sliding headline swap for narrative turns and reveals. */
export const FlipTitle: React.FC<FlipTitleProps> = ({
  palette,
  progress,
  before,
  after,
  size = 78,
}) => {
  const contract = useContract();
  return (
    <div
      style={{
        position: "relative",
        display: "grid",
        fontFamily: contractFont(contract, palette, "title"),
        height: size * 1.23,
      }}
    >
      <div
        style={{
          gridArea: "1 / 1",
          whiteSpace: "nowrap",
          fontSize: size,
          fontWeight: fontWeight(contract, 900),
          color: palette.ink,
          letterSpacing: 1,
          opacity: 1 - progress,
          translate: `0px ${progress * -40}px`,
        }}
      >
        {before}
      </div>
      <div
        style={{
          gridArea: "1 / 1",
          whiteSpace: "nowrap",
          fontSize: size,
          fontWeight: fontWeight(contract, 900),
          color: palette.ink,
          letterSpacing: 1,
          opacity: progress,
          translate: `0px ${(1 - progress) * 40}px`,
        }}
      >
        {after}
      </div>
    </div>
  );
};
