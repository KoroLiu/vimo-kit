import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  RhythmConfigSchema,
  TimelineSchema,
  type AudioTrackItem,
  type EnergyValley,
  type Language,
  type RhythmConfig,
  type ShotSpan,
  type SubtitleSpan,
  type Timeline,
} from "@vimo-kit/schema";
import { probeAudioDuration } from "../ffmpeg/index.js";
import { normalizeAudioToPcm16MonoWav } from "./normalize.js";

const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const LATIN_WORD_RE = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
const PAUSE_PUNCT_RE = /[,;:!?.\u3001\u3002\uff0c\uff1b\uff1a\uff01\uff1f]/g;
const SPOKEN_RE = /[\p{L}\p{N}]/u;

export const DEFAULT_CJK_CHARS_PER_SEC = 4.2;
export const DEFAULT_LATIN_WORDS_PER_SEC = 2.6;

export function resolveRhythm(patch?: Partial<RhythmConfig>): RhythmConfig {
  return RhythmConfigSchema.parse(patch ?? {});
}

export function hasSpokenWords(text: string): boolean {
  return SPOKEN_RE.test(text);
}

export interface BilingualTextStats {
  cjkChars: number;
  latinWords: number;
  pausePunct: number;
  dominantLanguage: Language;
}

export function analyzeBilingualText(text: string): BilingualTextStats {
  const cjkMatches = text.match(CJK_CHAR_RE);
  const cjkChars = cjkMatches ? cjkMatches.length : 0;
  const withoutCjk = text.replace(CJK_CHAR_RE, " ");
  const latinMatches = withoutCjk.match(LATIN_WORD_RE);
  const latinWords = latinMatches ? latinMatches.length : 0;
  const punctMatches = text.match(PAUSE_PUNCT_RE);
  const pausePunct = punctMatches ? punctMatches.length : 0;
  const dominantLanguage: Language = cjkChars > latinWords * 1.2 ? "zh" : "en";
  return { cjkChars, latinWords, pausePunct, dominantLanguage };
}

/**
 * Bilingual speech duration estimator:
 * - CJK characters at ~4.2 chars/sec (or `rhythm.secondsPerCharZh`)
 * - Latin words at ~2.6 words/sec (or `rhythm.secondsPerWordEn`)
 * - Small punctuation breath weight
 * Never applies Chinese character-only heuristics to English text!
 */
export function estimateLineDurationSec(
  text: string,
  options?: {
    rhythm?: Partial<RhythmConfig>;
    charsPerSecondZh?: number;
    wordsPerSecondEn?: number;
  },
): number {
  const rhythm = resolveRhythm(options?.rhythm);
  const secPerZh = options?.charsPerSecondZh
    ? 1 / options.charsPerSecondZh
    : rhythm.secondsPerCharZh ?? 1 / DEFAULT_CJK_CHARS_PER_SEC;
  const secPerEn = options?.wordsPerSecondEn
    ? 1 / options.wordsPerSecondEn
    : rhythm.secondsPerWordEn ?? 1 / DEFAULT_LATIN_WORDS_PER_SEC;

  const stats = analyzeBilingualText(text);
  const speechSec =
    stats.cjkChars * secPerZh +
    stats.latinWords * secPerEn +
    stats.pausePunct * 0.08;

  return round3(Math.max(0.45, speechSec));
}

export function computeLineWeight(text: string): number {
  const stats = analyzeBilingualText(text);
  // Express weight in comparable speech seconds so mixed EN/ZH lines distribute proportionally.
  const weight =
    stats.cjkChars / DEFAULT_CJK_CHARS_PER_SEC +
    stats.latinWords / DEFAULT_LATIN_WORDS_PER_SEC +
    stats.pausePunct * 0.1;
  return Math.max(0.35, weight);
}

export function estimateProjectSeconds(
  sceneLines: string[][],
  rhythmPatch?: Partial<RhythmConfig>,
): number {
  const rhythm = resolveRhythm(rhythmPatch);
  let total = rhythm.outroTail;
  for (let i = 0; i < sceneLines.length; i++) {
    const lines = sceneLines[i] ?? [];
    total += (i === 0 ? rhythm.openingLead : rhythm.shotLead) + rhythm.shotTail;
    total += Math.max(0, lines.length - 1) * rhythm.sentenceGap;
    for (const line of lines) {
      total += estimateLineDurationSec(line, { rhythm });
    }
  }
  return round3(total);
}

export interface PcmEnergiesResult {
  energies: number[];
  windowSec: number;
  sampleRate: number;
  durationSec: number;
}

/**
 * Reads a 16-bit PCM RIFF/WAVE buffer and computes mean absolute amplitude per window.
 */
export function readPcm16WavEnergies(wav: Buffer, frameMs = 20): PcmEnergiesResult {
  if (
    wav.length < 44 ||
    wav.toString("ascii", 0, 4) !== "RIFF" ||
    wav.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return { energies: [], windowSec: frameMs / 1000, sampleRate: 0, durationSec: 0 };
  }

  let offset = 12;
  let fmtOffset = -1;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= wav.length) {
    const chunkId = wav.toString("ascii", offset, offset + 4);
    const chunkSize = wav.readUInt32LE(offset + 4);
    if (chunkId === "fmt " && offset + 8 + 16 <= wav.length) {
      fmtOffset = offset + 8;
    } else if (chunkId === "data") {
      dataOffset = offset + 8;
      dataSize =
        chunkSize === 0 || dataOffset + chunkSize > wav.length
          ? wav.length - dataOffset
          : chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (fmtOffset < 0 || dataOffset < 0) {
    return { energies: [], windowSec: frameMs / 1000, sampleRate: 0, durationSec: 0 };
  }

  const audioFormat = wav.readUInt16LE(fmtOffset);
  const channels = wav.readUInt16LE(fmtOffset + 2);
  const sampleRate = wav.readUInt32LE(fmtOffset + 4);
  const bitsPerSample = wav.readUInt16LE(fmtOffset + 14);

  if (audioFormat !== 1 || bitsPerSample !== 16 || channels <= 0 || sampleRate <= 0) {
    return { energies: [], windowSec: frameMs / 1000, sampleRate: 0, durationSec: 0 };
  }

  const bytesPerFrame = channels * 2;
  const totalFrames = Math.floor(dataSize / bytesPerFrame);
  const winSamples = Math.max(1, Math.round((sampleRate * frameMs) / 1000));
  const energies: number[] = [];

  for (let startFrame = 0; startFrame < totalFrames; startFrame += winSamples) {
    const endFrame = Math.min(totalFrames, startFrame + winSamples);
    const count = endFrame - startFrame;
    if (count <= 0) break;
    let sum = 0;
    for (let f = startFrame; f < endFrame; f++) {
      const sample = wav.readInt16LE(dataOffset + f * bytesPerFrame);
      sum += Math.abs(sample);
    }
    energies.push(sum / count);
  }

  return {
    energies,
    windowSec: winSamples / sampleRate,
    sampleRate,
    durationSec: totalFrames / sampleRate,
  };
}

export interface EnergyValleyDetection {
  valleys: EnergyValley[];
  speechMedianEnergy: number;
  quietThreshold: number;
  energies: number[];
  windowSec: number;
}

export function detectEnergyValleys(wav: Buffer, frameMs = 20): EnergyValleyDetection {
  const { energies, windowSec } = readPcm16WavEnergies(wav, frameMs);
  const nonzero = energies.filter((e) => e > 0).sort((a, b) => a - b);
  if (nonzero.length === 0) {
    return {
      valleys: [],
      speechMedianEnergy: 0,
      quietThreshold: 120,
      energies,
      windowSec,
    };
  }

  const speechMedianEnergy = nonzero[Math.floor(nonzero.length / 2)] ?? 0;
  const quietThreshold = Math.max(120, speechMedianEnergy * 0.16);
  const valleys: EnergyValley[] = [];

  let i = 0;
  while (i < energies.length) {
    if (energies[i] <= quietThreshold) {
      let j = i;
      while (j < energies.length && energies[j] <= quietThreshold) {
        j++;
      }
      const durationSec = (j - i) * windowSec;
      if (durationSec >= 0.04) {
        const centerSec = ((i + j) / 2) * windowSec;
        let sum = 0;
        for (let k = i; k < j; k++) sum += energies[k];
        const avgEnergy = sum / (j - i);
        valleys.push({
          centerSec: round3(centerSec),
          durationSec: round3(durationSec),
          avgEnergy: round3(avgEnergy),
        });
      }
      i = j;
    } else {
      i++;
    }
  }

  return { valleys, speechMedianEnergy, quietThreshold, energies, windowSec };
}

export interface SentenceAlignmentResult {
  spans: Array<[number, number]>;
  valleys: EnergyValley[];
  durationSec: number;
  usedEnergyValleys: boolean;
}

/**
 * Aligns lines against a PCM16 mono WAV buffer using weighted target anchors + energy-valley snapping.
 */
export function alignSentencesOnPcmWav(
  wav: Buffer,
  lines: string[],
  totalSeconds: number,
  frameMs = 20,
): SentenceAlignmentResult {
  const n = lines.length;
  const total = round3(Math.max(0, totalSeconds));
  if (n === 0) {
    return { spans: [], valleys: [], durationSec: total, usedEnergyValleys: false };
  }
  if (n === 1) {
    const det = detectEnergyValleys(wav, frameMs);
    return {
      spans: [[0, total]],
      valleys: det.valleys,
      durationSec: total,
      usedEnergyValleys: det.valleys.length > 0,
    };
  }

  const weights = lines.map(computeLineWeight);
  const sumW = weights.reduce((a, b) => a + b, 0);
  const targets: number[] = [];
  let acc = 0;
  for (let i = 0; i < weights.length - 1; i++) {
    acc += weights[i];
    targets.push((total * acc) / sumW);
  }

  const det = detectEnergyValleys(wav, frameMs);
  const { valleys, speechMedianEnergy, quietThreshold, energies, windowSec } = det;

  let cuts: number[];
  let usedEnergyValleys = false;

  if (speechMedianEnergy <= 0 || energies.length < n * 4) {
    cuts = targets;
  } else {
    usedEnergyValleys = true;
    const radius = Math.max(0.45, total * 0.22);
    const minGap = Math.min(0.25, total / (n * 2.5));
    cuts = [];
    let prev = 0;

    for (let idx = 0; idx < targets.length; idx++) {
      const target = targets[idx];
      const remain = n - 1 - idx;
      const lo = Math.max(prev + minGap, target - radius);
      const hi = Math.min(total - remain * minGap, target + radius);
      let cut: number;

      if (lo >= hi) {
        cut = Math.min(total - remain * minGap, Math.max(prev + minGap, target));
      } else {
        const candidates = valleys.filter((v) => v.centerSec >= lo && v.centerSec <= hi);
        if (candidates.length > 0) {
          let best = candidates[0];
          let bestScore = Number.POSITIVE_INFINITY;
          for (const v of candidates) {
            const dist = Math.abs(v.centerSec - target) / radius;
            const depth = v.avgEnergy / Math.max(quietThreshold, 1);
            const bonus = Math.min(0.4, v.durationSec * 0.8);
            const score = dist * 0.9 + depth * 0.4 - bonus;
            if (score < bestScore) {
              bestScore = score;
              best = v;
            }
          }
          cut = best.centerSec;
        } else {
          const wLo = Math.max(0, Math.floor(lo / windowSec));
          const wHi = Math.min(energies.length - 1, Math.floor(hi / windowSec));
          if (wLo <= wHi) {
            let bestK = wLo;
            let bestScore = Number.POSITIVE_INFINITY;
            for (let k = wLo; k <= wHi; k++) {
              const tCenter = (k + 0.5) * windowSec;
              const score =
                energies[k] / Math.max(speechMedianEnergy, 1) +
                (0.6 * Math.abs(tCenter - target)) / radius;
              if (score < bestScore) {
                bestScore = score;
                bestK = k;
              }
            }
            cut = (bestK + 0.5) * windowSec;
          } else {
            cut = target;
          }
        }
      }

      cut = round3(Math.min(total - remain * minGap, Math.max(prev + minGap, cut)));
      cuts.push(cut);
      prev = cut;
    }
  }

  const bounds = [0, ...cuts.map(round3), total];
  const spans: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    spans.push([bounds[i], bounds[i + 1]]);
  }

  return { spans, valleys, durationSec: total, usedEnergyValleys };
}

/**
 * Always normalizes any input audio file to `pcm_s16le` mono 16kHz WAV via ffmpeg
 * before running energy-valley detection so MP3/OGG/M4A/float-WAV never silently degrade.
 */
export function alignSentencesToAudioFile(
  audioPath: string,
  lines: string[],
  options?: { totalSeconds?: number; frameMs?: number },
): SentenceAlignmentResult {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-align-"));
  try {
    const normalizedWav = path.join(workDir, "normalized.wav");
    normalizeAudioToPcm16MonoWav(audioPath, normalizedWav);
    const wavBuf = fs.readFileSync(normalizedWav);
    const probed = readPcm16WavEnergies(wavBuf, options?.frameMs ?? 20).durationSec;
    const durationSec =
      options?.totalSeconds && options.totalSeconds > 0
        ? options.totalSeconds
        : probed > 0
          ? probed
          : probeAudioDuration(normalizedWav);
    return alignSentencesOnPcmWav(wavBuf, lines, durationSec, options?.frameMs ?? 20);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

export interface TimelineShotInput {
  shotId: string;
  lines: Array<{
    text: string;
    highlight?: string[];
    durationSec?: number;
  }>;
  audioPath?: string;
  audioDurationSec?: number;
  minSeconds?: number;
  sfx?: Array<{
    id: string;
    at: number;
    path?: string;
    volumeDb?: number;
  }>;
}

export interface BuildTimelineOptions {
  shots: TimelineShotInput[];
  fps?: number;
  language?: Language;
  rhythm?: Partial<RhythmConfig>;
  bgm?: {
    path: string;
    volumeDb?: number;
  };
}

/**
 * Builds an exact integer-frame Timeline matching `@vimo-kit/schema`.
 * Every shot's startFrame / endFrame / durationFrames are exact integers so concatenated clips
 * never drift against voiceover or subtitles.
 */
export function buildTimeline(options: BuildTimelineOptions): Timeline {
  const fps = options.fps ?? 30;
  const language: Language = options.language ?? "en";
  const rhythm = resolveRhythm(options.rhythm);

  interface RawShotTiming {
    shotId: string;
    index: number;
    rawStartSec: number;
    rawEndSec: number;
    audioStartSec?: number;
    audioPath?: string;
    audioDurationSec?: number;
    valleys?: EnergyValley[];
    rawSubtitles: Array<{
      text: string;
      startSec: number;
      endSec: number;
      highlight?: string[];
    }>;
    sfx?: TimelineShotInput["sfx"];
  }

  const rawShots: RawShotTiming[] = [];
  let cursor = 0;

  for (let i = 0; i < options.shots.length; i++) {
    const shot = options.shots[i];
    const startSec = cursor;
    const lead = i === 0 ? rhythm.openingLead : rhythm.shotLead;
    const tail = rhythm.shotTail;
    const texts = shot.lines.map((l) => l.text);

    if (shot.audioPath && fs.existsSync(shot.audioPath)) {
      const aligned = alignSentencesToAudioFile(shot.audioPath, texts, {
        totalSeconds: shot.audioDurationSec,
      });
      const audioStart = round3(startSec + lead);
      const speechDur = Math.max(0.2, aligned.durationSec);
      const rawSubtitles = shot.lines.map((line, idx) => {
        const [relStart, relEnd] = aligned.spans[idx] ?? [0, speechDur];
        return {
          text: line.text,
          startSec: round3(audioStart + relStart),
          endSec: round3(audioStart + relEnd),
          highlight: line.highlight,
        };
      });
      const contentEnd = audioStart + speechDur + tail;
      const minEnd = shot.minSeconds ? startSec + shot.minSeconds : 0;
      const endSec = Math.max(contentEnd, minEnd);
      rawShots.push({
        shotId: shot.shotId,
        index: i,
        rawStartSec: startSec,
        rawEndSec: endSec,
        audioStartSec: audioStart,
        audioPath: shot.audioPath,
        audioDurationSec: speechDur,
        valleys: aligned.valleys,
        rawSubtitles,
        sfx: shot.sfx,
      });
      cursor = endSec;
    } else {
      let t = startSec + lead;
      const audioStart = round3(t);
      const rawSubtitles: RawShotTiming["rawSubtitles"] = [];
      for (let j = 0; j < shot.lines.length; j++) {
        const line = shot.lines[j];
        const dur =
          line.durationSec && line.durationSec > 0
            ? line.durationSec
            : estimateLineDurationSec(line.text, { rhythm });
        rawSubtitles.push({
          text: line.text,
          startSec: round3(t),
          endSec: round3(t + dur),
          highlight: line.highlight,
        });
        t += dur + (j < shot.lines.length - 1 ? rhythm.sentenceGap : 0);
      }
      const contentEnd = t + tail;
      const minEnd = shot.minSeconds ? startSec + shot.minSeconds : 0;
      const endSec = Math.max(contentEnd, minEnd, startSec + 1 / fps);
      rawShots.push({
        shotId: shot.shotId,
        index: i,
        rawStartSec: startSec,
        rawEndSec: endSec,
        audioStartSec: shot.lines.length > 0 ? audioStart : undefined,
        rawSubtitles,
        sfx: shot.sfx,
      });
      cursor = endSec;
    }
  }

  // Convert shot boundaries to monotonic integer frames, adding outroTail to the final shot.
  const boundaryFrames: number[] = [];
  for (let i = 0; i < rawShots.length; i++) {
    const proposed = Math.round(rawShots[i].rawStartSec * fps);
    if (i === 0) {
      boundaryFrames.push(0);
    } else {
      boundaryFrames.push(Math.max(boundaryFrames[i - 1] + 1, proposed));
    }
  }
  const finalEndRaw = cursor + rhythm.outroTail;
  const lastStart = boundaryFrames.length > 0 ? boundaryFrames[boundaryFrames.length - 1] : 0;
  const totalFrames = Math.max(lastStart + 1, Math.round(finalEndRaw * fps));
  boundaryFrames.push(totalFrames);

  const shotSpans: ShotSpan[] = [];
  const allSubtitles: SubtitleSpan[] = [];
  const audioTracks: AudioTrackItem[] = [];

  for (let i = 0; i < rawShots.length; i++) {
    const raw = rawShots[i];
    const startFrame = boundaryFrames[i];
    const endFrame = boundaryFrames[i + 1];
    const durationFrames = endFrame - startFrame;
    const startSec = startFrame / fps;
    const durationSec = durationFrames / fps;

    const frameShiftSec = startSec - raw.rawStartSec;

    const subtitles: SubtitleSpan[] = raw.rawSubtitles.map((sub) => {
      const shiftedStart = Math.max(startSec, sub.startSec + frameShiftSec);
      const shiftedEnd = Math.min(endFrame / fps, Math.max(shiftedStart, sub.endSec + frameShiftSec));
      const sFrame = Math.max(startFrame, Math.round(shiftedStart * fps));
      const eFrame = Math.min(endFrame, Math.max(sFrame, Math.round(shiftedEnd * fps)));
      return {
        text: sub.text,
        startSec: round3(sFrame / fps),
        endSec: round3(eFrame / fps),
        startFrame: sFrame,
        endFrame: eFrame,
        ...(sub.highlight && sub.highlight.length > 0 ? { highlight: sub.highlight } : {}),
      };
    });

    allSubtitles.push(...subtitles);

    let audioStartFrame: number | undefined;
    let audioStartSec: number | undefined;
    if (raw.audioStartSec !== undefined) {
      const shifted = Math.max(startSec, raw.audioStartSec + frameShiftSec);
      audioStartFrame = Math.max(startFrame, Math.round(shifted * fps));
      audioStartSec = round3(audioStartFrame / fps);
    }

    if (raw.audioPath && audioStartSec !== undefined && audioStartFrame !== undefined) {
      const durSec = raw.audioDurationSec ?? durationSec;
      audioTracks.push({
        id: `voice-${raw.shotId}`,
        kind: "voice",
        path: raw.audioPath,
        startSec: audioStartSec,
        startFrame: audioStartFrame,
        durationSec: round3(durSec),
        durationFrames: Math.max(1, Math.round(durSec * fps)),
      });
    }

    if (raw.sfx) {
      for (let k = 0; k < raw.sfx.length; k++) {
        const cue = raw.sfx[k];
        if (!cue.path) continue;
        const cueStartSec = round3(startSec + cue.at);
        const cueStartFrame = Math.max(0, Math.round(cueStartSec * fps));
        audioTracks.push({
          id: `sfx-${raw.shotId}-${k}-${cue.id}`,
          kind: "sfx",
          path: cue.path,
          startSec: cueStartSec,
          startFrame: cueStartFrame,
          ...(cue.volumeDb !== undefined ? { volumeDb: cue.volumeDb } : {}),
        });
      }
    }

    shotSpans.push({
      shotId: raw.shotId,
      index: raw.index,
      startFrame,
      endFrame,
      durationFrames,
      startSec,
      durationSec,
      ...(audioStartSec !== undefined ? { audioStartSec } : {}),
      ...(audioStartFrame !== undefined ? { audioStartFrame } : {}),
      ...(raw.audioPath ? { audioPath: raw.audioPath } : {}),
      subtitles,
      ...(raw.valleys && raw.valleys.length > 0 ? { valleys: raw.valleys } : {}),
    });
  }

  if (options.bgm) {
    audioTracks.push({
      id: "bgm-main",
      kind: "bgm",
      path: options.bgm.path,
      startSec: 0,
      startFrame: 0,
      durationSec: totalFrames / fps,
      durationFrames: totalFrames,
      ...(options.bgm.volumeDb !== undefined ? { volumeDb: options.bgm.volumeDb } : {}),
    });
  }

  return TimelineSchema.parse({
    fps,
    totalFrames,
    totalSeconds: totalFrames / fps,
    language,
    shots: shotSpans,
    subtitles: allSubtitles,
    audioTracks,
  });
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
