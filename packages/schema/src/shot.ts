import { z } from "zod";
import {
  AspectRatioSchema,
  LanguageSchema,
  PaletteSchema,
  PostFxRecipeSchema,
  StyleContractPatchSchema,
  TransitionIdSchema,
} from "./palette.js";

export const SentenceCueSchema = z
  .object({
    text: z.string().min(1).max(240),
    start: z.number().min(0),
    end: z.number().min(0),
    highlight: z.array(z.string().min(1).max(60)).max(6).optional(),
  })
  .strict()
  .refine((s) => s.end >= s.start, {
    message: "Sentence cue end time must be >= start time",
  });
export type SentenceCue = z.infer<typeof SentenceCueSchema>;

export const AssetKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,48}$/, "Asset key must be 1-48 ASCII alphanumeric, underscore, or hyphen chars");

export const AssetUrlSchema = z
  .string()
  .max(600000)
  .refine(
    (v) =>
      /^data:image\/(?:png|webp|jpeg);base64,/i.test(v) ||
      /^http:\/\/(?:localhost|127\.0\.0\.1):\d+\/public\/__shot_assets__\/[0-9a-f]{16,64}\/\d+\.(?:png|webp|jpeg)$/i.test(
        v,
      ) ||
      /^[A-Za-z0-9_./-]+\.(?:png|webp|jpeg|jpg)$/i.test(v),
    { message: "Asset URL must be a base64 image data URI, local shot-assets URL, or relative project asset path" },
  );

export const AssetMetaSchema = z
  .object({
    w: z.number().int().min(1).max(8192),
    h: z.number().int().min(1).max(8192),
    box: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
    z: z.number().int().min(0).max(99).optional(),
    label: z.string().max(64).optional(),
  })
  .strict();
export type AssetMeta = z.infer<typeof AssetMetaSchema>;

export const SfxCueSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/, "SFX id must be kebab-case"),
    at: z.number().min(0).describe("Offset in seconds from shot start"),
    volume: z.number().min(0).max(2).optional(),
  })
  .strict();
export type SfxCue = z.infer<typeof SfxCueSchema>;

export const CameraSpecSchema = z
  .object({
    preset: z
      .enum(["static", "push-in", "pull-out", "pan-left", "pan-right", "drift"])
      .optional(),
    intensity: z.number().min(0).max(2).optional(),
  })
  .strict();
export type CameraSpec = z.infer<typeof CameraSpecSchema>;

export const ShotSpecBaseSchema = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,48}$/).optional(),
    seconds: z.number().gt(0).max(120).describe("Shot duration in seconds"),
    fps: z.number().int().min(24).max(60).default(30),
    durationFrames: z.number().int().min(1).optional().describe("Exact integer frame count; defaults to Math.round(seconds * fps)"),
    aspect: AspectRatioSchema,
    language: LanguageSchema.default("en"),
    styleId: z.string().regex(/^[a-z][a-z0-9-]*$/).optional().describe("Visual style id from catalog"),
    palette: PaletteSchema,
    contract: StyleContractPatchSchema.optional(),
    source: z.enum(["motion", "code"]),
    motionId: z.string().min(1).optional().describe("Template motion id when source is 'motion'"),
    data: z.record(z.unknown()).optional().describe("Motion template data payload"),
    code: z.string().min(1).max(60000).optional().describe("Inline custom TSX shot code"),
    codeFile: z.string().min(1).max(260).optional().describe("Relative path to custom TSX shot file on disk"),
    sentences: z.array(SentenceCueSchema).max(30),
    subtitles: z.array(SentenceCueSchema).max(30).optional(),
    atmosphere: z.boolean().optional(),
    camera: CameraSpecSchema.optional(),
    postFx: PostFxRecipeSchema.optional(),
    transition: TransitionIdSchema.optional(),
    useTransition: z.boolean().optional().describe("Suppress internal fade in/out when joined with ffmpeg xfade"),
    useStage: z.boolean().optional().describe("Set false to disable style physical stage wrapper"),
    sfx: z.array(SfxCueSchema).max(16).optional(),
    assets: z.record(AssetKeySchema, AssetUrlSchema).optional(),
    assetsMeta: z.record(AssetKeySchema, AssetMetaSchema).optional(),
    measureMode: z.enum(["fine", "coarse"]).optional().describe("Internal telemetry mode enabled during gate checks"),
  })
  .strict();

export const ShotSpecSchema = ShotSpecBaseSchema.superRefine((shot, ctx) => {
  if (shot.source === "motion") {
    if (!shot.motionId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["motionId"],
        message: "motionId is required when source is 'motion'",
      });
    }
    if (!shot.data) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["data"],
        message: "data is required when source is 'motion'",
      });
    }
    if (shot.code || shot.codeFile) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["code"],
        message: "code/codeFile must not be set when source is 'motion'",
      });
    }
  } else if (shot.source === "code") {
    if (!shot.code && !shot.codeFile) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["codeFile"],
        message: "Either codeFile or code is required when source is 'code'",
      });
    }
    if (shot.motionId || shot.data) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["motionId"],
        message: "motionId/data must not be set when source is 'code'",
      });
    }
  }
});

export type ShotSpec = z.infer<typeof ShotSpecSchema>;
export type ShotSpecInput = z.input<typeof ShotSpecSchema>;
