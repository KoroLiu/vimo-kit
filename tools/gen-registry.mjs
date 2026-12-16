#!/usr/bin/env node
/**
 * tools/gen-registry.mjs
 *
 * Scans `packages/library/src/{styles,motions,primitives,parts,effects,sfx}` deterministically
 * and generates:
 *   1. `packages/library/src/generated/registry.ts`
 *   2. `packages/library/src/generated/catalog-l0.json`
 *   3. `packages/library/src/generated/bundle-entry.tsx`
 *   4. `packages/runtime/generated/vimo-env.d.ts`
 *
 * Zero hand-edited global registries. Run `npm run gen` after adding or updating assets,
 * or `npm run gen:check` in CI to fail if generated files are stale.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const LIB_SRC = path.join(REPO_ROOT, "packages", "library", "src");
const LIB_GEN = path.join(LIB_SRC, "generated");
const RUNTIME_GEN = path.join(REPO_ROOT, "packages", "runtime", "generated");

const CHECK_MODE = process.argv.includes("--check");

function toPascalCase(id) {
  return id
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
}

function toCamelCase(id) {
  const pascal = toPascalCase(id);
  return pascal ? pascal[0].toLowerCase() + pascal.slice(1) : "";
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function listSubdirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, "en"));
}

function findModuleEntry(dir) {
  for (const name of ["index.tsx", "index.ts"]) {
    const candidate = path.join(dir, name);
    if (fs.existsSync(candidate)) return name;
  }
  return null;
}

function stripExt(fileName) {
  return fileName.replace(/\.(?:tsx|ts)$/, "");
}

function discoverStyles() {
  const stylesRoot = path.join(LIB_SRC, "styles");
  const results = [];
  for (const dirName of listSubdirs(stylesRoot)) {
    const dir = path.join(stylesRoot, dirName);
    const manifestPath = path.join(dir, "style.json");
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = readJson(manifestPath);
    const id = manifest.id || dirName;
    if (id !== dirName) {
      throw new Error(`Style directory "${dirName}" does not match style.json id "${id}"`);
    }
    const entryFile = findModuleEntry(dir);
    results.push({
      id,
      exportName: toPascalCase(id),
      varName: `style_${toCamelCase(id)}`,
      manifestVar: `styleManifest_${toCamelCase(id)}`,
      manifest,
      hasModule: Boolean(entryFile),
      importPath: entryFile ? `../styles/${dirName}/${stripExt(entryFile)}` : null,
      manifestImportPath: `../styles/${dirName}/style.json`,
    });
  }
  return results;
}

function discoverMotions() {
  const motionsRoot = path.join(LIB_SRC, "motions");
  const results = [];
  for (const dirName of listSubdirs(motionsRoot)) {
    const dir = path.join(motionsRoot, dirName);
    const manifestPath = path.join(dir, "motion.json");
    if (!fs.existsSync(manifestPath)) continue;
    const entryFile = findModuleEntry(dir);
    if (!entryFile) {
      throw new Error(`Motion "${dirName}" has motion.json but is missing index.tsx/index.ts`);
    }
    const manifest = readJson(manifestPath);
    const id = manifest.id || dirName;
    if (id !== dirName) {
      throw new Error(`Motion directory "${dirName}" does not match motion.json id "${id}"`);
    }
    results.push({
      id,
      exportName: toPascalCase(id),
      varName: `motion_${toCamelCase(id)}`,
      manifestVar: `motionManifest_${toCamelCase(id)}`,
      manifest,
      importPath: `../motions/${dirName}/${stripExt(entryFile)}`,
      manifestImportPath: `../motions/${dirName}/motion.json`,
    });
  }
  return results;
}

function discoverEffects() {
  const effectsRoot = path.join(LIB_SRC, "effects");
  const results = [];
  for (const dirName of listSubdirs(effectsRoot)) {
    const dir = path.join(effectsRoot, dirName);
    const manifestPath = path.join(dir, "effect.json");
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = readJson(manifestPath);
    const id = manifest.id || dirName;
    if (id !== dirName) {
      throw new Error(`Effect directory "${dirName}" does not match effect.json id "${id}"`);
    }
    const entryFile = findModuleEntry(dir);
    results.push({
      id,
      exportName: toPascalCase(id),
      varName: `effect_${toCamelCase(id)}`,
      manifestVar: `effectManifest_${toCamelCase(id)}`,
      manifest,
      hasModule: Boolean(entryFile),
      importPath: entryFile ? `../effects/${dirName}/${stripExt(entryFile)}` : null,
      manifestImportPath: `../effects/${dirName}/effect.json`,
    });
  }
  return results;
}

function discoverCategoryManifests(subDir, defaultKind) {
  const root = path.join(LIB_SRC, subDir);
  const items = [];
  const catalogFile = path.join(root, "catalog.json");
  if (fs.existsSync(catalogFile)) {
    const parsed = readJson(catalogFile);
    const arr = Array.isArray(parsed) ? parsed : parsed.items || [];
    for (const entry of arr) {
      items.push({ kind: defaultKind, ...entry });
    }
  }
  for (const dirName of listSubdirs(root)) {
    const mf = path.join(root, dirName, "manifest.json");
    if (fs.existsSync(mf)) {
      const entry = readJson(mf);
      items.push({ id: dirName, kind: defaultKind, ...entry });
    }
  }
  items.sort((a, b) => String(a.id).localeCompare(String(b.id), "en"));
  const hasIndex = Boolean(findModuleEntry(root));
  return { items, hasIndex };
}

function buildRegistryTs({ styles, motions, effects, primitives, parts }) {
  const lines = [
    "// AUTO-GENERATED by tools/gen-registry.mjs — DO NOT EDIT BY HAND.",
    "// Run `npm run gen` to regenerate after adding or modifying library assets.",
    "import type React from \"react\";",
    "import type {",
    "  MotionManifest,",
    "  MotionShotProps,",
    "  StyleDrawSlots,",
    "  StyleManifest,",
    "  StyleStage,",
    "} from \"@vimo-kit/runtime/public\";",
  ];

  if (primitives.hasIndex) {
    lines.push("import * as primitivesNamespace from \"../primitives/index\";");
  }
  if (parts.hasIndex) {
    lines.push("import * as partsNamespace from \"../parts/index\";");
  }

  for (const s of styles) {
    lines.push(`import ${s.manifestVar} from "${s.manifestImportPath}";`);
    if (s.hasModule) {
      lines.push(`import * as ${s.varName} from "${s.importPath}";`);
    }
  }

  for (const m of motions) {
    lines.push(`import ${m.manifestVar} from "${m.manifestImportPath}";`);
    lines.push(`import * as ${m.varName} from "${m.importPath}";`);
  }

  for (const e of effects) {
    lines.push(`import ${e.manifestVar} from "${e.manifestImportPath}";`);
    if (e.hasModule) {
      lines.push(`import * as ${e.varName} from "${e.importPath}";`);
    }
  }

  lines.push("");
  lines.push("export interface DiscoveredStyleEntry {");
  lines.push("  manifest: StyleManifest;");
  lines.push("  drawSlots?: StyleDrawSlots;");
  lines.push("  stage?: StyleStage;");
  lines.push("  module: Record<string, unknown>;");
  lines.push("}");
  lines.push("");
  lines.push("export interface DiscoveredMotionEntry {");
  lines.push("  // eslint-disable-next-line @typescript-eslint/no-explicit-any");
  lines.push("  component: React.FC<MotionShotProps<any>>;");
  lines.push("  manifest: MotionManifest;");
  lines.push("}");
  lines.push("");
  lines.push("export interface DiscoveredEffectEntry {");
  lines.push("  manifest: Record<string, unknown>;");
  lines.push("  module: Record<string, unknown>;");
  lines.push("}");
  lines.push("");
  lines.push("function resolveMotionComponent(");
  lines.push("  mod: Record<string, unknown>,");
  lines.push("  exportName: string,");
  lines.push("  motionId: string,");
  lines.push("// eslint-disable-next-line @typescript-eslint/no-explicit-any");
  lines.push("): React.FC<MotionShotProps<any>> {");
  lines.push("  const candidate = mod.default ?? mod[exportName];");
  lines.push("  if (typeof candidate !== \"function\") {");
  lines.push(
    "    throw new Error(`Motion \"${motionId}\" must export default or named component \"${exportName}\"`);",
  );
  lines.push("  }");
  lines.push("  // eslint-disable-next-line @typescript-eslint/no-explicit-any");
  lines.push("  return candidate as React.FC<MotionShotProps<any>>;");
  lines.push("}");
  lines.push("");

  // STYLE_REGISTRY
  lines.push("export const STYLE_REGISTRY: Record<string, DiscoveredStyleEntry> = {");
  for (const s of styles) {
    const modExpr = s.hasModule ? `(${s.varName} as Record<string, unknown>)` : "{}";
    const drawSlotsExpr = s.hasModule
      ? `(${s.varName} as { drawSlots?: StyleDrawSlots }).drawSlots`
      : "undefined";
    const stageExpr = s.hasModule
      ? `(${s.varName} as { stage?: StyleStage }).stage`
      : "undefined";
    lines.push(
      `  "${s.id}": { manifest: ${s.manifestVar} as unknown as StyleManifest, drawSlots: ${drawSlotsExpr}, stage: ${stageExpr}, module: ${modExpr} },`,
    );
  }
  lines.push("};");
  lines.push("");

  // STYLE_NAMESPACES (exposed to custom shots via "vimo-kit/styles")
  lines.push("export const STYLE_NAMESPACES: Record<string, Record<string, unknown>> = {");
  for (const s of styles) {
    const modExpr = s.hasModule ? `(${s.varName} as Record<string, unknown>)` : "{}";
    lines.push(`  ${s.exportName}: ${modExpr},`);
  }
  lines.push("};");
  lines.push("");

  // MOTION_REGISTRY
  lines.push("export const MOTION_REGISTRY: Record<string, DiscoveredMotionEntry> = {");
  for (const m of motions) {
    lines.push(
      `  "${m.id}": { component: resolveMotionComponent(${m.varName} as Record<string, unknown>, "${m.exportName}", "${m.id}"), manifest: ${m.manifestVar} as unknown as MotionManifest },`,
    );
  }
  lines.push("};");
  lines.push("");

  // MOTION_COMPONENTS (exposed to custom shots via "vimo-kit/motions")
  lines.push(
    "// eslint-disable-next-line @typescript-eslint/no-explicit-any",
  );
  lines.push(
    "export const MOTION_COMPONENTS: Record<string, React.FC<MotionShotProps<any>>> = {",
  );
  for (const m of motions) {
    lines.push(`  ${m.exportName}: MOTION_REGISTRY["${m.id}"].component,`);
  }
  lines.push("};");
  lines.push("");

  // EFFECT_REGISTRY & EFFECT_NAMESPACES
  lines.push("export const EFFECT_REGISTRY: Record<string, DiscoveredEffectEntry> = {");
  for (const e of effects) {
    const modExpr = e.hasModule ? `(${e.varName} as Record<string, unknown>)` : "{}";
    lines.push(
      `  "${e.id}": { manifest: ${e.manifestVar} as Record<string, unknown>, module: ${modExpr} },`,
    );
  }
  lines.push("};");
  lines.push("");

  lines.push("export const EFFECT_NAMESPACES: Record<string, Record<string, unknown>> = {");
  for (const e of effects) {
    const modExpr = e.hasModule ? `(${e.varName} as Record<string, unknown>)` : "{}";
    lines.push(`  ${e.exportName}: ${modExpr},`);
  }
  lines.push("};");
  lines.push("");

  lines.push(
    `export const PRIMITIVES_NAMESPACE: Record<string, unknown> = ${
      primitives.hasIndex ? "(primitivesNamespace as Record<string, unknown>)" : "{}"
    };`,
  );
  lines.push(
    `export const PARTS_NAMESPACE: Record<string, unknown> = ${
      parts.hasIndex ? "(partsNamespace as Record<string, unknown>)" : "{}"
    };`,
  );
  lines.push("");

  return `${lines.join("\n")}`;
}

function buildBundleEntryTsx() {
  return [
    "// AUTO-GENERATED by tools/gen-registry.mjs — DO NOT EDIT BY HAND.",
    "// Single Remotion bundle entry wiring @vimo-kit/runtime + @vimo-kit/library.",
    "import * as React from \"react\";",
    "import * as jsxRuntime from \"react/jsx-runtime\";",
    "import * as Remotion from \"remotion\";",
    "import rough from \"roughjs\";",
    "import * as p5Brush from \"p5.brush/standalone\";",
    "import { VimoRoot, createSafeRemotion, type LibraryBindings } from \"@vimo-kit/runtime\";",
    "import * as RuntimePublic from \"@vimo-kit/runtime/public\";",
    "import {",
    "  EFFECT_NAMESPACES,",
    "  MOTION_COMPONENTS,",
    "  MOTION_REGISTRY,",
    "  PARTS_NAMESPACE,",
    "  PRIMITIVES_NAMESPACE,",
    "  STYLE_NAMESPACES,",
    "  STYLE_REGISTRY,",
    "} from \"./registry\";",
    "",
    "const sandboxModules: Record<string, unknown> = {",
    "  react: React,",
    "  \"react/jsx-runtime\": jsxRuntime,",
    "  remotion: createSafeRemotion(Remotion as unknown as Record<string, unknown>),",
    "  roughjs: { __esModule: true, default: rough },",
    "  \"p5.brush/standalone\": p5Brush,",
    "  \"vimo-kit/runtime\": RuntimePublic,",
    "  \"vimo-kit/primitives\": PRIMITIVES_NAMESPACE,",
    "  \"vimo-kit/parts\": PARTS_NAMESPACE,",
    "  \"vimo-kit/styles\": STYLE_NAMESPACES,",
    "  \"vimo-kit/motions\": MOTION_COMPONENTS,",
    "  \"vimo-kit/effects\": EFFECT_NAMESPACES,",
    "};",
    "",
    "export const LIBRARY_BINDINGS: LibraryBindings = {",
    "  styles: STYLE_REGISTRY,",
    "  motions: MOTION_REGISTRY,",
    "  sandboxModules,",
    "};",
    "",
    "const AppRoot: React.FC = () => <VimoRoot bindings={LIBRARY_BINDINGS} />;",
    "",
    "Remotion.registerRoot(AppRoot);",
    "",
  ].join("\n");
}

function buildCatalogL0Json({ styles, motions, effects, primitives, parts, sfx }) {
  const items = [];

  for (const s of styles) {
    items.push({
      id: s.id,
      kind: "style",
      title: s.manifest.title || s.exportName,
      summary: s.manifest.summary || s.manifest.description || s.exportName,
      tags: Array.isArray(s.manifest.tags) ? s.manifest.tags : [],
      aspects: Array.isArray(s.manifest.aspects) ? s.manifest.aspects : ["16:9", "9:16"],
      hasStage: Boolean(s.manifest.hasStage),
      tone: s.manifest.contract?.tone ?? undefined,
      exports: [s.exportName],
    });
  }

  for (const m of motions) {
    items.push({
      id: m.id,
      kind: "motion",
      title: m.manifest.title || m.exportName,
      summary: m.manifest.summary || m.manifest.description || m.exportName,
      tags: Array.isArray(m.manifest.tags) ? m.manifest.tags : [],
      category: m.manifest.category || "other",
      aspects: Array.isArray(m.manifest.aspects) ? m.manifest.aspects : ["16:9", "9:16"],
      exports: [m.exportName],
    });
  }

  for (const p of primitives.items) {
    items.push({
      id: p.id,
      kind: "primitive",
      title: p.title || p.id,
      summary: p.summary || p.id,
      tags: Array.isArray(p.tags) ? p.tags : [],
      exports: Array.isArray(p.exports) ? p.exports : [],
    });
  }

  for (const pt of parts.items) {
    items.push({
      id: pt.id,
      kind: "part",
      title: pt.title || pt.id,
      summary: pt.summary || pt.id,
      tags: Array.isArray(pt.tags) ? pt.tags : [],
      exports: Array.isArray(pt.exports) ? pt.exports : [],
    });
  }

  for (const e of effects) {
    items.push({
      id: e.id,
      kind: "effect",
      title: e.manifest.title || e.exportName,
      summary: e.manifest.summary || e.exportName,
      tags: Array.isArray(e.manifest.tags) ? e.manifest.tags : [],
      category: e.manifest.effectKind || undefined,
      exports: [e.exportName],
    });
  }

  for (const fx of sfx.items) {
    items.push({
      id: fx.id,
      kind: "sfx",
      title: fx.title || fx.id,
      summary: fx.summary || fx.id,
      tags: Array.isArray(fx.tags) ? fx.tags : [],
      exports: Array.isArray(fx.exports) ? fx.exports : [],
    });
  }

  const catalog = {
    version: "0.1.0",
    counts: {
      styles: styles.length,
      motions: motions.length,
      primitives: primitives.items.length,
      parts: parts.items.length,
      effects: effects.length,
      sfx: sfx.items.length,
    },
    items,
  };

  return `${JSON.stringify(catalog, null, 2)}\n`;
}

function buildVimoEnvDts({ styles, motions, effects, primitives, parts }) {
  const lines = [
    "// AUTO-GENERATED by tools/gen-registry.mjs — DO NOT EDIT BY HAND.",
    "// Ambient module declarations used by `vimo check` (`tsc --noEmit`) for custom TSX shots.",
    "",
    "declare module \"vimo-kit/runtime\" {",
    "  export * from \"@vimo-kit/runtime/public\";",
    "}",
    "",
    "declare module \"vimo-kit/primitives\" {",
  ];

  if (primitives.hasIndex) {
    lines.push("  export * from \"../../library/src/primitives/index\";");
  } else {
    lines.push("  export const __primitivesEmpty: true;");
  }
  lines.push("}");
  lines.push("");

  lines.push("declare module \"vimo-kit/parts\" {");
  if (parts.hasIndex) {
    lines.push("  export * from \"../../library/src/parts/index\";");
  } else {
    lines.push("  export const __partsEmpty: true;");
  }
  lines.push("}");
  lines.push("");

  lines.push("declare module \"vimo-kit/styles\" {");
  if (styles.length === 0) {
    lines.push("  export const __stylesEmpty: true;");
  } else {
    for (const s of styles) {
      if (s.hasModule) {
        lines.push(
          `  export const ${s.exportName}: typeof import("../../library/src/styles/${s.id}/index");`,
        );
      } else {
        lines.push(`  export const ${s.exportName}: Record<string, never>;`);
      }
    }
  }
  lines.push("}");
  lines.push("");

  lines.push("declare module \"vimo-kit/motions\" {");
  lines.push("  import type React from \"react\";");
  lines.push("  import type { MotionShotProps } from \"@vimo-kit/runtime/public\";");
  if (motions.length === 0) {
    lines.push("  export const __motionsEmpty: true;");
  } else {
    for (const m of motions) {
      lines.push(
        `  export const ${m.exportName}: React.FC<MotionShotProps<Record<string, unknown>>>;`,
      );
    }
  }
  lines.push("}");
  lines.push("");

  lines.push("declare module \"vimo-kit/effects\" {");
  if (effects.length === 0) {
    lines.push("  export const __effectsEmpty: true;");
  } else {
    for (const e of effects) {
      if (e.hasModule) {
        lines.push(
          `  export const ${e.exportName}: typeof import("../../library/src/effects/${e.id}/index");`,
        );
      } else {
        lines.push(`  export const ${e.exportName}: Record<string, never>;`);
      }
    }
  }
  lines.push("}");
  lines.push("");

  lines.push("declare module \"p5.brush/standalone\" {");
  lines.push("  const brush: Record<string, unknown>;");
  lines.push("  export = brush;");
  lines.push("}");
  lines.push("");

  return lines.join("\n");
}

function writeOrCheck(filePath, content, staleList) {
  const normalized = content.replace(/\r\n/g, "\n");
  if (CHECK_MODE) {
    if (!fs.existsSync(filePath)) {
      staleList.push(`${path.relative(REPO_ROOT, filePath)} (missing)`);
      return;
    }
    const existing = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
    if (existing !== normalized) {
      staleList.push(`${path.relative(REPO_ROOT, filePath)} (out of date)`);
    }
    return;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, normalized, "utf8");
}

function main() {
  const styles = discoverStyles();
  const motions = discoverMotions();
  const effects = discoverEffects();
  const primitives = discoverCategoryManifests("primitives", "primitive");
  const parts = discoverCategoryManifests("parts", "part");
  const sfx = discoverCategoryManifests("sfx", "sfx");

  const data = { styles, motions, effects, primitives, parts, sfx };
  const outputs = [
    [path.join(LIB_GEN, "registry.ts"), buildRegistryTs(data)],
    [path.join(LIB_GEN, "catalog-l0.json"), buildCatalogL0Json(data)],
    [path.join(LIB_GEN, "bundle-entry.tsx"), buildBundleEntryTsx()],
    [path.join(RUNTIME_GEN, "vimo-env.d.ts"), buildVimoEnvDts(data)],
  ];

  const stale = [];
  for (const [filePath, content] of outputs) {
    writeOrCheck(filePath, content, stale);
  }

  if (CHECK_MODE) {
    if (stale.length > 0) {
      console.error("Generated registry files are stale. Run `npm run gen` to update:");
      for (const item of stale) console.error(`  - ${item}`);
      process.exit(1);
    }
    console.log(
      `gen:check OK (${styles.length} styles, ${motions.length} motions, ${primitives.items.length} primitives, ${parts.items.length} parts, ${effects.length} effects, ${sfx.items.length} sfx)`,
    );
    return;
  }

  console.log(
    `Generated registry files (${styles.length} styles, ${motions.length} motions, ${primitives.items.length} primitives, ${parts.items.length} parts, ${effects.length} effects, ${sfx.items.length} sfx)`,
  );
}

main();
