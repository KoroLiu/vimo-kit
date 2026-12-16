import { z } from "zod";
import {
  AspectRatioSchema,
  LanguageSchema,
  PaletteSchema,
  StyleContractPatchSchema,
} from "./palette.js";
import { ShotSpecSchema } from "./shot.js";

export const AigcMetadataSchema = z
  .object({
    enabled: z.boolean().default(true),
    language: LanguageSchema.optional(),
    comment: z.string().max(200).optional(),
  })
  .strict();
export type AigcMetadata = z.infer<typeof AigcMetadataSchema>;

export const TtsProviderConfigSchema = z.discriminatedUnion("provider", [
  z
    .object({
      provider: z.literal("silent"),
      wordsPerSecondEn: z.number().gt(0.5).max(8).optional(),
      charsPerSecondZh: z.number().gt(1).max(12).optional(),
    })
    .strict(),
  z
    .object({
      provider: z.literal("byo"),
      audioDir: z.string().min(1).optional(),
      files: z.record(z.string(), z.string()).optional(),
    })
    .strict(),
  z
    .object({
      provider: z.literal("openai"),
      model: z.string().min(1).default("gpt-4o-mini-tts"),
      voice: z.string().min(1).default("alloy"),
      baseUrl: z.string().url().optional(),
      apiKeyEnv: z.string().min(1).default("OPENAI_API_KEY"),
      speed: z.number().min(0.25).max(4).optional(),
      format: z.enum(["wav", "mp3", "pcm"]).optional(),
    })
    .strict(),
  z
    .object({
      provider: z.literal("bailian"),
      model: z.string().min(1).default("cosyvoice-v2"),
      voice: z.string().min(1).default("longxiaochun_v2"),
      baseUrl: z.string().url().optional(),
      apiKeyEnv: z.string().min(1).default("DASHSCOPE_API_KEY"),
    })
    .strict(),
  z
    .object({
      provider: z.literal("fish"),
      referenceId: z.string().min(1),
      baseUrl: z.string().url().optional(),
      apiKeyEnv: z.string().min(1).default("FISH_AUDIO_API_KEY"),
    })
    .strict(),
  z
    .object({
      provider: z.literal("local-http"),
      url: z.string().url(),
      method: z.enum(["POST", "GET"]).default("POST"),
      headers: z.record(z.string(), z.string()).optional(),
      bodyTemplate: z.unknown().optional(),
      queryTemplate: z.record(z.string(), z.string()).optional(),
      responseType: z.enum(["audio", "json-base64", "json-url"]).default("audio"),
      audioField: z.string().min(1).optional(),
      timeoutMs: z.number().int().min(1000).max(300000).default(60000),
    })
    .strict(),
]);
export type TtsProviderConfig = z.infer<typeof TtsProviderConfigSchema>;

export const ImageProviderConfigSchema = z.discriminatedUnion("provider", [
  z
    .object({
      provider: z.literal("import"),
      assetsDir: z.string().min(1).default("assets"),
    })
    .strict(),
  z
    .object({
      provider: z.literal("openai-compatible"),
      baseUrl: z.string().url(),
      model: z.string().min(1),
      apiKeyEnv: z.string().min(1).default("OPENAI_API_KEY"),
      size: z.string().min(3).optional(),
      allowedHosts: z.array(z.string().min(1)).optional(),
    })
    .strict(),
]);
export type ImageProviderConfig = z.infer<typeof ImageProviderConfigSchema>;

export const RhythmConfigSchema = z
  .object({
    openingLead: z.number().min(0).max(3).default(0.35),
    shotLead: z.number().min(0).max(2).default(0.18),
    sentenceGap: z.number().min(0).max(2).default(0.16),
    shotTail: z.number().min(0).max(2).default(0.22),
    outroTail: z.number().min(0).max(5).default(0.6),
    secondsPerCharZh: z.number().gt(0.05).max(1).default(0.22),
    secondsPerWordEn: z.number().gt(0.1).max(2).default(0.38),
  })
  .strict();
export type RhythmConfig = z.infer<typeof RhythmConfigSchema>;

export const BgmConfigSchema = z
  .object({
    path: z.string().min(1),
    volumeDb: z.number().min(-40).max(6).optional(),
    duckDb: z.number().min(0).max(24).optional(),
    pauseRecoveryDb: z.number().min(0).max(18).optional(),
  })
  .strict();
export type BgmConfig = z.infer<typeof BgmConfigSchema>;

export const ProjectSpecSchema = z
  .object({
    title: z.string().min(1).max(200),
    language: LanguageSchema.default("en"),
    aspect: AspectRatioSchema.default("16:9"),
    fps: z.number().int().min(24).max(60).default(30),
    defaultStyleId: z.string().regex(/^[a-z][a-z0-9-]*$/).default("scheme-palette"),
    palette: PaletteSchema.optional(),
    contract: StyleContractPatchSchema.optional(),
    rhythm: RhythmConfigSchema.optional(),
    bgm: BgmConfigSchema.optional(),
    aigcMetadata: AigcMetadataSchema.optional(),
    ttsProvider: TtsProviderConfigSchema.optional(),
    imageProvider: ImageProviderConfigSchema.optional(),
    shots: z.array(ShotSpecSchema).min(1).max(200),
  })
  .strict();
export type ProjectSpec = z.infer<typeof ProjectSpecSchema>;
export type ProjectSpecInput = z.input<typeof ProjectSpecSchema>;
