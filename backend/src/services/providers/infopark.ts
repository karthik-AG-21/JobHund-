import { inferExperienceLevel } from "../jobDeduplication.js";
import {
  cleanJobText,
  fetchProviderText,
  inferWorkMode,
  isValidHttpUrl,
  type JobProvider,
  type NormalizedJob,
  normalizeSkills,
  parseSafeDate,
  truncateString,
} from "./types.js";

const INFOPARK_URL = "https://infoparkdaily.online/data/jobs-index.js";

interface InfoparkIndexPayload {
  S?: unknown;
  K?: unknown;
  J?: unknown;
}

/**
 * Extracts the JSON.parse("...") string literal argument safely without eval/vm.
 */
function extractInfoparkPayload(scriptText: string): InfoparkIndexPayload {
  const marker = 'JSON.parse("';
  const start = scriptText.indexOf(marker);
  if (start === -1) {
    throw new Error("[infopark] Expected JSON.parse(...) payload not found");
  }

  let idx = start + marker.length;
  let escaped = false;
  let closed = false;

  while (idx < scriptText.length) {
    const ch = scriptText[idx];
    if (escaped) {
      escaped = false;
    } else if (ch === "\\") {
      escaped = true;
    } else if (ch === '"') {
      closed = true;
      break;
    }
    idx += 1;
  }

  if (!closed) {
    throw new Error("[infopark] Unterminated JSON string literal in jobs-index.js");
  }

  const rawLiteral = scriptText.slice(start + marker.length - 1, idx + 1);
  const innerJsonText = JSON.parse(rawLiteral) as string;
  const parsed = JSON.parse(innerJsonText) as InfoparkIndexPayload;

  if (
    !parsed ||
    !Array.isArray(parsed.S) ||
    !Array.isArray(parsed.K) ||
    !Array.isArray(parsed.J)
  ) {
    throw new Error("[infopark] Unexpected index structure (missing S/K/J arrays)");
  }

  return parsed;
}

function isDeadlineExpired(deadlineRaw: unknown): boolean {
  if (typeof deadlineRaw !== "string") return false;
  const trimmed = deadlineRaw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  return trimmed < todayIso;
}

export const infoparkProvider: JobProvider = {
  source: "infopark",

  async fetchJobs(): Promise<NormalizedJob[]> {
    const scriptText = await fetchProviderText(INFOPARK_URL, "infopark", 45_000);
    const payload = extractInfoparkPayload(scriptText);

    const strings = payload.S as unknown[];
    const internedKeys = (payload.K as unknown[]).filter(
      (k): k is string => typeof k === "string"
    );
    const rawItems = payload.J as Array<Record<string, unknown>>;

    const jobs: NormalizedJob[] = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== "object") continue;

      const item: Record<string, unknown> = { ...raw };
      for (const key of internedKeys) {
        const val = item[key];
        if (typeof val === "number") {
          item[key] = strings[val];
        } else if (Array.isArray(val)) {
          item[key] = val.map((el) => (typeof el === "number" ? strings[el] : el));
        }
      }

      const externalId = truncateString(item.id, 240);
      const roles = Array.isArray(item.roles)
        ? item.roles.filter((r): r is string => typeof r === "string" && r.trim().length > 0)
        : [];
      const title = truncateString(roles[0] ?? item.title ?? item.companyBlurb, 300);

      const candidateUrl =
        item.applyLink ??
        (item.officialLinks &&
        typeof item.officialLinks === "object" &&
        "technoparkJob" in item.officialLinks
          ? (item.officialLinks as { technoparkJob?: unknown }).technoparkJob
          : undefined) ??
        item.website;

      if (!externalId || !title || !isValidHttpUrl(candidateUrl)) {
        continue;
      }

      const description =
        cleanJobText(item.workDetails) ??
        cleanJobText(item.description) ??
        cleanJobText(item.companyBlurb);

      const location = truncateString(item.location ?? item.address, 240);

      const rawTags = Array.isArray(item.tags)
        ? item.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        : [];
      const skills = normalizeSkills([
        ...(Array.isArray(item.skills) ? item.skills : []),
        ...rawTags,
      ]);

      const category = truncateString(
        item.industry ?? rawTags[0],
        160
      );

      const experienceText = [
        typeof item.experience === "string" ? item.experience : "",
        typeof item.experienceRange === "string" ? item.experienceRange : "",
        typeof item.experienceYears === "string" ? item.experienceYears : "",
      ]
        .filter(Boolean)
        .join(" ")
        .trim();

      const experienceLevel = inferExperienceLevel([
        experienceText,
        title,
      ]);

      const rawWorkMode = typeof item.workMode === "string" ? item.workMode.trim() : "";
      const workMode = inferWorkMode([rawWorkMode, location]);
      const rawEmpType = truncateString(item.employmentType ?? item.workStatus, 120);
      const rawSalary = truncateString(item.salaryRange, 160);

      jobs.push({
        title,
        company: truncateString(item.company, 200) ?? null,
        description: description ?? null,
        location: location ?? null,
        workMode,
        employmentType: rawEmpType ?? null,
        experienceLevel: experienceLevel ?? null,
        experienceText: experienceText || null,
        category: category ?? null,
        tags: rawTags,
        salary: rawSalary ?? null,
        skills,
        fieldProvenance: {
          workMode: rawWorkMode ? "source" : workMode !== "unknown" ? "estimated" : undefined,
          employmentType: rawEmpType ? "source" : undefined,
          experience: experienceText ? "source" : "estimated",
          salary: rawSalary ? "source" : undefined,
          category: "estimated",
        },
        source: "infopark",
        externalId,
        applyUrl: candidateUrl.trim(),
        originalUrl: candidateUrl.trim(),
        publishedAt: parseSafeDate(item.postedDate),
        isActive: !isDeadlineExpired(item.applyDeadline),
      });
    }

    return jobs;
  },
};
