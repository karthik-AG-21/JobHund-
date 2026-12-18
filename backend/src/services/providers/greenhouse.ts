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

const GREENHOUSE_URL =
  "https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=true";

interface GreenhouseDepartment {
  name?: unknown;
}

interface GreenhouseJob {
  id?: unknown;
  title?: unknown;
  company_name?: unknown;
  content?: unknown;
  absolute_url?: unknown;
  first_published?: unknown;
  updated_at?: unknown;
  location?: {
    name?: unknown;
  };
  departments?: unknown;
}

interface GreenhouseResponse {
  jobs?: unknown;
}

export const greenhouseProvider: JobProvider = {
  source: "greenhouse",

  async fetchJobs(): Promise<NormalizedJob[]> {
    const payload = await fetchProviderJson<GreenhouseResponse>(
      GREENHOUSE_URL,
      "greenhouse",
      45_000
    );

    if (!Array.isArray(payload.jobs)) {
      throw new Error("[greenhouse] Expected jobs array in response");
    }

    const jobs: NormalizedJob[] = [];

    for (const raw of payload.jobs as GreenhouseJob[]) {
      if (!raw || typeof raw !== "object") continue;

      const externalId =
        typeof raw.id === "number" || typeof raw.id === "string"
          ? String(raw.id).trim()
          : "";
      const title = truncateString(raw.title, 300);

      if (!externalId || !title || !isValidHttpUrl(raw.absolute_url)) {
        continue;
      }

      const location = truncateString(raw.location?.name, 240);
      const departments = Array.isArray(raw.departments)
        ? (raw.departments as GreenhouseDepartment[])
            .map((d) => (d && typeof d.name === "string" ? d.name : ""))
            .filter(Boolean)
        : [];

      const workMode = inferWorkMode([location, title]);

      jobs.push({
        title,
        company: truncateString(raw.company_name, 200) ?? "Stripe",
        description: cleanJobText(raw.content) ?? null,
        location: location ?? null,
        workMode,
        employmentType: null,
        experienceLevel: inferExperienceLevel([title]) ?? null,
        category: truncateString(departments[0], 160) ?? null,
        tags: departments,
        salary: null,
        skills: normalizeSkills(departments),
        fieldProvenance: {
          workMode: workMode !== "unknown" ? "estimated" : undefined,
          experience: "estimated",
          category: "estimated",
        },
        source: "greenhouse",
        externalId,
        applyUrl: raw.absolute_url.trim(),
        originalUrl: raw.absolute_url.trim(),
        publishedAt: parseSafeDate(raw.first_published ?? raw.updated_at),
        isActive: true,
      });
    }

    return jobs;
  },
};
