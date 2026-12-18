import { inferExperienceLevel } from "../jobDeduplication.js";
import {
  cleanJobText,
  fetchProviderJson,
  isValidHttpUrl,
  type JobProvider,
  type NormalizedJob,
  normalizeSkills,
  parseSafeDate,
  truncateString,
} from "./types.js";

const REMOTIVE_URL = "https://remotive.com/api/remote-jobs";

interface RemotiveJob {
  id?: unknown;
  url?: unknown;
  title?: unknown;
  company_name?: unknown;
  category?: unknown;
  tags?: unknown;
  job_type?: unknown;
  publication_date?: unknown;
  candidate_required_location?: unknown;
  salary?: unknown;
  description?: unknown;
}

interface RemotiveResponse {
  jobs?: unknown;
}

function formatRemotiveJobType(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed
    .split(/[_-]+/)
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

export const remotiveProvider: JobProvider = {
  source: "remotive",

  async fetchJobs(): Promise<NormalizedJob[]> {
    const payload = await fetchProviderJson<RemotiveResponse>(REMOTIVE_URL, "remotive");

    if (!Array.isArray(payload.jobs)) {
      throw new Error("[remotive] Expected jobs array in response");
    }

    const jobs: NormalizedJob[] = [];

    for (const raw of payload.jobs as RemotiveJob[]) {
      if (!raw || typeof raw !== "object") continue;

      const externalId =
        typeof raw.id === "number" || typeof raw.id === "string"
          ? String(raw.id).trim()
          : "";
      const title = truncateString(raw.title, 300);

      if (!externalId || !title || !isValidHttpUrl(raw.url)) {
        continue;
      }

      const tags = Array.isArray(raw.tags)
        ? raw.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        : [];
      const employmentType = formatRemotiveJobType(raw.job_type);

      const salary = truncateString(raw.salary, 160);

      jobs.push({
        title,
        company: truncateString(raw.company_name, 200) ?? null,
        description: cleanJobText(raw.description) ?? null,
        location: truncateString(raw.candidate_required_location, 240) ?? "Remote",
        workMode: "remote",
        employmentType: employmentType ?? null,
        experienceLevel: inferExperienceLevel([title, employmentType]) ?? null,
        category: truncateString(raw.category, 160) ?? null,
        tags,
        salary: salary ?? null,
        skills: normalizeSkills(tags),
        fieldProvenance: {
          workMode: "source",
          employmentType: employmentType ? "source" : undefined,
          experience: "estimated",
          salary: salary ? "source" : undefined,
          category: "estimated",
        },
        source: "remotive",
        externalId,
        applyUrl: raw.url.trim(),
        originalUrl: raw.url.trim(),
        publishedAt: parseSafeDate(raw.publication_date),
        isActive: true,
      });
    }

    return jobs;
  },
};
