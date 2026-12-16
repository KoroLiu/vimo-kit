import fs from "node:fs";
import path from "node:path";

export class PathTraversalError extends Error {
  readonly code = "PATH_TRAVERSAL";
  constructor(message: string) {
    super(message);
    this.name = "PathTraversalError";
  }
}

function normalizeForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function resolveRealOrParent(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (fs.existsSync(resolved)) {
    return fs.realpathSync(resolved);
  }
  const missingSegments: string[] = [];
  let cursor = resolved;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    missingSegments.unshift(path.basename(cursor));
    cursor = parent;
  }
  const realBase = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor;
  return path.join(realBase, ...missingSegments);
}

function isWithinNormalizedRoot(candidate: string, root: string): boolean {
  const normCandidate = normalizeForCompare(candidate);
  const normRoot = normalizeForCompare(root);
  if (normCandidate === normRoot) return true;
  const prefix = normRoot.endsWith(path.sep) ? normRoot : `${normRoot}${path.sep}`;
  return normCandidate.startsWith(prefix);
}

/**
 * Validates that `inputPath` resolves strictly inside `allowedRoot` (or one of `allowedRoots`),
 * blocking `..` traversal, drive-letter switches, NUL bytes, and symlinks pointing outside the root.
 */
export function assertPathWithinRoot(
  inputPath: string,
  allowedRoots: string | string[],
  label = "path",
): string {
  if (!inputPath || typeof inputPath !== "string") {
    throw new PathTraversalError(`Invalid ${label}: path must be a non-empty string`);
  }
  if (inputPath.includes("\0")) {
    throw new PathTraversalError(`Invalid ${label}: NUL byte is not allowed`);
  }
  // Reject URI schemes like file://, http://, subfile:, concat:
  if (/^[a-zA-Z][a-zA-Z0-9+.-]{1,}:/.test(inputPath) && !/^[a-zA-Z]:[\\/]/.test(inputPath)) {
    throw new PathTraversalError(`Invalid ${label}: URI schemes are not allowed (${inputPath})`);
  }

  const roots = (Array.isArray(allowedRoots) ? allowedRoots : [allowedRoots]).map((r) =>
    resolveRealOrParent(r),
  );
  const primaryRoot = roots[0];
  if (!primaryRoot) {
    throw new PathTraversalError(`No allowed root configured for ${label}`);
  }

  const resolvedLexical = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(primaryRoot, inputPath);

  const realTarget = resolveRealOrParent(resolvedLexical);

  for (const root of roots) {
    if (isWithinNormalizedRoot(resolvedLexical, root) && isWithinNormalizedRoot(realTarget, root)) {
      return realTarget;
    }
  }

  throw new PathTraversalError(
    `Access denied for ${label}: "${inputPath}" escapes allowed root "${primaryRoot}"`,
  );
}

export function toRelativePosix(filePath: string, rootDir: string): string {
  const rel = path.relative(path.resolve(rootDir), path.resolve(filePath));
  return rel.split(path.sep).join("/");
}
