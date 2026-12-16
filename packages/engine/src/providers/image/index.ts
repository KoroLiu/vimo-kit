import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ImageProviderConfig } from "@vimo-kit/schema";
import {
  importImage,
  type ImportImageResult,
  type SupportedImageFormat,
} from "../../media/import-image.js";
import { safeFetch } from "../ssrf.js";
import {
  assertAllowedEnvVar,
  assertAllowedProviderBaseUrl,
  formatRedactedHttpError,
} from "../tts/index.js";

export interface ImageGenerationRequest {
  projectRoot: string;
  assetKey: string;
  prompt: string;
  size?: string;
  label?: string;
  targetFormat?: SupportedImageFormat;
  /**
   * Explicit opt-in for loopback endpoints (default false — blocks all private/loopback/metadata IPs).
   */
  allowLocal?: boolean;
}

export async function generateImageWithProvider(
  config: ImageProviderConfig,
  request: ImageGenerationRequest,
): Promise<ImportImageResult> {
  if (config.provider === "import") {
    throw new Error(
      'Image provider is set to "import". Save an image locally and call importImage() / `vimo image import`.',
    );
  }

  const safeEnvName = assertAllowedEnvVar(config.apiKeyEnv);
  const apiKey = process.env[safeEnvName];
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      `Missing API key for openai-compatible image provider. Set environment variable "${safeEnvName}".`,
    );
  }

  const base = config.baseUrl.replace(/\/+$/, "");
  assertAllowedProviderBaseUrl(base, ["api.openai.com"], "openai-compatible image");
  const endpoint = base.endsWith("/images/generations") ? base : `${base}/images/generations`;

  const guardOpts = {
    allowLoopbackOnly: Boolean(request.allowLocal),
    allowedHosts: config.allowedHosts,
  };

  const resp = await safeFetch(
    endpoint,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        prompt: request.prompt,
        n: 1,
        size: request.size ?? config.size ?? "1024x1024",
        response_format: "b64_json",
      }),
    },
    guardOpts,
  );

  if (!resp.ok) {
    throw new Error(formatRedactedHttpError("Image generation", resp));
  }

  const payload = (await resp.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const first = payload.data?.[0];
  if (!first) {
    throw new Error("Image provider returned empty data array");
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-img-"));
  try {
    let rawBytes: Buffer;
    let rawExt = "png";
    if (first.b64_json) {
      rawBytes = Buffer.from(first.b64_json, "base64");
    } else if (first.url) {
      const dl = await safeFetch(first.url, { method: "GET" }, guardOpts);
      if (!dl.ok) {
        throw new Error(formatRedactedHttpError("Generated image download", dl));
      }
      const ctype = (dl.headers.get("content-type") ?? "").toLowerCase();
      if (ctype.includes("webp")) rawExt = "webp";
      else if (ctype.includes("jpeg") || ctype.includes("jpg")) rawExt = "jpg";
      rawBytes = Buffer.from(await dl.arrayBuffer());
    } else {
      throw new Error("Image provider response contained neither b64_json nor url");
    }

    const tmpFile = path.join(tmpDir, `${request.assetKey}.${rawExt}`);
    fs.writeFileSync(tmpFile, rawBytes);

    return importImage({
      projectRoot: request.projectRoot,
      sourcePath: tmpFile,
      assetKey: request.assetKey,
      allowedSourceRoots: [tmpDir],
      targetFormat: request.targetFormat,
      label: request.label,
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
