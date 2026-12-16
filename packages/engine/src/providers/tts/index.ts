import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Language, TtsProviderConfig } from "@vimo-kit/schema";
import {
  estimateLineDurationSec,
  normalizeAudioToPcm16MonoWav,
  writeSilentPcm16Wav,
} from "../../audio/index.js";
import { probeAudioDuration } from "../../ffmpeg/index.js";
import { assertPathWithinRoot } from "../../media/path-guard.js";
import { safeFetch } from "../ssrf.js";

export interface TtsSynthesisRequest {
  text: string;
  language: Language;
  outputPath: string;
  shotId?: string;
  voice?: string;
  speed?: number;
  byoSourcePath?: string;
}

export interface TtsAlignmentCue {
  text: string;
  startSec: number;
  endSec: number;
}

export interface TtsSynthesisResult {
  audioPath: string;
  durationSec: number;
  provider: TtsProviderConfig["provider"];
  alignment?: TtsAlignmentCue[];
}

export interface TtsProviderContext {
  projectRoot: string;
  extraAllowedRoots?: string[];
}

export interface TtsProvider {
  readonly kind: TtsProviderConfig["provider"];
  synthesize(request: TtsSynthesisRequest): Promise<TtsSynthesisResult>;
}

/**
 * Strict allowlist of environment variables readable by TTS/Image providers
 * (in addition to any variable starting with `VIMO_`).
 */
export const ALLOWED_PROVIDER_ENV_VARS = new Set<string>([
  "OPENAI_API_KEY",
  "DASHSCOPE_API_KEY",
  "BAILIAN_API_KEY",
  "FISH_API_KEY",
  "FISH_AUDIO_API_KEY",
  "TTS_API_KEY",
  "IMAGE_API_KEY",
]);

export function assertAllowedEnvVar(envName: string): string {
  const trimmed = envName.trim();
  if (/^VIMO_[A-Z0-9_]+$/.test(trimmed) || ALLOWED_PROVIDER_ENV_VARS.has(trimmed)) {
    return trimmed;
  }
  throw new Error(
    `Security error: environment variable "${trimmed}" is not allowed. Use a VIMO_* variable or an approved provider key (${[...ALLOWED_PROVIDER_ENV_VARS].join(", ")}).`,
  );
}

/**
 * Validates that a cloud provider `baseUrl` targets an official domain unless the user
 * explicitly opted in via `VIMO_ALLOW_CUSTOM_PROVIDER_URLS=1`.
 */
export function assertAllowedProviderBaseUrl(
  rawUrl: string,
  officialHosts: readonly string[],
  providerLabel: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const parsed = new URL(rawUrl);
  if (env.VIMO_ALLOW_CUSTOM_PROVIDER_URLS === "1") {
    return rawUrl;
  }
  const host = parsed.hostname.toLowerCase();
  if (!officialHosts.some((h) => h.toLowerCase() === host)) {
    throw new Error(
      `Security error: custom baseUrl host "${host}" is not allowed for ${providerLabel} (expected ${officialHosts.join(", ")}). Set VIMO_ALLOW_CUSTOM_PROVIDER_URLS=1 to permit custom endpoints.`,
    );
  }
  return rawUrl;
}

export function formatRedactedHttpError(providerLabel: string, resp: Response): string {
  const safeStatusText = (resp.statusText || "Request failed")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, 80);
  return `${providerLabel} request failed (HTTP ${resp.status} ${safeStatusText})`;
}

/**
 * Safely substitutes `{{var}}` and `{{env.VAR}}` placeholders in strings, arrays, or plain objects
 * without executing code or risking JSON injection.
 * Enforces the strict `assertAllowedEnvVar` allowlist on every `{{env.*}}` reference.
 */
export function substituteTemplate(
  template: unknown,
  variables: Record<string, string | number | undefined>,
  env: NodeJS.ProcessEnv = process.env,
): unknown {
  if (typeof template === "string") {
    const exactMatch = template.match(/^\{\{([A-Za-z0-9_.-]+)\}\}$/);
    if (exactMatch) {
      const resolved = lookupPlaceholder(exactMatch[1], variables, env);
      return resolved !== undefined ? resolved : template;
    }
    return template.replace(/\{\{([A-Za-z0-9_.-]+)\}\}/g, (match, key: string) => {
      const resolved = lookupPlaceholder(key, variables, env);
      return resolved !== undefined ? String(resolved) : match;
    });
  }
  if (Array.isArray(template)) {
    return template.map((item) => substituteTemplate(item, variables, env));
  }
  if (template !== null && typeof template === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(template as Record<string, unknown>)) {
      out[k] = substituteTemplate(v, variables, env);
    }
    return out;
  }
  return template;
}

function lookupPlaceholder(
  key: string,
  variables: Record<string, string | number | undefined>,
  env: NodeJS.ProcessEnv,
): string | number | undefined {
  if (key.startsWith("env.")) {
    const envName = assertAllowedEnvVar(key.slice(4));
    return env[envName];
  }
  return variables[key];
}

/**
 * Extracts a dot-separated field path (e.g. `data.audio` or `output.audio.base64`) from JSON.
 */
export function extractJsonPath(obj: unknown, dotPath: string): unknown {
  const parts = dotPath.split(".").filter(Boolean);
  let cursor: unknown = obj;
  for (const part of parts) {
    if (cursor === null || typeof cursor !== "object") return undefined;
    if (part === "__proto__" || part === "constructor" || part === "prototype") {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor;
}

function requireApiKey(envName: string, providerLabel: string): string {
  const safeEnvName = assertAllowedEnvVar(envName);
  const value = process.env[safeEnvName];
  if (!value || !value.trim()) {
    throw new Error(
      `Missing API key for ${providerLabel} TTS provider. Set environment variable "${safeEnvName}".`,
    );
  }
  return value.trim();
}

function finalizeNormalizedWav(rawBytes: Buffer, ext: string, targetWavPath: string): {
  audioPath: string;
  durationSec: number;
} {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-tts-"));
  try {
    const rawFile = path.join(tmpDir, `raw.${ext}`);
    fs.writeFileSync(rawFile, rawBytes);
    const absOut = normalizeAudioToPcm16MonoWav(rawFile, targetWavPath);
    const durationSec = probeAudioDuration(absOut);
    return { audioPath: absOut, durationSec };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function createTtsProvider(
  config: TtsProviderConfig,
  context: TtsProviderContext,
): TtsProvider {
  const allowedRoots = [context.projectRoot, ...(context.extraAllowedRoots ?? [])];

  switch (config.provider) {
    case "silent":
      return {
        kind: "silent",
        async synthesize(req) {
          const safeOut = assertPathWithinRoot(req.outputPath, allowedRoots, "tts.outputPath");
          const durationSec = estimateLineDurationSec(req.text, {
            wordsPerSecondEn: config.wordsPerSecondEn,
            charsPerSecondZh: config.charsPerSecondZh,
          });
          writeSilentPcm16Wav(safeOut, durationSec);
          return {
            audioPath: safeOut,
            durationSec,
            provider: "silent",
          };
        },
      };

    case "byo":
      return {
        kind: "byo",
        async synthesize(req) {
          const safeOut = assertPathWithinRoot(req.outputPath, allowedRoots, "tts.outputPath");
          let rawSource = req.byoSourcePath;
          if (!rawSource && req.shotId && config.files?.[req.shotId]) {
            rawSource = config.files[req.shotId];
          }
          if (!rawSource && req.shotId && config.audioDir) {
            for (const ext of [".wav", ".mp3", ".m4a", ".ogg", ".flac"]) {
              const candidate = path.join(config.audioDir, `${req.shotId}${ext}`);
              const resolved = assertPathWithinRoot(candidate, allowedRoots, "tts.byo.audioDir");
              if (fs.existsSync(resolved)) {
                rawSource = resolved;
                break;
              }
            }
          }
          if (!rawSource) {
            throw new Error(
              `BYO TTS could not find audio source for shot "${req.shotId ?? "unknown"}". Provide byoSourcePath, config.files[shotId], or config.audioDir.`,
            );
          }
          const safeSource = assertPathWithinRoot(rawSource, allowedRoots, "tts.byo.source");
          if (!fs.existsSync(safeSource)) {
            throw new Error(`BYO audio file does not exist: ${safeSource}`);
          }
          const normalizedPath = normalizeAudioToPcm16MonoWav(safeSource, safeOut);
          const durationSec = probeAudioDuration(normalizedPath);
          return {
            audioPath: normalizedPath,
            durationSec,
            provider: "byo",
          };
        },
      };

    case "openai":
      return {
        kind: "openai",
        async synthesize(req) {
          const safeOut = assertPathWithinRoot(req.outputPath, allowedRoots, "tts.outputPath");
          const apiKey = requireApiKey(config.apiKeyEnv, "openai");
          const rawBase = (config.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "");
          assertAllowedProviderBaseUrl(rawBase, ["api.openai.com"], "openai TTS");
          const format = config.format ?? "wav";
          const resp = await safeFetch(
            `${rawBase}/audio/speech`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: config.model,
                voice: req.voice ?? config.voice,
                input: req.text,
                response_format: format,
                ...(req.speed ?? config.speed ? { speed: req.speed ?? config.speed } : {}),
              }),
            },
            { allowLocal: false },
          );
          if (!resp.ok) {
            throw new Error(formatRedactedHttpError("OpenAI TTS", resp));
          }
          const bytes = Buffer.from(await resp.arrayBuffer());
          const result = finalizeNormalizedWav(bytes, format === "pcm" ? "wav" : format, safeOut);
          return { ...result, provider: "openai" };
        },
      };

    case "bailian":
      return {
        kind: "bailian",
        async synthesize(req) {
          const safeOut = assertPathWithinRoot(req.outputPath, allowedRoots, "tts.outputPath");
          const apiKey = requireApiKey(config.apiKeyEnv, "bailian");
          const endpoint =
            config.baseUrl ??
            "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
          assertAllowedProviderBaseUrl(endpoint, ["dashscope.aliyuncs.com"], "bailian TTS");
          const resp = await safeFetch(
            endpoint,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: config.model,
                input: {
                  text: req.text,
                  voice: req.voice ?? config.voice,
                },
                parameters: {
                  format: "wav",
                  sample_rate: 16000,
                },
              }),
            },
            { allowLocal: false },
          );
          if (!resp.ok) {
            throw new Error(formatRedactedHttpError("Bailian TTS", resp));
          }
          const contentType = resp.headers.get("content-type") ?? "";
          let audioBytes: Buffer;
          let ext = "wav";
          if (contentType.includes("application/json")) {
            const json = (await resp.json()) as Record<string, unknown>;
            const audioUrl = extractJsonPath(json, "output.audio.url");
            const audioB64 = extractJsonPath(json, "output.audio.data");
            if (typeof audioB64 === "string" && audioB64.length > 0) {
              audioBytes = Buffer.from(audioB64, "base64");
            } else if (typeof audioUrl === "string" && audioUrl.length > 0) {
              const dl = await safeFetch(audioUrl, { method: "GET" }, { allowLocal: false });
              if (!dl.ok) {
                throw new Error(formatRedactedHttpError("Bailian TTS audio download", dl));
              }
              audioBytes = Buffer.from(await dl.arrayBuffer());
              if (audioUrl.toLowerCase().includes(".mp3")) ext = "mp3";
            } else {
              throw new Error(
                "Bailian TTS JSON response did not include output.audio.url or output.audio.data",
              );
            }
          } else {
            audioBytes = Buffer.from(await resp.arrayBuffer());
          }
          const result = finalizeNormalizedWav(audioBytes, ext, safeOut);
          return { ...result, provider: "bailian" };
        },
      };

    case "fish":
      return {
        kind: "fish",
        async synthesize(req) {
          const safeOut = assertPathWithinRoot(req.outputPath, allowedRoots, "tts.outputPath");
          const apiKey = requireApiKey(config.apiKeyEnv, "fish");
          const rawBase = (config.baseUrl ?? "https://api.fish.audio").replace(/\/+$/, "");
          assertAllowedProviderBaseUrl(rawBase, ["api.fish.audio"], "fish TTS");
          const resp = await safeFetch(
            `${rawBase}/v1/tts`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                text: req.text,
                reference_id: req.voice ?? config.referenceId,
                format: "wav",
              }),
            },
            { allowLocal: false },
          );
          if (!resp.ok) {
            throw new Error(formatRedactedHttpError("Fish Audio TTS", resp));
          }
          const bytes = Buffer.from(await resp.arrayBuffer());
          const result = finalizeNormalizedWav(bytes, "wav", safeOut);
          return { ...result, provider: "fish" };
        },
      };

    case "local-http":
      return {
        kind: "local-http",
        async synthesize(req) {
          const safeOut = assertPathWithinRoot(req.outputPath, allowedRoots, "tts.outputPath");
          const vars: Record<string, string | number | undefined> = {
            text: req.text,
            language: req.language,
            voice: req.voice ?? "default",
            speed: req.speed ?? 1.0,
            shotId: req.shotId ?? "",
          };

          const urlObj = new URL(String(substituteTemplate(config.url, vars)));
          if (config.queryTemplate) {
            for (const [k, v] of Object.entries(config.queryTemplate)) {
              urlObj.searchParams.set(k, String(substituteTemplate(v, vars)));
            }
          }

          const headers: Record<string, string> = {};
          if (config.headers) {
            for (const [k, v] of Object.entries(config.headers)) {
              headers[k] = String(substituteTemplate(v, vars));
            }
          }

          let body: string | undefined;
          if (config.method !== "GET" && config.bodyTemplate !== undefined) {
            const rendered = substituteTemplate(config.bodyTemplate, vars);
            if (typeof rendered === "string") {
              body = rendered;
            } else {
              body = JSON.stringify(rendered);
              if (!Object.keys(headers).some((h) => h.toLowerCase() === "content-type")) {
                headers["Content-Type"] = "application/json";
              }
            }
          }

          // Strict loopback-only guard: allows 127.0.0.1 / ::1 / localhost, blocks cloud metadata & LAN!
          const resp = await safeFetch(
            urlObj.toString(),
            { method: config.method, headers, body },
            { allowLoopbackOnly: true, timeoutMs: config.timeoutMs },
          );
          if (!resp.ok) {
            throw new Error(formatRedactedHttpError("local-http TTS", resp));
          }

          let audioBytes: Buffer;
          let ext = "wav";

          if (config.responseType === "audio") {
            const ctype = (resp.headers.get("content-type") ?? "").toLowerCase();
            if (ctype.includes("mpeg") || ctype.includes("mp3")) ext = "mp3";
            else if (ctype.includes("ogg")) ext = "ogg";
            else if (ctype.includes("flac")) ext = "flac";
            audioBytes = Buffer.from(await resp.arrayBuffer());
          } else if (config.responseType === "json-base64") {
            const json = (await resp.json()) as unknown;
            const fieldPath = config.audioField ?? "audio";
            const rawVal = extractJsonPath(json, fieldPath);
            if (typeof rawVal !== "string" || rawVal.length === 0) {
              throw new Error(
                `local-http TTS json-base64 response missing string field "${fieldPath}"`,
              );
            }
            const cleaned = rawVal.replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, "");
            audioBytes = Buffer.from(cleaned, "base64");
          } else {
            const json = (await resp.json()) as unknown;
            const fieldPath = config.audioField ?? "url";
            const urlVal = extractJsonPath(json, fieldPath);
            if (typeof urlVal !== "string" || urlVal.length === 0) {
              throw new Error(
                `local-http TTS json-url response missing string field "${fieldPath}"`,
              );
            }
            const dl = await safeFetch(
              urlVal,
              { method: "GET" },
              { allowLoopbackOnly: true, timeoutMs: config.timeoutMs },
            );
            if (!dl.ok) {
              throw new Error(formatRedactedHttpError("local-http TTS audio download", dl));
            }
            audioBytes = Buffer.from(await dl.arrayBuffer());
          }

          const result = finalizeNormalizedWav(audioBytes, ext, safeOut);
          return { ...result, provider: "local-http" };
        },
      };
  }
}

export async function synthesizeVoice(
  config: TtsProviderConfig,
  request: TtsSynthesisRequest,
  context: TtsProviderContext,
): Promise<TtsSynthesisResult> {
  const provider = createTtsProvider(config, context);
  return provider.synthesize(request);
}
