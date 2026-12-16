import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { ShotSpec } from "@vimo-kit/schema";
import { resolveWorkspaceRoot } from "../bundle/cache.js";
import { resolveSafeProjectPath } from "./assets.js";
import { compileShotTsx, type ShotCheckIssue } from "./compiler.js";

/** Internal shot payload with engine-compiled JS attached strictly after validation. */
export type CompiledShotSpec = ShotSpec & { compiled?: string };

export interface TypecheckShotOptions {
  code: string;
  filename?: string;
  workspaceRoot?: string;
  envDtsPath?: string;
  timeoutMs?: number;
}

export interface TypecheckShotResult {
  ok: boolean;
  typeErrors: ShotCheckIssue[];
  rawOutput: string;
}

export interface CheckShotOptions {
  /** Inline TSX source code. */
  code?: string;
  /** Relative path to TSX file inside `projectRoot`. */
  codeFile?: string;
  /** Shot specification object (if provided, reads `shot.code` or `shot.codeFile`). */
  shot?: Partial<ShotSpec>;
  /** Project root used to safely resolve `codeFile` without path traversal. */
  projectRoot?: string;
  /** Workspace root containing `packages/runtime/generated/vimo-env.d.ts`. */
  workspaceRoot?: string;
  /** Override path to `vimo-env.d.ts`. */
  envDtsPath?: string;
  /** Run real `tsc --noEmit` against `vimo-env.d.ts` (default true). */
  runTypecheck?: boolean;
  /** Timeout for `tsc --noEmit` in milliseconds (default 30000). */
  typecheckTimeoutMs?: number;
}

export interface CheckShotResult {
  ok: boolean;
  compiled: string | null;
  issues: ShotCheckIssue[];
  typeErrors: ShotCheckIssue[];
  problems: string[];
}

function toPosixPath(p: string): string {
  return p.split(path.sep).join("/");
}

/**
 * Strip any untrusted `compiled` field from an incoming shot spec so callers can NEVER
 * smuggle pre-compiled JavaScript past static blacklist validation.
 */
export function stripUntrustedCompiled<T extends Partial<ShotSpec>>(shot: T): Omit<T, "compiled"> {
  const copy = { ...(shot as T & { compiled?: unknown }) };
  delete copy.compiled;
  return copy;
}

function collectAncestorNodeModules(startDir: string): string[] {
  const dirs: string[] = [];
  let cur = path.resolve(startDir);
  for (let depth = 0; depth < 12; depth++) {
    const candidate = path.join(cur, "node_modules");
    if (fs.existsSync(candidate)) dirs.push(candidate);
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return dirs;
}

function resolveTscScriptPath(workspaceRoot: string): string {
  const candidates = [
    path.join(workspaceRoot, "node_modules", "typescript", "bin", "tsc"),
    path.join(workspaceRoot, "packages", "engine", "node_modules", "typescript", "bin", "tsc"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  try {
    const req = createRequire(path.join(workspaceRoot, "package.json"));
    const tsPkgPath = req.resolve("typescript/package.json");
    const binPath = path.join(path.dirname(tsPkgPath), "bin", "tsc");
    if (fs.existsSync(binPath)) return binPath;
  } catch {
    // Fall through to error
  }
  throw new Error(
    `Unable to locate TypeScript CLI (typescript/bin/tsc) from ${workspaceRoot}. Ensure dependencies are installed.`,
  );
}

function findFirstExisting(paths: string[]): string | null {
  for (const p of paths) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * Run a real `tsc --noEmit` typecheck on custom TSX shot code against
 * `packages/runtime/generated/vimo-env.d.ts` using an isolated temporary tsconfig in `os.tmpdir()`.
 * Works both inside a monorepo workspace and when installed under `node_modules/vimo-kit`.
 * Always cleans up temp files in `finally`.
 */
export function typecheckShotTsx(options: TypecheckShotOptions): TypecheckShotResult {
  const workspaceRoot = options.workspaceRoot
    ? path.resolve(options.workspaceRoot)
    : resolveWorkspaceRoot();
  const envDtsPath = options.envDtsPath
    ? path.resolve(options.envDtsPath)
    : path.join(workspaceRoot, "packages", "runtime", "generated", "vimo-env.d.ts");

  if (!fs.existsSync(envDtsPath)) {
    return {
      ok: false,
      typeErrors: [
        {
          code: "type_error",
          ruleId: "missing-vimo-env",
          message: `Missing ambient declarations at ${envDtsPath}. Run \`npm run gen\` first.`,
        },
      ],
      rawOutput: "",
    };
  }

  const tscScript = resolveTscScriptPath(workspaceRoot);
  const safeBaseName = path
    .basename(options.filename || "Shot.tsx")
    .replace(/[^A-Za-z0-9_.-]/g, "_");
  const shotFileName = safeBaseName.endsWith(".tsx") ? safeBaseName : `${safeBaseName}.tsx`;

  const nonce = crypto.randomBytes(6).toString("hex");
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `vimo-tsc-${nonce}-`));

  try {
    const tempShotPath = path.join(tempDir, shotFileName);
    fs.writeFileSync(tempShotPath, options.code, "utf8");

    const runtimePublicTarget = fs.existsSync(
      path.join(workspaceRoot, "packages", "runtime", "dist", "public.d.ts"),
    )
      ? "./packages/runtime/dist/public.d.ts"
      : "./packages/runtime/src/public.ts";
    const schemaTarget = fs.existsSync(
      path.join(workspaceRoot, "packages", "schema", "dist", "index.d.ts"),
    )
      ? "./packages/schema/dist/index.d.ts"
      : "./packages/schema/src/index.ts";

    const nodeModulesDirs = collectAncestorNodeModules(workspaceRoot);
    const typeRoots = nodeModulesDirs
      .map((nm) => path.join(nm, "@types"))
      .filter((d) => fs.existsSync(d))
      .map(toPosixPath);

    const reactTypes = findFirstExisting(
      nodeModulesDirs.map((nm) => path.join(nm, "@types", "react", "index.d.ts")),
    );
    const reactJsxRuntime = findFirstExisting(
      nodeModulesDirs.map((nm) => path.join(nm, "@types", "react", "jsx-runtime.d.ts")),
    );
    const reactJsxDevRuntime = findFirstExisting(
      nodeModulesDirs.map((nm) => path.join(nm, "@types", "react", "jsx-dev-runtime.d.ts")),
    );
    const reactDomTypes = findFirstExisting(
      nodeModulesDirs.map((nm) => path.join(nm, "@types", "react-dom", "index.d.ts")),
    );

    const pathMap: Record<string, string[]> = {
      "@vimo-kit/runtime/public": [runtimePublicTarget],
      "@vimo-kit/schema": [schemaTarget],
    };
    if (reactTypes) pathMap.react = [toPosixPath(reactTypes)];
    if (reactJsxRuntime) pathMap["react/jsx-runtime"] = [toPosixPath(reactJsxRuntime)];
    if (reactJsxDevRuntime) pathMap["react/jsx-dev-runtime"] = [toPosixPath(reactJsxDevRuntime)];
    if (reactDomTypes) pathMap["react-dom"] = [toPosixPath(reactDomTypes)];

    const wildcardTargets: string[] = [];
    for (const nm of nodeModulesDirs) {
      wildcardTargets.push(`${toPosixPath(nm)}/*`);
      wildcardTargets.push(`${toPosixPath(path.join(nm, "@types"))}/*`);
    }
    if (wildcardTargets.length > 0) {
      pathMap["*"] = wildcardTargets;
    }

    const tsconfig = {
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2023", "DOM"],
        module: "ESNext",
        moduleResolution: "Bundler",
        jsx: "react-jsx",
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        esModuleInterop: true,
        resolveJsonModule: true,
        isolatedModules: true,
        baseUrl: toPosixPath(workspaceRoot),
        ...(typeRoots.length > 0 ? { typeRoots } : {}),
        types: ["react"],
        paths: pathMap,
      },
      files: [toPosixPath(envDtsPath), toPosixPath(tempShotPath)],
    };

    const tsconfigPath = path.join(tempDir, "tsconfig.json");
    fs.writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2), "utf8");

    const result = spawnSync(
      process.execPath,
      [tscScript, "--noEmit", "--pretty", "false", "-p", tsconfigPath],
      {
        encoding: "utf8",
        timeout: options.timeoutMs ?? 30_000,
        maxBuffer: 1 << 23,
      },
    );

    const rawOutput = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim();
    if (result.status === 0) {
      return { ok: true, typeErrors: [], rawOutput };
    }

    const typeErrors: ShotCheckIssue[] = [];
    const normalizedShotPosix = toPosixPath(tempShotPath).toLowerCase();
    const lines = rawOutput.split(/\r?\n/);

    for (const line of lines) {
      const m = /^(.+?)\((\d+),(\d+)\):\s*error\s+(TS\d+):\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      const filePart = m[1].replace(/\\/g, "/").toLowerCase();
      if (
        filePart === normalizedShotPosix ||
        filePart.endsWith(`/${shotFileName.toLowerCase()}`)
      ) {
        typeErrors.push({
          code: "type_error",
          ruleId: m[4],
          line: Number(m[2]),
          column: Number(m[3]),
          message: `Type error (line ${m[2]}, col ${m[3]}, ${m[4]}): ${m[5]}`,
        });
      }
    }

    if (typeErrors.length === 0) {
      const summary =
        lines.filter(Boolean).slice(0, 6).join(" | ") ||
        result.error?.message ||
        "tsc --noEmit failed";
      typeErrors.push({
        code: "type_error",
        ruleId: "tsc-failed",
        message: `TypeScript check failed: ${summary}`,
      });
    }

    return { ok: false, typeErrors, rawOutput };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

/**
 * Full zero-render static verification for a custom TSX shot:
 * 1. Safely resolves `codeFile` inside `projectRoot` if provided.
 * 2. Runs static security & determinism blacklist + TSX compilation + virtual module allowlist.
 * 3. Runs real `tsc --noEmit` against `packages/runtime/generated/vimo-env.d.ts`.
 */
export function checkShot(options: CheckShotOptions): CheckShotResult {
  const shot = options.shot;
  let code = options.code ?? shot?.code;
  const codeFile = options.codeFile ?? shot?.codeFile;
  let filename = codeFile ? path.basename(codeFile) : "Shot.tsx";

  if (!code && codeFile) {
    const projectRoot = options.projectRoot ?? process.cwd();
    try {
      const safePath = resolveSafeProjectPath(projectRoot, codeFile);
      code = fs.readFileSync(safePath, "utf8");
      filename = path.basename(safePath);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const issue: ShotCheckIssue = {
        code: "sandbox_violation",
        ruleId: "unsafe-code-file",
        message: `Cannot read shot codeFile "${codeFile}": ${message}`,
      };
      return {
        ok: false,
        compiled: null,
        issues: [issue],
        typeErrors: [],
        problems: [issue.message],
      };
    }
  }

  if (!code) {
    const issue: ShotCheckIssue = {
      code: "compile_error",
      ruleId: "missing-code",
      message: "No shot TSX code or codeFile provided to checkShot().",
    };
    return {
      ok: false,
      compiled: null,
      issues: [issue],
      typeErrors: [],
      problems: [issue.message],
    };
  }

  const compiledRes = compileShotTsx(code, filename);
  const issues: ShotCheckIssue[] = [...compiledRes.issues];
  let typeErrors: ShotCheckIssue[] = [];

  if (options.runTypecheck !== false && compiledRes.ok) {
    const tc = typecheckShotTsx({
      code,
      filename,
      workspaceRoot: options.workspaceRoot,
      envDtsPath: options.envDtsPath,
      timeoutMs: options.typecheckTimeoutMs,
    });
    typeErrors = tc.typeErrors;
    issues.push(...typeErrors);
  }

  const ok = issues.length === 0 && compiledRes.compiled !== null;
  return {
    ok,
    compiled: ok ? compiledRes.compiled : null,
    issues,
    typeErrors,
    problems: issues.map((i) => i.message),
  };
}
