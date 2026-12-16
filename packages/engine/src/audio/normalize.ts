import fs from "node:fs";
import path from "node:path";
import { runFfmpeg } from "../ffmpeg/index.js";

export const STANDARD_ALIGN_SAMPLE_RATE = 16000;
export const STANDARD_ALIGN_CHANNELS = 1;

/**
 * Normalizes any audio input (MP3, OGG, M4A, float WAV, multi-channel WAV, etc.)
 * into 16-bit signed little-endian mono PCM WAV at 16 kHz (`pcm_s16le`) so energy-valley
 * detection operates on uniform PCM samples and never silently degrades.
 */
export function normalizeAudioToPcm16MonoWav(
  inputPath: string,
  outputPath: string,
  sampleRate = STANDARD_ALIGN_SAMPLE_RATE,
): string {
  const absIn = path.resolve(inputPath);
  const absOut = path.resolve(outputPath);
  if (!fs.existsSync(absIn)) {
    throw new Error(`Input audio file not found: ${absIn}`);
  }
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  runFfmpeg(
    [
      "-i",
      absIn,
      "-vn",
      "-ac",
      String(STANDARD_ALIGN_CHANNELS),
      "-ar",
      String(sampleRate),
      "-c:a",
      "pcm_s16le",
      absOut,
    ],
    { label: "normalize-pcm16-wav" },
  );
  return absOut;
}

/**
 * Generates a deterministic PCM16 mono silent WAV file directly in pure TypeScript
 * (zero external process overhead, exact duration, standard RIFF/WAVE header).
 */
export function writeSilentPcm16Wav(
  outputPath: string,
  durationSec: number,
  sampleRate = STANDARD_ALIGN_SAMPLE_RATE,
): string {
  const clampedSec = Math.max(0.05, Number.isFinite(durationSec) ? durationSec : 1);
  const numSamples = Math.max(1, Math.round(clampedSec * sampleRate));
  const dataSize = numSamples * 2; // 16-bit mono = 2 bytes/sample
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16); // PCM fmt chunk size
  buf.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  buf.writeUInt16LE(1, 22); // NumChannels = 1
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  buf.writeUInt16LE(2, 32); // BlockAlign
  buf.writeUInt16LE(16, 34); // BitsPerSample
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  // Remaining bytes are zero-initialized silence.

  const absOut = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, buf);
  return absOut;
}

/**
 * Checks whether a buffer is already a valid 16-bit PCM mono RIFF/WAVE file.
 */
export function isPcm16MonoWavBuffer(buf: Buffer): boolean {
  if (buf.length < 44) return false;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    return false;
  }
  let offset = 12;
  let audioFormat = -1;
  let channels = -1;
  let bitsPerSample = -1;
  let hasData = false;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt " && offset + 8 + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(offset + 8);
      channels = buf.readUInt16LE(offset + 10);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (id === "data") {
      hasData = true;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  return audioFormat === 1 && channels === 1 && bitsPerSample === 16 && hasData;
}
