import type React from "react";
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import type { Palette, VectorShape } from "./types.js";

export interface DrawSlotBaseProps {
  /** Entrance progress from 0 to 1, driven by the motion template. */
  progress: number;
  palette: Palette;
  /** Deterministic seed to vary jitter, tilt, or color accents across multiple instances. */
  seed?: number;
}

/** Slot 1: Primary display headline or hero metric text (inline flow). */
export interface HeadlineSlotProps extends DrawSlotBaseProps {
  text: string;
  fontSize: number;
  color: string;
  fallback: ReactNode;
}

/** Slot 2: Secondary label, subtitle, or kicker text (inline flow). */
export type CaptionSlotProps = HeadlineSlotProps;

/** Slot 3: Emphasis overlay (circle, highlight sweep, brackets, underline) over a relative box. */
export interface EmphasisSlotProps extends DrawSlotBaseProps {
  width: number;
  height: number;
  color: string;
  fallback: ReactNode;
}

/** Slot 4: Card surface background filling an inset:0 container. */
export interface CardSlotProps extends DrawSlotBaseProps {
  width: number;
  height: number;
  fallback: ReactNode;
}

/** Slot 5: Full-canvas backdrop layer (paper texture, grid, scanlines) when no physical stage is active. */
export interface BackdropSlotProps {
  width: number;
  height: number;
  palette: Palette;
}

/** Slot 6: SVG chart axis with labeled ticks. */
export interface AxisSlotProps extends DrawSlotBaseProps {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  ticks: Array<{ at: number; label?: string }>;
  fontSize: number;
  color: string;
  fallback: ReactNode;
}

/** Slot 7: SVG data point or dot marker. */
export interface PointSlotProps extends DrawSlotBaseProps {
  x: number;
  y: number;
  r: number;
  color: string;
  active?: boolean;
  fallback: ReactNode;
}

/** Slot 8: Vector part renderer (characters, hands, props, icons) styled per visual theme. */
export interface GraphicSlotProps extends DrawSlotBaseProps {
  shape: VectorShape;
  width: number;
  height: number;
  fallback: ReactNode;
}

export interface DrawSlotMap {
  headline: (props: HeadlineSlotProps) => ReactNode;
  caption: (props: CaptionSlotProps) => ReactNode;
  emphasis: (props: EmphasisSlotProps) => ReactNode;
  card: (props: CardSlotProps) => ReactNode;
  backdrop: (props: BackdropSlotProps) => ReactNode;
  axis: (props: AxisSlotProps) => ReactNode;
  point: (props: PointSlotProps) => ReactNode;
  graphic: (props: GraphicSlotProps) => ReactNode;
}

export type DrawSlotName = keyof DrawSlotMap;

export const DRAW_SLOT_NAMES: readonly DrawSlotName[] = [
  "headline",
  "caption",
  "emphasis",
  "card",
  "backdrop",
  "axis",
  "point",
  "graphic",
] as const;

/** Partial slot map exported by each visual style module (`export const drawSlots: StyleDrawSlots = ...`). */
export type StyleDrawSlots = Partial<DrawSlotMap>;

export type DrawSlots = DrawSlotMap & {
  /** Returns true if the active style supplies a custom implementation for this slot. */
  has: (slot: DrawSlotName) => boolean;
};

const DEFAULT_DRAW_SLOTS: DrawSlotMap = {
  headline: (p) => p.fallback,
  caption: (p) => p.fallback,
  emphasis: (p) => p.fallback,
  card: (p) => p.fallback,
  backdrop: () => null,
  axis: (p) => p.fallback,
  point: (p) => p.fallback,
  graphic: (p) => p.fallback,
};

/** Resolve a partial style slot map into a complete DrawSlots instance. */
export function resolveDrawSlots(custom?: StyleDrawSlots | null): DrawSlots {
  const provided = custom ?? {};
  return {
    ...DEFAULT_DRAW_SLOTS,
    ...provided,
    has: (slot: DrawSlotName) => typeof provided[slot] === "function",
  };
}

const DrawSlotsContext = createContext<DrawSlots>(resolveDrawSlots());
export const DrawSlotsProvider: React.Provider<DrawSlots> = DrawSlotsContext.Provider;

export function useDrawSlots(): DrawSlots {
  return useContext(DrawSlotsContext);
}

/**
 * Style override applied to a motion card wrapper when the active style implements the `card` slot,
 * yielding default background/border/shadow to the custom brush surface.
 */
export const YIELD_CARD_STYLE: CSSProperties = {
  background: "transparent",
  border: "none",
  boxShadow: "none",
  backdropFilter: "none",
};
