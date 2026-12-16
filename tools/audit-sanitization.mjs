#!/usr/bin/env node
/**
 * tools/audit-sanitization.mjs
 *
 * Deterministic repository sanitization scanner.
 * Scans the workspace (skipping node_modules, .git, dist, .cache) and exits non-zero
 * with `file:line` violations if any secrets, private IPs, personal paths, external
 * brand/channel leaks, or non-allowlisted CJK characters in source code are found.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  ".cache",
  "output",
  ".remotion",
]);

const SKIP_FILES = new Set(["package-lock.json", "pnpm-lock.yaml", "yarn.lock"]);

const BINARY_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".mp4",
  ".mov",
  ".webm",
  ".wav",
  ".mp3",
  ".ogg",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".zip",
  ".tgz",
  ".gz",
  ".pdf",
]);

const CODE_EXTS = new Set([".ts", ".tsx", ".mjs", ".js", ".cjs", ".json"]);

// Constructed via escapes/concatenation so this scanner never self-triggers.
const SECRET_RULES = [
  {
    name: "secret-api-key",
    regex: /\bsk-(?!your[-_]|test[-_]|example[-_]|placeholder|xxxx|0000)[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    name: "secret-aws-key",
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    name: "secret-google-key",
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g,
  },
  {
    name: "secret-github-token",
    regex: /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b/g,
  },
  {
    name: "secret-alibaba-key",
    regex: /\bLTAI[0-9A-Za-z]{12,}\b/g,
  },
  {
    name: "secret-bearer-token",
    regex: /\bBearer\s+(?!\$|\{|\<|YOUR_|EXAMPLE_|TEST_)[A-Za-z0-9._-]{28,}\b/g,
  },
];

const PRIVATE_IP_REGEX =
  /(?<![A-Za-z0-9_.])(?:10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(?![A-Za-z0-9_.])/g;

const PERSONAL_PATH_RULES = [
  {
    name: "personal-win-users-path",
    regex: new RegExp("C:[\\\\/]Users[\\\\/]", "gi"),
  },
  {
    name: "personal-local-workspace",
    regex: new RegExp("D:[\\\\/]claude\\s+code\\s+project", "gi"),
  },
  {
    name: "personal-macos-users-path",
    regex: /\/Users\/(?!<[^>]+>|yourname|username|user\b|alice\b|bob\b)[A-Za-z0-9._-]+\//g,
  },
  {
    name: "personal-source-repo-name",
    regex: new RegExp("\\u77ed\\u5267\\u89c6\\u9891\\u5e73\\u53f0|\\u65b0\\u5e73\\u53f0", "g"),
  },
  {
    name: "personal-author-handle",
    regex: new RegExp("\\bKo" + "ro\\b", "gi"),
  },
  {
    name: "private-relay-domain",
    regex: new RegExp("apikey\\.f" + "an|yunwu\\.a" + "i", "gi"),
  },
];

const BRAND_LEAK_RULES = [
  {
    name: "external-channel-leak",
    regex: new RegExp("Kur" + "zgesagt", "gi"),
  },
  {
    name: "external-channel-leak",
    regex: new RegExp("3Blue" + "1Brown|\\b3b" + "1b\\b", "gi"),
  },
  {
    name: "external-bilibili-id",
    regex: /\bBV1[A-Za-z0-9]{10}\b/g,
  },
];

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf]/;

function toPosix(relPath) {
  return relPath.split(path.sep).join("/");
}

function isTestFile(posixRel) {
  return (
    /(?:^|\/)test\//.test(posixRel) ||
    /\.test\.[^/]+$/.test(posixRel) ||
    /\.spec\.[^/]+$/.test(posixRel)
  );
}

function isCjkAllowedInCode(posixRel) {
  if (posixRel === "tools/migrate/rename-map.json") return true;
  if (posixRel.startsWith("examples/quickstart-explainer/")) return true;
  if (posixRel.startsWith("LICENSES/")) return true;
  if (/\/examples\/zh\.json$/.test(posixRel)) return true;
  if (isTestFile(posixRel)) return true;
  return false;
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkFiles(full, out);
    } else if (entry.isFile()) {
      if (SKIP_FILES.has(entry.name)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (BINARY_EXTS.has(ext)) continue;
      out.push(full);
    }
  }
  return out;
}

function scanFile(fullPath, violations) {
  const rel = toPosix(path.relative(REPO_ROOT, fullPath));
  const ext = path.extname(fullPath).toLowerCase();
  const content = fs.readFileSync(fullPath, "utf8");
  const lines = content.split(/\r?\n/);

  const allowPrivateIp =
    isTestFile(rel) || /^packages\/library\/src\/parts\/data\/[^/]+\.ts$/.test(rel);
  const checkCjk = CODE_EXTS.has(ext) && !isCjkAllowedInCode(rel);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    for (const rule of SECRET_RULES) {
      rule.regex.lastIndex = 0;
      const m = rule.regex.exec(line);
      if (m) {
        violations.push({
          file: rel,
          line: lineNo,
          rule: rule.name,
          detail: `Matched potential secret (${m[0].slice(0, 12)}...)`,
        });
      }
    }

    if (!allowPrivateIp) {
      PRIVATE_IP_REGEX.lastIndex = 0;
      const m = PRIVATE_IP_REGEX.exec(line);
      if (m) {
        violations.push({
          file: rel,
          line: lineNo,
          rule: "private-rfc1918-ip",
          detail: `Found private IP "${m[0]}" outside test files`,
        });
      }
    }

    for (const rule of PERSONAL_PATH_RULES) {
      rule.regex.lastIndex = 0;
      const m = rule.regex.exec(line);
      if (m) {
        violations.push({
          file: rel,
          line: lineNo,
          rule: rule.name,
          detail: `Found personal/private reference "${m[0]}"`,
        });
      }
    }

    for (const rule of BRAND_LEAK_RULES) {
      rule.regex.lastIndex = 0;
      const m = rule.regex.exec(line);
      if (m) {
        violations.push({
          file: rel,
          line: lineNo,
          rule: rule.name,
          detail: `Found external brand/channel leak "${m[0]}"`,
        });
      }
    }

    if (checkCjk && CJK_REGEX.test(line)) {
      violations.push({
        file: rel,
        line: lineNo,
        rule: "cjk-in-source",
        detail: "Non-allowlisted CJK character in source/JSON file",
      });
    }
  }
}

function main() {
  const targetArg = process.argv[2];
  const scanRoot = targetArg ? path.resolve(REPO_ROOT, targetArg) : REPO_ROOT;
  const files = fs.statSync(scanRoot).isDirectory() ? walkFiles(scanRoot) : [scanRoot];
  const violations = [];

  for (const f of files) {
    scanFile(f, violations);
  }

  if (violations.length > 0) {
    console.error(`Sanitization audit FAILED with ${violations.length} violation(s):`);
    for (const v of violations) {
      console.error(`  ${v.file}:${v.line} [${v.rule}] ${v.detail}`);
    }
    process.exit(1);
  }

  console.log(`Sanitization audit OK (${files.length} files scanned, 0 violations)`);
}

main();
