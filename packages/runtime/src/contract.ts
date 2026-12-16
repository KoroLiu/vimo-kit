import { createContext, useContext, type CSSProperties } from "react";
import { Easing, type SpringConfig } from "remotion";
import {
  getFontFamily,
  hexToRgb,
  type Language,
  type Palette,
  type StyleContract,
  type StyleContractPatch,
} from "./types.js";

export type TypographyRole = "title" | "body" | "number";

export const DEFAULT_CONTRACT: StyleContract = {
  typography: { fonts: {} },
  shape: { radiusScale: 1, strokeScale: 1, shadow: "soft", card: "solid" },
  glow: 1,
  emphasis: "highlight",
  tone: "dark",
  atmosphere: { dust: true, vignette: true, grain: false },
  motion: { feel: "smooth", bounce: 1, curve: "eased", blur: true },
};

function relativeBrightness(hex: string): number {
  const [r, g, b] = hexToRgb(hex).split(",").map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * Merge a partial style contract with DEFAULT_CONTRACT.
 * When tone is omitted, infer "light" vs "dark" from palette.bg luminance;
 * light-tone shots disable dark dust/vignette by default.
 */
export function resolveContract(
  patch?: StyleContractPatch | null,
  palette?: Palette,
): StyleContract {
  const d = DEFAULT_CONTRACT;
  const tone = patch?.tone ?? (palette && relativeBrightness(palette.bg) > 0.5 ? "light" : d.tone);
  if (!patch && tone === d.tone) return d;
  const baseAtmosphere =
    tone === "light" ? { ...d.atmosphere, dust: false, vignette: false } : d.atmosphere;
  return {
    typography: {
      ...d.typography,
      ...patch?.typography,
      fonts: { ...d.typography.fonts, ...patch?.typography?.fonts },
    },
    shape: { ...d.shape, ...patch?.shape },
    glow: patch?.glow ?? d.glow,
    emphasis: patch?.emphasis ?? d.emphasis,
    tone,
    atmosphere: { ...baseAtmosphere, ...patch?.atmosphere },
    motion: { ...d.motion, ...patch?.motion },
  };
}

const ContractContext = createContext<StyleContract>(DEFAULT_CONTRACT);
export const ContractProvider = ContractContext.Provider;

export function useContract(): StyleContract {
  return useContext(ContractContext);
}

/** Scale or override font weight based on contract typography rules. */
export function fontWeight(contract: StyleContract, base: number): number {
  return base >= 700
    ? (contract.typography.boldWeight ?? base)
    : (contract.typography.regularWeight ?? base);
}

/** Resolve CSS font-family for a semantic typography role (title, body, number). */
export function contractFont(
  contract: StyleContract,
  palette: Palette,
  role: TypographyRole,
  language: Language = "en",
): string {
  const key = contract.typography.fonts[role] ?? palette.font;
  return getFontFamily(key, language);
}

export function radius(contract: StyleContract, base: number): number {
  return base * contract.shape.radiusScale;
}

export function strokeWidth(contract: StyleContract, base: number): number {
  return base * contract.shape.strokeScale;
}

export function glowStrength(contract: StyleContract, base: number): number {
  return base * contract.glow;
}

/** Build a CSS glow textShadow/boxShadow string scaled by contract.glow, or "none" when glow is 0. */
export function glowShadow(
  contract: StyleContract,
  hexColor: string,
  blurRadius: number,
  opacity: number,
  spread?: number,
): string {
  if (contract.glow <= 0) return "none";
  const spreadPart = spread === undefined ? "" : `${spread}px `;
  return `0 0 ${blurRadius}px ${spreadPart}rgba(${hexToRgb(hexColor)},${+(opacity * contract.glow).toFixed(3)})`;
}

export interface ShadowSpec {
  y: number;
  blur: number;
  opacity: number;
  spread?: number;
}

/** Build a box-shadow matching contract.shape.shadow (soft, hard, or none). */
export function dropShadow(
  contract: StyleContract,
  palette: Pick<Palette, "ink">,
  spec: ShadowSpec,
): string {
  if (contract.shape.shadow === "none") return "none";
  if (contract.shape.shadow === "hard") {
    const offset = Math.max(4, Math.min(12, Math.round(spec.y * 0.3)));
    return `${offset}px ${offset}px 0 rgba(${hexToRgb(palette.ink)},0.9)`;
  }
  const spreadPart = spec.spread === undefined ? "" : `${spec.spread}px `;
  return `0 ${spec.y}px ${spec.blur}px ${spreadPart}rgba(0,0,0,${spec.opacity})`;
}

/** Combine multiple CSS shadow layers, omitting disabled ("none") entries. */
export function joinShadows(...layers: string[]): string {
  return layers.filter((layer) => layer && layer !== "none").join(", ") || "none";
}

/** Style a card container according to contract.shape.card (solid, outline, or none). */
export function cardStyle(
  contract: StyleContract,
  palette: Palette,
  base: { background: string; radius: number; shadow?: ShadowSpec },
): CSSProperties {
  if (contract.shape.card === "solid") {
    return {
      borderRadius: radius(contract, base.radius),
      background: base.background,
      boxShadow: base.shadow ? dropShadow(contract, palette, base.shadow) : undefined,
    };
  }
  return {
    borderRadius: radius(contract, base.radius),
    ...overrideCardStyle(contract, palette),
  };
}

/** Override an existing solid card style when contract.shape.card is "outline" or "none". */
export function overrideCardStyle(contract: StyleContract, palette: Palette): CSSProperties {
  if (contract.shape.card === "solid") return {};
  const border =
    contract.shape.card === "outline"
      ? `${Math.max(1, strokeWidth(contract, 2.5))}px solid rgba(${hexToRgb(palette.ink)},0.75)`
      : "none";
  return {
    background: "transparent",
    boxShadow: "none",
    border,
    boxSizing: "border-box",
  };
}

/** Respect contract.motion.curve: linear styles flatten all easing functions to Easing.linear. */
export function contractEasing(
  contract: StyleContract,
  easing: (t: number) => number,
): (t: number) => number {
  return contract.motion.curve === "linear" ? Easing.linear : easing;
}

/** Adapt a Remotion spring config to contract.motion.bounce and contract.motion.curve. */
export function contractSpring(
  contract: StyleContract,
  base: Partial<SpringConfig>,
): Partial<SpringConfig> {
  const bounce = contract.motion.curve === "linear" ? 0 : contract.motion.bounce;
  if (bounce >= 1) return base;
  return {
    ...base,
    damping: (base.damping ?? 10) / Math.max(bounce, 0.25),
    overshootClamping: bounce === 0,
  };
}

/** Respect contract.motion.blur: returns 0 when motion blur is disabled. */
export function blurPx(contract: StyleContract, base: number): number {
  return contract.motion.blur ? base : 0;
}

/** Quantize frame number for stop-motion feel (e.g. 12 fps stepped animation). */
export function steppedFrame(frame: number, fps: number, stepsPerSecond = 12): number {
  return Math.round(Math.floor((frame * stepsPerSecond) / fps) * (fps / stepsPerSecond));
}
