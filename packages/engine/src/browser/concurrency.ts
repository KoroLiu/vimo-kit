import os from "node:os";
import type { ShotSpec } from "@vimo-kit/schema";

const WEBGL_CODE_PATTERN =
  /from\s*["']p5\.brush(?:\/[\w.-]+)?["']|getContext\(\s*["'](?:webgl2?|experimental-webgl)["']|\bHtmlInCanvas\b/;

const WEBGL_STYLE_IDS = new Set(["crayon-storybook", "crayon-picturebook"]);

/**
 * Determine whether a shot likely uses WebGL / HtmlInCanvas (which contends on a single
 * software SwiftShader GPU process when hardware acceleration is unavailable).
 */
export function shotUsesWebGl(shot: Partial<ShotSpec> | undefined): boolean {
  if (!shot) return false;
  if (shot.postFx) return true;
  if (shot.styleId && WEBGL_STYLE_IDS.has(shot.styleId)) return true;
  if (typeof shot.code === "string" && WEBGL_CODE_PATTERN.test(shot.code)) return true;
  return false;
}

/**
 * Compute optimal Remotion page concurrency:
 * - On CPU-only hosts (`!env.RENDER_GL`), WebGL shots run fastest with `concurrency = 1`
 *   to avoid SwiftShader contention.
 * - Otherwise honors `RENDER_CONCURRENCY` or defaults to available CPU threads.
 */
export function computeRenderConcurrency(
  shot?: Partial<ShotSpec>,
  env: NodeJS.ProcessEnv = process.env,
): number {
  if (!env.RENDER_GL && shotUsesWebGl(shot)) {
    return 1;
  }
  const configured = Number(env.RENDER_CONCURRENCY);
  if (Number.isFinite(configured) && configured >= 1) {
    return Math.floor(configured);
  }
  return Math.max(1, os.cpus().length);
}
