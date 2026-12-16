import type React from "react";
import type { CustomShotProps } from "./types.js";

/**
 * Remotion APIs blocked inside custom TSX shot sandboxes because they can trigger
 * Node-side network fetches, embed external frames, or access internals outside browser CSP.
 */
export const BLOCKED_REMOTION_EXPORTS = [
  "Audio",
  "Html5Audio",
  "Video",
  "Html5Video",
  "OffthreadVideo",
  "IFrame",
  "Artifact",
  "Internals",
  "Experimental",
] as const;

const BLOCKED_SET = new Set<string>(BLOCKED_REMOTION_EXPORTS);

/** Wrap the remotion namespace so blocked exports throw immediately if referenced by a custom shot. */
export function createSafeRemotion<T extends Record<string, unknown>>(remotionModule: T): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(remotionModule).map(([key, value]) => [
      key,
      BLOCKED_SET.has(key)
        ? () => {
            throw new Error(
              `Custom shots cannot use remotion.${key}: audio/video are mixed during assembly and external embeds are forbidden.`,
            );
          }
        : value,
    ]),
  );
}

const SHADOWED_GLOBALS = [
  "window",
  "document",
  "globalThis",
  "self",
  "location",
  "top",
  "parent",
  "frames",
  "open",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "RTCPeerConnection",
  "webkitRTCPeerConnection",
  "mozRTCPeerConnection",
  "RTCDataChannel",
  "BroadcastChannel",
  "Worker",
  "SharedWorker",
  "ServiceWorker",
  "importScripts",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "Function",
  "process",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
] as const;

let compiledCacheByRegistry = new WeakMap<
  Record<string, unknown>,
  Map<string, React.FC<CustomShotProps>>
>();

if (typeof window !== "undefined") {
  window.addEventListener("securitypolicyviolation", (event) => {
    console.error(
      `[vimo-csp-blocked] ${event.effectiveDirective} ${String(event.blockedURI).slice(0, 120)}`,
    );
  });
}

/**
 * Evaluate a pre-compiled CommonJS shot bundle inside the browser using an explicit allowlisted
 * module registry (`moduleRegistry` is provided by `@vimo-kit/library` via LibraryBindings).
 * Dangerous browser/Node globals are shadowed to `undefined` inside strict mode.
 */
export function loadCompiledShot(
  compiled: string,
  moduleRegistry: Record<string, unknown>,
): React.FC<CustomShotProps> {
  let registryCache = compiledCacheByRegistry.get(moduleRegistry);
  if (!registryCache) {
    registryCache = new Map();
    compiledCacheByRegistry.set(moduleRegistry, registryCache);
  }
  const cached = registryCache.get(compiled);
  if (cached) return cached;

  const sandboxRequire = (specifier: string) => {
    if (!Object.prototype.hasOwnProperty.call(moduleRegistry, specifier)) {
      throw new Error(
        `Disallowed import "${specifier}" in custom shot. Allowed modules: ${Object.keys(moduleRegistry).join(", ")}`,
      );
    }
    return moduleRegistry[specifier];
  };

  const mod: { exports: Record<string, unknown> } = { exports: {} };
  const evaluator = new Function(
    "require",
    "module",
    "exports",
    ...SHADOWED_GLOBALS,
    `"use strict";\n${compiled}`,
  );
  evaluator(sandboxRequire, mod, mod.exports);

  const Component = mod.exports.default;
  if (typeof Component !== "function") {
    throw new Error("Custom shot must default-export a React component.");
  }

  registryCache.set(compiled, Component as React.FC<CustomShotProps>);
  return Component as React.FC<CustomShotProps>;
}

export function clearCompiledShotCache(): void {
  compiledCacheByRegistry = new WeakMap();
}
