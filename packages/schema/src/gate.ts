import { z } from "zod";
import { AspectRatioSchema } from "./palette.js";

export const DefectSeveritySchema = z.enum(["fatal", "error", "warning"]);
export type DefectSeverity = z.infer<typeof DefectSeveritySchema>;

export const DefectCodeSchema = z.enum([
  "compile_error",
  "type_error",
  "sandbox_violation",
  "csp_blocked",
  "navigation_blocked",
  "render_error",
  "blank_frame",
  "static_video",
  "out_of_bounds",
  "subtitle_overlap",
  "occluded",
  "text_too_small",
  "low_contrast",
  "edge_crowding",
  "unreadable_duration",
  "stagnant_segment",
  "stage_text_leak",
  "measure_error",
]);
export type DefectCode = z.infer<typeof DefectCodeSchema>;

export const GateDefectSchema = z
  .object({
    id: z.string().min(1),
    severity: DefectSeveritySchema,
    code: DefectCodeSchema,
    message: z.string().min(1),
    textQuote: z.string().optional(),
    gridCell: z
      .string()
      .regex(/^[A-F][1-6](?:-[A-F][1-6])?$/)
      .optional()
      .describe("6x6 contact-sheet grid cell coordinate, e.g. C3 or B2-D4"),
    frame: z.number().int().min(0).optional(),
    timeSec: z.number().min(0).optional(),
    box: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
    suggestedFix: z.string().optional(),
  })
  .strict();
export type GateDefect = z.infer<typeof GateDefectSchema>;

export const GateReportSchema = z
  .object({
    pass: z.boolean(),
    shotId: z.string().optional(),
    aspect: AspectRatioSchema,
    contactSheetPath: z.string().nullable(),
    framePaths: z.array(z.string()),
    momentsSec: z.array(z.number()),
    problems: z.array(z.string()),
    defects: z.array(GateDefectSchema),
    textSummary: z
      .string()
      .describe("Self-contained plain-text defect report for non-vision LLM repair loops (e.g. DeepSeek)"),
    measureError: z.string().nullable().optional(),
  })
  .strict();
export type GateReport = z.infer<typeof GateReportSchema>;
