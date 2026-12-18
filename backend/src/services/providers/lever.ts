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

const LEVER_URL = "https://api.lever.co/v0/postings/leverdemo?mode=json";

interface LeverSalaryRange {
  min?: unknown;
  max?: unknown;
  currency?: unknown;
  interval?: unknown;
}

interface LeverPosting {
  id?: unknown;
  text?: unknown;
  categories?: {
    commitment?: unknown;
    department?: unknown;
    location?: unknown;
    team?: unknown;
    allLocations?: unknown;
  };
  workplaceType?: unknown;
  descriptionPlain?: unknown;
  description?: unknown;
  descriptionBodyPlain?: unknown;
  additionalPlain?: unknown;
  salaryRange?: LeverSalaryRange;
  createdAt?: unknown;
  hostedUrl?: unknown;
  applyUrl?: unknown;
}

function formatLeverSalary(range?: LeverSalaryRange): string | undefined {
  if (!range || typeof range !== "object") return undefined;
  const min = typeof range.min === "number" ? range.min : null;
  const max = typeof range.max === "number" ? range.max : null;
  if (min === null && max === null) return undefined;
  const currency = typeof range.currency === "string" ? range.currency.trim() : "";
  const interval = typeof range.interval === "string" ? range.interval.trim() : "";
  const bounds = [min, max].filter((v): v is number => v !== null).map((v) => v.toLocaleString("en-US"));
  return `${currency ? `${currency} ` : ""}${bounds.join(" – ")}${interval ? ` / ${interval}` : ""}`.trim();
}

export const leverProvider: JobProvider = {
  source: "lever",

  async fetchJobs(): Promise<NormalizedJob[]> {
    const payload = await fetchProviderJson<unknown>(LEVER_URL, "lever");

    if (!Array.isArray(payload)) {
      throw new Error("[lever] Expected top-level array in response");
    }

    const jobs: NormalizedJob[] = [];

    for (const raw of payload as LeverPosting[]) {
      if (!raw || typeof raw !== "object") continue;

      const externalId = truncateString(raw.id, 240);
      const title = truncateString(raw.text, 300);
      const applyUrl = isValidHttpUrl(raw.applyUrl)
        ? raw.applyUrl.trim()
        : isValidHttpUrl(raw.hostedUrl)
          ? raw.hostedUrl.trim()
          : "";

      if (!externalId || !title || !applyUrl) {
        continue;
      }

      const cats = raw.categories ?? {};
      const location = truncateString(
        cats.location ??
          (Array.isArray(cats.allLocations) ? cats.allLocations[0] : undefined),
        240
      );

      const description =
        cleanJobText(
          [raw.descriptionPlain, raw.descriptionBodyPlain, raw.additionalPlain]
            .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
            .join("\n\n")
        ) ?? cleanJobText(raw.description);

      const workplace = typeof raw.workplaceType === "string" ? raw.workplaceType : undefined;

      const tags = [cats.department, cats.team].filter(
        (t): t is string => typeof t === "string" && t.trim().length > 0
      );

      const empType = truncateString(cats.commitment, 120);
      const salary = formatLeverSalary(raw.salaryRange);
      const workMode = inferWorkMode([workplace, location]);

      jobs.push({
        title,
        company: "Lever",
        description: description ?? null,
        location: location ?? null,
        workMode,
        employmentType: empType ?? null,
        experienceLevel: inferExperienceLevel([title]) ?? null,
        category: truncateString(cats.department ?? cats.team, 160) ?? null,
        tags,
        salary: salary ?? null,
        skills: normalizeSkills(tags),
        fieldProvenance: {
          workMode: workplace ? "source" : workMode !== "unknown" ? "estimated" : undefined,
          employmentType: empType ? "source" : undefined,
          experience: "estimated",
          salary: salary ? "source" : undefined,
          category: "estimated",
        },
        source: "lever",
        externalId,
        applyUrl,
        originalUrl: applyUrl,
        publishedAt: parseSafeDate(raw.createdAt),
        isActive: true,
      });
    }

    return jobs;
  },
};
