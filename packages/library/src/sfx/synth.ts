/**
 * Pure TypeScript procedural sound effects synthesizer (MIT original, zero external deps).
 * Generates mono 16-bit PCM WAV buffers using standard Float32Array / Uint8Array.
 */

export const SFX_PRESET_IDS = [
  "rise",
  "scan",
  "slide",
  "check",
  "riser",
  "shatter",
  "stamp",
] as const;

export type SfxPresetId = (typeof SFX_PRESET_IDS)[number];

export interface SfxPresetMeta {
  id: SfxPresetId;
  title: string;
  durationSec: number;
  summary: string;
  mood: string;
  tags: string[];
}

export const SFX_PRESETS: Record<SfxPresetId, SfxPresetMeta> = {
  rise: {
    id: "rise",
    title: "Rise Whoosh",
    durationSec: 0.9,
    summary: "Band-passed pink noise swell for rising objects and fly-ins.",
    mood: "airy",
    tags: ["whoosh", "entrance", "transition", "air"],
  },
  scan: {
    id: "scan",
    title: "Electronic Scan",
    durationSec: 1.5,
    summary: "Rising frequency sweep with tremolo modulation for HUD and inspection scans.",
    mood: "tech",
    tags: ["scan", "hud", "electronic", "sweep"],
  },
  slide: {
    id: "slide",
    title: "Glass Slide Click",
    durationSec: 0.25,
    summary: "Crisp high-frequency glass slide and lock-in click.",
    mood: "crisp",
    tags: ["click", "ui", "card", "snap"],
  },
  check: {
    id: "check",
    title: "Confirm Chime",
    durationSec: 0.45,
    summary: "Harmonic bell chime for checkmarks, matches, and verified steps.",
    mood: "positive",
    tags: ["chime", "confirm", "success", "check"],
  },
  riser: {
    id: "riser",
    title: "Tension Riser",
    durationSec: 0.7,
    summary: "Accelerating pitch sweep layered with bright white-noise build before an impact.",
    mood: "tense",
    tags: ["riser", "build", "anticipation", "impact"],
  },
  shatter: {
    id: "shatter",
    title: "Glass Shatter",
    durationSec: 1.6,
    summary: "Low-end thud, decaying high-pass noise burst, and staggered crystalline chimes.",
    mood: "dramatic",
    tags: ["shatter", "impact", "break", "glass"],
  },
  stamp: {
    id: "stamp",
    title: "Verdict Stamp",
    durationSec: 0.6,
    summary: "Deep percussive thump with crisp transient attack for stamps and final verdicts.",
    mood: "decisive",
    tags: ["stamp", "thump", "verdict", "impact"],
  },
};

const TWO_PI = Math.PI * 2;

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateWhiteNoise(length: number, seed: number): Float32Array {
  const rand = createRng(seed);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = rand() * 2 - 1;
  }
  return out;
}

/** Paul Kellet pink noise approximation. */
function generatePinkNoise(length: number, seed: number): Float32Array {
  const rand = createRng(seed);
  const out = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = rand() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return out;
}

function onePoleHighpass(input: Float32Array, cutoffHz: number, sampleRate: number): Float32Array {
  const out = new Float32Array(input.length);
  const rc = 1 / (TWO_PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  let prevY = 0;
  let prevX = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = alpha * (prevY + x - prevX);
    out[i] = y;
    prevY = y;
    prevX = x;
  }
  return out;
}

function onePoleLowpass(input: Float32Array, cutoffHz: number, sampleRate: number): Float32Array {
  const out = new Float32Array(input.length);
  const rc = 1 / (TWO_PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);
  let prevY = 0;
  for (let i = 0; i < input.length; i++) {
    prevY += alpha * (input[i] - prevY);
    out[i] = prevY;
  }
  return out;
}

function applyFadeIn(buf: Float32Array, durSec: number, sampleRate: number, expCurve = false): void {
  const n = Math.min(buf.length, Math.max(1, Math.round(durSec * sampleRate)));
  for (let i = 0; i < n; i++) {
    const u = i / n;
    buf[i] *= expCurve ? u * u : u;
  }
}

function applyFadeOut(buf: Float32Array, startSec: number, durSec: number, sampleRate: number): void {
  const start = Math.max(0, Math.round(startSec * sampleRate));
  const len = Math.max(1, Math.round(durSec * sampleRate));
  for (let i = start; i < buf.length; i++) {
    const u = Math.min(1, (i - start) / len);
    buf[i] *= 1 - u;
  }
}

function softLimit(buf: Float32Array, limit = 0.9): void {
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i];
    if (Math.abs(v) > limit) {
      buf[i] = Math.sign(v) * (limit + (1 - limit) * Math.tanh((Math.abs(v) - limit) / (1 - limit)));
    }
  }
}

/** Synthesize normalized mono Float32 PCM samples (-1..1) for a built-in SFX preset. */
export function synthesizePcm(preset: SfxPresetId, sampleRate = 44100): Float32Array {
  const meta = SFX_PRESETS[preset];
  const length = Math.max(1, Math.round(meta.durationSec * sampleRate));
  const out = new Float32Array(length);

  switch (preset) {
    case "rise": {
      const pink = generatePinkNoise(length, 11);
      const filtered = onePoleLowpass(onePoleHighpass(pink, 400, sampleRate), 7000, sampleRate);
      for (let i = 0; i < length; i++) out[i] = filtered[i] * 0.9;
      applyFadeIn(out, 0.6, sampleRate, true);
      applyFadeOut(out, 0.65, 0.25, sampleRate);
      break;
    }
    case "scan": {
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        out[i] =
          0.16 * Math.sin(TWO_PI * (300 * t + 260 * t * t)) * (0.6 + 0.4 * Math.sin(TWO_PI * 14 * t)) +
          0.05 * Math.sin(TWO_PI * 1800 * t) * (0.5 + 0.5 * Math.sin(TWO_PI * 28 * t));
      }
      applyFadeIn(out, 0.08, sampleRate);
      applyFadeOut(out, 1.2, 0.3, sampleRate);
      break;
    }
    case "slide": {
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        out[i] =
          0.35 * Math.sin(TWO_PI * 1900 * t) * Math.exp(-38 * t) +
          0.22 * Math.sin(TWO_PI * 2850 * t) * Math.exp(-30 * t) +
          0.12 * Math.sin(TWO_PI * 640 * t) * Math.exp(-20 * t);
      }
      applyFadeIn(out, 0.003, sampleRate);
      break;
    }
    case "check": {
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        out[i] =
          0.3 * Math.sin(TWO_PI * 1320 * t) * Math.exp(-11 * t) +
          0.2 * Math.sin(TWO_PI * 1980 * t) * Math.exp(-13 * t) +
          0.1 * Math.sin(TWO_PI * 2640 * t) * Math.exp(-16 * t);
      }
      applyFadeIn(out, 0.004, sampleRate);
      break;
    }
    case "riser": {
      const noise = onePoleHighpass(generateWhiteNoise(length, 5), 2500, sampleRate);
      applyFadeIn(noise, 0.65, sampleRate, true);
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        const tone = 0.22 * Math.sin(TWO_PI * (180 * t + 520 * t * t)) * (t / 0.7);
        out[i] = tone + noise[i] * 0.25;
      }
      applyFadeOut(out, 0.66, 0.04, sampleRate);
      break;
    }
    case "shatter": {
      const noise = onePoleHighpass(generateWhiteNoise(length, 42), 2200, sampleRate);
      const chimes: ReadonlyArray<[number, number, number, number]> = [
        [0.18, 3150, 9, 0.0],
        [0.15, 4420, 8, 0.07],
        [0.13, 5230, 7, 0.15],
        [0.12, 3710, 7, 0.26],
        [0.1, 6080, 8, 0.38],
        [0.08, 4790, 8, 0.55],
      ];
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        const impact =
          0.9 * Math.sin(TWO_PI * (62 * t - 18 * t * t)) * Math.exp(-6 * t) +
          0.3 * Math.sin(TWO_PI * 130 * t) * Math.exp(-14 * t);
        const burst = noise[i] * Math.exp(-5 * t) * 0.7;
        let glass = 0;
        for (const [amp, freq, decay, onset] of chimes) {
          if (t >= onset) {
            const dt = t - onset;
            glass += amp * Math.sin(TWO_PI * freq * dt) * Math.exp(-decay * dt);
          }
        }
        out[i] = impact + burst + glass;
      }
      softLimit(out, 0.9);
      break;
    }
    case "stamp": {
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        out[i] =
          0.95 * Math.sin(TWO_PI * (95 * t - 35 * t * t)) * Math.exp(-11 * t) +
          0.25 * Math.sin(TWO_PI * 480 * t) * Math.exp(-40 * t);
      }
      softLimit(out, 0.9);
      break;
    }
  }

  return out;
}

/** Encode mono Float32 PCM samples (-1..1) into a standard 16-bit RIFF WAVE byte buffer. */
export function encodeWav(samples: Float32Array, sampleRate = 44100): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff), true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/** Synthesize a preset directly into a 16-bit mono WAV Uint8Array. */
export function synthesizeWav(preset: SfxPresetId, sampleRate = 44100): Uint8Array {
  return encodeWav(synthesizePcm(preset, sampleRate), sampleRate);
}

/** Encode a Uint8Array as a `data:audio/wav;base64,...` URI (works in both browser and Node). */
export function synthesizeDataUri(preset: SfxPresetId, sampleRate = 44100): string {
  const bytes = synthesizeWav(preset, sampleRate);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}
