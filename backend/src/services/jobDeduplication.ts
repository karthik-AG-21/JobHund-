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

const EXACT_TRACKING_QUERY_PARAMS = new Set([
  "gh_src",
  "ref",
  "referrer",
  "ref_src",
  "fbclid",
  "gclid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "_hsenc",
  "_hsmi",
  "trk",
  "source",
  "src",
  "ai_ref",
  "ai_source",
  "ai_campaign",
  "chatgpt",
  "perplexity",
]);

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower.startsWith("utm_") ||
    lower.startsWith("ai_") ||
    EXACT_TRACKING_QUERY_PARAMS.has(lower)
  );
}

/**
 * Strips utm_* and AI-related/referral tracking parameters while preserving functional job IDs.
 */
export function cleanTrackingUrl(rawUrl: string): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    const toDelete: string[] = [];
    for (const key of parsed.searchParams.keys()) {
      if (isTrackingParam(key)) {
        toDelete.push(key);
      }
    }
    for (const key of toDelete) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Canonicalizes an apply URL for duplicate detection across fetches and providers.
 */
export function normalizeApplyUrl(rawUrl: string): string {
  const cleaned = cleanTrackingUrl(rawUrl);
  if (!cleaned) return "";

  try {
    const parsed = new URL(cleaned);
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
      if (!isTrackingParam(k)) {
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
    return cleaned.toLowerCase().replace(/\/+$/, "");
  }
}

const GENERIC_CAREERS_PATH_REGEX =
  /^(?:\/(?:[a-z]{2}(?:-[a-z]{2})?))?(?:\/(?:about|company|en|us|in|uk))?(?:\/(?:careers?|jobs?|openings?|vacancies|work-with-us|join-us|join-our-team|ey))?\/?$/i;

const JOB_ID_QUERY_PARAMS = ["gh_jid", "id", "jobid", "job_id", "job", "jid", "posting"];

/**
 * Determines whether an apply URL points to a specific job posting rather than
 * a generic company home or careers landing page.
 */
export function isSpecificJobApplyUrl(rawUrl: string): boolean {
  const cleaned = cleanTrackingUrl(rawUrl);
  if (!cleaned) return false;

  try {
    const parsed = new URL(cleaned);
    const pathname = parsed.pathname.trim();
    const hasJobQuery = JOB_ID_QUERY_PARAMS.some((param) =>
      Boolean(parsed.searchParams.get(param))
    );

    if (hasJobQuery) return true;
    if (GENERIC_CAREERS_PATH_REGEX.test(pathname)) return false;

    const segments = pathname.split("/").filter(Boolean);
    if (segments.length === 0) return false;

    return true;
  } catch {
    return false;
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
