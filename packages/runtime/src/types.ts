import type {
  AspectRatio,
  AssetMeta,
  FontKey,
  Language,
  MotionManifest,
  Palette,
  PostFxRecipe,
  SentenceCue,
  ShotSpec,
  StyleContract,
  StyleContractPatch,
  StyleManifest,
} from "@vimo-kit/schema";
import { DEFAULT_PALETTE } from "@vimo-kit/schema";

export type {
  AspectRatio,
  AssetMeta,
  FontKey,
  Language,
  MotionManifest,
  Palette,
  PostFxRecipe,
  SentenceCue,
  ShotSpec,
  StyleContract,
  StyleContractPatch,
  StyleManifest,
};
export { DEFAULT_PALETTE };

/**
 * Internal runtime shot props injected exclusively by `@vimo-kit/engine` after validating
 * and compiling `code`/`codeFile`. Never accepted from untrusted external JSON input.
 */
export type RuntimeShotSpec = ShotSpec & {
  compiled?: string;
};

export const DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
};

/** Bottom edge Y coordinate for portrait (9:16) subtitles, keeping platform UI overlays clear. */
export const PORTRAIT_SUBTITLE_BOTTOM = 1720;

export interface SafeArea {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  subtitleTop: number;
  graphicBottom: number;
}

/**
 * Safe layout bounds for a given aspect ratio.
 * Text and primary subjects stay within [x0..x1, y0..y1] (strictly above subtitleTop).
 * Illustrations, cards, and backgrounds may extend down to graphicBottom.
 */
export function getSafeArea(aspect: AspectRatio): SafeArea {
  const { width, height } = DIMENSIONS[aspect];
  return aspect === "9:16"
    ? { x0: 80, x1: width - 80, y0: 150, y1: 1520, subtitleTop: 1550, graphicBottom: 1680 }
    : { x0: 110, x1: width - 110, y0: 130, y1: height - 210, subtitleTop: height - 190, graphicBottom: height - 80 };
}

/** Convert "#RRGGBB" into "r,g,b" for rgba() composition. */
export function hexToRgb(hex: string): string {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  if (Number.isNaN(n)) return "255,255,255";
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

/** Bilingual Latin-first font stacks (default for English and mixed content). */
export const FONT_STACKS: Record<FontKey, string> = {
  serif: '"Noto Serif", "Georgia", "Noto Serif SC", "Source Han Serif SC", serif',
  sans: '"Inter", "Helvetica Neue", "Noto Sans", "Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", sans-serif',
  mono: '"JetBrains Mono", "Fira Code", "Noto Sans SC", ui-monospace, monospace',
};

/** CJK-first font stacks for Chinese-primary videos with clean Latin fallbacks. */
export const FONT_STACKS_ZH: Record<FontKey, string> = {
  serif: '"Noto Serif SC", "Source Han Serif SC", "Georgia", serif',
  sans: '"Noto Sans SC", "Source Han Sans SC", "Inter", "Microsoft YaHei", sans-serif',
  mono: '"JetBrains Mono", "Noto Sans SC", ui-monospace, monospace',
};

export function getFontFamily(font: FontKey, language: Language = "en"): string {
  return language === "zh" ? FONT_STACKS_ZH[font] : FONT_STACKS[font];
}

/**
 * Semantic vector shape layer roles (color-agnostic).
 * Styles map each role to concrete fills/strokes via the `graphic` DrawSlot.
 */
export type ShapeRole = "ink" | "stroke" | "fill" | "light" | "accent";

export interface ShapeLayer {
  role: ShapeRole;
  /** SVG path `d` attribute */
  d: string;
  /** Use evenodd fill rule when true */
  evenOdd?: boolean;
  /** Optional SVG 2D affine matrix [a, b, c, d, e, f] */
  transform?: [number, number, number, number, number, number];
}

export interface VectorShape {
  /** ViewBox [x, y, width, height] */
  viewBox: [number, number, number, number];
  /** Stroke width in shape coordinate units for "stroke" layers */
  strokeWidth?: number;
  layers: ShapeLayer[];
}

export type RoleColors = Record<ShapeRole, string>;

/** Props passed to custom TSX shot components (`source: "code"`). */
export interface CustomShotProps {
  palette: Palette;
  contract: StyleContract;
  seconds: number;
  fps: number;
  sentences: SentenceCue[];
  aspect: AspectRatio;
  language: Language;
  width: number;
  height: number;
  assets: Record<string, string>;
  assetsMeta: Record<string, AssetMeta>;
}

/** Props passed to template motion components (`source: "motion"`). */
export interface MotionShotProps<T = Record<string, unknown>> {
  data: T;
  palette: Palette;
  seconds: number;
  sentences: SentenceCue[];
  aspect: AspectRatio;
  language: Language;
}
