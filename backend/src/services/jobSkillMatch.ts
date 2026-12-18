import { createHash } from "node:crypto";
import type { JobMatchResult, MatchImportance } from "../models/JobMatchCache.js";
import { skillIdentity } from "./skillNormalization.js";
import { skillOccurrencesInText, skillsFoundInText } from "./skillsCatalog.js";

const EXTRACTION_HASH_VERSION = "v2";
const REQUIRED_CUE_REGEX =
  /\b(?:required|requirements?|must[\s-]+have|mandatory|essential|minimum\s+qualifications?|basic\s+qualifications?|experience\s+(?:with|in|using|building)|proficient\s+(?:in|with)|proficiency\s+(?:in|with)|strong\s+(?:knowledge|background|experience|skills?)|hands[\s-]+on(?:\s+experience)?|expertise\s+in|solid\s+understanding\s+of)\b/gi;
const NICE_TO_HAVE_CUE_REGEX =
  /\b(?:nice[\s-]+to[\s-]+have|preferred(?:\s+qualifications?)?|bonus(?:\s+points?)?|plus|optional|good\s+to\s+have|desirable|desired|ideal(?:ly)?|familiar(?:ity)?\s+with|exposure\s+to|advantageous)\b/gi;

export interface JobSkillExtraction {
  inputHash: string;
  required: string[];
  niceToHave: string[];
  source: "llm" | "title" | "catalog";
  limitedDetails: boolean;
}

export interface MatchableJob {
  title: string;
  description?: string | null;
  rawDescription?: string | null;
  hasRealDescription?: boolean;
  skills?: string[];
  skillExtraction?: JobSkillExtraction & {
    lockedHash?: string;
    lockedUntil?: Date;
    updatedAt?: Date;
  };
}

export interface MatchableProfile {
  skills: string[];
  primaryStack?: string;
  resume?: string;
  resumeFile?: { key?: string; size?: number } | null;
}

export function cleanJobDescription(value: string): string {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function getJobDescription(job: MatchableJob): string {
  if (job.hasRealDescription === false) return "";
  return cleanJobDescription(job.rawDescription ?? job.description ?? "");
}

export function getJobSkillInputHash(job: MatchableJob): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        EXTRACTION_HASH_VERSION,
        job.title.trim(),
        getJobDescription(job),
      ]),
    )
    .digest("hex");
}

export function getProfileInputHash(profile: MatchableProfile): string {
  const skills = uniqueSkills(profile.skills ?? [])
    .map(skillIdentity)
    .sort();
  return createHash("sha256")
    .update(
      JSON.stringify([
        profile.primaryStack?.trim() ?? "",
        skills,
        profile.resumeFile?.key ?? "",
        profile.resume ?? "",
      ]),
    )
    .digest("hex");
}

function lastMatchOffset(pattern: RegExp, text: string): number {
  const regex = new RegExp(pattern.source, pattern.flags);
  let last = -1;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    last = match.index;
  }
  return last;
}

function sentenceBoundsAround(
  text: string,
  start: number,
  end: number,
): { before: string; after: string } {
  let sentenceStart = Math.max(0, start - 220);
  for (let i = start - 1; i >= sentenceStart; i -= 1) {
    const ch = text[i];
    if (ch === "\n" || ch === "\r" || ch === ";") {
      sentenceStart = i + 1;
      break;
    }
    if ((ch === "." || ch === "!" || ch === "?") && (i + 1 >= text.length || /\s/.test(text[i + 1]))) {
      sentenceStart = i + 1;
      break;
    }
  }
  let sentenceEnd = Math.min(text.length, end + 45);
  for (let i = end; i < sentenceEnd; i += 1) {
    const ch = text[i];
    if (ch === "\n" || ch === "\r" || ch === ";") {
      sentenceEnd = i;
      break;
    }
    if ((ch === "." || ch === "!" || ch === "?") && (i + 1 >= text.length || /\s/.test(text[i + 1]))) {
      sentenceEnd = i;
      break;
    }
  }
  return {
    before: text.slice(sentenceStart, start),
    after: text.slice(end, sentenceEnd),
  };
}

function classifyOccurrenceImportance(
  description: string,
  start: number,
  end: number,
): MatchImportance {
  const { before, after } = sentenceBoundsAround(description, start, end);
  if (lastMatchOffset(NICE_TO_HAVE_CUE_REGEX, after) >= 0) {
    return "niceToHave";
  }
  if (lastMatchOffset(REQUIRED_CUE_REGEX, after) >= 0) {
    return "required";
  }

  const reqInSentence = lastMatchOffset(REQUIRED_CUE_REGEX, before);
  const niceInSentence = lastMatchOffset(NICE_TO_HAVE_CUE_REGEX, before);
  if (niceInSentence >= 0 || reqInSentence >= 0) {
    return niceInSentence > reqInSentence ? "niceToHave" : "required";
  }

  const windowBefore = description.slice(Math.max(0, start - 220), start);
  const reqInWindow = lastMatchOffset(REQUIRED_CUE_REGEX, windowBefore);
  const niceInWindow = lastMatchOffset(NICE_TO_HAVE_CUE_REGEX, windowBefore);
  if (niceInWindow >= 0 || reqInWindow >= 0) {
    return niceInWindow > reqInWindow ? "niceToHave" : "required";
  }
  return "niceToHave";
}

export function classifySkillsRuleBased(
  title: string,
  description: string,
): {
  required: string[];
  niceToHave: string[];
  source: JobSkillExtraction["source"];
  limitedDetails: boolean;
} {
  const importanceBySkill = new Map<string, MatchImportance>();
  const orderedSkills: string[] = [];

  for (const match of skillOccurrencesInText(title)) {
    if (!importanceBySkill.has(match.canonical)) {
      orderedSkills.push(match.canonical);
    }
    importanceBySkill.set(match.canonical, "required");
  }

  if (description) {
    for (const match of skillOccurrencesInText(description)) {
      const importance = classifyOccurrenceImportance(
        description,
        match.start,
        match.end,
      );
      const current = importanceBySkill.get(match.canonical);
      if (!current) {
        orderedSkills.push(match.canonical);
        importanceBySkill.set(match.canonical, importance);
      } else if (importance === "required" && current !== "required") {
        importanceBySkill.set(match.canonical, "required");
      }
    }
  }

  const limited = orderedSkills.slice(0, 60);
  return {
    required: limited.filter((skill) => importanceBySkill.get(skill) === "required"),
    niceToHave: limited.filter(
      (skill) => importanceBySkill.get(skill) === "niceToHave",
    ),
    source: description ? "catalog" : "title",
    limitedDetails: !description,
  };
}

export function getJobSkillExtraction(job: MatchableJob): JobSkillExtraction {
  const inputHash = getJobSkillInputHash(job);
  if (job.skillExtraction?.inputHash === inputHash) {
    return {
      inputHash,
      required: uniqueSkills(job.skillExtraction.required),
      niceToHave: uniqueSkills(job.skillExtraction.niceToHave).filter(
        (skill) =>
          !job.skillExtraction?.required.some(
            (required) => skillIdentity(required) === skillIdentity(skill),
          ),
      ),
      source: job.skillExtraction.source,
      limitedDetails: job.skillExtraction.limitedDetails,
    };
  }

  const description = getJobDescription(job);
  const classified = classifySkillsRuleBased(job.title, description);
  return {
    inputHash,
    ...classified,
  };
}

function uniqueSkills(values: string[]): string[] {
  const found = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const identity = skillIdentity(value);
    if (!identity || found.has(identity)) continue;
    found.add(identity);
    result.push(value.trim());
  }
  return result;
}

function getResumeOnlySkills(resumeText: string): string[] {
  return skillsFoundInText(resumeText, 100);
}

function labelForScore(score: number | null): string {
  if (score === null) return "Not enough data to match";
  if (score >= 80) return "Strong match";
  if (score >= 60) return "Good match";
  if (score >= 35) return "Partial match";
  return "Low match";
}

export function calculateMatchScore(
  requiredSkills: string[],
  niceToHaveSkills: string[],
  profileSkills: string[],
  resumeSkills: string[],
): number | null {
  const required = uniqueSkills(requiredSkills);
  const niceToHave = uniqueSkills(niceToHaveSkills).filter(
    (skill) => !required.some((requiredSkill) => skillIdentity(requiredSkill) === skillIdentity(skill)),
  );
  if (required.length + niceToHave.length < 3) {
    return null;
  }

  const available = new Set(
    [...profileSkills, ...resumeSkills].map(skillIdentity).filter(Boolean),
  );
  const niceCoverage = niceToHave.length
    ? niceToHave.filter((skill) => available.has(skillIdentity(skill))).length /
      niceToHave.length
    : 0;
  if (required.length === 0) {
    return Math.round(niceCoverage * 100);
  }

  const requiredCoverage =
    required.filter((skill) => available.has(skillIdentity(skill))).length /
    required.length;
  if (niceToHave.length === 0) return Math.round(requiredCoverage * 100);

  return Math.min(100, Math.round(requiredCoverage * 100 + niceCoverage * 10));
}

function findDescriptionQuote(
  description: string,
  skill: string,
  title: string,
  importance: MatchImportance,
): string {
  const candidates = description
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const quote = candidates.find((part) =>
    skillsFoundInText(part, 60).some(
      (found) => skillIdentity(found) === skillIdentity(skill),
    ),
  );
  if (quote) {
    return quote.length > 220 ? `${quote.slice(0, 217).trimEnd()}...` : quote;
  }
  const inTitle = skillsFoundInText(title, 30).some(
    (found) => skillIdentity(found) === skillIdentity(skill),
  );
  if (inTitle) {
    return `Named directly in the job title (${title.trim()}) as a core skill for the role.`;
  }
  return `The posting highlights ${skill} as a ${importance === "required" ? "required" : "helpful"} skill.`;
}

function practicalSuggestionForSkill(
  skill: string,
  importance: MatchImportance,
): string {
  const id = skillIdentity(skill);
  const prefix =
    importance === "required" ? "Priority practice:" : "Bonus practice:";
  if (/(react|next|vue|angular|svelte|html|css|tailwind|redux|zustand|sass|figma|ui|ux|accessibility)/.test(id)) {
    return `${prefix} Build an interactive, accessible ${skill} component or mini app, deploy it, and document the UI states you handled.`;
  }
  if (/(node|express|nest|django|flask|fastapi|spring|java|python|go|rust|ruby|php|api|graphql|grpc)/.test(id)) {
    return `${prefix} Build a small REST or API service using ${skill} with input validation, error handling, and a few automated tests.`;
  }
  if (/(mongo|postgres|mysql|sql|redis|prisma|mongoose|dynamodb|sqlite|elasticsearch|database)/.test(id)) {
    return `${prefix} Model a small real-world schema in ${skill}, practice common queries and indexes, and capture benchmarks or query examples in a README.`;
  }
  if (/(docker|kubernetes|aws|azure|google cloud|terraform|ci\/cd|github actions|nginx|linux|devops)/.test(id)) {
    return `${prefix} Containerize or automate a sample project with ${skill} and keep a clean setup guide showing how it runs end to end.`;
  }
  if (/(jest|vitest|playwright|cypress|selenium|pytest|junit|testing|qa|postman)/.test(id)) {
    return `${prefix} Write an automated test suite with ${skill} covering happy paths, edge cases, and failure states on one of your projects.`;
  }
  return `${prefix} Build one focused mini-project using ${skill}, publish the code with clear notes, and add it to your profile only once you have hands-on experience.`;
}

function buildResumeEdits(
  requiredSkills: string[],
  niceToHaveSkills: string[],
  resumeText: string,
): JobMatchResult["resumeEdits"] {
  const allJobSkills = uniqueSkills([...requiredSkills, ...niceToHaveSkills]);
  const resumeSkills = new Set(getResumeOnlySkills(resumeText).map(skillIdentity));
  const missingKeywords = allJobSkills.filter(
    (skill) => !resumeSkills.has(skillIdentity(skill)),
  );
  const suggestions = [
    ...missingKeywords.slice(0, 5).map(
      (skill) =>
        `Mention ${skill} in your projects section only if you have actually used it.`,
    ),
    "Add numbers to achievements only when you can verify the result.",
  ];

  const templates: JobMatchResult["resumeEdits"]["templates"] = [];
  if (resumeText.trim()) {
    const usableLine = resumeText
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
      .find(
        (line) =>
          line.length >= 30 &&
          line.length <= 220 &&
          !/@|(?:\+?\d[\d\s().-]{7,}\d)/.test(line),
      );
    if (usableLine) {
      templates.push({
        before: usableLine,
        after: `${usableLine} [add a verified result or metric here only if accurate]`,
      });
    }
  }

  return { missingKeywords, suggestions, templates };
}

export function buildJobMatchResult(
  job: MatchableJob,
  profile: MatchableProfile,
  extraction = getJobSkillExtraction(job),
): JobMatchResult {
  const requiredSkills = uniqueSkills(extraction.required);
  const niceToHaveSkills = uniqueSkills(extraction.niceToHave).filter(
    (skill) =>
      !requiredSkills.some(
        (required) => skillIdentity(required) === skillIdentity(skill),
      ),
  );
  const profileSkills = uniqueSkills(profile.skills ?? []);
  const profileSet = new Set(profileSkills.map(skillIdentity));
  const resumeSkills = getResumeOnlySkills(profile.resume ?? "");
  const resumeSet = new Set(resumeSkills.map(skillIdentity));
  const description = getJobDescription(job);
  const matched: JobMatchResult["matched"] = [];
  const resumeOnly: JobMatchResult["resumeOnly"] = [];
  const missing: JobMatchResult["missing"] = [];

  for (const [importance, skills] of [
    ["required", requiredSkills],
    ["niceToHave", niceToHaveSkills],
  ] as const) {
    for (const name of skills) {
      const inProfile = profileSet.has(skillIdentity(name));
      const inResume = resumeSet.has(skillIdentity(name));
      if (inProfile) {
        matched.push({
          name,
          importance,
          source: inResume ? "Both" : "Profile",
        });
      } else if (inResume) {
        resumeOnly.push({ name, importance, source: "Resume" });
      } else {
        missing.push({
          name,
          importance,
          descriptionQuote: findDescriptionQuote(description, name, job.title, importance),
          practicalSuggestion: practicalSuggestionForSkill(name, importance),
        });
      }
    }
  }

  const score = calculateMatchScore(
    requiredSkills,
    niceToHaveSkills,
    profileSkills,
    resumeSkills,
  );

  return {
    requiredSkills,
    niceToHaveSkills,
    matched,
    resumeOnly,
    missing,
    score,
    label: labelForScore(score),
    scoreFormula:
      score === null
        ? "A percentage needs at least three extracted skills."
        : requiredSkills.length === 0
          ? "Score = matched extracted skills ÷ total extracted skills."
          : niceToHaveSkills.length
            ? "Score = (matched required skills ÷ total required skills) + up to 10% nice-to-have bonus."
            : "Score = matched required skills ÷ total required skills.",
    limitedDetails: extraction.limitedDetails,
    hasResume: Boolean(profile.resumeFile?.key && profile.resume?.trim()),
    hasPrimaryRole: Boolean(profile.primaryStack?.trim()),
    profileSkills,
    resumeEdits: buildResumeEdits(
      requiredSkills,
      niceToHaveSkills,
      profile.resume ?? "",
    ),
  };
}

export function getVisibleJobSkills(job: MatchableJob): string[] {
  const extraction = getJobSkillExtraction(job);
  return uniqueSkills([...extraction.required, ...extraction.niceToHave]);
}

export function getImportanceOrder(importance: MatchImportance): number {
  return importance === "required" ? 0 : 1;
}
