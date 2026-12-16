#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AspectRatioSchema,
  ImageProviderConfigSchema,
  LanguageSchema,
  ProjectSpecSchema,
  ShotSpecSchema,
  TimelineSchema,
  TtsProviderConfigSchema,
  type GateReport,
  type ShotSpec,
  type Timeline,
} from "@vimo-kit/schema";
import {
  assembleVideo,
  buildTimeline,
  checkFonts,
  checkShot,
  closeRenderSession,
  createRenderSession,
  describeAsset,
  generateImageWithProvider,
  getProjectStatus,
  importImage,
  initProject,
  installFonts,
  listCatalog,
  measureLayout,
  renderFrame,
  renderShot,
  runDoctor,
  runGate,
  synthesizeVoice,
  type AssembleSfxCue,
  type CatalogKindInput,
} from "@vimo-kit/engine";
import { startMcpServer } from "@vimo-kit/mcp";

export const CLI_VERSION = "0.1.0";

interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx > 2) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === "-h") {
      flags.help = true;
    } else if (token === "-v") {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }

  return { positionals, flags };
}

function flagString(flags: ParsedArgs["flags"], key: string): string | undefined {
  const v = flags[key];
  return typeof v === "string" ? v : undefined;
}

function flagBool(flags: ParsedArgs["flags"], key: string): boolean {
  const v = flags[key];
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v !== "false" && v !== "0";
  return false;
}

function flagNumber(flags: ParsedArgs["flags"], key: string): number | undefined {
  const v = flagString(flags, key);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) {
    throw new Error(`Expected numeric value for --${key}, got "${v}"`);
  }
  return n;
}

function printOutput(data: unknown, asJson: boolean, humanText?: string): void {
  if (asJson || humanText === undefined) {
    console.log(JSON.stringify(data, null, 2));
  } else {
    console.log(humanText);
  }
}

function printHelp(): void {
  console.log(`vimo-kit CLI v${CLI_VERSION}

Usage:
  vimo <command> [options]

Commands:
  init [dir]                                      Initialize a zero-API-key vimo-kit project
  doctor                                          Check Node >= 22, ffmpeg/ffprobe, Remotion, fonts, cache
  fonts [status|install]                          Check or install SIL OFL Noto Sans / Noto Sans SC fonts
  catalog [kind]                                  L0 compact catalog (styles|motions|primitives|parts|effects|sfx)
  describe <kind> <id>                            L1/L2 asset manifest, props, textLimits, and EN/ZH examples
  voice [--project project.json]                  Synthesize/normalize shot voiceover audio into mono PCM WAV
  timeline [--project project.json]               Build integer-frame timeline with energy-valley alignment
  check <shot.tsx|shot.json|project.json>         Static security blacklist + real tsc --noEmit (supports --shot <id>)
  measure <shot.json|project.json>                Measure bilingual layout & WCAG contrast (supports --shot <id>)
  gate <shot.json|project.json>                   Run dual-mode quality gate (6x6 PNG + plain-text defects; --shot <id>)
  frame <shot.json|project.json>                  Render a single PNG frame (--shot <id>, --frame N | --at <sec>)
  render [shot.json|project.json]                 Render one shot or all project shots to H.264 MP4 (--shot <id>)
  assemble [--project project.json]               Assemble clips, voice, SFX, BGM, and loudness (-16 LUFS)
  image <import|generate>                         Import local image asset or generate via OpenAI-compatible API
  status [dir]                                    Inspect project files, timeline, audio, and rendered clips
  mcp                                             Start the stdio MCP server

Global flags:
  --json                                          Machine-readable JSON output for agent consumption
  --project-root <dir>                            Project root directory (defaults to current working directory)
  --project <file>                                Explicit project.json path
  --shot <id>                                     Select a single shot ID from project.json (e.g. S01)
  --help, -h                                      Show this help message
  --version, -v                                   Show version`);
}

function loadProjectFile(projectRoot: string, explicitFile?: string) {
  const pFile = explicitFile
    ? path.resolve(projectRoot, explicitFile)
    : path.join(projectRoot, "project.json");
  if (!fs.existsSync(pFile)) {
    throw new Error(`Project file not found: ${pFile}`);
  }
  const raw = JSON.parse(fs.readFileSync(pFile, "utf8")) as unknown;
  return { projectFile: pFile, project: ProjectSpecSchema.parse(raw) };
}

function hydrateShotFromTimeline(
  baseShot: ShotSpec,
  shotId: string,
  timeline: Timeline | null,
): ShotSpec {
  const tlShot = timeline?.shots.find((s) => s.shotId === shotId);
  if (!tlShot || !timeline) return baseShot;
  return {
    ...baseShot,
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

interface ResolvedShotsTarget {
  isProject: boolean;
  effectiveRoot: string;
  shots: Array<{ shotId: string; shot: ShotSpec }>;
}

/**
 * Loads either a single `ShotSpec` JSON file OR a `project.json` (hydrating durations/subtitles
 * from `timeline.json` when present and optionally filtering by `--shot <id>`).
 */
function resolveShotsTarget(
  target: string | undefined,
  projectRoot: string,
  flags: ParsedArgs["flags"],
): ResolvedShotsTarget {
  const explicitProject = flagString(flags, "project");
  const onlyShot = flagString(flags, "shot");
  const candidatePath = explicitProject
    ? path.resolve(projectRoot, explicitProject)
    : target
      ? path.resolve(projectRoot, target)
      : path.join(projectRoot, "project.json");

  if (!fs.existsSync(candidatePath)) {
    throw new Error(`Target file not found: ${candidatePath}`);
  }

  const raw = JSON.parse(fs.readFileSync(candidatePath, "utf8")) as Record<string, unknown>;
  const isProject = Boolean(explicitProject) || Array.isArray(raw.shots);

  if (!isProject) {
    const shot = ShotSpecSchema.parse(raw);
    const shotId = shot.id ?? path.basename(candidatePath, path.extname(candidatePath));
    return {
      isProject: false,
      effectiveRoot: flagString(flags, "project-root") ? projectRoot : path.dirname(candidatePath),
      shots: [{ shotId, shot }],
    };
  }

  const project = ProjectSpecSchema.parse(raw);
  const effectiveRoot = flagString(flags, "project-root")
    ? projectRoot
    : path.dirname(candidatePath);
  const timelinePath = path.resolve(effectiveRoot, flagString(flags, "timeline") ?? "timeline.json");
  const timeline: Timeline | null = fs.existsSync(timelinePath)
    ? TimelineSchema.parse(JSON.parse(fs.readFileSync(timelinePath, "utf8")) as unknown)
    : null;

  const all = project.shots.map((baseShot, i) => {
    const shotId = baseShot.id ?? `S${String(i + 1).padStart(2, "0")}`;
    return { shotId, shot: hydrateShotFromTimeline(baseShot, shotId, timeline) };
  });

  if (onlyShot) {
    const matched = all.filter((s) => s.shotId === onlyShot);
    if (matched.length === 0) {
      throw new Error(
        `Shot "${onlyShot}" not found in ${candidatePath}. Available: ${all.map((s) => s.shotId).join(", ")}`,
      );
    }
    return { isProject: true, effectiveRoot, shots: matched };
  }

  return { isProject: true, effectiveRoot, shots: all };
}

export async function runCli(argv: string[]): Promise<void> {
  const { positionals, flags } = parseArgs(argv);
  const asJson = flagBool(flags, "json");

  if (flagBool(flags, "version") && positionals.length === 0) {
    printOutput({ name: "vimo-kit", version: CLI_VERSION }, asJson, `vimo-kit v${CLI_VERSION}`);
    return;
  }

  const cmd = positionals[0];
  if (!cmd || flagBool(flags, "help")) {
    printHelp();
    return;
  }

  const projectRoot = path.resolve(flagString(flags, "project-root") ?? process.cwd());

  switch (cmd) {
    case "mcp": {
      await startMcpServer();
      return;
    }

    case "init": {
      const targetDir = path.resolve(positionals[1] ?? projectRoot);
      const res = initProject({
        projectDir: targetDir,
        title: flagString(flags, "title"),
        language: flagString(flags, "language")
          ? LanguageSchema.parse(flagString(flags, "language"))
          : undefined,
        aspect: flagString(flags, "aspect")
          ? AspectRatioSchema.parse(flagString(flags, "aspect"))
          : undefined,
        styleId: flagString(flags, "style"),
        fps: flagNumber(flags, "fps"),
        force: flagBool(flags, "force"),
      });
      printOutput(
        res,
        asJson,
        `Initialized vimo-kit project at ${res.projectDir}\n  project.json: ${res.projectFile}`,
      );
      return;
    }

    case "doctor": {
      const report = runDoctor();
      const lines = [
        report.summary,
        ...report.checks.map(
          (c) => `  [${c.ok ? "OK" : c.severity === "required" ? "FAIL" : "WARN"}] ${c.name}: ${c.detail}`,
        ),
      ];
      printOutput(report, asJson, lines.join("\n"));
      if (!report.ok) process.exitCode = 1;
      return;
    }

    case "fonts": {
      const sub = positionals[1] ?? "status";
      if (sub === "install") {
        const res = await installFonts({
          includeCjk: !flagBool(flags, "latin-only"),
          force: flagBool(flags, "force"),
          offlineFallback: !flagBool(flags, "strict"),
        });
        printOutput(
          res,
          asJson,
          `Fonts cache: ${res.cacheDir}\n  downloaded: ${res.downloaded.length}, skipped: ${res.skipped.length}, failed: ${res.failed.length}${
            res.usingSystemFallback ? " (system fallback fonts available)" : ""
          }`,
        );
        return;
      }
      const status = checkFonts();
      printOutput(
        status,
        asJson,
        `Fonts cache: ${status.cacheDir}\n  installed: ${status.installed.length}, missing: ${status.missing.length}, system fallbacks: ${status.systemFallbacks.length}`,
      );
      return;
    }

    case "catalog": {
      const kind = positionals[1] as CatalogKindInput | undefined;
      const res = listCatalog({
        kind,
        tag: flagString(flags, "tag"),
        aspect: flagString(flags, "aspect")
          ? AspectRatioSchema.parse(flagString(flags, "aspect"))
          : undefined,
        query: flagString(flags, "query"),
      });
      const lines = [
        `Catalog v${res.version} (returned ${res.totalReturned}):`,
        ...res.items.map((item) => `  [${item.kind}] ${item.id} — ${item.title}: ${item.summary}`),
      ];
      printOutput(res, asJson, lines.join("\n"));
      return;
    }

    case "describe": {
      const kind = positionals[1] as CatalogKindInput | undefined;
      const id = positionals[2];
      if (!kind || !id) {
        throw new Error("Usage: vimo describe <style|motion|primitive|part|effect|sfx> <id>");
      }
      const desc = describeAsset(kind, id);
      printOutput(desc, true);
      return;
    }

    case "voice": {
      const singleText = flagString(flags, "text");
      const configPath = flagString(flags, "config");
      const providerFlag = flagString(flags, "provider");
      let providerConfigRaw: unknown = undefined;

      if (configPath) {
        providerConfigRaw = JSON.parse(
          fs.readFileSync(path.resolve(projectRoot, configPath), "utf8"),
        );
      } else if (providerFlag) {
        providerConfigRaw = { provider: providerFlag };
      }

      if (singleText) {
        const config = TtsProviderConfigSchema.parse(providerConfigRaw ?? { provider: "silent" });
        const outPath = path.resolve(projectRoot, flagString(flags, "out") ?? "audio/out.wav");
        const lang = flagString(flags, "language")
          ? LanguageSchema.parse(flagString(flags, "language"))
          : "en";
        const res = await synthesizeVoice(
          config,
          {
            text: singleText,
            language: lang,
            outputPath: outPath,
            voice: flagString(flags, "voice"),
            speed: flagNumber(flags, "speed"),
            byoSourcePath: flagString(flags, "source"),
          },
          { projectRoot },
        );
        printOutput(res, asJson, `Synthesized ${res.audioPath} (${res.durationSec.toFixed(2)}s via ${res.provider})`);
        return;
      }

      const { projectFile, project } = loadProjectFile(
        projectRoot,
        flagString(flags, "project") ?? positionals[1],
      );
      const effectiveRoot = path.dirname(projectFile);
      const config = TtsProviderConfigSchema.parse(
        providerConfigRaw ?? project.ttsProvider ?? { provider: "silent" },
      );
      const outDir = path.resolve(effectiveRoot, flagString(flags, "out-dir") ?? "audio");
      const results = [];

      for (let i = 0; i < project.shots.length; i++) {
        const shot = project.shots[i];
        const shotId = shot.id ?? `S${String(i + 1).padStart(2, "0")}`;
        const joinedText = shot.sentences.map((s) => s.text).join(" ");
        if (!joinedText.trim()) continue;
        const res = await synthesizeVoice(
          config,
          {
            text: joinedText,
            language: shot.language ?? project.language,
            outputPath: path.join(outDir, `${shotId}.wav`),
            shotId,
            voice: flagString(flags, "voice"),
            speed: flagNumber(flags, "speed"),
          },
          { projectRoot: effectiveRoot },
        );
        results.push({ shotId, ...res });
      }

      printOutput(
        { ok: true, provider: config.provider, count: results.length, tracks: results },
        asJson,
        `Synthesized ${results.length} shot audio tracks via ${config.provider} into ${outDir}`,
      );
      return;
    }

    case "timeline": {
      const { projectFile, project } = loadProjectFile(
        projectRoot,
        flagString(flags, "project") ?? positionals[1],
      );
      const effectiveRoot = path.dirname(projectFile);
      const audioDir = path.resolve(effectiveRoot, flagString(flags, "audio-dir") ?? "audio");
      const outPath = path.resolve(effectiveRoot, flagString(flags, "out") ?? "timeline.json");

      const timeline = buildTimeline({
        fps: project.fps,
        language: project.language,
        rhythm: project.rhythm,
        bgm: project.bgm
          ? { path: project.bgm.path, volumeDb: project.bgm.volumeDb }
          : undefined,
        shots: project.shots.map((shot, i) => {
          const shotId = shot.id ?? `S${String(i + 1).padStart(2, "0")}`;
          const candidateWav = path.join(audioDir, `${shotId}.wav`);
          return {
            shotId,
            lines: shot.sentences.map((s) => ({
              text: s.text,
              highlight: s.highlight,
            })),
            audioPath: fs.existsSync(candidateWav) ? candidateWav : undefined,
            minSeconds: shot.seconds,
          };
        }),
      });

      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, `${JSON.stringify(timeline, null, 2)}\n`, "utf8");
      printOutput(
        { ok: true, timelinePath: outPath, timeline },
        asJson,
        `Built timeline (${timeline.shots.length} shots, ${timeline.totalFrames} frames / ${timeline.totalSeconds.toFixed(2)}s @ ${timeline.fps}fps) -> ${outPath}`,
      );
      return;
    }

    case "check": {
      const target = positionals[1];
      const runTypecheck = !flagBool(flags, "no-typecheck");

      if (target && (target.endsWith(".tsx") || target.endsWith(".ts"))) {
        const absTarget = path.resolve(projectRoot, target);
        const relTarget = path.relative(projectRoot, absTarget);
        const res = checkShot({
          codeFile: relTarget,
          projectRoot,
          runTypecheck,
        });
        const summary = res.ok
          ? `PASS: ${target} passed security blacklist and TypeScript check.`
          : `FAIL: ${target} has ${res.issues.length} issue(s):\n${res.problems.map((p) => `  - ${p}`).join("\n")}`;
        printOutput(
          { ok: res.ok, issues: res.issues, typeErrors: res.typeErrors, problems: res.problems },
          asJson,
          summary,
        );
        if (!res.ok) process.exitCode = 1;
        return;
      }

      const resolved = resolveShotsTarget(target, projectRoot, flags);
      const results = resolved.shots.map(({ shotId, shot }) => {
        if (shot.source === "motion") {
          return {
            shotId,
            source: "motion" as const,
            ok: true,
            issues: [],
            typeErrors: [],
            problems: [],
          };
        }
        const checked = checkShot({
          shot,
          projectRoot: resolved.effectiveRoot,
          runTypecheck,
        });
        return {
          shotId,
          source: "code" as const,
          ok: checked.ok,
          issues: checked.issues,
          typeErrors: checked.typeErrors,
          problems: checked.problems,
        };
      });

      const allOk = results.every((r) => r.ok);
      if (!resolved.isProject && results.length === 1) {
        const single = results[0];
        const summary = single.ok
          ? `PASS: ${single.shotId} passed validation.`
          : `FAIL: ${single.shotId} has ${single.issues.length} issue(s):\n${single.problems.map((p) => `  - ${p}`).join("\n")}`;
        printOutput(single, asJson, summary);
      } else {
        const lines = [
          `Check ${allOk ? "PASS" : "FAIL"} (${results.filter((r) => r.ok).length}/${results.length} shots ok):`,
          ...results.map((r) =>
            r.ok
              ? `  [PASS] ${r.shotId} (${r.source})`
              : `  [FAIL] ${r.shotId} (${r.source}): ${r.problems.join(" | ")}`,
          ),
        ];
        printOutput({ ok: allOk, count: results.length, shots: results }, asJson, lines.join("\n"));
      }
      if (!allOk) process.exitCode = 1;
      return;
    }

    case "measure": {
      const target = positionals[1];
      const resolved = resolveShotsTarget(target, projectRoot, flags);
      const includeCoarse = flagBool(flags, "coarse");
      const session = await createRenderSession();
      const results = [];
      try {
        for (const { shotId, shot } of resolved.shots) {
          const res = await measureLayout({
            shot,
            projectRoot: resolved.effectiveRoot,
            includeCoarse,
            session,
          });
          results.push({
            shotId,
            pass: res.pass,
            defects: res.defects,
            sampledFrames: res.sampledFrames,
            measureError: res.measureError,
          });
        }
      } finally {
        await closeRenderSession(session);
      }

      const allPass = results.every((r) => r.pass);
      if (results.length === 1) {
        const single = results[0];
        printOutput(
          single,
          asJson,
          `Measure ${single.shotId}: ${single.pass ? "PASS" : "FAIL"} (${single.defects.length} defect(s) across ${single.sampledFrames.length} frames)`,
        );
      } else {
        const lines = [
          `Measure ${allPass ? "PASS" : "FAIL"} (${results.filter((r) => r.pass).length}/${results.length} shots passed):`,
          ...results.map(
            (r) => `  [${r.pass ? "PASS" : "FAIL"}] ${r.shotId} (${r.defects.length} defect(s))`,
          ),
        ];
        printOutput({ pass: allPass, count: results.length, shots: results }, asJson, lines.join("\n"));
      }
      if (!allPass) process.exitCode = 1;
      return;
    }

    case "gate": {
      const target = positionals[1];
      const resolved = resolveShotsTarget(target, projectRoot, flags);
      const explicitOutDir = flagString(flags, "out-dir");
      const frameCount = flagNumber(flags, "frames");
      const fineSampleCount = flagNumber(flags, "fine-samples");
      const includeCoarse = flagBool(flags, "coarse");
      const runTypecheck = !flagBool(flags, "no-typecheck");

      const session = await createRenderSession();
      const reports: Array<GateReport & { shotId: string }> = [];
      try {
        for (const { shotId, shot } of resolved.shots) {
          const outDir =
            resolved.shots.length === 1 && explicitOutDir
              ? path.resolve(resolved.effectiveRoot, explicitOutDir)
              : path.resolve(
                  resolved.effectiveRoot,
                  explicitOutDir ?? path.join("out", "gate"),
                  shotId,
                );
          const report = await runGate({
            shot,
            outputDir: outDir,
            projectRoot: resolved.effectiveRoot,
            frameCount,
            fineSampleCount,
            includeCoarse,
            runTypecheck,
            session,
          });
          reports.push({ ...report, shotId });
        }
      } finally {
        await closeRenderSession(session);
      }

      const allPass = reports.every((r) => r.pass);
      if (reports.length === 1) {
        printOutput(reports[0], asJson, reports[0].textSummary);
      } else {
        const summary = reports.map((r) => r.textSummary).join("\n\n---\n\n");
        printOutput({ pass: allPass, count: reports.length, reports }, asJson, summary);
      }
      if (!allPass) process.exitCode = 1;
      return;
    }

    case "frame": {
      const target = positionals[1];
      const resolved = resolveShotsTarget(target, projectRoot, flags);
      const chosen = resolved.shots[0];
      if (!chosen) {
        throw new Error("No shot available to render frame");
      }

      let frameIndex = flagNumber(flags, "frame");
      const atSec = flagNumber(flags, "at");
      if (frameIndex === undefined && atSec !== undefined) {
        const fps = chosen.shot.fps ?? 30;
        const totalFrames = chosen.shot.durationFrames ?? Math.max(1, Math.round(chosen.shot.seconds * fps));
        frameIndex = Math.min(totalFrames - 1, Math.max(0, Math.round(atSec * fps)));
      }

      const outPath = path.resolve(
        resolved.effectiveRoot,
        flagString(flags, "out") ?? path.join("out", `${chosen.shotId}.png`),
      );
      const res = await renderFrame({
        shot: chosen.shot,
        frame: frameIndex,
        outputPath: outPath,
        projectRoot: resolved.effectiveRoot,
      });
      printOutput(res, asJson, `Rendered ${chosen.shotId} frame ${res.frame}/${res.frames} -> ${res.outputPath}`);
      return;
    }

    case "render": {
      const target = positionals[1];
      const resolved = resolveShotsTarget(target, projectRoot, flags);
      const explicitOut = flagString(flags, "out");
      const outDir = path.resolve(resolved.effectiveRoot, flagString(flags, "out-dir") ?? "out");
      const crf = flagNumber(flags, "crf");

      if (!resolved.isProject && resolved.shots.length === 1) {
        const { shotId, shot } = resolved.shots[0];
        const outPath = path.resolve(
          resolved.effectiveRoot,
          explicitOut ?? path.join("out", `${shotId}.mp4`),
        );
        const res = await renderShot({
          shot,
          outputPath: outPath,
          projectRoot: resolved.effectiveRoot,
          crf,
        });
        printOutput(
          res,
          asJson,
          `Rendered ${res.outputPath} (${res.frames} frames, ${res.seconds.toFixed(2)}s)`,
        );
        return;
      }

      const session = await createRenderSession();
      const rendered = [];
      try {
        for (const { shotId, shot } of resolved.shots) {
          const outPath =
            resolved.shots.length === 1 && explicitOut
              ? path.resolve(resolved.effectiveRoot, explicitOut)
              : path.join(outDir, `${shotId}.mp4`);
          const res = await renderShot({
            shot,
            outputPath: outPath,
            projectRoot: resolved.effectiveRoot,
            crf,
            session,
          });
          rendered.push({ shotId, ...res });
        }
      } finally {
        await closeRenderSession(session);
      }

      printOutput(
        { ok: true, count: rendered.length, clips: rendered },
        asJson,
        `Rendered ${rendered.length} shot clip(s) into ${outDir}`,
      );
      return;
    }

    case "assemble": {
      const { projectFile, project } = loadProjectFile(
        projectRoot,
        flagString(flags, "project") ?? positionals[1],
      );
      const effectiveRoot = path.dirname(projectFile);
      const timelinePath = path.resolve(effectiveRoot, flagString(flags, "timeline") ?? "timeline.json");
      const clipsDir = path.resolve(effectiveRoot, flagString(flags, "clips-dir") ?? "out");
      const audioDir = path.resolve(effectiveRoot, flagString(flags, "audio-dir") ?? "audio");
      const outPath = path.resolve(effectiveRoot, flagString(flags, "out") ?? path.join("out", "final.mp4"));

      const timeline: Timeline = fs.existsSync(timelinePath)
        ? TimelineSchema.parse(JSON.parse(fs.readFileSync(timelinePath, "utf8")) as unknown)
        : buildTimeline({
            fps: project.fps,
            language: project.language,
            rhythm: project.rhythm,
            shots: project.shots.map((shot, i) => {
              const shotId = shot.id ?? `S${String(i + 1).padStart(2, "0")}`;
              const candidateWav = path.join(audioDir, `${shotId}.wav`);
              return {
                shotId,
                lines: shot.sentences.map((s) => ({ text: s.text, highlight: s.highlight })),
                audioPath: fs.existsSync(candidateWav) ? candidateWav : undefined,
                minSeconds: shot.seconds,
              };
            }),
          });

      const clips = timeline.shots.map((s) => ({
        path: path.join(clipsDir, `${s.shotId}.mp4`),
        seconds: s.durationSec,
      }));

      const voiceTracks = timeline.audioTracks
        .filter((t) => t.kind === "voice")
        .map((t) => ({ path: t.path, startSec: t.startSec, volumeDb: t.volumeDb }));

      const sfxCues: AssembleSfxCue[] = [];
      for (let i = 0; i < project.shots.length; i++) {
        const shot = project.shots[i];
        const tlShot = timeline.shots[i];
        if (!tlShot || !shot.sfx) continue;
        for (const cue of shot.sfx) {
          const volumeDb =
            cue.volume !== undefined && cue.volume > 0 ? 20 * Math.log10(cue.volume) : undefined;
          sfxCues.push({
            id: cue.id,
            at: tlShot.startSec + cue.at,
            volumeDb,
          });
        }
      }

      const res = assembleVideo({
        projectRoot: effectiveRoot,
        outputPath: outPath,
        fps: timeline.fps,
        aspect: project.aspect,
        totalSeconds: timeline.totalSeconds,
        clips,
        voiceTracks,
        sfxCues,
        bgm: project.bgm,
        speechSpans: timeline.subtitles.map((s) => ({ startSec: s.startSec, endSec: s.endSec })),
        targetLufs: flagNumber(flags, "lufs"),
        crf: flagNumber(flags, "crf"),
        metadata: {
          aigc: project.aigcMetadata,
          title: project.title,
        },
      });

      printOutput(
        res,
        asJson,
        `Assembled ${res.outputPath} (${res.totalFrames} frames, ${res.totalSeconds.toFixed(2)}s, loudness: ${res.loudnessLufs ?? "silent"} LUFS)`,
      );
      return;
    }

    case "image": {
      const sub = positionals[1];
      if (sub === "import") {
        const sourcePath = positionals[2] ?? flagString(flags, "source");
        const assetKey = positionals[3] ?? flagString(flags, "key");
        if (!sourcePath || !assetKey) {
          throw new Error("Usage: vimo image import <sourcePath> <assetKey> [--format png|webp|jpeg]");
        }
        const fmt = flagString(flags, "format") as "png" | "webp" | "jpeg" | undefined;
        const res = importImage({
          projectRoot,
          sourcePath,
          assetKey,
          targetFormat: fmt,
          label: flagString(flags, "label"),
        });
        printOutput(
          res,
          asJson,
          `Imported asset "${res.assetKey}" (${res.meta.w}x${res.meta.h} ${res.format}) -> ${res.relativePath}`,
        );
        return;
      }

      if (sub === "generate") {
        const prompt = flagString(flags, "prompt") ?? positionals[2];
        const assetKey = flagString(flags, "key") ?? positionals[3];
        if (!prompt || !assetKey) {
          throw new Error(
            "Usage: vimo image generate --prompt <text> --key <assetKey> [--config image.json]",
          );
        }
        const configPath = flagString(flags, "config");
        const rawConfig = configPath
          ? JSON.parse(fs.readFileSync(path.resolve(projectRoot, configPath), "utf8"))
          : loadProjectFile(projectRoot, flagString(flags, "project")).project.imageProvider;
        const config = ImageProviderConfigSchema.parse(rawConfig);
        const res = await generateImageWithProvider(config, {
          projectRoot,
          assetKey,
          prompt,
          size: flagString(flags, "size"),
          label: flagString(flags, "label"),
          allowLocal: flagBool(flags, "allow-local"),
        });
        printOutput(
          res,
          asJson,
          `Generated asset "${res.assetKey}" (${res.meta.w}x${res.meta.h}) -> ${res.relativePath}`,
        );
        return;
      }

      throw new Error("Usage: vimo image <import|generate> ...");
    }

    case "status": {
      const rawArg = positionals[1];
      const resolvedArg = rawArg ? path.resolve(projectRoot, rawArg) : projectRoot;
      const dir = resolvedArg.endsWith(".json") ? path.dirname(resolvedArg) : resolvedArg;
      const status = getProjectStatus(dir);
      const lines = [
        `Project: ${status.title ?? "(uninitialized)"} (${status.projectDir})`,
        `  shots: ${status.shotCount}, timeline: ${status.hasTimeline ? "yes" : "no"}`,
        `  audio: ${status.audioFiles.length}, assets: ${status.assetFiles.length}, clips: ${status.renderedClips.length}`,
      ];
      printOutput(status, asJson, lines.join("\n"));
      return;
    }

    default:
      throw new Error(`Unknown command "${cmd}". Run \`vimo --help\` for available commands.`);
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  runCli(process.argv.slice(2)).catch((err) => {
    const asJson = process.argv.includes("--json");
    const message = err instanceof Error ? err.message : String(err);
    if (asJson) {
      console.error(JSON.stringify({ ok: false, error: message }));
    } else {
      console.error(`Error: ${message}`);
    }
    process.exit(1);
  });
}
