#!/usr/bin/env node
/**
 * tools/rewrite-workspace-imports.mjs
 *
 * Rewrites internal workspace specifiers (`@vimo-kit/*`) inside compiled
 * `packages/{schema,runtime,engine,mcp,cli}/dist/**\/*.{js,d.ts}` files to exact
 * POSIX relative paths so the published single `vimo-kit` npm package runs
 * self-contained with zero `ERR_MODULE_NOT_FOUND` on external installs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const WORKSPACE_DIST_DIRS = ["schema", "runtime", "engine", "mcp", "cli"].map((pkg) =>
  path.join(REPO_ROOT, "packages", pkg, "dist"),
);

const SPECIFIER_TARGETS = new Map([
  ["@vimo-kit/runtime/public", path.join(REPO_ROOT, "packages", "runtime", "dist", "public.js")],
  ["@vimo-kit/runtime", path.join(REPO_ROOT, "packages", "runtime", "dist", "index.js")],
  ["@vimo-kit/schema", path.join(REPO_ROOT, "packages", "schema", "dist", "index.js")],
  ["@vimo-kit/engine", path.join(REPO_ROOT, "packages", "engine", "dist", "index.js")],
  ["@vimo-kit/mcp", path.join(REPO_ROOT, "packages", "mcp", "dist", "index.js")],
  ["@vimo-kit/cli", path.join(REPO_ROOT, "packages", "cli", "dist", "index.js")],
]);

const CHECK_MODE = process.argv.includes("--check");

function collectDistFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectDistFiles(full, out);
    } else if (entry.name.endsWith(".js") || entry.name.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

function toPosixRelative(fromFile, targetFile) {
  let rel = path.relative(path.dirname(fromFile), targetFile).replace(/\\/g, "/");
  if (!rel.startsWith(".")) rel = `./${rel}`;
  return rel;
}

function rewriteFileContent(filePath, source) {
  let count = 0;

  const replaceSpecifier = (specifier) => {
    const target = SPECIFIER_TARGETS.get(specifier);
    if (!target) return null;
    count++;
    return toPosixRelative(filePath, target);
  };

  // 1. Static `from "@vimo-kit/..."` (import/export declarations)
  let updated = source.replace(
    /(\bfrom\s+)(["'])(@vimo-kit\/[a-z0-9/_-]+)\2/g,
    (full, prefix, quote, spec) => {
      const next = replaceSpecifier(spec);
      return next ? `${prefix}${quote}${next}${quote}` : full;
    },
  );

  // 2. Side-effect `import "@vimo-kit/..."`
  updated = updated.replace(
    /(\bimport\s+)(["'])(@vimo-kit\/[a-z0-9/_-]+)\2/g,
    (full, prefix, quote, spec) => {
      const next = replaceSpecifier(spec);
      return next ? `${prefix}${quote}${next}${quote}` : full;
    },
  );

  // 3. Dynamic `import("@vimo-kit/...")` and TS `import("@vimo-kit/...")` type queries
  updated = updated.replace(
    /(\bimport\s*\(\s*)(["'])(@vimo-kit\/[a-z0-9/_-]+)\2(\s*\))/g,
    (full, prefix, quote, spec, suffix) => {
      const next = replaceSpecifier(spec);
      return next ? `${prefix}${quote}${next}${quote}${suffix}` : full;
    },
  );

  return { updated, count };
}

function main() {
  const files = WORKSPACE_DIST_DIRS.flatMap((dir) => collectDistFiles(dir));
  let touchedFiles = 0;
  let totalRewrites = 0;
  const stale = [];

  for (const filePath of files) {
    const original = fs.readFileSync(filePath, "utf8");
    const { updated, count } = rewriteFileContent(filePath, original);
    if (count > 0 && updated !== original) {
      touchedFiles++;
      totalRewrites += count;
      if (CHECK_MODE) {
        stale.push(path.relative(REPO_ROOT, filePath));
      } else {
        fs.writeFileSync(filePath, updated, "utf8");
      }
    }
  }

  if (CHECK_MODE) {
    if (stale.length > 0) {
      console.error("Unrewritten @vimo-kit/* workspace imports found in dist/:");
      for (const f of stale) console.error(`  - ${f}`);
      process.exit(1);
    }
    console.log(`rewrite-workspace-imports --check OK (${files.length} dist files scanned)`);
    return;
  }

  console.log(
    `Rewrote ${totalRewrites} workspace import(s) across ${touchedFiles}/${files.length} dist file(s)`,
  );
}

main();
