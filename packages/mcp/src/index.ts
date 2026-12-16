#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  AspectRatioSchema,
  LanguageSchema,
  ProjectSpecSchema,
  ShotSpecSchema,
  TimelineSchema,
  TtsProviderConfigSchema,
  type ShotSpec,
  type Timeline,
} from "@vimo-kit/schema";
import {
  assembleVideo,
  buildTimeline,
  checkShot,
  describeAsset,
  getProjectStatus,
  importImage,
  initProject,
  listCatalog,
  measureLayout,
  renderFrame,
  renderShot,
  runDoctor,
  runGate,
  synthesizeVoice,
  type CatalogKindInput,
} from "@vimo-kit/engine";

export const MCP_VERSION = "0.1.0";

export const CANONICAL_MCP_TOOLS = [
  "doctor",
  "catalog_list",
  "catalog_describe",
  "project_init",
  "project_status",
  "voice_synthesize",
  "timeline_build",
  "shot_check",
  "shot_measure",
  "shot_gate",
  "shot_frame",
  "shot_render",
  "video_assemble",
  "image_import",
] as const;

interface LoadShotParams {
  shotSpec?: Record<string, unknown>;
  shotFile?: string;
  projectFile?: string;
  shotId?: string;
  projectRoot?: string;
}

function loadShotSpecInput(params: LoadShotParams): ShotSpec {
  const root = path.resolve(params.projectRoot ?? process.cwd());

  if (params.shotSpec) {
    return ShotSpecSchema.parse(params.shotSpec);
  }

  if (params.projectFile) {
    const absProject = path.isAbsolute(params.projectFile)
      ? params.projectFile
      : path.resolve(root, params.projectFile);
    const project = ProjectSpecSchema.parse(
      JSON.parse(fs.readFileSync(absProject, "utf8")) as unknown,
    );
    const projectDir = path.dirname(absProject);
    const timelinePath = path.join(projectDir, "timeline.json");
    const timeline: Timeline | null = fs.existsSync(timelinePath)
      ? TimelineSchema.parse(JSON.parse(fs.readFileSync(timelinePath, "utf8")) as unknown)
      : null;

    const candidates = project.shots.map((s, idx) => ({
      id: s.id ?? `S${String(idx + 1).padStart(2, "0")}`,
      shot: s,
    }));
    const picked = params.shotId
      ? candidates.find((c) => c.id === params.shotId)
      : candidates[0];
    if (!picked) {
      throw new Error(
        `Shot "${params.shotId}" not found in ${absProject}. Available: ${candidates.map((c) => c.id).join(", ")}`,
      );
    }

    const tlShot = timeline?.shots.find((s) => s.shotId === picked.id);
    if (!tlShot || !timeline) return picked.shot;
    return {
      ...picked.shot,
      seconds: tlShot.durationSec,
      durationFrames: tlShot.durationFrames,
      fps: timeline.fps,
      sentences: tlShot.subtitles.map((sub) => ({
        text: sub.text,
        start: Math.max(0, Math.round((sub.startSec - tlShot.startSec) * 1000) / 1000),
        end: Math.max(0, Math.round((sub.endSec - tlShot.startSec) * 1000) / 1000),
        ...(sub.highlight ? { highlight: sub.highlight } : {}),
      })),
    };
  }

  if (params.shotFile) {
    const abs = path.isAbsolute(params.shotFile)
      ? params.shotFile
      : path.resolve(root, params.shotFile);
    const raw = JSON.parse(fs.readFileSync(abs, "utf8")) as Record<string, unknown>;
    if (Array.isArray(raw.shots)) {
      return loadShotSpecInput({
        projectFile: abs,
        shotId: params.shotId,
        projectRoot: root,
      });
    }
    return ShotSpecSchema.parse(raw);
  }

  throw new Error("Provide shotSpec, shotFile, or projectFile (with optional shotId)");
}

function jsonTextResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: `Error: ${message}` }],
  };
}

export function createVimoMcpServer(): McpServer {
  const server = new McpServer({
    name: "vimo-kit",
    version: MCP_VERSION,
  });

  // 1. doctor
  server.registerTool(
    "doctor",
    {
      title: "Run Vimo Environment Doctor",
      description:
        "Verify Node.js >= 22, ffmpeg/ffprobe discovery, Remotion/Chromium availability, fonts cache, and catalog health.",
      inputSchema: {},
    },
    async () => {
      try {
        return jsonTextResult(runDoctor());
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 2. catalog_list (L0 compact discovery)
  server.registerTool(
    "catalog_list",
    {
      title: "List Vimo Catalog (L0)",
      description:
        "List compact L0 catalog items (styles, motions, primitives, parts, effects, sfx). Always start here instead of reading library source code.",
      inputSchema: {
        kind: z
          .enum([
            "style",
            "styles",
            "motion",
            "motions",
            "primitive",
            "primitives",
            "part",
            "parts",
            "effect",
            "effects",
            "sfx",
          ])
          .optional(),
        tag: z.string().optional(),
        aspect: AspectRatioSchema.optional(),
        query: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const res = listCatalog({
          kind: args.kind as CatalogKindInput | undefined,
          tag: args.tag,
          aspect: args.aspect,
          query: args.query,
        });
        return jsonTextResult(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 3. catalog_describe (L1/L2 manifest + bilingual examples, never TSX source)
  server.registerTool(
    "catalog_describe",
    {
      title: "Describe Vimo Asset (L1/L2)",
      description:
        "Get structured manifest, props/dataSchema, textLimits, and EN/ZH examples for a style, motion, primitive, part, effect, or sfx. Never returns TSX source code.",
      inputSchema: {
        kind: z.enum([
          "style",
          "styles",
          "motion",
          "motions",
          "primitive",
          "primitives",
          "part",
          "parts",
          "effect",
          "effects",
          "sfx",
        ]),
        id: z.string().min(1),
      },
    },
    async (args) => {
      try {
        const desc = describeAsset(args.kind as CatalogKindInput, args.id);
        return jsonTextResult(desc);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 4. project_init
  server.registerTool(
    "project_init",
    {
      title: "Initialize Vimo Project",
      description: "Create a ready-to-render zero-API-key vimo-kit project directory.",
      inputSchema: {
        projectDir: z.string().min(1),
        title: z.string().optional(),
        language: LanguageSchema.optional(),
        aspect: AspectRatioSchema.optional(),
        styleId: z.string().optional(),
        fps: z.number().int().min(24).max(60).optional(),
        force: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        const res = initProject(args);
        return jsonTextResult(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 5. project_status
  server.registerTool(
    "project_status",
    {
      title: "Inspect Vimo Project Status",
      description:
        "Inspect project.json metadata, shot count, timeline presence, audio files, imported image assets, and rendered clips.",
      inputSchema: {
        projectDir: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const status = getProjectStatus(args.projectDir ?? process.cwd());
        return jsonTextResult(status);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 6. voice_synthesize
  server.registerTool(
    "voice_synthesize",
    {
      title: "Synthesize Voiceover Audio",
      description:
        "Synthesize or normalize shot voiceover audio into mono pcm_s16le WAV using silent, byo, openai, bailian, fish, or local-http providers.",
      inputSchema: {
        projectRoot: z.string().min(1),
        text: z.string().min(1),
        language: LanguageSchema.default("en"),
        outputPath: z.string().min(1),
        shotId: z.string().optional(),
        voice: z.string().optional(),
        speed: z.number().optional(),
        byoSourcePath: z.string().optional(),
        providerConfig: z.record(z.unknown()).optional(),
      },
    },
    async (args) => {
      try {
        const config = TtsProviderConfigSchema.parse(
          args.providerConfig ?? { provider: "silent" },
        );
        const res = await synthesizeVoice(
          config,
          {
            text: args.text,
            language: args.language,
            outputPath: args.outputPath,
            shotId: args.shotId,
            voice: args.voice,
            speed: args.speed,
            byoSourcePath: args.byoSourcePath,
          },
          { projectRoot: args.projectRoot },
        );
        return jsonTextResult(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 7. timeline_build
  server.registerTool(
    "timeline_build",
    {
      title: "Build Integer-Frame Timeline",
      description:
        "Build a deterministic integer-frame timeline with bilingual duration estimation and energy-valley sentence alignment.",
      inputSchema: {
        projectRoot: z.string().optional(),
        projectFile: z.string().optional(),
        audioDir: z.string().optional(),
        outputFile: z.string().optional(),
        fps: z.number().int().min(24).max(60).optional(),
        language: LanguageSchema.optional(),
        shots: z
          .array(
            z.object({
              shotId: z.string().min(1),
              lines: z.array(
                z.object({
                  text: z.string().min(1),
                  highlight: z.array(z.string()).optional(),
                  durationSec: z.number().optional(),
                }),
              ),
              audioPath: z.string().optional(),
              audioDurationSec: z.number().optional(),
              minSeconds: z.number().optional(),
            }),
          )
          .optional(),
      },
    },
    async (args) => {
      try {
        const root = path.resolve(args.projectRoot ?? process.cwd());
        let timeline: Timeline;

        if (args.shots && args.shots.length > 0) {
          timeline = buildTimeline({
            fps: args.fps ?? 30,
            language: args.language ?? "en",
            shots: args.shots,
          });
        } else {
          const projectFile = args.projectFile
            ? path.resolve(root, args.projectFile)
            : path.join(root, "project.json");
          const proj = ProjectSpecSchema.parse(
            JSON.parse(fs.readFileSync(projectFile, "utf8")) as unknown,
          );
          const audioDir = path.resolve(root, args.audioDir ?? "audio");
          timeline = buildTimeline({
            fps: args.fps ?? proj.fps,
            language: args.language ?? proj.language,
            rhythm: proj.rhythm,
            bgm: proj.bgm
              ? { path: proj.bgm.path, volumeDb: proj.bgm.volumeDb }
              : undefined,
            shots: proj.shots.map((s, idx) => {
              const id = s.id ?? `S${String(idx + 1).padStart(2, "0")}`;
              const candidateWav = path.join(audioDir, `${id}.wav`);
              return {
                shotId: id,
                lines: s.sentences.map((line) => ({
                  text: line.text,
                  highlight: line.highlight,
                })),
                audioPath: fs.existsSync(candidateWav) ? candidateWav : undefined,
                minSeconds: s.seconds,
              };
            }),
          });
        }

        if (args.outputFile) {
          const outAbs = path.resolve(root, args.outputFile);
          fs.mkdirSync(path.dirname(outAbs), { recursive: true });
          fs.writeFileSync(outAbs, `${JSON.stringify(timeline, null, 2)}\n`, "utf8");
        }

        return jsonTextResult(timeline);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 8. shot_check
  server.registerTool(
    "shot_check",
    {
      title: "Static Check Custom Shot TSX",
      description:
        "Run zero-render security blacklist + TSX compilation + real `tsc --noEmit` against vimo-env.d.ts. Accepts code, codeFile, shotFile, or projectFile + shotId.",
      inputSchema: {
        code: z.string().optional(),
        codeFile: z.string().optional(),
        shotFile: z.string().optional(),
        projectFile: z.string().optional(),
        shotId: z.string().optional(),
        projectRoot: z.string().optional(),
        runTypecheck: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        const root = path.resolve(args.projectRoot ?? process.cwd());
        const shot =
          args.shotFile || args.projectFile
            ? loadShotSpecInput({
                shotFile: args.shotFile,
                projectFile: args.projectFile,
                shotId: args.shotId,
                projectRoot: root,
              })
            : undefined;
        if (shot && shot.source === "motion") {
          return jsonTextResult({
            ok: true,
            source: "motion",
            issues: [],
            typeErrors: [],
            problems: [],
          });
        }
        const normalizedCodeFile = args.codeFile
          ? path.isAbsolute(args.codeFile)
            ? path.relative(root, args.codeFile)
            : args.codeFile
          : undefined;
        const result = checkShot({
          code: args.code,
          codeFile: normalizedCodeFile,
          shot,
          projectRoot: root,
          runTypecheck: args.runTypecheck ?? true,
        });
        return jsonTextResult({
          ok: result.ok,
          issues: result.issues,
          typeErrors: result.typeErrors,
          problems: result.problems,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 9. shot_measure
  server.registerTool(
    "shot_measure",
    {
      title: "Measure Shot Bilingual Layout",
      description:
        "Measure DOM bounding boxes, safe areas, subtitle overlap, WCAG contrast, and bilingual reading speed on sample frames.",
      inputSchema: {
        shotSpec: z.record(z.unknown()).optional(),
        shotFile: z.string().optional(),
        projectFile: z.string().optional(),
        shotId: z.string().optional(),
        projectRoot: z.string().optional(),
        sampleSeconds: z.array(z.number()).optional(),
        includeCoarse: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        const root = path.resolve(args.projectRoot ?? process.cwd());
        const shot = loadShotSpecInput({
          shotSpec: args.shotSpec,
          shotFile: args.shotFile,
          projectFile: args.projectFile,
          shotId: args.shotId,
          projectRoot: root,
        });
        const res = await measureLayout({
          shot,
          projectRoot: root,
          sampleSeconds: args.sampleSeconds,
          includeCoarse: args.includeCoarse ?? false,
        });
        return jsonTextResult({
          pass: res.pass,
          defects: res.defects,
          sampledFrames: res.sampledFrames,
          measureError: res.measureError,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 10. shot_gate — DUAL MODE (6x6 PNG image block optional via includeImage / VIMO_MCP_INCLUDE_IMAGE + plain-text textSummary + JSON defects[])
  server.registerTool(
    "shot_gate",
    {
      title: "Run Dual-Mode Shot Quality Gate",
      description:
        "Run full visual + structural quality gate. Returns self-contained plain-text textSummary + structured JSON defects[] (for text-only agents like DeepSeek), plus optional 6x6 contact-sheet PNG image block (controlled by includeImage or VIMO_MCP_INCLUDE_IMAGE).",
      inputSchema: {
        shotSpec: z.record(z.unknown()).optional(),
        shotFile: z.string().optional(),
        projectFile: z.string().optional(),
        shotId: z.string().optional(),
        outputDir: z.string().min(1),
        projectRoot: z.string().optional(),
        frameCount: z.number().int().min(1).max(36).optional(),
        fineSampleCount: z.number().int().min(1).max(12).optional(),
        includeCoarse: z.boolean().optional(),
        runTypecheck: z.boolean().optional(),
        includeImage: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        const root = path.resolve(args.projectRoot ?? process.cwd());
        const shot = loadShotSpecInput({
          shotSpec: args.shotSpec,
          shotFile: args.shotFile,
          projectFile: args.projectFile,
          shotId: args.shotId,
          projectRoot: root,
        });
        const outputDir = path.isAbsolute(args.outputDir)
          ? args.outputDir
          : path.resolve(root, args.outputDir);

        const report = await runGate({
          shot,
          outputDir,
          projectRoot: root,
          frameCount: args.frameCount,
          fineSampleCount: args.fineSampleCount,
          includeCoarse: args.includeCoarse,
          runTypecheck: args.runTypecheck,
        });

        const includeImage =
          args.includeImage ?? process.env.VIMO_MCP_INCLUDE_IMAGE !== "false";

        const content: Array<
          | { type: "text"; text: string }
          | { type: "image"; data: string; mimeType: string }
        > = [
          {
            type: "text",
            text: `${report.textSummary}\n\n---\nJSON_REPORT:\n${JSON.stringify(report, null, 2)}`,
          },
        ];

        if (includeImage && report.contactSheetPath && fs.existsSync(report.contactSheetPath)) {
          const pngBase64 = fs.readFileSync(report.contactSheetPath).toString("base64");
          content.push({
            type: "image",
            data: pngBase64,
            mimeType: "image/png",
          });
        }

        return { content };
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 11. shot_frame
  server.registerTool(
    "shot_frame",
    {
      title: "Render Single Shot Frame PNG",
      description:
        "Render a single PNG frame from a shot spec (or projectFile + shotId) at a given frame index or timestamp (atSec).",
      inputSchema: {
        shotSpec: z.record(z.unknown()).optional(),
        shotFile: z.string().optional(),
        projectFile: z.string().optional(),
        shotId: z.string().optional(),
        outputPath: z.string().min(1),
        frame: z.number().int().min(0).optional(),
        atSec: z.number().min(0).optional(),
        projectRoot: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const root = path.resolve(args.projectRoot ?? process.cwd());
        const shot = loadShotSpecInput({
          shotSpec: args.shotSpec,
          shotFile: args.shotFile,
          projectFile: args.projectFile,
          shotId: args.shotId,
          projectRoot: root,
        });
        const outputPath = path.isAbsolute(args.outputPath)
          ? args.outputPath
          : path.resolve(root, args.outputPath);

        let frameIndex = args.frame;
        if (frameIndex === undefined && args.atSec !== undefined) {
          const fps = shot.fps ?? 30;
          const totalFrames = shot.durationFrames ?? Math.max(1, Math.round(shot.seconds * fps));
          frameIndex = Math.min(totalFrames - 1, Math.max(0, Math.round(args.atSec * fps)));
        }

        const res = await renderFrame({
          shot,
          frame: frameIndex,
          outputPath,
          projectRoot: root,
        });
        return jsonTextResult(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 12. shot_render
  server.registerTool(
    "shot_render",
    {
      title: "Render Shot MP4 Clip",
      description: "Render a complete ShotSpec (or projectFile + shotId) to an H.264 MP4 clip.",
      inputSchema: {
        shotSpec: z.record(z.unknown()).optional(),
        shotFile: z.string().optional(),
        projectFile: z.string().optional(),
        shotId: z.string().optional(),
        outputPath: z.string().min(1),
        projectRoot: z.string().optional(),
        crf: z.number().int().min(10).max(35).optional(),
      },
    },
    async (args) => {
      try {
        const root = path.resolve(args.projectRoot ?? process.cwd());
        const shot = loadShotSpecInput({
          shotSpec: args.shotSpec,
          shotFile: args.shotFile,
          projectFile: args.projectFile,
          shotId: args.shotId,
          projectRoot: root,
        });
        const outputPath = path.isAbsolute(args.outputPath)
          ? args.outputPath
          : path.resolve(root, args.outputPath);
        const res = await renderShot({
          shot,
          outputPath,
          projectRoot: root,
          crf: args.crf,
        });
        return jsonTextResult(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 13. video_assemble
  server.registerTool(
    "video_assemble",
    {
      title: "Assemble Final Video MP4",
      description:
        "Concatenate rendered clips (with optional xfade transitions), mix voiceover + synthetic SFX + ducked BGM, normalize loudness (-16 LUFS), and output final MP4.",
      inputSchema: {
        projectRoot: z.string().min(1),
        outputPath: z.string().min(1),
        fps: z.number().int().min(24).max(60).default(30),
        aspect: AspectRatioSchema.default("16:9"),
        totalSeconds: z.number().gt(0),
        clips: z.array(
          z.object({
            path: z.string().min(1),
            seconds: z.number().gt(0).optional(),
          }),
        ),
        voiceTracks: z
          .array(
            z.object({
              path: z.string().min(1),
              startSec: z.number().min(0),
              volumeDb: z.number().optional(),
            }),
          )
          .optional(),
        sfxCues: z
          .array(
            z.object({
              id: z.string().min(1),
              at: z.number().min(0),
              path: z.string().optional(),
              volumeDb: z.number().optional(),
            }),
          )
          .optional(),
        bgm: z
          .object({
            path: z.string().min(1),
            volumeDb: z.number().optional(),
            duckDb: z.number().optional(),
            pauseRecoveryDb: z.number().optional(),
          })
          .optional(),
        aigcComment: z.string().optional(),
        aigcEnabled: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        const res = assembleVideo({
          projectRoot: args.projectRoot,
          outputPath: args.outputPath,
          fps: args.fps,
          aspect: args.aspect,
          totalSeconds: args.totalSeconds,
          clips: args.clips,
          voiceTracks: args.voiceTracks,
          sfxCues: args.sfxCues,
          bgm: args.bgm,
          metadata: {
            aigc: {
              enabled: args.aigcEnabled ?? true,
              ...(args.aigcComment ? { comment: args.aigcComment } : {}),
            },
          },
        });
        return jsonTextResult(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 14. image_import
  server.registerTool(
    "image_import",
    {
      title: "Import Local Image Asset",
      description:
        "Validate, inspect dimensions, normalize format, copy an image into <projectRoot>/assets/, and register AssetMeta for <SubjectImage />.",
      inputSchema: {
        projectRoot: z.string().min(1),
        sourcePath: z.string().min(1),
        assetKey: z.string().min(1),
        targetFormat: z.enum(["png", "webp", "jpeg"]).optional(),
        label: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const res = importImage(args);
        return jsonTextResult(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}

export async function startMcpServer(): Promise<void> {
  const server = createVimoMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// Allow standalone execution (`node packages/mcp/dist/index.js`)
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  startMcpServer().catch((err) => {
    console.error(err instanceof Error ? err.stack : String(err));
    process.exit(1);
  });
}
