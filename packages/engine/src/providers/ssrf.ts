import dns from "node:dns/promises";
import net from "node:net";

export class SsrfBlockedError extends Error {
  readonly code = "SSRF_BLOCKED";
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

export type DnsLookupFn = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

export interface SsrfGuardOptions {
  /**
   * Explicitly allow all local/private endpoints (use sparingly).
   * Prefer `allowLoopbackOnly: true` for local daemons like `local-http` TTS.
   */
  allowLocal?: boolean;
  /**
   * Allow ONLY loopback targets (`127.0.0.0/8`, `::1`, `localhost`) while STILL strictly
   * blocking cloud metadata (`169.254.0.0/16`), RFC1918 private LANs, and private IPv6.
   */
  allowLoopbackOnly?: boolean;
  /**
   * Optional allowlist of exact hostnames. If provided, target hostname must match one entry.
   */
  allowedHosts?: string[];
  /**
   * Optional custom DNS lookup function (primarily for unit testing).
   */
  lookupFn?: DnsLookupFn;
}

function parseIpv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    value = ((value << 8) | num) >>> 0;
  }
  return value;
}

function inIpv4Cidr(
  ipNum: number,
  a: number,
  b: number,
  c: number,
  d: number,
  prefixLen: number,
): boolean {
  const netNum = (((a & 0xff) << 24) | ((b & 0xff) << 16) | ((c & 0xff) << 8) | (d & 0xff)) >>> 0;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipNum & mask) === (netNum & mask);
}

export function isBlockedIpv4(ip: string): boolean {
  const ipNum = parseIpv4ToUint32(ip);
  if (ipNum === null) return true;
  return (
    inIpv4Cidr(ipNum, 0, 0, 0, 0, 8) || // Current network / unspecified
    inIpv4Cidr(ipNum, 10, 0, 0, 0, 8) || // RFC1918 private
    inIpv4Cidr(ipNum, 100, 64, 0, 0, 10) || // Shared address space (CGNAT)
    inIpv4Cidr(ipNum, 127, 0, 0, 0, 8) || // Loopback
    inIpv4Cidr(ipNum, 169, 254, 0, 0, 16) || // Link-local / cloud metadata
    inIpv4Cidr(ipNum, 172, 16, 0, 0, 12) || // RFC1918 private
    inIpv4Cidr(ipNum, 192, 0, 0, 0, 24) || // IETF protocol assignments
    inIpv4Cidr(ipNum, 192, 0, 2, 0, 24) || // TEST-NET-1
    inIpv4Cidr(ipNum, 192, 168, 0, 0, 16) || // RFC1918 private
    inIpv4Cidr(ipNum, 198, 18, 0, 0, 15) || // Benchmarking
    inIpv4Cidr(ipNum, 224, 0, 0, 0, 4) || // Multicast
    inIpv4Cidr(ipNum, 240, 0, 0, 0, 4) // Reserved / broadcast
  );
}

function expandIpv6(ip: string): string | null {
  const zoneStripped = ip.split("%")[0].toLowerCase();
  const v4Suffix = zoneStripped.match(/:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  let normalized = zoneStripped;
  if (v4Suffix) {
    const v4Num = parseIpv4ToUint32(v4Suffix[1]);
    if (v4Num === null) return null;
    const hi = ((v4Num >>> 16) & 0xffff).toString(16);
    const lo = (v4Num & 0xffff).toString(16);
    normalized = zoneStripped.slice(0, zoneStripped.length - v4Suffix[1].length) + `${hi}:${lo}`;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0 || (halves.length === 1 && left.length !== 8)) return null;

  const full = [...left, ...Array<string>(missing).fill("0"), ...right];
  if (full.length !== 8) return null;
  for (const group of full) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
  }
  return full.map((g) => g.padStart(4, "0")).join(":");
}

export function isBlockedIpv6(ip: string): boolean {
  const expanded = expandIpv6(ip);
  if (!expanded) return true;

  if (
    expanded === "0000:0000:0000:0000:0000:0000:0000:0000" ||
    expanded === "0000:0000:0000:0000:0000:0000:0000:0001"
  ) {
    return true;
  }

  if (expanded.startsWith("0000:0000:0000:0000:0000:ffff:")) {
    const groups = expanded.split(":");
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    const v4 = `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
    return isBlockedIpv4(v4);
  }

  const firstGroup = parseInt(expanded.slice(0, 4), 16);
  if ((firstGroup & 0xfe00) === 0xfc00) return true;
  if ((firstGroup & 0xffc0) === 0xfe80) return true;
  if ((firstGroup & 0xff00) === 0xff00) return true;

  return false;
}

export function isLoopbackIpAddress(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, "");
  const ipType = net.isIP(cleaned);
  if (ipType === 4) {
    const ipNum = parseIpv4ToUint32(cleaned);
    return ipNum !== null && inIpv4Cidr(ipNum, 127, 0, 0, 0, 8);
  }
  if (ipType === 6) {
    const expanded = expandIpv6(cleaned);
    if (!expanded) return false;
    if (expanded === "0000:0000:0000:0000:0000:0000:0000:0001") return true;
    if (expanded.startsWith("0000:0000:0000:0000:0000:ffff:")) {
      const groups = expanded.split(":");
      const hi = parseInt(groups[6], 16);
      const lo = parseInt(groups[7], 16);
      const v4 = `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
      const ipNum = parseIpv4ToUint32(v4);
      return ipNum !== null && inIpv4Cidr(ipNum, 127, 0, 0, 0, 8);
    }
    return false;
  }
  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, "");
  const ipType = net.isIP(cleaned);
  if (ipType === 4) return isBlockedIpv4(cleaned);
  if (ipType === 6) return isBlockedIpv6(cleaned);
  return true;
}

/**
 * Validates that a remote URL is safe against SSRF:
 * - Only `http:` and `https:` schemes allowed.
 * - Default mode: rejects loopback, RFC1918 private, link-local (including cloud metadata),
 *   and private IPv6 ranges (both literal IPs and DNS-resolved records).
 * - `allowLoopbackOnly: true`: allows ONLY loopback (`127.0.0.0/8`, `::1`, `localhost`),
 *   while still strictly blocking cloud metadata, RFC1918 LANs, and non-loopback private IPs.
 */
export async function assertSafeRemoteUrl(
  rawUrl: string,
  options?: SsrfGuardOptions,
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError(`Malformed URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError(
      `Disallowed URL scheme "${parsed.protocol}". Only http: and https: are permitted.`,
    );
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname) {
    throw new SsrfBlockedError("URL is missing a hostname");
  }

  if (options?.allowedHosts && options.allowedHosts.length > 0) {
    const allowed = options.allowedHosts.map((h) => h.toLowerCase());
    if (!allowed.includes(hostname)) {
      throw new SsrfBlockedError(
        `Host "${hostname}" is not in allowedHosts (${allowed.join(", ")})`,
      );
    }
  }

  if (options?.allowLocal) {
    return parsed;
  }

  const lookup: DnsLookupFn =
    options?.lookupFn ??
    ((host) => dns.lookup(host, { all: true, verbatim: true }));

  if (options?.allowLoopbackOnly) {
    if (hostname === "localhost" || hostname.endsWith(".localhost")) {
      return parsed;
    }
    if (net.isIP(hostname) !== 0) {
      if (isLoopbackIpAddress(hostname)) {
        return parsed;
      }
      throw new SsrfBlockedError(
        `Loopback-only guard blocked non-loopback IP address "${hostname}"`,
      );
    }

    let records: Array<{ address: string; family: number }>;
    try {
      records = await lookup(hostname);
    } catch (err) {
      throw new SsrfBlockedError(
        `DNS lookup failed for "${hostname}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (!records || records.length === 0) {
      throw new SsrfBlockedError(`DNS lookup returned no addresses for "${hostname}"`);
    }
    for (const record of records) {
      if (!isLoopbackIpAddress(record.address)) {
        throw new SsrfBlockedError(
          `Loopback-only guard blocked host "${hostname}" resolving to non-loopback address "${record.address}"`,
        );
      }
    }
    return parsed;
  }

  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new SsrfBlockedError(`Blocked local hostname "${hostname}"`);
  }

  if (net.isIP(hostname) !== 0) {
    if (isBlockedIpAddress(hostname)) {
      throw new SsrfBlockedError(`Blocked private or reserved IP address "${hostname}"`);
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname);
  } catch (err) {
    throw new SsrfBlockedError(
      `DNS lookup failed for "${hostname}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!records || records.length === 0) {
    throw new SsrfBlockedError(`DNS lookup returned no addresses for "${hostname}"`);
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new SsrfBlockedError(
        `Host "${hostname}" resolved to blocked IP address "${record.address}"`,
      );
    }
  }

  return parsed;
}

const SENSITIVE_REDIRECT_HEADERS = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
]);

/**
 * Strips `Authorization`, `Proxy-Authorization`, and `Cookie` headers (case-insensitively
 * across `Headers`, plain objects, or tuple arrays) when following cross-origin redirects.
 */
export function stripCrossOriginAuthHeaders(
  headersInit: RequestInit["headers"],
): Headers {
  const headers = new Headers(headersInit);
  for (const key of [...headers.keys()]) {
    if (SENSITIVE_REDIRECT_HEADERS.has(key.toLowerCase())) {
      headers.delete(key);
    }
  }
  return headers;
}

export interface SafeFetchOptions extends SsrfGuardOptions {
  maxRedirects?: number;
  timeoutMs?: number;
}

/**
 * Performs an HTTP(S) fetch while enforcing `assertSafeRemoteUrl` on both the initial URL
 * and every HTTP redirect target, stripping sensitive auth/cookie headers on cross-origin redirects.
 */
export async function safeFetch(
  rawUrl: string,
  init?: RequestInit,
  options?: SafeFetchOptions,
): Promise<Response> {
  const maxRedirects = options?.maxRedirects ?? 5;
  const timeoutMs = options?.timeoutMs ?? 60_000;
  let currentUrl = rawUrl;
  let currentInit: RequestInit = { ...init, redirect: "manual" };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const currentParsed = await assertSafeRemoteUrl(currentUrl, options);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(currentUrl, {
        ...currentInit,
        redirect: "manual",
        signal: currentInit.signal ?? controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308
    ) {
      const location = response.headers.get("location");
      if (!location) {
        return response;
      }
      if (hop === maxRedirects) {
        throw new SsrfBlockedError(`Exceeded maximum redirect hops (${maxRedirects})`);
      }
      const nextUrl = new URL(location, currentUrl).toString();
      const nextParsed = await assertSafeRemoteUrl(nextUrl, options);

      const nextHeaders =
        nextParsed.origin !== currentParsed.origin
          ? stripCrossOriginAuthHeaders(currentInit.headers)
          : currentInit.headers;

      currentUrl = nextUrl;
      currentInit = {
        ...currentInit,
        headers: nextHeaders,
        ...(response.status === 303 ? { method: "GET", body: undefined } : {}),
      };
      continue;
    }

    return response;
  }

  throw new SsrfBlockedError("Unexpected redirect loop");
}
