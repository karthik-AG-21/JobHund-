import net from "node:net";
import dns from "node:dns/promises";
import { cleanTrackingUrl } from "./jobDeduplication.js";

export const LINK_STATUSES = [
  "unchecked",
  "ok",
  "broken",
  "blocked",
  "expired",
  "redirected",
] as const;

export type LinkStatus = (typeof LINK_STATUSES)[number];

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl: string | null;
  reason?: string;
}

/**
 * Validates and normalizes an external job URL before saving:
 * - Rejects whitespace-only, javascript:, data:, vbscript:, file:, malformed URLs
 * - Accepts only http: or https:
 * - Strips whitespace and utm_* / AI / referral tracking params
 */
export function validateAndNormalizeJobUrl(rawUrl?: string | null): UrlValidationResult {
  if (typeof rawUrl !== "string") {
    return { valid: false, normalizedUrl: null, reason: "Missing URL" };
  }

  const trimmed = rawUrl.replace(/[\r\n\t]+/g, "").trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: null, reason: "Empty URL" };
  }

  if (/^(?:javascript|data|vbscript|file):/i.test(trimmed)) {
    return { valid: false, normalizedUrl: null, reason: "Disallowed URL scheme" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: null, reason: "Malformed URL" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, normalizedUrl: null, reason: "Only http and https URLs are allowed" };
  }

  if (!parsed.hostname) {
    return { valid: false, normalizedUrl: null, reason: "Missing hostname" };
  }

  const cleaned = cleanTrackingUrl(parsed.toString());
  return { valid: true, normalizedUrl: cleaned };
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to private, loopback, link-local,
 * or metadata IP ranges (SSRF protection).
 */
export function isPrivateOrInternalIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith("::ffff:")) {
    const v4 = ip.slice(7);
    if (net.isIPv4(v4)) {
      return isPrivateOrInternalIp(v4);
    }
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // fc00::/7 ULA
    if (ip.startsWith("fe80:") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
      return true; // fe80::/10 link-local
    }
    return false;
  }

  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  return dns.lookup(hostname, { all: true });
};

/**
 * Validates that a target URL is safe for outbound server-side fetching (SSRF guard).
 */
export async function assertSafeExternalUrl(
  rawUrl: string,
  options?: { dnsLookupFn?: DnsLookupFn; allowLocalhostForTest?: boolean }
): Promise<URL> {
  const checked = validateAndNormalizeJobUrl(rawUrl);
  if (!checked.valid || !checked.normalizedUrl) {
    throw new Error(`Unsafe URL: ${checked.reason ?? "Invalid URL"}`);
  }

  const parsed = new URL(checked.normalizedUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (options?.allowLocalhostForTest) {
    return parsed;
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    throw new Error(`SSRF blocked hostname: ${host}`);
  }

  if (net.isIP(host)) {
    if (isPrivateOrInternalIp(host)) {
      throw new Error(`SSRF blocked private IP: ${host}`);
    }
    return parsed;
  }

  const lookupFn = options?.dnsLookupFn ?? defaultDnsLookup;
  const records = await lookupFn(host);
  if (!records || records.length === 0) {
    throw new Error(`DNS resolution returned no records for ${host}`);
  }
  for (const rec of records) {
    if (isPrivateOrInternalIp(rec.address)) {
      throw new Error(`SSRF blocked resolved internal IP (${rec.address}) for ${host}`);
    }
  }

  return parsed;
}

const EXPIRED_PAGE_PHRASES = [
  "job expired",
  "posting has expired",
  "job has expired",
  "no longer accepting",
  "position filled",
  "position has been filled",
  "role has been filled",
  "this job is no longer available",
  "job is no longer active",
  "application closed",
  "applications are closed",
  "vacancy closed",
  "the job you are looking for is no longer open",
];

const GENERIC_LANDING_PATH_REGEX =
  /^(?:\/(?:[a-z]{2}(?:-[a-z]{2})?))?(?:\/(?:about|company|en|us|in|uk))?(?:\/(?:careers?|jobs?|openings?|vacancies|home|index\.html))?\/?$/i;

export function classifyHttpResult(params: {
  httpStatus: number;
  initialUrl: string;
  finalUrl: string;
  bodySnippet?: string;
}): {
  status: LinkStatus;
  isTransientFailure: boolean;
  reason: string;
} {
  const { httpStatus, initialUrl, finalUrl, bodySnippet } = params;

  if (httpStatus === 404 || httpStatus === 410) {
    return {
      status: "broken",
      isTransientFailure: false,
      reason: `HTTP ${httpStatus} (not found / gone)`,
    };
  }

  if (httpStatus === 401 || httpStatus === 403 || httpStatus === 429 || httpStatus === 999) {
    return {
      status: "blocked",
      isTransientFailure: false,
      reason: `HTTP ${httpStatus} (bot/auth wall — treat as blocked, not broken)`,
    };
  }

  if (httpStatus >= 500) {
    return {
      status: "unchecked",
      isTransientFailure: true,
      reason: `HTTP ${httpStatus} (server error — transient)`,
    };
  }

  const lowerBody = (bodySnippet ?? "").toLowerCase();
  const expiredPhrase = EXPIRED_PAGE_PHRASES.find((p) => lowerBody.includes(p));
  if (expiredPhrase) {
    return {
      status: "expired",
      isTransientFailure: false,
      reason: `Page content indicates expired posting ("${expiredPhrase}")`,
    };
  }

  // Check if redirected to a generic careers/home page from a specific job URL
  let initialNorm = initialUrl;
  let finalNorm = finalUrl;
  try {
    const u1 = new URL(initialUrl);
    const u2 = new URL(finalUrl);
    initialNorm = `${u1.origin}${u1.pathname.replace(/\/+$/, "")}${u1.search}`;
    finalNorm = `${u2.origin}${u2.pathname.replace(/\/+$/, "")}${u2.search}`;

    const initialWasSpecific = !GENERIC_LANDING_PATH_REGEX.test(u1.pathname);
    const finalIsGeneric = GENERIC_LANDING_PATH_REGEX.test(u2.pathname) && !u2.search;
    if (initialWasSpecific && finalIsGeneric && initialNorm !== finalNorm) {
      return {
        status: "expired",
        isTransientFailure: false,
        reason: "Redirected to generic careers or home page",
      };
    }
  } catch {
    // Ignore parse errors
  }

  if (httpStatus >= 300 && httpStatus < 400) {
    return {
      status: "redirected",
      isTransientFailure: false,
      reason: `HTTP ${httpStatus} redirect`,
    };
  }

  if (httpStatus >= 200 && httpStatus < 300) {
    if (finalNorm !== initialNorm) {
      return {
        status: "redirected",
        isTransientFailure: false,
        reason: "Resolved via redirect to different final URL",
      };
    }
    return {
      status: "ok",
      isTransientFailure: false,
      reason: `HTTP ${httpStatus}`,
    };
  }

  return {
    status: "unchecked",
    isTransientFailure: true,
    reason: `Unexpected HTTP ${httpStatus}`,
  };
}
