import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CatalogIndexSchema,
  type AspectRatio,
  type CatalogIndex,
  type CatalogItem,
} from "@vimo-kit/schema";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type CatalogKind = CatalogItem["kind"];
export type CatalogKindInput =
  | CatalogKind
  | "styles"
  | "motions"
  | "primitives"
  | "parts"
  | "effects";

const KIND_ALIASES: Record<string, CatalogKind> = {
  style: "style",
  styles: "style",
  motion: "motion",
  motions: "motion",
  primitive: "primitive",
  primitives: "primitive",
  part: "part",
  parts: "part",
  effect: "effect",
  effects: "effect",
  sfx: "sfx",
};

export function normalizeCatalogKind(input: string): CatalogKind {
  const normalized = KIND_ALIASES[input.trim().toLowerCase()];
  if (!normalized) {
    throw new Error(
      `Unknown catalog kind "${input}". Expected one of: style, motion, primitive, part, effect, sfx`,
    );
  }
  return normalized;
}

export function resolveLibrarySrcDir(): string {
  let cursor = __dirname;
  for (let depth = 0; depth < 8; depth++) {
    const candidate = path.join(cursor, "packages", "library", "src");
    if (fs.existsSync(candidate)) return candidate;
    const sibling = path.join(cursor, "library", "src");
    if (fs.existsSync(sibling)) return sibling;
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  throw new Error("Unable to locate packages/library/src directory");
}

export interface ListCatalogOptions {
  kind?: CatalogKindInput;
  tag?: string;
  aspect?: AspectRatio;
  query?: string;
  librarySrcDir?: string;
}

export interface ListCatalogResult {
  version: string;
  counts: CatalogIndex["counts"];
  totalReturned: number;
  items: CatalogItem[];
}

/**
 * L0 Progressive Disclosure:
 * Returns compact catalog entries from generated `catalog-l0.json`.
 * Never reads or returns component source code.
 */
export function listCatalog(options?: ListCatalogOptions): ListCatalogResult {
  const libSrc = options?.librarySrcDir ?? resolveLibrarySrcDir();
  const catalogPath = path.join(libSrc, "generated", "catalog-l0.json");

  let index: CatalogIndex;
  if (fs.existsSync(catalogPath)) {
    const raw = JSON.parse(fs.readFileSync(catalogPath, "utf8")) as unknown;
    index = CatalogIndexSchema.parse(raw);
  } else {
    index = {
      version: "0.1.0",
      counts: { styles: 0, motions: 0, primitives: 0, parts: 0, effects: 0, sfx: 0 },
      items: [],
    };
  }

  let items = index.items;
  if (options?.kind) {
    const k = normalizeCatalogKind(options.kind);
    items = items.filter((item) => item.kind === k);
  }
  if (options?.tag) {
    const wantedTag = options.tag.trim().toLowerCase();
    items = items.filter((item) =>
      item.tags.some((t) => t.toLowerCase() === wantedTag),
    );
  }
  if (options?.aspect) {
    const wantedAspect = options.aspect;
    items = items.filter(
      (item) => !item.aspects || item.aspects.includes(wantedAspect),
    );
  }
  if (options?.query) {
    const q = options.query.trim().toLowerCase();
    items = items.filter(
      (item) =>
        item.id.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }

  return {
    version: index.version,
    counts: index.counts,
    totalReturned: items.length,
    items,
  };
}

export interface AssetDescription {
  kind: CatalogKind;
  id: string;
  manifest: Record<string, unknown>;
  examples: {
    en?: Record<string, unknown>;
    zh?: Record<string, unknown>;
  };
  importHint: string;
}

function readJsonIfExists(filePath: string): Record<string, unknown> | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
}

function assertSafeAssetId(id: string): string {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(id)) {
    throw new Error(`Invalid asset id "${id}"`);
  }
  return id;
}

/**
 * L1/L2 Progressive Disclosure:
 * Returns manifest metadata, props/dataSchema, textLimits, and bilingual examples (en/zh)
 * for a single asset. Strictly NEVER returns `.tsx`/`.ts` source code.
 */
export function describeAsset(
  kindInput: CatalogKindInput,
  idInput: string,
  options?: { librarySrcDir?: string },
): AssetDescription {
  const kind = normalizeCatalogKind(kindInput);
  const id = assertSafeAssetId(idInput);
  const libSrc = options?.librarySrcDir ?? resolveLibrarySrcDir();

  if (kind === "style") {
    const dir = path.join(libSrc, "styles", id);
    const manifest = readJsonIfExists(path.join(dir, "style.json"));
    if (!manifest) {
      throw new Error(`Style "${id}" not found in catalog`);
    }
    return {
      kind,
      id,
      manifest,
      examples: {
        en: readJsonIfExists(path.join(dir, "examples", "en.json")),
        zh: readJsonIfExists(path.join(dir, "examples", "zh.json")),
      },
      importHint: `Set shot.styleId = "${id}" or import from "vimo-kit/styles"`,
    };
  }

  if (kind === "motion") {
    const dir = path.join(libSrc, "motions", id);
    const manifest = readJsonIfExists(path.join(dir, "motion.json"));
    if (!manifest) {
      throw new Error(`Motion "${id}" not found in catalog`);
    }
    return {
      kind,
      id,
      manifest,
      examples: {
        en: readJsonIfExists(path.join(dir, "examples", "en.json")),
        zh: readJsonIfExists(path.join(dir, "examples", "zh.json")),
      },
      importHint: `Set shot.source = "motion", shot.motionId = "${id}"`,
    };
  }

  if (kind === "effect") {
    const dir = path.join(libSrc, "effects", id);
    const manifest = readJsonIfExists(path.join(dir, "effect.json"));
    if (!manifest) {
      throw new Error(`Effect "${id}" not found in catalog`);
    }
    return {
      kind,
      id,
      manifest,
      examples: {
        en: readJsonIfExists(path.join(dir, "examples", "en.json")),
        zh: readJsonIfExists(path.join(dir, "examples", "zh.json")),
      },
      importHint: `Reference "${id}" in transitions/postFx or import from "vimo-kit/effects"`,
    };
  }

  // Category catalog items: primitive, part, sfx
  const subdirMap: Record<"primitive" | "part" | "sfx", string> = {
    primitive: "primitives",
    part: "parts",
    sfx: "sfx",
  };
  const subDir = path.join(libSrc, subdirMap[kind]);
  const perDirManifest = readJsonIfExists(path.join(subDir, id, "manifest.json"));
  if (perDirManifest) {
    return {
      kind,
      id,
      manifest: perDirManifest,
      examples: {
        en: readJsonIfExists(path.join(subDir, id, "examples", "en.json")),
        zh: readJsonIfExists(path.join(subDir, id, "examples", "zh.json")),
      },
      importHint:
        kind === "sfx"
          ? `Use sfx cue { "id": "${id}", "at": 0.0 }`
          : `Import from "vimo-kit/${subdirMap[kind]}"`,
    };
  }

  const catalogFile = path.join(subDir, "catalog.json");
  if (fs.existsSync(catalogFile)) {
    const parsed = JSON.parse(fs.readFileSync(catalogFile, "utf8")) as
      | Array<Record<string, unknown>>
      | { items?: Array<Record<string, unknown>> };
    const entries = Array.isArray(parsed) ? parsed : parsed.items ?? [];
    const found = entries.find((e) => e.id === id);
    if (found) {
      return {
        kind,
        id,
        manifest: found,
        examples: {},
        importHint:
          kind === "sfx"
            ? `Use sfx cue { "id": "${id}", "at": 0.0 }`
            : `Import from "vimo-kit/${subdirMap[kind]}"`,
      };
    }
  }

  throw new Error(`Asset "${kind}/${id}" not found in catalog`);
}
