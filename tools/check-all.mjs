#!/usr/bin/env node
/**
 * tools/check-all.mjs
 *
 * Unified CI / pre-release verification gate for `vimo-kit`:
 *   1. Registry & vimo-env.d.ts freshness (`npm run gen:check`)
 *   2. Dependency boundary & package.json hygiene audit
 *   3. TypeScript workspace typecheck (`npm run typecheck`)
 *   4. Unit & security tests (`node --test ...`)
 *   5. Sanitization audit (`node tools/audit-sanitization.mjs`)
 *   6. License, attribution, host config & SKILL.md <= 250-line check
 *   7. `npm pack --dry-run` size & cleanliness check
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const MAX_PACK_UNPACKED_BYTES = 25 * 1024 * 1024;
const MAX_SKILL_LINES = 250;

const FORBIDDEN_HEAVY_DEPS = [
  "three",
  "@react-three/fiber",
  "@react-three/drei",
  "@react-three/postprocessing",
  "postprocessing",
  "d3-geo",
  "topojson-client",
  "world-atlas",
];

const NODE_BUILTINS = new Set([
  "assert",
  "buffer",
  "child_process",
  "cluster",
  "crypto",
  "dgram",
  "dns",
  "events",
  "fs",
  "http",
  "http2",
  "https",
  "inspector",
  "module",
  "net",
  "os",
  "path",
  "perf_hooks",
  "process",
  "querystring",
  "readline",
  "repl",
  "stream",
  "string_decoder",
  "timers",
  "tls",
  "tty",
  "url",
  "util",
  "v8",
  "vm",
  "worker_threads",
  "zlib",
]);

function runCmd(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    shell: opts.shell ?? false,
    maxBuffer: 20 * 1024 * 1024,
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
  };
}

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (entry.isFile() && (!exts || exts.has(path.extname(entry.name).toLowerCase()))) {
      out.push(full);
    }
  }
  return out;
}

function extractImports(source) {
  const specs = [];
  const re = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    specs.push(m[1] || m[2] || m[3]);
  }
  return specs;
}

function isNodeBuiltin(spec) {
  if (spec.startsWith("node:")) return true;
  const base = spec.split("/")[0];
  return NODE_BUILTINS.has(base);
}

function checkDepBoundaries() {
  const errors = [];
  const codeExts = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);

  // 1. library/src (excluding sfx/ node generator scripts if any? Check all ts/tsx/mjs in library/src except explicit sfx/)
  const libDir = path.join(REPO_ROOT, "packages", "library", "src");
  for (const f of walkFiles(libDir, codeExts)) {
    const rel = path.relative(REPO_ROOT, f).split(path.sep).join("/");
    if (rel.startsWith("packages/library/src/generated/")) continue;
    const src = fs.readFileSync(f, "utf8");
    for (const spec of extractImports(src)) {
      if (isNodeBuiltin(spec) && !rel.startsWith("packages/library/src/sfx/")) {
        errors.push(`${rel}: library must not import Node built-in "${spec}"`);
      }
      for (const heavy of FORBIDDEN_HEAVY_DEPS) {
        if (spec === heavy || spec.startsWith(`${heavy}/`)) {
          errors.push(`${rel}: library must not import excluded heavy dependency "${spec}"`);
        }
      }
    }
  }

  // 2. runtime/src must never import @vimo-kit/library or Node built-ins
  const runtimeDir = path.join(REPO_ROOT, "packages", "runtime", "src");
  for (const f of walkFiles(runtimeDir, codeExts)) {
    const rel = path.relative(REPO_ROOT, f).split(path.sep).join("/");
    const src = fs.readFileSync(f, "utf8");
    for (const spec of extractImports(src)) {
      if (spec.includes("@vimo-kit/library") || /(?:^|\/)library(?:\/|$)/.test(spec)) {
        errors.push(`${rel}: runtime must never import library ("${spec}")`);
      }
      if (isNodeBuiltin(spec)) {
        errors.push(`${rel}: runtime must not import Node built-in "${spec}"`);
      }
    }
  }

  // 3. engine/src must never import .tsx from runtime or library
  const engineDir = path.join(REPO_ROOT, "packages", "engine", "src");
  for (const f of walkFiles(engineDir, codeExts)) {
    const rel = path.relative(REPO_ROOT, f).split(path.sep).join("/");
    const src = fs.readFileSync(f, "utf8");
    for (const spec of extractImports(src)) {
      if (
        spec.endsWith(".tsx") ||
        spec.startsWith("@vimo-kit/library") ||
        spec.startsWith("@vimo-kit/runtime")
      ) {
        errors.push(`${rel}: engine must not import browser runtime/library TSX ("${spec}")`);
      }
    }
  }

  // 4. Root package.json heavy-dep & pinned @remotion/* version audit
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const heavy of FORBIDDEN_HEAVY_DEPS) {
    if (heavy in allDeps) {
      errors.push(`package.json: forbidden heavy dependency "${heavy}" must not be present`);
    }
  }
  const remotionVersions = new Map();
  for (const [name, ver] of Object.entries(allDeps)) {
    if (name === "remotion" || name.startsWith("@remotion/")) {
      if (!/^\d+\.\d+\.\d+$/.test(String(ver))) {
        errors.push(`package.json: "${name}" must be pinned to an exact version (got "${ver}")`);
      }
      remotionVersions.set(name, String(ver));
    }
  }
  const uniqueRemotionVers = new Set(remotionVersions.values());
  if (uniqueRemotionVers.size > 1) {
    errors.push(
      `package.json: all remotion/@remotion/* packages must share one exact version (found: ${[...uniqueRemotionVers].join(", ")})`,
    );
  }

  return errors.length === 0
    ? { ok: true, detail: "Boundaries clean, zero heavy deps, exact @remotion/* pins" }
    : { ok: false, detail: errors.join("\n") };
}

function checkUnitTests() {
  const testFiles = [];
  const packagesDir = path.join(REPO_ROOT, "packages");
  if (fs.existsSync(packagesDir)) {
    for (const pkgEntry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
      if (!pkgEntry.isDirectory()) continue;
      const testDir = path.join(packagesDir, pkgEntry.name, "test");
      for (const f of walkFiles(testDir, new Set([".mjs", ".js"]))) {
        if (/\.test\.(?:mjs|js)$/.test(f)) {
          testFiles.push(path.relative(REPO_ROOT, f));
        }
      }
    }
  }
  testFiles.sort();
  if (testFiles.length === 0) {
    return { ok: false, detail: "0 test files found under packages/*/test/*.test.mjs" };
  }
  const res = runCmd(process.execPath, ["--test", ...testFiles]);
  return {
    ok: res.ok,
    detail: res.ok
      ? `${testFiles.length} test file(s) passed`
      : [res.stdout, res.stderr].filter(Boolean).join("\n").trim(),
  };
}

function checkLicensesAndHosts() {
  const errors = [];

  const licensePath = path.join(REPO_ROOT, "LICENSE");
  if (!fs.existsSync(licensePath) || !fs.readFileSync(licensePath, "utf8").includes("MIT License")) {
    errors.push("LICENSE missing or does not contain MIT License");
  }

  const noticesPath = path.join(REPO_ROOT, "THIRD_PARTY_NOTICES.md");
  if (!fs.existsSync(noticesPath)) {
    errors.push("THIRD_PARTY_NOTICES.md is missing");
  } else {
    const notices = fs.readFileSync(noticesPath, "utf8");
    for (const token of ["Remotion", "Apache", "video-shotcraft", "OFL"]) {
      if (!notices.includes(token)) {
        errors.push(`THIRD_PARTY_NOTICES.md missing required attribution section: ${token}`);
      }
    }
  }

  for (const lf of ["REMOTION-LICENSE.md", "APACHE-2.0-video-shotcraft.txt", "OFL-1.1.txt"]) {
    if (!fs.existsSync(path.join(REPO_ROOT, "LICENSES", lf))) {
      errors.push(`LICENSES/${lf} is missing`);
    }
  }

  for (const readme of ["README.md", "README.zh-CN.md"]) {
    const rp = path.join(REPO_ROOT, readme);
    if (!fs.existsSync(rp)) {
      errors.push(`${readme} is missing`);
    } else {
      const txt = fs.readFileSync(rp, "utf8");
      if (!txt.includes("Remotion") || !txt.includes("Company License")) {
        errors.push(`${readme} missing prominent Remotion Free/Company License notice`);
      }
    }
  }

  const skillPath = path.join(REPO_ROOT, "hosts", "skill", "vimo-director", "SKILL.md");
  if (!fs.existsSync(skillPath)) {
    errors.push("hosts/skill/vimo-director/SKILL.md is missing");
  } else {
    const lineCount = fs.readFileSync(skillPath, "utf8").split(/\r?\n/).length;
    if (lineCount > MAX_SKILL_LINES) {
      errors.push(`SKILL.md has ${lineCount} lines (strict limit: <= ${MAX_SKILL_LINES})`);
    }
  }

  const hostJsonFiles = walkFiles(path.join(REPO_ROOT, "hosts"), new Set([".json"]));
  for (const jf of hostJsonFiles) {
    try {
      JSON.parse(fs.readFileSync(jf, "utf8"));
    } catch (err) {
      errors.push(`${path.relative(REPO_ROOT, jf)}: invalid JSON (${err.message})`);
    }
  }

  return errors.length === 0
    ? { ok: true, detail: `Licenses, README notices, SKILL.md <= ${MAX_SKILL_LINES} lines, and ${hostJsonFiles.length} host JSON configs OK` }
    : { ok: false, detail: errors.join("\n") };
}

function checkNpmPack() {
  const res = runCmd("npm", ["pack", "--dry-run", "--json"], { shell: true });
  if (!res.ok) {
    return { ok: false, detail: [res.stdout, res.stderr].filter(Boolean).join("\n").trim() };
  }
  let parsed;
  try {
    const jsonStart = res.stdout.indexOf("[");
    parsed = JSON.parse(jsonStart >= 0 ? res.stdout.slice(jsonStart) : res.stdout);
  } catch (err) {
    return { ok: false, detail: `Could not parse npm pack --dry-run --json output: ${err.message}` };
  }
  const info = Array.isArray(parsed) ? parsed[0] : parsed;
  const unpackedSize = Number(info?.unpackedSize ?? 0);
  const files = Array.isArray(info?.files) ? info.files.map((f) => String(f.path)) : [];
  const errors = [];

  if (unpackedSize > MAX_PACK_UNPACKED_BYTES) {
    errors.push(
      `Unpacked tarball size ${(unpackedSize / 1024 / 1024).toFixed(2)} MB exceeds ${(MAX_PACK_UNPACKED_BYTES / 1024 / 1024).toFixed(0)} MB budget`,
    );
  }
  for (const f of files) {
    if (
      f.includes("node_modules/") ||
      f.includes(".cache/") ||
      f.endsWith(".mp4") ||
      f.startsWith(".git/")
    ) {
      errors.push(`Forbidden file leaked into npm tarball: ${f}`);
    }
  }
  if (errors.length > 0) {
    return { ok: false, detail: errors.join("\n") };
  }
  return {
    ok: true,
    detail: `${files.length} files, ${(unpackedSize / 1024 / 1024).toFixed(2)} MB unpacked (< 25 MB)`,
  };
}

function main() {
  const checks = [
    {
      name: "1. Registry freshness (gen:check)",
      run: () => {
        const r = runCmd("npm", ["run", "gen:check"], { shell: true });
        return { ok: r.ok, detail: (r.stdout || r.stderr).trim().split(/\r?\n/).pop() || "" };
      },
    },
    {
      name: "2. Dependency boundaries & package.json",
      run: checkDepBoundaries,
    },
    {
      name: "3. TypeScript typecheck",
      run: () => {
        const r = runCmd("npm", ["run", "typecheck"], { shell: true });
        return {
          ok: r.ok,
          detail: r.ok ? "All workspaces typecheck cleanly" : [r.stdout, r.stderr].filter(Boolean).join("\n").trim(),
        };
      },
    },
    {
      name: "4. Unit & security tests",
      run: checkUnitTests,
    },
    {
      name: "5. Sanitization audit",
      run: () => {
        const r = runCmd(process.execPath, ["tools/audit-sanitization.mjs"]);
        return { ok: r.ok, detail: (r.stdout || r.stderr).trim() };
      },
    },
    {
      name: "6. Licenses, README notices, hosts & SKILL.md",
      run: checkLicensesAndHosts,
    },
    {
      name: "7. npm pack --dry-run budget & cleanliness",
      run: checkNpmPack,
    },
  ];

  let failed = 0;
  console.log("=== vimo-kit Unified Check Gate ===\n");
  for (const check of checks) {
    const result = check.run();
    const badge = result.ok ? "PASS" : "FAIL";
    console.log(`[${badge}] ${check.name}`);
    if (result.detail) {
      for (const line of result.detail.split(/\r?\n/)) {
        console.log(`       ${line}`);
      }
    }
    if (!result.ok) failed++;
  }

  console.log(`\nSummary: ${checks.length - failed}/${checks.length} passed`);
  process.exit(failed === 0 ? 0 : 1);
}

main();
