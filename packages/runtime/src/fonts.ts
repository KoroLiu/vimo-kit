import { continueRender, delayRender, staticFile } from "remotion";
import type { FontKey, Language } from "./types.js";

interface FontCandidate {
  family: string;
  file: string;
  weight: string;
}

const PIXEL_STYLE_IDS = new Set(["pixel-art", "pixel-window"]);
const requestedSpecs = new Set<string>();
let manifestCache: { url: string; promise: Promise<Set<string>> } | null = null;

function getAvailableFontFiles(): Promise<Set<string>> {
  let manifestUrl: string;
  try {
    manifestUrl = staticFile("fonts/manifest.json");
  } catch {
    return Promise.resolve(new Set());
  }

  if (manifestCache && manifestCache.url === manifestUrl) {
    return manifestCache.promise;
  }

  const promise = fetch(manifestUrl)
    .then(async (res) => {
      if (!res.ok) return new Set<string>();
      const data = (await res.json()) as { files?: unknown };
      if (!Array.isArray(data?.files)) return new Set<string>();
      return new Set(data.files.filter((f): f is string => typeof f === "string"));
    })
    .catch(() => new Set<string>());

  manifestCache = { url: manifestUrl, promise };
  return promise;
}

function collectCandidates(
  font: FontKey,
  options: EnsureFontsOptions,
): FontCandidate[] {
  const { styleId, code, language = "en" } = options;
  const list: FontCandidate[] = [];

  if (font === "serif") {
    list.push({ family: "Noto Serif", file: "NotoSerif-VF.ttf", weight: "200 900" });
    if (language === "zh") {
      list.push({ family: "Noto Serif SC", file: "NotoSerifSC-VF.ttf", weight: "200 900" });
    }
  }

  if (font === "sans" || font === "mono") {
    list.push(
      { family: "Inter", file: "Inter-VF.ttf", weight: "100 900" },
      { family: "Noto Sans", file: "NotoSans-Regular.ttf", weight: "400" },
      { family: "Noto Sans", file: "NotoSans-Bold.ttf", weight: "700" },
    );
    if (language === "zh") {
      list.push(
        { family: "Noto Sans SC", file: "NotoSansSC-VF.ttf", weight: "100 900" },
        { family: "Noto Sans SC", file: "NotoSansSC-Regular.otf", weight: "400" },
        { family: "Noto Sans SC", file: "NotoSansCJKsc-Bold.otf", weight: "700" },
      );
    }
  }

  if (font === "mono") {
    list.push({ family: "JetBrains Mono", file: "JetBrainsMono-VF.ttf", weight: "100 800" });
  }

  if (
    (styleId && PIXEL_STYLE_IDS.has(styleId)) ||
    (code && /pixel-art|pixel-window|Fusion Pixel/.test(code))
  ) {
    list.push({
      family: "Fusion Pixel 12px",
      file: "FusionPixel-12px-Proportional.woff2",
      weight: "400",
    });
  }

  return list;
}

export interface EnsureFontsOptions {
  styleId?: string;
  code?: string;
  language?: Language;
}

/**
 * Lazy-load bundled or user-cached local fonts from `/public/fonts/` after consulting
 * `/public/fonts/manifest.json`. Only loads font files that actually exist, using
 * `delayRender`/`continueRender` with `try/finally` (never `cancelRender`) so missing
 * optional fonts produce zero crashes and zero 404 console errors.
 */
export function ensureFonts(font: FontKey, options: EnsureFontsOptions = {}): void {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof fetch !== "function" ||
    typeof FontFace === "undefined"
  ) {
    return;
  }

  const pending: FontCandidate[] = [];
  for (const candidate of collectCandidates(font, options)) {
    const key = `${candidate.family}|${candidate.file}|${candidate.weight}`;
    if (!requestedSpecs.has(key)) {
      requestedSpecs.add(key);
      pending.push(candidate);
    }
  }

  if (pending.length === 0) return;

  let handle: number;
  try {
    handle = delayRender("vimo-ensure-fonts");
  } catch {
    return;
  }

  void (async () => {
    try {
      const available = await getAvailableFontFiles();
      const present = pending.filter((entry) => available.has(entry.file));
      if (present.length === 0) return;

      await Promise.allSettled(
        present.map(async (entry) => {
          const url = staticFile(`fonts/${entry.file}`);
          const face = new FontFace(entry.family, `url("${url}")`, { weight: entry.weight });
          const loaded = await face.load();
          document.fonts.add(loaded);
        }),
      );
    } catch {
      // Fall back to system font stacks silently.
    } finally {
      continueRender(handle);
    }
  })();
}
