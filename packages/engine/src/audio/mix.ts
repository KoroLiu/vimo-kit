import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getFfmpegFilterScriptFlag, runFfmpeg } from "../ffmpeg/index.js";

export const DEFAULT_TARGET_LUFS = -16;
export const DEFAULT_TRUE_PEAK_DBTP = -1.5;
export const DEFAULT_AMIX_BATCH_SIZE = 10;

const f3 = (n: number): string => Number(n).toFixed(3);

export interface MixTrackInput {
  path: string;
  startSec: number;
  volumeDb?: number;
}

export interface BatchedAmixOptions {
  sampleRate?: number;
  channels?: number;
  batchSize?: number;
  workDir?: string;
}

/**
 * Computes approximate integrated loudness (LUFS) directly from a 16-bit PCM WAV buffer
 * in pure Node.js (`-0.691 + 10 * log10(meanSquare)` with `-70` LUFS silence gate).
 * Returns null if the buffer is not PCM16 WAV or is below the silence gate.
 */
export function measurePcm16WavLoudnessLufs(wav: Buffer): number | null {
  if (
    wav.length < 44 ||
    wav.toString("ascii", 0, 4) !== "RIFF" ||
    wav.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }

  let offset = 12;
  let fmtOffset = -1;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= wav.length) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === "fmt " && offset + 8 + 16 <= wav.length) {
      fmtOffset = offset + 8;
    } else if (id === "data") {
      dataOffset = offset + 8;
      dataSize =
        size === 0 || dataOffset + size > wav.length
          ? wav.length - dataOffset
          : size;
      break;
    }
    offset += 8 + size + (size % 2);
  }

  if (fmtOffset < 0 || dataOffset < 0) return null;
  const audioFormat = wav.readUInt16LE(fmtOffset);
  const channels = wav.readUInt16LE(fmtOffset + 2);
  const bitsPerSample = wav.readUInt16LE(fmtOffset + 14);
  if (audioFormat !== 1 || bitsPerSample !== 16 || channels <= 0) return null;

  const totalSamples = Math.floor(dataSize / 2);
  if (totalSamples <= 0) return null;

  let sumSq = 0;
  for (let i = 0; i < totalSamples; i++) {
    const sample = wav.readInt16LE(dataOffset + i * 2) / 32768;
    sumSq += sample * sample;
  }
  const meanSquare = sumSq / totalSamples;
  if (meanSquare <= 0) return null;

  const lufs = -0.691 + 10 * Math.log10(meanSquare);
  return Number.isFinite(lufs) && lufs > -70 ? Math.round(lufs * 100) / 100 : null;
}

/**
 * Measures integrated loudness (LUFS).
 * Reads PCM16 WAV directly in pure Node (zero dependency on `ebur128`, which is omitted
 * from Remotion's minimal bundled ffmpeg). For non-WAV files, falls back to `ebur128`
 * and finally to a temp `pcm_s16le` decode + pure-Node measurement.
 * Returns null if the track is silent (below -70 LUFS).
 */
export function measureLoudnessLufs(filePath: string): number | null {
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) return null;

  // Fast path: pure Node measurement for PCM16 WAV files
  try {
    const buf = fs.readFileSync(absPath);
    if (
      buf.length >= 44 &&
      buf.toString("ascii", 0, 4) === "RIFF" &&
      buf.toString("ascii", 8, 12) === "WAVE"
    ) {
      return measurePcm16WavLoudnessLufs(buf);
    }
  } catch {
    // Fall through to ffmpeg decode
  }

  // Fallback 1: try ebur128 if full ffmpeg is installed
  const res = runFfmpeg(
    ["-nostats", "-i", absPath, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"],
    { label: "measure-loudness", allowFailure: true },
  );
  if (res.status === 0) {
    const matches = [...(res.stderr || "").matchAll(/I:\s+(-?[\d.]+)\s+LUFS/g)];
    if (matches.length > 0) {
      const last = Number(matches[matches.length - 1][1]);
      return Number.isFinite(last) && last > -70 ? last : null;
    }
  }

  // Fallback 2: decode to temp PCM16 WAV (supported by all ffmpeg builds including Remotion)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-lufs-"));
  try {
    const tmpWav = path.join(tmpDir, "decoded.wav");
    const dec = runFfmpeg(
      ["-i", absPath, "-vn", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", tmpWav],
      { label: "decode-for-loudness", allowFailure: true },
    );
    if (dec.status === 0 && fs.existsSync(tmpWav)) {
      return measurePcm16WavLoudnessLufs(fs.readFileSync(tmpWav));
    }
    return null;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Applies EBU R128 loudness normalization (default -16 LUFS / -1.5 dBTP).
 */
export function normalizeLoudness(
  inputPath: string,
  outputPath: string,
  options?: {
    targetLufs?: number;
    truePeakDb?: number;
    lra?: number;
    sampleRate?: number;
  },
): { outputPath: string; measuredBeforeLufs: number | null; targetLufs: number } {
  const targetLufs = options?.targetLufs ?? DEFAULT_TARGET_LUFS;
  const truePeakDb = options?.truePeakDb ?? DEFAULT_TRUE_PEAK_DBTP;
  const lra = options?.lra ?? 11;
  const sampleRate = options?.sampleRate ?? 48000;
  const absIn = path.resolve(inputPath);
  const absOut = path.resolve(outputPath);

  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  const before = measureLoudnessLufs(absIn);

  if (before === null) {
    // Silent input: copy cleanly at target sample rate without boosting noise floor.
    runFfmpeg(
      ["-i", absIn, "-ar", String(sampleRate), "-ac", "2", "-c:a", "pcm_s16le", absOut],
      { label: "copy-silent-audio" },
    );
    return { outputPath: absOut, measuredBeforeLufs: null, targetLufs };
  }

  runFfmpeg(
    [
      "-i",
      absIn,
      "-af",
      `loudnorm=I=${targetLufs.toFixed(1)}:TP=${truePeakDb.toFixed(1)}:LRA=${lra.toFixed(1)}`,
      "-ar",
      String(sampleRate),
      "-ac",
      "2",
      "-c:a",
      "pcm_s16le",
      absOut,
    ],
    { label: "loudnorm" },
  );

  return { outputPath: absOut, measuredBeforeLufs: before, targetLufs };
}

/**
 * Mixes arbitrarily many timed audio tracks into a single stereo WAV using batched `amix`
 * (8-12 tracks per batch) and filter-script files (`-filter_complex_script` / `-/filter_complex`)
 * to avoid Windows command-line length limits and FFmpeg many-input amix stalls.
 */
export function mixAudioTracksBatched(
  tracks: MixTrackInput[],
  outputPath: string,
  totalSeconds: number,
  options?: BatchedAmixOptions,
): string {
  const sampleRate = options?.sampleRate ?? 48000;
  const channels = options?.channels ?? 2;
  const batchSize = Math.max(2, Math.min(12, options?.batchSize ?? DEFAULT_AMIX_BATCH_SIZE));
  const absOut = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  if (tracks.length === 0) {
    runFfmpeg(
      [
        "-f",
        "lavfi",
        "-i",
        `anullsrc=r=${sampleRate}:cl=${channels === 1 ? "mono" : "stereo"}`,
        "-t",
        f3(Math.max(0.05, totalSeconds)),
        "-c:a",
        "pcm_s16le",
        absOut,
      ],
      { label: "generate-silent-bed" },
    );
    return absOut;
  }

  const ownsWork = !options?.workDir;
  const workDir = options?.workDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "vimo-amix-"));
  let stepCounter = 0;

  const mixOneBatch = (items: MixTrackInput[], targetOut: string): void => {
    const inputs = items.flatMap((t) => ["-i", path.resolve(t.path)]);
    const filterLines: string[] = [];
    for (let i = 0; i < items.length; i++) {
      const delayMs = Math.max(0, Math.round(items[i].startSec * 1000));
      const volDb = items[i].volumeDb;
      const vol =
        volDb !== undefined && volDb !== 0
          ? `,volume=${volDb.toFixed(2)}dB`
          : "";
      filterLines.push(
        `[${i}:a]aresample=${sampleRate},adelay=${delayMs}:all=1${vol}[v${i}]`,
      );
    }
    const labels = items.map((_, i) => `[v${i}]`).join("");
    if (items.length === 1) {
      filterLines.push(`[v0]apad,atrim=end=${f3(totalSeconds)}[a]`);
    } else {
      filterLines.push(
        `${labels}amix=inputs=${items.length}:normalize=0:duration=longest,apad,atrim=end=${f3(totalSeconds)}[a]`,
      );
    }

    const scriptPath = path.join(workDir, `amix-${stepCounter++}.ffscript`);
    fs.writeFileSync(scriptPath, filterLines.join(";\n"), "utf8");

    runFfmpeg(
      [
        ...inputs,
        getFfmpegFilterScriptFlag(),
        scriptPath,
        "-map",
        "[a]",
        "-ar",
        String(sampleRate),
        "-ac",
        String(channels),
        "-c:a",
        "pcm_s16le",
        targetOut,
      ],
      { label: `amix-batch-${stepCounter}` },
    );
  };

  try {
    let currentLayer: MixTrackInput[] = tracks;
    while (currentLayer.length > batchSize) {
      const nextLayer: MixTrackInput[] = [];
      for (let i = 0; i < currentLayer.length; i += batchSize) {
        const chunk = currentLayer.slice(i, i + batchSize);
        if (chunk.length === 1) {
          nextLayer.push(chunk[0]);
        } else {
          const intermediate = path.join(workDir, `amix-stage-${stepCounter}.wav`);
          mixOneBatch(chunk, intermediate);
          nextLayer.push({ path: intermediate, startSec: 0 });
        }
      }
      currentLayer = nextLayer;
    }

    mixOneBatch(currentLayer, absOut);
    return absOut;
  } finally {
    if (ownsWork) {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
}

export interface SyntheticSfxSpec {
  id: string;
  description: string;
  durationSec: number;
}

/**
 * Original MIT-licensed procedural SFX presets synthesized in pure TypeScript (44.1 kHz mono PCM16 WAV)
 * with zero dependency on ffmpeg lavfi filters (`aevalsrc`/`anoisesrc`/`highpass`/`afade`/`alimiter`).
 */
export const SYNTHETIC_SFX_PRESETS: Record<string, SyntheticSfxSpec> = {
  rise: {
    id: "rise",
    description: "Soft rising pink-noise whoosh for entrances (0.9s)",
    durationSec: 0.9,
  },
  scan: {
    id: "scan",
    description: "Electronic upward sweep with subtle shimmer (1.5s)",
    durationSec: 1.5,
  },
  slide: {
    id: "slide",
    description: "Crisp glass snap / card click into place (0.25s)",
    durationSec: 0.25,
  },
  check: {
    id: "check",
    description: "Bright confirmation chime (0.45s)",
    durationSec: 0.45,
  },
  riser: {
    id: "riser",
    description: "Tension builder leading into an impact beat (0.7s)",
    durationSec: 0.7,
  },
  shatter: {
    id: "shatter",
    description: "Low-end impact with crystalline glass shards (1.6s)",
    durationSec: 1.6,
  },
  stamp: {
    id: "stamp",
    description: "Heavy rubber stamp thud for verdicts (0.6s)",
    durationSec: 0.6,
  },
};

const SFX_SAMPLE_RATE = 44100;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function applyOnePoleHighpass(samples: Float32Array, cutoffHz: number, sr: number): void {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sr;
  const alpha = rc / (rc + dt);
  let prevIn = 0;
  let prevOut = 0;
  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i];
    const y = alpha * (prevOut + cur - prevIn);
    prevIn = cur;
    prevOut = y;
    samples[i] = y;
  }
}

function applyOnePoleLowpass(samples: Float32Array, cutoffHz: number, sr: number): void {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sr;
  const alpha = dt / (rc + dt);
  let prevOut = 0;
  for (let i = 0; i < samples.length; i++) {
    prevOut = prevOut + alpha * (samples[i] - prevOut);
    samples[i] = prevOut;
  }
}

function softLimit(samples: Float32Array, ceiling = 0.9): void {
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    if (Math.abs(x) > ceiling) {
      samples[i] = Math.sign(x) * (ceiling + (1 - ceiling) * Math.tanh((Math.abs(x) - ceiling) / (1 - ceiling)));
    }
  }
}

function renderSyntheticSfxSamples(presetId: string): Float32Array {
  const sr = SFX_SAMPLE_RATE;
  const twoPi = 2 * Math.PI;

  switch (presetId) {
    case "rise": {
      const dur = 0.9;
      const n = Math.round(dur * sr);
      const out = new Float32Array(n);
      const rand = mulberry32(11);
      // Paul Kellet pink-noise approximation
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < n; i++) {
        const w = rand() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
        out[i] = pink;
      }
      applyOnePoleHighpass(out, 400, sr);
      applyOnePoleLowpass(out, 7000, sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const fadeIn = t < 0.6 ? Math.pow(t / 0.6, 2.2) : 1;
        const fadeOut = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.25) : 1;
        out[i] *= fadeIn * fadeOut * 0.9;
      }
      softLimit(out, 0.9);
      return out;
    }

    case "scan": {
      const dur = 1.5;
      const n = Math.round(dur * sr);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const fadeIn = Math.min(1, t / 0.08);
        const fadeOut = t > 1.2 ? Math.max(0, 1 - (t - 1.2) / 0.3) : 1;
        const base =
          0.16 * Math.sin(twoPi * (300 * t + 260 * t * t)) * (0.6 + 0.4 * Math.sin(twoPi * 14 * t)) +
          0.05 * Math.sin(twoPi * 1800 * t) * (0.5 + 0.5 * Math.sin(twoPi * 28 * t));
        out[i] = base * fadeIn * fadeOut;
      }
      return out;
    }

    case "slide": {
      const dur = 0.25;
      const n = Math.round(dur * sr);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const fadeIn = Math.min(1, t / 0.003);
        const val =
          0.35 * Math.sin(twoPi * 1900 * t) * Math.exp(-38 * t) +
          0.22 * Math.sin(twoPi * 2850 * t) * Math.exp(-30 * t) +
          0.12 * Math.sin(twoPi * 640 * t) * Math.exp(-20 * t);
        out[i] = val * fadeIn;
      }
      return out;
    }

    case "check": {
      const dur = 0.45;
      const n = Math.round(dur * sr);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const fadeIn = Math.min(1, t / 0.004);
        const val =
          0.3 * Math.sin(twoPi * 1320 * t) * Math.exp(-11 * t) +
          0.2 * Math.sin(twoPi * 1980 * t) * Math.exp(-13 * t) +
          0.1 * Math.sin(twoPi * 2640 * t) * Math.exp(-16 * t);
        out[i] = val * fadeIn;
      }
      return out;
    }

    case "riser": {
      const dur = 0.7;
      const n = Math.round(dur * sr);
      const noise = new Float32Array(n);
      const rand = mulberry32(5);
      for (let i = 0; i < n; i++) noise[i] = rand() * 2 - 1;
      applyOnePoleHighpass(noise, 2500, sr);

      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const tone = 0.22 * Math.sin(twoPi * (180 * t + 520 * t * t)) * (t / 0.7);
        const nEnv = t < 0.65 ? Math.pow(t / 0.65, 2.2) : 1;
        const fadeOut = t > 0.66 ? Math.max(0, 1 - (t - 0.66) / 0.04) : 1;
        out[i] = (tone + noise[i] * nEnv * 0.25) * fadeOut;
      }
      softLimit(out, 0.9);
      return out;
    }

    case "shatter": {
      const dur = 1.6;
      const n = Math.round(dur * sr);
      const noise = new Float32Array(n);
      const rand = mulberry32(42);
      for (let i = 0; i < n; i++) noise[i] = rand() * 2 - 1;
      applyOnePoleHighpass(noise, 2200, sr);

      const chimes: Array<[number, number, number, number]> = [
        [0.0, 0.18, 3150, 9],
        [0.07, 0.15, 4420, 8],
        [0.15, 0.13, 5230, 7],
        [0.26, 0.12, 3710, 7],
        [0.38, 0.1, 6080, 8],
        [0.55, 0.08, 4790, 8],
      ];

      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const thud =
          0.9 * Math.sin(twoPi * (62 * t - 18 * t * t)) * Math.exp(-6 * t) +
          0.3 * Math.sin(twoPi * 130 * t) * Math.exp(-14 * t);
        const burst = noise[i] * Math.exp(-5 * t) * 0.7;
        let glass = 0;
        for (const [start, amp, freq, decay] of chimes) {
          if (t > start) {
            const dt = t - start;
            glass += amp * Math.sin(twoPi * freq * dt) * Math.exp(-decay * dt);
          }
        }
        out[i] = thud + burst + glass;
      }
      softLimit(out, 0.9);
      return out;
    }

    case "stamp": {
      const dur = 0.6;
      const n = Math.round(dur * sr);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        out[i] =
          0.95 * Math.sin(twoPi * (95 * t - 35 * t * t)) * Math.exp(-11 * t) +
          0.25 * Math.sin(twoPi * 480 * t) * Math.exp(-40 * t);
      }
      softLimit(out, 0.9);
      return out;
    }

    default:
      throw new Error(
        `Unknown synthetic SFX preset "${presetId}". Available: ${Object.keys(SYNTHETIC_SFX_PRESETS).join(", ")}`,
      );
  }
}

function encodeMonoPcm16Wav(samples: Float32Array, sampleRate: number): Buffer {
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

export function synthesizeSfxPreset(presetId: string, outputPath: string): string {
  if (!SYNTHETIC_SFX_PRESETS[presetId]) {
    throw new Error(
      `Unknown synthetic SFX preset "${presetId}". Available: ${Object.keys(SYNTHETIC_SFX_PRESETS).join(", ")}`,
    );
  }
  const samples = renderSyntheticSfxSamples(presetId);
  const wav = encodeMonoPcm16Wav(samples, SFX_SAMPLE_RATE);
  const absOut = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, wav);
  return absOut;
}
