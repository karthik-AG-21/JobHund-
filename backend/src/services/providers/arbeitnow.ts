import { inferExperienceLevel } from "../jobDeduplication.js";
import {
  cleanJobText,
  fetchProviderJson,
  inferWorkMode,
  isValidHttpUrl,
  type JobProvider,
  type NormalizedJob,
  normalizeSkills,
  parseSafeDate,
  truncateString,
} from "./types.js";

const ARBEITNOW_URL = "https://www.arbeitnow.com/api/job-board-api";
const MAX_PAGES = 3;

interface ArbeitnowItem {
  slug?: unknown;
  company_name?: unknown;
  title?: unknown;
  description?: unknown;
  remote?: unknown;
  url?: unknown;
  tags?: unknown;
  job_types?: unknown;
  location?: unknown;
  created_at?: unknown;
}

interface ArbeitnowResponse {
  data?: unknown;
  links?: {
    next?: unknown;
  };
}

export const arbeitnowProvider: JobProvider = {
  source: "arbeitnow",

  async fetchJobs(): Promise<NormalizedJob[]> {
    const jobs: NormalizedJob[] = [];
    let nextUrl: string | null = ARBEITNOW_URL;
    let page = 0;

    while (nextUrl && page < MAX_PAGES) {
      page += 1;
      const payload: ArbeitnowResponse = await fetchProviderJson<ArbeitnowResponse>(
        nextUrl,
        "arbeitnow"
      );

      if (!Array.isArray(payload.data)) {
        throw new Error("[arbeitnow] Expected data array in response");
      }

      for (const raw of payload.data as ArbeitnowItem[]) {
        if (!raw || typeof raw !== "object") continue;

        const externalId = truncateString(raw.slug, 240);
        const title = truncateString(raw.title, 300);
        if (!externalId || !title || !isValidHttpUrl(raw.url)) {
          continue;
        }

        const tags = Array.isArray(raw.tags)
          ? raw.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          : [];
        const jobTypes = Array.isArray(raw.job_types)
          ? raw.job_types.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          : [];
        const location = truncateString(raw.location, 240);
        const isRemote = typeof raw.remote === "boolean" ? raw.remote : undefined;

        const empType = truncateString(jobTypes.join(", "), 120);
        const workMode = inferWorkMode([location, ...tags], isRemote);

        jobs.push({
          title,
          company: truncateString(raw.company_name, 200) ?? null,
          description: cleanJobText(raw.description) ?? null,
          location: location ?? null,
          workMode,
          employmentType: empType ?? null,
          experienceLevel: inferExperienceLevel([title, ...jobTypes]) ?? null,
          category: truncateString(tags[0], 160) ?? null,
          tags,
          salary: null,
          skills: normalizeSkills(tags),
          fieldProvenance: {
            workMode: typeof isRemote === "boolean" ? "source" : workMode !== "unknown" ? "estimated" : undefined,
            employmentType: empType ? "source" : undefined,
            experience: "estimated",
            category: "estimated",
          },
          source: "arbeitnow",
          externalId,
          applyUrl: raw.url.trim(),
          originalUrl: raw.url.trim(),
          publishedAt: parseSafeDate(raw.created_at),
          isActive: true,
        });
      }

      nextUrl =
        typeof payload.links?.next === "string" && isValidHttpUrl(payload.links.next)
          ? payload.links.next
          : null;
    }

    return jobs;
  },
};
