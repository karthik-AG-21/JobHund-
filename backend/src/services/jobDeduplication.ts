import crypto from "node:crypto";

/**
 * Normalizes a text field for deduplication:
 * lowercase, NFKD ASCII fold, strip punctuation, collapse whitespace, trim.
 */
export function normalizeDedupeText(value?: string | null): string {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Builds a deterministic unique key from normalized (title, company, location).
 * Caps oversized keys with a SHA-256 suffix so MongoDB index limits are never exceeded.
 */
export function buildJobDedupeKey(input: {
  title?: string | null;
  company?: string | null;
  location?: string | null;
}): string {
  const normTitle = normalizeDedupeText(input.title);
  const normCompany = normalizeDedupeText(input.company);
  const normLocation = normalizeDedupeText(input.location);
  const rawKey = `${normTitle}|${normCompany}|${normLocation}`;

  if (rawKey.length <= 420) {
    return rawKey;
  }

  const digest = crypto.createHash("sha256").update(rawKey).digest("hex").slice(0, 16);
  return `${rawKey.slice(0, 400)}#${digest}`;
}

const TRACKING_QUERY_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gh_src",
  "ref",
  "referrer",
  "fbclid",
  "gclid",
]);

/**
 * Canonicalizes an apply URL for duplicate detection across fetches and providers.
 */
export function normalizeApplyUrl(rawUrl: string): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const port =
      (protocol === "http:" && parsed.port === "80") ||
      (protocol === "https:" && parsed.port === "443") ||
      !parsed.port
        ? ""
        : `:${parsed.port}`;

    let pathname = parsed.pathname.replace(/\/+$/, "");
    if (!pathname) pathname = "/";

    const keptParams: Array<[string, string]> = [];
    for (const [k, v] of parsed.searchParams.entries()) {
      const lowerKey = k.toLowerCase();
      if (!TRACKING_QUERY_PARAMS.has(lowerKey)) {
        keptParams.push([k, v]);
      }
    }
    keptParams.sort(([a], [b]) => a.localeCompare(b));
    const search =
      keptParams.length > 0
        ? `?${new URLSearchParams(keptParams).toString()}`
        : "";

    return `${protocol}//${host}${port}${pathname}${search}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, "");
  }
}

export function inferExperienceLevel(hints: Array<string | null | undefined>): string | undefined {
  const combined = hints
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ")
    .toLowerCase();

  if (!combined) return undefined;
  if (/\bintern(?:ship)?\b|\bstudents?\b/.test(combined)) return "Internship";
  if (/\bfresher\b|\bnew grad(?:uate)?s?\b|\bentry[\s-]*level\b|\bjunior\b|\bjr\.?\b|\b0[\s–-]*[12]\s*years?\b/.test(combined)) {
    return "Entry Level";
  }
  if (/\bprincipal\b|\bstaff\b|\barchitect\b|\bdirector\b|\bhead of\b|\blead\b|\bvp\b|\b[789]\+?\s*years?\b|\b10\+?\s*years?\b/.test(combined)) {
    return "Lead / Principal";
  }
  if (/\bsenior\b|\bsr\.?\b|\biii\b|\b5[\s–+-]*years?\b|\b4[\s–-]*[68]\s*years?\b/.test(combined)) {
    return "Senior";
  }
  if (/\bmid[\s-]*level\b|\bexperienced\b|\bii\b|\b[123][\s–-]*[345]\s*years?\b/.test(combined)) {
    return "Mid Level";
  }
  return undefined;
}
