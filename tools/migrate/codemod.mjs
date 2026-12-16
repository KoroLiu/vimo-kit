#!/usr/bin/env node
/**
 * tools/migrate/codemod.mjs
 *
 * Reusable ts-morph AST migration helper that reads `tools/migrate/rename-map.json`
 * and rewrites legacy Chinese-identifier TypeScript/TSX assets (imports, runtime symbols,
 * DrawSlots, StyleContract fields/enums, shape roles, and component exports) to
 * English `vimo-kit` equivalents.
 *
 * Usage:
 *   node tools/migrate/codemod.mjs --help
 *   node tools/migrate/codemod.mjs --in <file-or-dir> --dry-run
 *   node tools/migrate/codemod.mjs --in <file-or-dir> --out <target-dir>
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Project, SyntaxKind } from "ts-morph";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MAP_PATH = path.join(__dirname, "rename-map.json");

function printHelp() {
  console.log(`vimo-kit AST Migration Codemod (ts-morph)

Usage:
  node tools/migrate/codemod.mjs --in <file-or-dir> [options]

Options:
  --in <path>       Input .ts/.tsx file or directory to scan recursively (required unless --help)
  --out <path>      Output file or directory (if omitted, edits in-place unless --dry-run)
  --map <path>      Path to rename-map.json (default: tools/migrate/rename-map.json)
  --dry-run         Analyze and report rewrites without writing any files
  --json            Emit machine-readable JSON summary
  -h, --help        Show this help message

What it rewrites:
  1. Legacy module specifiers (e.g. runtime, primitives, parts, styles, motions, effects)
  2. Runtime types, hooks, helpers, and brush utilities
  3. StyleContract property chains (e.g. typography.fonts, shape.radiusScale, motion.feel)
  4. DrawSlots identifiers, slot keys, and prop names
  5. Contract string enums and vector shape role literals
  6. Primitive, part, style, and motion exported symbol names
`);
}

function parseArgs(argv) {
  const args = {
    input: null,
    output: null,
    mapPath: DEFAULT_MAP_PATH,
    dryRun: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      args.help = true;
    } else if (token === "--dry-run") {
      args.dryRun = true;
    } else if (token === "--json") {
      args.json = true;
    } else if (token === "--in" && i + 1 < argv.length) {
      args.input = argv[++i];
    } else if (token === "--out" && i + 1 < argv.length) {
      args.output = argv[++i];
    } else if (token === "--map" && i + 1 < argv.length) {
      args.mapPath = argv[++i];
    } else {
      throw new Error(`Unknown or incomplete argument: ${token}`);
    }
  }
  return args;
}

/**
 * Flatten rename-map.json into lookup tables for AST rewriting.
 */
function buildLookupTables(renameMap) {
  const moduleMap = new Map();
  const identifierMap = new Map();
  const propertyMap = new Map();
  const stringEnumMap = new Map();

  const rt = renameMap.runtime ?? {};
  for (const [zh, en] of Object.entries(rt.modules ?? {})) {
    moduleMap.set(zh, en);
  }

  // Direct symbol renames across runtime, primitives, parts, styles, and motions
  const symbolSections = [
    rt.types,
    rt.drawSlots,
    rt.stage,
    rt.brush,
    rt.subjectImage,
    renameMap.primitives?.symbols,
    renameMap.parts?.symbols,
  ];
  for (const section of symbolSections) {
    if (!section) continue;
    for (const [zh, en] of Object.entries(section)) {
      if (zh !== en) {
        identifierMap.set(zh, en);
      }
    }
  }

  // Contract top-level and nested properties
  for (const [zh, en] of Object.entries(rt.contract ?? {})) {
    if (zh.includes(".")) {
      const zhLeaf = zh.split(".").pop();
      const enLeaf = en.split(".").pop();
      if (zhLeaf && enLeaf && zhLeaf !== enLeaf) {
        propertyMap.set(zhLeaf, enLeaf);
      }
    } else if (zh !== en) {
      identifierMap.set(zh, en);
      propertyMap.set(zh, en);
    }
  }

  // DrawSlot keys and stage keys also appear as property accesses / object literal keys
  for (const section of [rt.drawSlots, rt.stage, rt.subjectImage]) {
    if (!section) continue;
    for (const [zh, en] of Object.entries(section)) {
      if (zh !== en) {
        propertyMap.set(zh, en);
      }
    }
  }

  // Style and motion export names
  for (const group of Object.values(renameMap.styles ?? {})) {
    if (!Array.isArray(group)) continue;
    for (const item of group) {
      if (item.zhDir && item.exportName) {
        identifierMap.set(item.zhDir, item.exportName);
      }
    }
  }
  for (const group of Object.values(renameMap.motions ?? {})) {
    if (!Array.isArray(group)) continue;
    for (const item of group) {
      if (item.zhDir && item.exportName) {
        identifierMap.set(item.zhDir, item.exportName);
      }
    }
  }

  // String literal enums (contract enums + shape roles + effect ids)
  for (const section of [
    rt.contractEnums,
    rt.shapeRoles,
    renameMap.effects?.transitions,
    renameMap.effects?.simplePostFx,
    renameMap.effects?.heroPostFx,
  ]) {
    if (!section) continue;
    for (const [zh, en] of Object.entries(section)) {
      if (zh !== en) {
        stringEnumMap.set(zh, en);
      }
    }
  }

  return { moduleMap, identifierMap, propertyMap, stringEnumMap };
}

/**
 * Rewrite module specifier from legacy relative or virtual paths to vimo-kit package specifiers.
 */
function rewriteModuleSpecifier(specifier, moduleMap) {
  if (moduleMap.has(specifier)) {
    return moduleMap.get(specifier);
  }
  const normalized = specifier.replace(/\\/g, "/");
  for (const [zhPrefix, enPkg] of moduleMap.entries()) {
    if (normalized === zhPrefix || normalized.startsWith(`${zhPrefix}/`)) {
      return enPkg;
    }
  }
  // Relative imports inside the legacy asset library pointing to runtime/primitives/parts
  if (/(?:^|\/)(?:\.\.\/)+/.test(normalized)) {
    for (const [zhKey, enPkg] of moduleMap.entries()) {
      const seg = zhKey.split("/").pop();
      if (seg && normalized.includes(`/${seg}`)) {
        if (enPkg === "vimo-kit/runtime") {
          return "@vimo-kit/runtime/public";
        }
        return enPkg;
      }
    }
  }
  return specifier;
}

function collectFiles(inputPath) {
  const stat = fs.statSync(inputPath);
  if (stat.isFile()) {
    return /\.(?:ts|tsx)$/.test(inputPath) ? [inputPath] : [];
  }
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(?:ts|tsx)$/.test(entry.name)) {
        out.push(full);
      }
    }
  };
  walk(inputPath);
  return out.sort((a, b) => a.localeCompare(b, "en"));
}

function transformSourceFile(sourceFile, tables) {
  const stats = {
    importsRewritten: 0,
    identifiersRewritten: 0,
    propertiesRewritten: 0,
    literalsRewritten: 0,
  };

  // 1. Rewrite import & export module specifiers
  for (const decl of sourceFile.getImportDeclarations()) {
    const current = decl.getModuleSpecifierValue();
    const next = rewriteModuleSpecifier(current, tables.moduleMap);
    if (next !== current) {
      decl.setModuleSpecifier(next);
      stats.importsRewritten++;
    }
    for (const named of decl.getNamedImports()) {
      const name = named.getName();
      const mapped = tables.identifierMap.get(name);
      if (mapped && mapped !== name) {
        named.setName(mapped);
        stats.identifiersRewritten++;
      }
    }
  }

  for (const decl of sourceFile.getExportDeclarations()) {
    const current = decl.getModuleSpecifierValue();
    if (current) {
      const next = rewriteModuleSpecifier(current, tables.moduleMap);
      if (next !== current) {
        decl.setModuleSpecifier(next);
        stats.importsRewritten++;
      }
    }
  }

  // 2. Rewrite property access expressions (e.g. legacy contract paths -> c.shape.radiusScale)
  for (const propAccess of sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)) {
    const nameNode = propAccess.getNameNode();
    const current = nameNode.getText();
    const mapped = tables.propertyMap.get(current) ?? tables.identifierMap.get(current);
    if (mapped && mapped !== current) {
      nameNode.replaceWithText(mapped);
      stats.propertiesRewritten++;
    }
  }

  // 3. Rewrite object property assignments & shorthand properties
  for (const propAssign of sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAssignment)) {
    const nameNode = propAssign.getNameNode();
    if (nameNode.getKind() === SyntaxKind.Identifier) {
      const current = nameNode.getText();
      const mapped = tables.propertyMap.get(current);
      if (mapped && mapped !== current) {
        nameNode.replaceWithText(mapped);
        stats.propertiesRewritten++;
      }
    }
  }

  // 4. Rewrite JSX attribute names (e.g. legacy slot prop names -> progress={p})
  for (const attr of sourceFile.getDescendantsOfKind(SyntaxKind.JsxAttribute)) {
    const nameNode = attr.getNameNode();
    const current = nameNode.getText();
    const mapped = tables.propertyMap.get(current);
    if (mapped && mapped !== current) {
      nameNode.replaceWithText(mapped);
      stats.propertiesRewritten++;
    }
  }

  // 5. Rewrite remaining standalone identifiers (declarations, calls, type references)
  for (const id of sourceFile.getDescendantsOfKind(SyntaxKind.Identifier)) {
    const parent = id.getParent();
    if (
      parent &&
      (parent.getKind() === SyntaxKind.ImportSpecifier ||
        parent.getKind() === SyntaxKind.PropertyAccessExpression ||
        parent.getKind() === SyntaxKind.JsxAttribute)
    ) {
      continue;
    }
    const current = id.getText();
    const mapped = tables.identifierMap.get(current);
    if (mapped && mapped !== current) {
      id.replaceWithText(mapped);
      stats.identifiersRewritten++;
    }
  }

  // 6. Rewrite known enum / shape-role string literals
  for (const literal of sourceFile.getDescendantsOfKind(SyntaxKind.StringLiteral)) {
    const parent = literal.getParent();
    if (
      parent &&
      (parent.getKind() === SyntaxKind.ImportDeclaration ||
        parent.getKind() === SyntaxKind.ExportDeclaration)
    ) {
      continue;
    }
    const current = literal.getLiteralValue();
    const mapped = tables.stringEnumMap.get(current);
    if (mapped && mapped !== current) {
      literal.setLiteralValue(mapped);
      stats.literalsRewritten++;
    }
  }

  return stats;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }
  if (!args.input) {
    console.error("Error: --in <file-or-dir> is required. Run with --help for usage.");
    process.exit(1);
  }

  const resolvedMap = path.resolve(args.mapPath);
  if (!fs.existsSync(resolvedMap)) {
    console.error(`Error: rename map not found at ${resolvedMap}`);
    process.exit(1);
  }
  const renameMap = JSON.parse(fs.readFileSync(resolvedMap, "utf8"));
  const tables = buildLookupTables(renameMap);

  const resolvedIn = path.resolve(args.input);
  if (!fs.existsSync(resolvedIn)) {
    console.error(`Error: input path not found: ${resolvedIn}`);
    process.exit(1);
  }
  const files = collectFiles(resolvedIn);
  const inputIsDir = fs.statSync(resolvedIn).isDirectory();

  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: {
      jsx: 4, // ReactJSX
      allowJs: false,
    },
  });

  const results = [];
  let totalChanges = 0;

  for (const filePath of files) {
    const raw = fs.readFileSync(filePath, "utf8");
    const sf = project.createSourceFile(filePath, raw, { overwrite: true });
    const stats = transformSourceFile(sf, tables);
    const changes =
      stats.importsRewritten +
      stats.identifiersRewritten +
      stats.propertiesRewritten +
      stats.literalsRewritten;
    totalChanges += changes;

    let outPath = filePath;
    if (args.output) {
      const resolvedOut = path.resolve(args.output);
      if (inputIsDir) {
        const rel = path.relative(resolvedIn, filePath);
        outPath = path.join(resolvedOut, rel);
      } else {
        outPath = resolvedOut;
      }
    }

    if (!args.dryRun && (changes > 0 || args.output)) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, sf.getFullText(), "utf8");
    }

    results.push({
      file: path.relative(process.cwd(), filePath),
      output: args.dryRun ? null : path.relative(process.cwd(), outPath),
      changes,
      ...stats,
    });
  }

  const summary = {
    mode: args.dryRun ? "dry-run" : "write",
    filesProcessed: files.length,
    totalChanges,
    results,
  };

  if (args.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `[codemod:${summary.mode}] processed ${summary.filesProcessed} file(s), ${summary.totalChanges} AST rewrite(s)`,
    );
    for (const r of results) {
      console.log(
        `  - ${r.file}: ${r.changes} rewrites (imports=${r.importsRewritten}, ids=${r.identifiersRewritten}, props=${r.propertiesRewritten}, literals=${r.literalsRewritten})`,
      );
    }
  }
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
