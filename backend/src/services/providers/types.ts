import type { IFieldProvenance, JobSource, WorkMode } from "../../models/Job.js";

export interface NormalizedJob {
  title: string;
  company?: string | null;
  description?: string | null;
  location?: string | null;
  workMode: WorkMode;
  employmentType?: string | null;
  experienceLevel?: string | null;
  experienceText?: string | null;
  minExperience?: number | null;
  maxExperience?: number | null;
  category?: string | null;
  tags?: string[];
  salary?: string | null;
  benefits?: string | null;
  skills: string[];
  fieldProvenance?: IFieldProvenance;
  source: JobSource;
  externalId: string;
  applyUrl: string;
  originalUrl?: string;
  publishedAt?: Date | null;
  isActive: boolean;
}

export interface JobProvider {
  readonly source: JobSource;
  fetchJobs(): Promise<NormalizedJob[]>;
}

const DEFAULT_TIMEOUT_MS = 30_000;

export async function fetchProviderText(
  url: string,
  source: JobSource,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<string> {
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": "JobHund-Aggregator/1.0 (+https://jobhund.app)",
      Accept: "application/json, text/javascript, application/javascript, */*",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    throw new Error(
      `[${source}] Rate limited (HTTP 429)${retryAfter ? `; retry-after: ${retryAfter}` : ""}`
    );
  }

  if (!response.ok) {
    throw new Error(`[${source}] HTTP ${response.status} ${response.statusText}`);
  }

  return response.text();
}

export async function fetchProviderJson<T>(
  url: string,
  source: JobSource,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const raw = await fetchProviderText(url, source, timeoutMs);
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    throw new Error(
      `[${source}] Malformed JSON response: ${err instanceof Error ? err.message : "parse failed"}`
    );
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  bull: "•",
};

export function decodeHtmlEntities(input: string): string {
  // Decode up to 2 passes for double-encoded HTML (e.g. Arbeitnow/Greenhouse)
  let text = input;
  for (let pass = 0; pass < 2; pass++) {
    const next = text
      .replace(/&#(\d+);/g, (_m, dec) => {
        const code = Number(dec);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : "";
      })
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : "";
      })
      .replace(/&([a-z]+);/gi, (match, name) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
    if (next === text) break;
    text = next;
  }
  return text;
}

export function cleanJobText(raw: unknown, maxLength = 12_000): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const decoded = decodeHtmlEntities(trimmed)
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|h[1-6]|tr|section|article)\s*>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ");

  const normalized = decodeHtmlEntities(decoded)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized) return undefined;
  return normalized.length > maxLength
    ? `${normalized.slice(0, maxLength - 1).trimEnd()}…`
    : normalized;
}

export function truncateString(raw: unknown, maxLength: number): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = decodeHtmlEntities(raw).replace(/\s+/g, " ").trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 1).trimEnd()}…` : trimmed;
}

export function inferWorkMode(
  hints: Array<string | undefined | null>,
  explicitRemote?: boolean
): WorkMode {
  if (explicitRemote === true) return "remote";
  const combined = hints.filter(Boolean).join(" ").toLowerCase();
  if (!combined) return "unknown";
  if (/\bhybrid\b/.test(combined)) return "hybrid";
  if (/\bremote\b|\bwork from home\b|\bwfh\b|\banywhere\b/.test(combined)) return "remote";
  if (/\bon-?site\b|\bin-?person\b|\boffice\b/.test(combined)) return "onsite";
  return "unknown";
}

export function normalizeSkills(values: Array<unknown>, maxItems = 25): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const val of values) {
    if (typeof val !== "string") continue;
    const cleaned = decodeHtmlEntities(val).replace(/\s+/g, " ").trim();
    if (!cleaned || cleaned.length > 60) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }

  return result;
}

export function parseSafeDate(raw: unknown): Date | null {
  if (raw === null || raw === undefined || raw === "") return null;

  if (typeof raw === "number" && Number.isFinite(raw)) {
    // Values below 1e12 are treated as Unix seconds; >= 1e12 as milliseconds
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      return parseSafeDate(Number(trimmed));
    }
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  return null;
}

export function isValidHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
