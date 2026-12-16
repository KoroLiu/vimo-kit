import ts from "typescript";
import {
  ALLOWED_VIRTUAL_MODULES,
  STATIC_BLACKLIST_RULES,
  stripCommentsPreservingStrings,
} from "./blacklist.js";

export const MAX_SHOT_CODE_CHARS = 60_000;

export interface ShotCheckIssue {
  code: "sandbox_violation" | "compile_error" | "type_error";
  ruleId?: string;
  message: string;
  line?: number;
  column?: number;
  suggestion?: string;
}

export interface ValidateShotCodeResult {
  ok: boolean;
  issues: ShotCheckIssue[];
  problems: string[];
}

export interface CompileShotResult {
  ok: boolean;
  compiled: string | null;
  issues: ShotCheckIssue[];
  problems: string[];
}

function findLineNumber(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === "\n") line++;
  }
  return line;
}

/**
 * Inspect raw TSX source for forbidden globals, non-deterministic APIs, external URLs,
 * and non-allowlisted `require(...)` calls.
 */
export function validateShotCode(code: string): ValidateShotCodeResult {
  const issues: ShotCheckIssue[] = [];

  if (typeof code !== "string" || !code.trim()) {
    issues.push({
      code: "compile_error",
      ruleId: "empty-code",
      message: "Shot TSX code is empty.",
      suggestion: "Provide a valid TSX module with `export default` returning a React component.",
    });
    return { ok: false, issues, problems: issues.map((i) => i.message) };
  }

  if (code.length > MAX_SHOT_CODE_CHARS) {
    issues.push({
      code: "compile_error",
      ruleId: "code-too-long",
      message: `Shot TSX code is too large (${code.length} chars; max ${MAX_SHOT_CODE_CHARS}).`,
      suggestion: "Simplify the shot component or move reusable pieces to a motion template.",
    });
  }

  const stripped = stripCommentsPreservingStrings(code);

  if (!/\bexport\s+default\b/.test(stripped)) {
    issues.push({
      code: "compile_error",
      ruleId: "missing-default-export",
      message: "Custom shot must have a default export (`export default function ...`).",
      suggestion: "Add `export default` for the shot React component.",
    });
  }

  for (const rule of STATIC_BLACKLIST_RULES) {
    const match = rule.pattern.exec(stripped);
    if (match) {
      issues.push({
        code: "sandbox_violation",
        ruleId: rule.id,
        message: `Forbidden API or pattern in custom shot: ${rule.label}`,
        line: findLineNumber(stripped, match.index),
        suggestion: rule.suggestion,
      });
    }
  }

  // Reject any direct require(...) in source unless it targets a static allowlisted virtual module.
  const requireCallRe = /\brequire\s*\(/g;
  const staticRequireRe = /\brequire\s*\(\s*(["'])([^"']+)\1\s*\)/g;
  const rawCalls = [...stripped.matchAll(requireCallRe)];
  const staticCalls = [...stripped.matchAll(staticRequireRe)];
  if (rawCalls.length > staticCalls.length) {
    issues.push({
      code: "sandbox_violation",
      ruleId: "dynamic-require",
      message: "Dynamic require() is forbidden in custom shots.",
      line: findLineNumber(stripped, rawCalls[0].index ?? 0),
      suggestion: "Use static ES imports from allowlisted virtual modules.",
    });
  }
  for (const m of staticCalls) {
    const specifier = m[2];
    if (!ALLOWED_VIRTUAL_MODULES.has(specifier)) {
      issues.push({
        code: "sandbox_violation",
        ruleId: "disallowed-require",
        message: `Disallowed require("${specifier}"). Allowed modules: ${[...ALLOWED_VIRTUAL_MODULES].join(", ")}`,
        line: findLineNumber(stripped, m.index ?? 0),
        suggestion: `Replace require("${specifier}") with an allowlisted virtual module import.`,
      });
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    problems: issues.map((i) => i.message),
  };
}

/**
 * Validate and transpile custom TSX shot code into CommonJS ready for browser sandbox evaluation.
 * Verifies every emitted `require(...)` call against `ALLOWED_VIRTUAL_MODULES`.
 */
export function compileShotTsx(code: string, filename = "Shot.tsx"): CompileShotResult {
  const validation = validateShotCode(code);
  const issues: ShotCheckIssue[] = [...validation.issues];

  if (typeof code !== "string" || !code.trim()) {
    return {
      ok: false,
      compiled: null,
      issues,
      problems: issues.map((i) => i.message),
    };
  }

  const transpiled = ts.transpileModule(code, {
    reportDiagnostics: true,
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });

  for (const diag of transpiled.diagnostics ?? []) {
    const pos =
      diag.file && diag.start !== undefined
        ? diag.file.getLineAndCharacterOfPosition(diag.start)
        : null;
    const msg = ts.flattenDiagnosticMessageText(diag.messageText, "\n");
    issues.push({
      code: "compile_error",
      ruleId: `TS${diag.code}`,
      message: `Syntax error${pos ? ` (line ${pos.line + 1}, col ${pos.character + 1})` : ""}: ${msg}`,
      line: pos ? pos.line + 1 : undefined,
      column: pos ? pos.character + 1 : undefined,
    });
  }

  const outputText = transpiled.outputText;
  const totalRequireCalls = [...outputText.matchAll(/\brequire\s*\(/g)].length;
  const literalRequires = [
    ...outputText.matchAll(/\brequire\s*\(\s*("(?:[^"\\]|\\.)*")\s*\)/g),
  ].map((m) => JSON.parse(m[1]) as string);

  if (literalRequires.length !== totalRequireCalls) {
    issues.push({
      code: "sandbox_violation",
      ruleId: "non-literal-import",
      message: "All module imports must use static string literals.",
      suggestion: "Replace dynamic imports/requires with static ES import statements.",
    });
  }

  const seenDisallowed = new Set<string>();
  for (const specifier of literalRequires) {
    if (!ALLOWED_VIRTUAL_MODULES.has(specifier) && !seenDisallowed.has(specifier)) {
      seenDisallowed.add(specifier);
      issues.push({
        code: "sandbox_violation",
        ruleId: "disallowed-import",
        message: `Disallowed import "${specifier}". Allowed modules: ${[...ALLOWED_VIRTUAL_MODULES].join(", ")}`,
        suggestion: `Only import from: ${[...ALLOWED_VIRTUAL_MODULES].join(", ")}`,
      });
    }
  }

  const ok = issues.length === 0;
  return {
    ok,
    compiled: ok ? outputText : null,
    issues,
    problems: issues.map((i) => i.message),
  };
}
