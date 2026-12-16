import { z } from "zod";

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Expected 6-digit hex color like #14161C");
export type HexColor = z.infer<typeof HexColorSchema>;

export const AspectRatioSchema = z.enum(["16:9", "9:16"]);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const FontKeySchema = z.enum(["sans", "serif", "mono"]);
export type FontKey = z.infer<typeof FontKeySchema>;

export const LanguageSchema = z.enum(["en", "zh"]);
export type Language = z.infer<typeof LanguageSchema>;

export const PaletteSchema = z
  .object({
    bg: HexColorSchema.describe("Canvas background color"),
    surface: HexColorSchema.describe("Card or elevated surface color"),
    ink: HexColorSchema.describe("Primary foreground text and ink color"),
    muted: HexColorSchema.describe("Secondary or muted label color"),
    accent: HexColorSchema.describe("Primary accent color"),
    accent2: HexColorSchema.describe("Secondary accent color"),
    accent3: HexColorSchema.describe("Warning or tertiary accent color"),
    font: FontKeySchema.describe("Default font family role"),
  })
  .strict();
export type Palette = z.infer<typeof PaletteSchema>;

export const DEFAULT_PALETTE: Palette = {
  bg: "#14161C",
  surface: "#1F232D",
  ink: "#F2EDE4",
  muted: "#9AA0AE",
  accent: "#E8C27A",
  accent2: "#6FB7E6",
  accent3: "#E5484D",
  font: "serif",
};

export const TypographyRoleSchema = z.enum(["title", "body", "number"]);
export type TypographyRole = z.infer<typeof TypographyRoleSchema>;

export const ShadowStyleSchema = z.enum(["soft", "hard", "none"]);
export type ShadowStyle = z.infer<typeof ShadowStyleSchema>;

export const CardSurfaceStyleSchema = z.enum(["solid", "outline", "none"]);
export type CardSurfaceStyle = z.infer<typeof CardSurfaceStyleSchema>;

export const EmphasisStyleSchema = z.enum(["highlight", "invert", "underline", "circle"]);
export type EmphasisStyle = z.infer<typeof EmphasisStyleSchema>;

export const StageToneSchema = z.enum(["dark", "light"]);
export type StageTone = z.infer<typeof StageToneSchema>;

export const MotionFeelSchema = z.enum(["smooth", "stepped12"]);
export type MotionFeel = z.infer<typeof MotionFeelSchema>;

export const MotionCurveSchema = z.enum(["eased", "linear"]);
export type MotionCurve = z.infer<typeof MotionCurveSchema>;

export const StyleContractSchema = z
  .object({
    typography: z
      .object({
        fonts: z
          .object({
            title: FontKeySchema.optional(),
            body: FontKeySchema.optional(),
            number: FontKeySchema.optional(),
          })
          .strict(),
        boldWeight: z.number().min(100).max(900).optional(),
        regularWeight: z.number().min(100).max(900).optional(),
      })
      .strict(),
    shape: z
      .object({
        radiusScale: z.number().min(0).max(3),
        strokeScale: z.number().min(0).max(3),
        shadow: ShadowStyleSchema,
        card: CardSurfaceStyleSchema,
      })
      .strict(),
    glow: z.number().min(0).max(3),
    emphasis: EmphasisStyleSchema,
    tone: StageToneSchema,
    atmosphere: z
      .object({
        dust: z.boolean(),
        vignette: z.boolean(),
        grain: z.boolean(),
      })
      .strict(),
    motion: z
      .object({
        feel: MotionFeelSchema,
        bounce: z.number().min(0).max(1),
        curve: MotionCurveSchema,
        blur: z.boolean(),
      })
      .strict(),
  })
  .strict();
export type StyleContract = z.infer<typeof StyleContractSchema>;

export const StyleContractPatchSchema = z
  .object({
    typography: z
      .object({
        fonts: z
          .object({
            title: FontKeySchema.optional(),
            body: FontKeySchema.optional(),
            number: FontKeySchema.optional(),
          })
          .strict()
          .optional(),
        boldWeight: z.number().min(100).max(900).optional(),
        regularWeight: z.number().min(100).max(900).optional(),
      })
      .strict()
      .optional(),
    shape: z
      .object({
        radiusScale: z.number().min(0).max(3).optional(),
        strokeScale: z.number().min(0).max(3).optional(),
        shadow: ShadowStyleSchema.optional(),
        card: CardSurfaceStyleSchema.optional(),
      })
      .strict()
      .optional(),
    glow: z.number().min(0).max(3).optional(),
    emphasis: EmphasisStyleSchema.optional(),
    tone: StageToneSchema.optional(),
    atmosphere: z
      .object({
        dust: z.boolean().optional(),
        vignette: z.boolean().optional(),
        grain: z.boolean().optional(),
      })
      .strict()
      .optional(),
    motion: z
      .object({
        feel: MotionFeelSchema.optional(),
        bounce: z.number().min(0).max(1).optional(),
        curve: MotionCurveSchema.optional(),
        blur: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type StyleContractPatch = z.infer<typeof StyleContractPatchSchema>;

export const PostFxRecipeSchema = z.enum([
  "glow-scanlines",
  "paper-grain",
  "retro-crt",
  "misprint",
]);
export type PostFxRecipe = z.infer<typeof PostFxRecipeSchema>;

export const SimplePostFxSchema = z.enum([
  "grain",
  "vignette",
  "chromatic",
  "scanlines",
  "warm",
  "cool",
]);
export type SimplePostFx = z.infer<typeof SimplePostFxSchema>;

export const FfmpegXfadeSchema = z.enum([
  "fade",
  "fadeblack",
  "fadewhite",
  "dissolve",
  "wipeleft",
  "wiperight",
  "wipeup",
  "wipedown",
  "slideleft",
  "slideright",
  "slideup",
  "slidedown",
  "smoothleft",
  "smoothup",
  "circleopen",
  "circleclose",
  "rectcrop",
  "radial",
  "pixelize",
  "hblur",
  "zoomin",
  "squeezeh",
  "hlslice",
  "vuslice",
  "diagtl",
  "vertopen",
  "horzopen",
]);
export type FfmpegXfade = z.infer<typeof FfmpegXfadeSchema>;

export const TransitionIdSchema = z.union([
  FfmpegXfadeSchema,
  z.string().regex(/^[a-z][a-z0-9-]*$/, "Transition effect id must be kebab-case"),
]);
export type TransitionId = z.infer<typeof TransitionIdSchema>;

export const TransitionPostFxSchema = z
  .object({
    transitions: z.array(TransitionIdSchema).min(1).max(4),
    transitionSeconds: z.number().min(0.2).max(1).optional(),
    postFx: z.array(SimplePostFxSchema).max(4).optional(),
    heroPostFx: PostFxRecipeSchema.optional(),
  })
  .strict();
export type TransitionPostFx = z.infer<typeof TransitionPostFxSchema>;
