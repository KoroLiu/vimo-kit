import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AigcMetadata, AspectRatio, BgmConfig, SimplePostFx, TransitionPostFx } from "@vimo-kit/schema";
import {
  DEFAULT_TARGET_LUFS,
  DEFAULT_TRUE_PEAK_DBTP,
  measureLoudnessLufs,
  mixAudioTracksBatched,
  synthesizeSfxPreset,
  type MixTrackInput,
} from "../audio/mix.js";
import { getFfmpegFilterScriptFlag, runFfmpeg, runFfprobe } from "../ffmpeg/index.js";
import { assertPathWithinRoot } from "../media/path-guard.js";
import {
  SIMPLE_POST_FX_FILTERS,
  joinClipsWithTransitions,
  type ClipTiming,
} from "./transitions.js";

export * from "./transitions.js";

const DIMENSIONS: Record<AspectRatio, [number, number]> = {
  "16:9": [1920, 1080],
  "9:16": [1080, 1920],
};

const SUBTITLE_BATCH_SIZE = 8;
const DEFAULT_BGM_SPEECH_GAP_DB = 12;
const DEFAULT_BGM_PAUSE_RECOVERY_DB = 6;
const DEFAULT_BGM_MERGE_GAP_SEC = 1.2;
const DEFAULT_BGM_FADE_IN_SEC = 1.5;
const DEFAULT_BGM_FADE_OUT_SEC = 3.0;

const f3 = (n: number): string => Number(n).toFixed(3);

export interface AssembleSubtitleImageCue {
  path: string;
  startSec: number;
  endSec: number;
}

export interface AssembleSpeechSpan {
  startSec: number;
  endSec: number;
}

export interface AssembleSfxCue {
  id: string;
  at: number;
  path?: string;
  volumeDb?: number;
}

export interface AssembleMetadataOptions {
  aigc?: AigcMetadata;
  title?: string;
  artist?: string;
  customTags?: Record<string, string>;
}

export interface AssembleVideoOptions {
  projectRoot: string;
  extraAllowedRoots?: string[];
  outputPath: string;
  fps: number;
  aspect: AspectRatio;
  totalSeconds: number;
  clips: Array<{ path: string; seconds?: number }>;
  voiceTracks?: MixTrackInput[];
  sfxCues?: AssembleSfxCue[];
  bgm?: BgmConfig;
  speechSpans?: AssembleSpeechSpan[];
  subtitleImages?: AssembleSubtitleImageCue[];
  subtitleVideoPath?: string;
  transitionPostFx?: TransitionPostFx;
  simplePostFx?: SimplePostFx[];
  targetLufs?: number;
  truePeakDb?: number;
  crf?: number;
  x264Preset?: string;
  metadata?: AssembleMetadataOptions;
  libraryEffectsDir?: string;
}

export interface AssembleVideoResult {
  outputPath: string;
  totalSeconds: number;
  totalFrames: number;
  loudnessLufs: number | null;
  appliedGainDb: number;
}

/**
 * Escapes a validated local filesystem path for an FFmpeg concat demuxer entry.
 */
export function formatConcatListEntry(absPath: string): string {
  const posixPath = path.resolve(absPath).replaceAll("\\", "/");
  const escaped = posixPath.replaceAll("'", "'\\''");
  return `file '${escaped}'`;
}

/**
 * Builds hardened FFmpeg concat demuxer input arguments with `-protocol_whitelist file,pipe`
 * so malicious concat files can never trigger HTTP SSRF, `subfile:`, or remote protocols.
 */
export function buildConcatDemuxerArgs(listFilePath: string): string[] {
  return [
    "-protocol_whitelist",
    "file,pipe",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    path.resolve(listFilePath),
  ];
}

/**
 * Builds configurable FFmpeg metadata flags (bilingual/customizable AIGC comment + optional tags).
 */
export function buildMetadataArgs(meta?: AssembleMetadataOptions): string[] {
  const args: string[] = [];
  const aigcEnabled = meta?.aigc?.enabled ?? true;
  if (aigcEnabled) {
    const comment =
      meta?.aigc?.comment?.trim() || "AIGC: Generated with AI (vimo-kit)";
    args.push("-metadata", `comment=${comment}`);
  }
  if (meta?.title) {
    args.push("-metadata", `title=${meta.title}`);
  }
  if (meta?.artist) {
    args.push("-metadata", `artist=${meta.artist}`);
  }
  if (meta?.customTags) {
    for (const [k, v] of Object.entries(meta.customTags)) {
      if (/^[A-Za-z0-9_-]{1,48}$/.test(k)) {
        args.push("-metadata", `${k}=${v}`);
      }
    }
  }
  return args;
}

function verifyVideoDuration(outPath: string, fps: number, expectedSeconds: number): number {
  const res = runFfprobe(
    [
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=nb_frames,duration:format=duration",
      "-of",
      "json",
      path.resolve(outPath),
    ],
    { label: "verify-video-frames", allowFailure: true },
  );
  if (res.status !== 0) {
    throw new Error(
      `Unable to verify assembled video duration via ffprobe: ${(res.stderr || "").slice(-300)}`,
    );
  }
  const parsed = JSON.parse(res.stdout || "{}") as {
    streams?: Array<{ nb_frames?: string; duration?: string }>;
    format?: { duration?: string };
  };
  const stream = parsed.streams?.[0];
  const nbFramesRaw = stream?.nb_frames ? Number(stream.nb_frames) : NaN;
  const durationRaw = Number(stream?.duration ?? parsed.format?.duration ?? NaN);
  const frames =
    Number.isFinite(nbFramesRaw) && nbFramesRaw > 0
      ? Math.round(nbFramesRaw)
      : Number.isFinite(durationRaw) && durationRaw > 0
        ? Math.round(durationRaw * fps)
        : 0;

  if (frames <= 0) {
    throw new Error("Unable to determine assembled video frame count from ffprobe output");
  }
  const actualSeconds = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : frames / fps;
  if (actualSeconds < expectedSeconds - 2 / fps) {
    throw new Error(
      `Assembled video duration (${actualSeconds.toFixed(2)}s) is shorter than expected (${expectedSeconds.toFixed(2)}s).`,
    );
  }
  return frames;
}

function buildSubtitleStreamFromImages(
  cues: AssembleSubtitleImageCue[],
  aspect: AspectRatio,
  fps: number,
  totalSeconds: number,
  workDir: string,
  inputIndex: number,
): { inputs: string[]; filter: string } {
  const [W, H] = DIMENSIONS[aspect];
  const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
  const totalFrames = Math.max(1, Math.round(totalSeconds * fps));

  interface SegSpec {
    input: string[];
    chain: string;
  }

  const segs: SegSpec[] = [];
  let cursor = 0;

  const pushGap = (gapFrames: number): void => {
    segs.push({
      input: [
        "-f",
        "lavfi",
        "-t",
        f3(gapFrames / fps),
        "-i",
        `color=c=black@0.0:s=${W}x${H}:r=${fps},format=rgba`,
      ],
      chain: "format=rgba,setsar=1",
    });
    cursor += gapFrames;
  };

  for (let i = 0; i < sorted.length; i++) {
    const cue = sorted[i];
    const nextStart = sorted[i + 1]?.startSec ?? cue.endSec + 0.3;
    const holdUntil = Math.min(nextStart, cue.endSec + 0.35);
    const from = Math.max(cursor, Math.round(cue.startSec * fps));
    const to = Math.min(totalFrames, Math.round(holdUntil * fps));
    if (to <= from) continue;
    if (from > cursor) pushGap(from - cursor);

    const frames = to - from;
    const durSec = frames / fps;
    const fade = Math.min(0.25, durSec / 2);
    segs.push({
      input: ["-loop", "1", "-framerate", String(fps), "-t", f3(durSec), "-i", cue.path],
      chain:
        `format=rgba,setsar=1,fade=t=in:st=0:d=${f3(fade)}:alpha=1,` +
        `fade=t=out:st=${f3(Math.max(0, durSec - fade))}:d=${f3(fade)}:alpha=1`,
    });
    cursor = to;
  }

  if (cursor < totalFrames) {
    pushGap(totalFrames - cursor);
  }

  const batchFiles: string[] = [];
  for (let b = 0; b < segs.length; b += SUBTITLE_BATCH_SIZE) {
    const batch = segs.slice(b, b + SUBTITLE_BATCH_SIZE);
    const lines = batch.map((seg, k) => `[${k}:v]${seg.chain}[s${k}]`);
    const concatLine = `${batch.map((_, k) => `[s${k}]`).join("")}concat=n=${batch.length}:v=1:a=0[subs]`;
    const scriptPath = path.join(workDir, `subs-batch-${batchFiles.length}.ffscript`);
    fs.writeFileSync(scriptPath, [...lines, concatLine].join(";\n"), "utf8");

    const clipOut = path.join(workDir, `subs-part-${String(batchFiles.length).padStart(3, "0")}.mov`);
    runFfmpeg(
      [
        ...batch.flatMap((seg) => seg.input),
        getFfmpegFilterScriptFlag(),
        scriptPath,
        "-map",
        "[subs]",
        "-c:v",
        "qtrle",
        "-pix_fmt",
        "argb",
        clipOut,
      ],
      { label: `subtitle-batch-${batchFiles.length}` },
    );
    batchFiles.push(clipOut);
  }

  const listPath = path.join(workDir, "subs-concat.txt");
  fs.writeFileSync(listPath, batchFiles.map(formatConcatListEntry).join("\n"), "utf8");

  return {
    inputs: buildConcatDemuxerArgs(listPath),
    filter: `[${inputIndex}:v]format=rgba[subs]`,
  };
}

/**
 * Hardened video assembly pipeline:
 * 1. Strictly validates all clip, voice, SFX, BGM, and subtitle paths stay inside `projectRoot`.
 * 2. Mixes voice + SFX tracks using batched `amix` and filter-script files.
 * 3. Loops and ducks BGM against speech spans, then targets EBU R128 loudness (-16 LUFS / -1.5 dBTP).
 * 4. Joins video clips via hardened `-protocol_whitelist file,pipe` concat or xfade transitions.
 * 5. Overlays optional subtitles, applies post-fx, writes configurable metadata, and verifies frame count.
 */
export function assembleVideo(options: AssembleVideoOptions): AssembleVideoResult {
  if (!options.clips || options.clips.length === 0) {
    throw new Error("assembleVideo requires at least one clip");
  }

  const allowedRoots = [options.projectRoot, ...(options.extraAllowedRoots ?? [])];

  // Security validation (P0): verify EVERY external file path before touching FFmpeg.
  const validatedClips = options.clips.map((clip, i) => {
    const safePath = assertPathWithinRoot(clip.path, allowedRoots, `clip[${i}]`);
    if (!fs.existsSync(safePath)) {
      throw new Error(`Clip file not found: ${safePath}`);
    }
    return { path: safePath, seconds: clip.seconds };
  });

  const validatedVoice: MixTrackInput[] = (options.voiceTracks ?? []).map((track, i) => {
    const safePath = assertPathWithinRoot(track.path, allowedRoots, `voiceTrack[${i}]`);
    if (!fs.existsSync(safePath)) {
      throw new Error(`Voice audio file not found: ${safePath}`);
    }
    return { ...track, path: safePath };
  });

  const validatedBgmPath = options.bgm?.path
    ? assertPathWithinRoot(options.bgm.path, allowedRoots, "bgm.path")
    : undefined;
  if (validatedBgmPath && !fs.existsSync(validatedBgmPath)) {
    throw new Error(`BGM file not found: ${validatedBgmPath}`);
  }

  const validatedSubtitleImages = (options.subtitleImages ?? []).map((cue, i) => {
    const safePath = assertPathWithinRoot(cue.path, allowedRoots, `subtitleImages[${i}]`);
    if (!fs.existsSync(safePath)) {
      throw new Error(`Subtitle image not found: ${safePath}`);
    }
    return { ...cue, path: safePath };
  });

  const validatedSubtitleVideo = options.subtitleVideoPath
    ? assertPathWithinRoot(options.subtitleVideoPath, allowedRoots, "subtitleVideoPath")
    : undefined;
  if (validatedSubtitleVideo && !fs.existsSync(validatedSubtitleVideo)) {
    throw new Error(`Subtitle video not found: ${validatedSubtitleVideo}`);
  }

  const safeOutputPath = assertPathWithinRoot(options.outputPath, allowedRoots, "outputPath");
  fs.mkdirSync(path.dirname(safeOutputPath), { recursive: true });

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-assemble-"));
  const crf = options.crf ?? 18;
  const preset = options.x264Preset ?? "veryfast";
  const targetLufs = options.targetLufs ?? DEFAULT_TARGET_LUFS;
  const truePeakDb = options.truePeakDb ?? DEFAULT_TRUE_PEAK_DBTP;

  try {
    // 1. Prepare SFX tracks (validate user-provided SFX paths or synthesize MIT preset)
    const sfxTracks: MixTrackInput[] = [];
    const synthesizedCache = new Map<string, string>();
    for (let i = 0; i < (options.sfxCues ?? []).length; i++) {
      const cue = options.sfxCues![i];
      let sfxPath: string;
      if (cue.path) {
        sfxPath = assertPathWithinRoot(cue.path, allowedRoots, `sfxCues[${i}].path`);
        if (!fs.existsSync(sfxPath)) {
          throw new Error(`SFX file not found: ${sfxPath}`);
        }
      } else {
        const cached = synthesizedCache.get(cue.id);
        if (cached) {
          sfxPath = cached;
        } else {
          sfxPath = path.join(workDir, `sfx-${cue.id}.wav`);
          synthesizeSfxPreset(cue.id, sfxPath);
          synthesizedCache.set(cue.id, sfxPath);
        }
      }
      sfxTracks.push({
        path: sfxPath,
        startSec: Math.max(0, cue.at),
        volumeDb: cue.volumeDb,
      });
    }

    // 2. Mix voice + SFX using batched amix (writes filter graphs to script files)
    const foregroundAudio = path.join(workDir, "foreground.wav");
    mixAudioTracksBatched(
      [...validatedVoice, ...sfxTracks],
      foregroundAudio,
      options.totalSeconds,
      { workDir, sampleRate: 48000, channels: 2 },
    );

    // 3. Optional BGM mixing with speech ducking and smooth pause recovery
    let mixedAudio = foregroundAudio;
    if (validatedBgmPath && options.bgm) {
      const voiceLufs = measureLoudnessLufs(foregroundAudio) ?? targetLufs;
      const duckDb = options.bgm.duckDb ?? DEFAULT_BGM_SPEECH_GAP_DB;
      const recoveryDb = options.bgm.pauseRecoveryDb ?? DEFAULT_BGM_PAUSE_RECOVERY_DB;
      const bgmBaseLufs =
        options.bgm.volumeDb !== undefined
          ? voiceLufs + options.bgm.volumeDb
          : voiceLufs - duckDb + recoveryDb;

      // Merge nearby speech spans so BGM does not pump excessively between sentences
      const mergedSpans: Array<[number, number]> = [];
      for (const span of [...(options.speechSpans ?? [])].sort((a, b) => a.startSec - b.startSec)) {
        const last = mergedSpans.at(-1);
        if (last && span.startSec - last[1] < DEFAULT_BGM_MERGE_GAP_SEC) {
          last[1] = Math.max(last[1], span.endSec);
        } else {
          mergedSpans.push([span.startSec, span.endSec]);
        }
      }

      const terms = mergedSpans.map(
        ([a, b]) =>
          `clip((t-(${f3(Math.max(0, a - 0.3))}))/0.2,0,1)*clip((${f3(b + 0.8)}-t)/0.6,0,1)`,
      );
      const duckExpr = terms.length > 0 ? terms.reduce((acc, term) => `max(${acc},${term})`) : "0";
      const fadeInExpr = `min(1,t/${DEFAULT_BGM_FADE_IN_SEC})`;
      const fadeOutExpr = `min(1,max(0,(${f3(options.totalSeconds)}-t)/${DEFAULT_BGM_FADE_OUT_SEC}))`;
      const bgmFilter =
        `[1:a]atrim=end=${f3(options.totalSeconds)},` +
        `loudnorm=I=${bgmBaseLufs.toFixed(1)}:TP=-2.0:LRA=11,aresample=48000,` +
        `volume='pow(10,-${recoveryDb}*${duckExpr}/20)*${fadeInExpr}*${fadeOutExpr}':eval=frame[bgm];\n` +
        `[0:a][bgm]amix=inputs=2:duration=first:normalize=0[a]`;

      const bgmScript = path.join(workDir, "bgm-duck.ffscript");
      fs.writeFileSync(bgmScript, bgmFilter, "utf8");

      mixedAudio = path.join(workDir, "voice-with-bgm.wav");
      runFfmpeg(
        [
          "-i",
          foregroundAudio,
          "-stream_loop",
          "-1",
          "-i",
          validatedBgmPath,
          getFfmpegFilterScriptFlag(),
          bgmScript,
          "-map",
          "[a]",
          "-ar",
          "48000",
          "-ac",
          "2",
          "-c:a",
          "pcm_s16le",
          mixedAudio,
        ],
        { label: "mix-bgm" },
      );
    }

    // 4. Compute final loudness adjustment (target -16 LUFS / -1.5 dBTP via Remotion-supported loudnorm)
    const measuredLufs = measureLoudnessLufs(mixedAudio);
    const appliedGainDb =
      measuredLufs !== null && Math.abs(targetLufs - measuredLufs) >= 0.3
        ? targetLufs - measuredLufs
        : 0;

    // 5. Video stream: xfade transitions or hardened concat demuxer
    let videoInputArgs: string[];
    const hasTransitions =
      Boolean(options.transitionPostFx) &&
      validatedClips.length > 1 &&
      validatedClips.every((c) => typeof c.seconds === "number" && c.seconds > 0);

    if (hasTransitions && options.transitionPostFx) {
      const timings: ClipTiming[] = validatedClips.map((c) => ({
        file: c.path,
        seconds: Math.round((c.seconds as number) * options.fps) / options.fps,
      }));
      const joinedPath = joinClipsWithTransitions(timings, options.transitionPostFx, {
        fps: options.fps,
        totalSeconds: options.totalSeconds,
        workDir,
        crf,
        preset,
        libraryEffectsDir: options.libraryEffectsDir,
      });
      videoInputArgs = ["-i", joinedPath];
    } else if (validatedClips.length === 1) {
      videoInputArgs = ["-i", validatedClips[0].path];
    } else {
      const concatListPath = path.join(workDir, "clips-concat.txt");
      fs.writeFileSync(
        concatListPath,
        validatedClips.map((c) => formatConcatListEntry(c.path)).join("\n"),
        "utf8",
      );
      videoInputArgs = buildConcatDemuxerArgs(concatListPath);
    }

    // 6. Optional subtitle overlay
    let subtitleInputArgs: string[] = [];
    let subtitleFilter: string | null = null;
    if (validatedSubtitleVideo) {
      subtitleInputArgs = ["-c:v", "libvpx", "-i", validatedSubtitleVideo];
      subtitleFilter = "[2:v]format=yuva420p[subs]";
    } else if (validatedSubtitleImages.length > 0) {
      const built = buildSubtitleStreamFromImages(
        validatedSubtitleImages,
        options.aspect,
        options.fps,
        options.totalSeconds,
        workDir,
        2,
      );
      subtitleInputArgs = built.inputs;
      subtitleFilter = built.filter;
    }

    // 7. Build final filter_complex script (simple post-fx + subtitle overlay + audio loudness)
    const postFxChain =
      !hasTransitions && options.simplePostFx && options.simplePostFx.length > 0
        ? options.simplePostFx
            .map((fx) => SIMPLE_POST_FX_FILTERS[fx])
            .filter(Boolean)
            .join(",")
        : "";

    let videoGraph: string;
    if (subtitleFilter) {
      const baseChain = postFxChain ? `[0:v]${postFxChain}[vbase]` : "[0:v]null[vbase]";
      videoGraph = `${baseChain};\n${subtitleFilter};\n[vbase][subs]overlay=0:0:format=auto,format=yuv420p[v]`;
    } else if (postFxChain) {
      videoGraph = `[0:v]${postFxChain},format=yuv420p[v]`;
    } else {
      videoGraph = "[0:v]format=yuv420p[v]";
    }

    const audioGraph =
      measuredLufs !== null
        ? `[1:a]loudnorm=I=${targetLufs.toFixed(1)}:TP=${truePeakDb.toFixed(1)}:LRA=11.0[a]`
        : "[1:a]acopy[a]";
    const finalScript = path.join(workDir, "assemble-final.ffscript");
    fs.writeFileSync(finalScript, `${videoGraph};\n${audioGraph}`, "utf8");

    const metadataArgs = buildMetadataArgs(options.metadata);

    runFfmpeg(
      [
        ...videoInputArgs,
        "-i",
        mixedAudio,
        ...subtitleInputArgs,
        getFfmpegFilterScriptFlag(),
        finalScript,
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-c:v",
        "libx264",
        "-crf",
        String(crf),
        "-preset",
        preset,
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-t",
        f3(options.totalSeconds),
        "-movflags",
        "+faststart",
        ...metadataArgs,
        safeOutputPath,
      ],
      { label: "assemble-final" },
    );

    const verifiedFrames = verifyVideoDuration(safeOutputPath, options.fps, options.totalSeconds);

    return {
      outputPath: safeOutputPath,
      totalSeconds: options.totalSeconds,
      totalFrames: verifiedFrames,
      loudnessLufs: measuredLufs === null ? null : Math.round((measuredLufs + appliedGainDb) * 100) / 100,
      appliedGainDb: Math.round(appliedGainDb * 100) / 100,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
