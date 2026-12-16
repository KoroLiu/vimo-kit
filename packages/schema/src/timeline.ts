import { z } from "zod";
import { LanguageSchema } from "./palette.js";

export const EnergyValleySchema = z
  .object({
    centerSec: z.number().min(0),
    durationSec: z.number().min(0),
    avgEnergy: z.number().min(0),
  })
  .strict();
export type EnergyValley = z.infer<typeof EnergyValleySchema>;

export const SubtitleSpanSchema = z
  .object({
    text: z.string().min(1),
    startSec: z.number().min(0),
    endSec: z.number().min(0),
    startFrame: z.number().int().min(0),
    endFrame: z.number().int().min(0),
    highlight: z.array(z.string()).optional(),
  })
  .strict();
export type SubtitleSpan = z.infer<typeof SubtitleSpanSchema>;

export const AudioTrackItemSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(["voice", "sfx", "bgm"]),
    path: z.string().min(1),
    startSec: z.number().min(0),
    startFrame: z.number().int().min(0),
    durationSec: z.number().min(0).optional(),
    durationFrames: z.number().int().min(0).optional(),
    volumeDb: z.number().min(-60).max(12).optional(),
  })
  .strict();
export type AudioTrackItem = z.infer<typeof AudioTrackItemSchema>;

export const ShotSpanSchema = z
  .object({
    shotId: z.string().min(1),
    index: z.number().int().min(0),
    startFrame: z.number().int().min(0),
    endFrame: z.number().int().min(1),
    durationFrames: z.number().int().min(1),
    startSec: z.number().min(0),
    durationSec: z.number().gt(0),
    audioStartSec: z.number().min(0).optional(),
    audioStartFrame: z.number().int().min(0).optional(),
    audioPath: z.string().optional(),
    subtitles: z.array(SubtitleSpanSchema),
    valleys: z.array(EnergyValleySchema).optional(),
  })
  .strict();
export type ShotSpan = z.infer<typeof ShotSpanSchema>;

export const TimelineSchema = z
  .object({
    fps: z.number().int().min(24).max(60),
    totalFrames: z.number().int().min(1),
    totalSeconds: z.number().gt(0),
    language: LanguageSchema,
    shots: z.array(ShotSpanSchema),
    subtitles: z.array(SubtitleSpanSchema),
    audioTracks: z.array(AudioTrackItemSchema),
  })
  .strict();
export type Timeline = z.infer<typeof TimelineSchema>;
