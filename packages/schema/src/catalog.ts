import { z } from "zod";
import {
  AspectRatioSchema,
  PaletteSchema,
  StageToneSchema,
  StyleContractPatchSchema,
  TransitionPostFxSchema,
} from "./palette.js";
import { SentenceCueSchema } from "./shot.js";

export const BilingualTextLimitsSchema = z
  .object({
    maxCharsEn: z.number().int().min(1).optional(),
    maxCharsZh: z.number().int().min(1).optional(),
    maxWordsEn: z.number().int().min(1).optional(),
  })
  .strict();
export type BilingualTextLimits = z.infer<typeof BilingualTextLimitsSchema>;

export const StyleCraftPropSchema = z
  .object({
    name: z.string().min(1),
    type: z.enum(["string", "number", "boolean", "enum", "node", "object"]),
    range: z.tuple([z.number(), z.number()]).optional(),
    options: z.array(z.string()).optional(),
    description: z.string().optional(),
  })
  .strict();
export type StyleCraftProp = z.infer<typeof StyleCraftPropSchema>;

export const StyleCraftItemSchema = z
  .object({
    name: z.string().min(1),
    layer: z.enum(["stage", "subject", "typography", "shape", "emphasis", "foreground"]),
    usage: z.string().min(1),
    props: z.array(StyleCraftPropSchema).optional(),
    locked: z.array(z.string()).optional(),
  })
  .strict();
export type StyleCraftItem = z.infer<typeof StyleCraftItemSchema>;

export const StyleImageContractSchema = z
  .object({
    mediumAndView: z.string().min(1),
    enforcePalette: z.boolean().optional(),
    forbidden: z.array(z.string()).optional(),
    container: z.string().optional(),
    blendMode: z.enum(["normal", "multiply", "screen"]).optional(),
    layeredMode: z.enum(["single", "exploded"]).optional(),
  })
  .strict();
export type StyleImageContract = z.infer<typeof StyleImageContractSchema>;

export const StyleManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/, "Style id must be kebab-case"),
    title: z.string().min(1),
    summary: z.string().min(1).max(200),
    description: z.string().min(1),
    source: z.string().min(1),
    license: z.string().min(1),
    status: z.enum(["official", "draft"]).default("official"),
    hasStage: z.boolean().optional(),
    usesPaletteOnly: z.boolean().optional(),
    palette: PaletteSchema,
    aspects: z.array(AspectRatioSchema).min(1),
    dependencies: z.array(z.string()).default([]),
    promptGuide: z.string().min(1),
    pacing: z.string().optional(),
    doList: z.array(z.string()).optional(),
    dontList: z.array(z.string()).optional(),
    contract: StyleContractPatchSchema.optional(),
    imageContract: StyleImageContractSchema.optional(),
    transitionPostFx: TransitionPostFxSchema.optional(),
    drawSlots: z.array(z.string()).optional(),
    crafts: z.array(StyleCraftItemSchema).optional(),
    tags: z.array(z.string()).default([]),
  })
  .strict();
export type StyleManifest = z.infer<typeof StyleManifestSchema>;

export const MotionCategorySchema = z.enum([
  "title-hook",
  "metric",
  "chart",
  "compare-turn",
  "structure-flow",
  "evidence-outro",
  "other",
]);
export type MotionCategory = z.infer<typeof MotionCategorySchema>;

export const MotionKnobSchema = z
  .object({
    name: z.string().min(1),
    description: z.string().min(1),
  })
  .strict();
export type MotionKnob = z.infer<typeof MotionKnobSchema>;

export const MotionExampleSchema = z
  .object({
    seconds: z.number().gt(0).max(60),
    data: z.record(z.unknown()),
    sentences: z.array(SentenceCueSchema),
  })
  .strict();
export type MotionExample = z.infer<typeof MotionExampleSchema>;

export const MotionManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/, "Motion id must be kebab-case"),
    title: z.string().min(1),
    category: MotionCategorySchema,
    summary: z.string().min(1).max(200),
    description: z.string().min(1),
    suitableFor: z.array(z.string()),
    unsuitableFor: z.array(z.string()),
    tags: z.array(z.string()),
    knobs: z.array(MotionKnobSchema).optional(),
    coverage: z.enum(["subject", "fullscreen"]).default("subject"),
    status: z.enum(["verified", "backlog"]).default("verified"),
    source: z.string().min(1),
    license: z.string().min(1),
    aspects: z.array(AspectRatioSchema).min(1),
    minSeconds: z.number().gt(0),
    maxSeconds: z.number().gt(0),
    dataSchema: z.record(z.unknown()),
    textLimits: z.record(z.string(), BilingualTextLimitsSchema).optional(),
    example: MotionExampleSchema.optional(),
  })
  .strict();
export type MotionManifest = z.infer<typeof MotionManifestSchema>;

export const AssetManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    kind: z.enum(["primitive", "part", "effect", "sfx"]),
    title: z.string().min(1),
    summary: z.string().min(1).max(200),
    exports: z.array(z.string()),
    tags: z.array(z.string()).default([]),
    license: z.string().optional(),
    source: z.string().optional(),
    effectKind: z.enum(["signature", "text", "postfx", "transition"]).optional(),
    transitionConfig: z
      .object({
        xfade: z.string().optional(),
        expr: z.string().optional(),
        durationMultiplier: z.number().gt(0).max(3).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type AssetManifest = z.infer<typeof AssetManifestSchema>;

export const CatalogItemSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(["style", "motion", "primitive", "part", "effect", "sfx"]),
    title: z.string().min(1),
    summary: z.string().min(1),
    tags: z.array(z.string()),
    category: z.string().optional(),
    aspects: z.array(AspectRatioSchema).optional(),
    hasStage: z.boolean().optional(),
    tone: StageToneSchema.optional(),
    exports: z.array(z.string()).optional(),
  })
  .strict();
export type CatalogItem = z.infer<typeof CatalogItemSchema>;

export const CatalogIndexSchema = z
  .object({
    version: z.string(),
    generatedAt: z.string().optional(),
    counts: z
      .object({
        styles: z.number().int().min(0),
        motions: z.number().int().min(0),
        primitives: z.number().int().min(0),
        parts: z.number().int().min(0),
        effects: z.number().int().min(0),
        sfx: z.number().int().min(0),
      })
      .strict(),
    items: z.array(CatalogItemSchema),
  })
  .strict();
export type CatalogIndex = z.infer<typeof CatalogIndexSchema>;
