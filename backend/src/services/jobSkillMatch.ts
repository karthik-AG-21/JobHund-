import { createHash } from "node:crypto";
import type { JobMatchResult, MatchImportance } from "../models/JobMatchCache.js";
import { skillIdentity } from "./skillNormalization.js";
import { skillsFoundInText } from "./skillsCatalog.js";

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
    .update(JSON.stringify([job.title.trim(), getJobDescription(job)]))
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
  const skills = uniqueSkills(
    skillsFoundInText([job.title, description].filter(Boolean).join("\n"), 60),
  );
  return {
    inputHash,
    required: skills,
    niceToHave: [],
    source: description ? "catalog" : "title",
    limitedDetails: !description,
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
  return skillsFoundInText(resumeText, 60);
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
  if (required.length + niceToHave.length < 3 || required.length === 0) {
    return null;
  }

  const available = new Set(
    [...profileSkills, ...resumeSkills].map(skillIdentity).filter(Boolean),
  );
  const requiredCoverage =
    required.filter((skill) => available.has(skillIdentity(skill))).length /
    required.length;
  if (niceToHave.length === 0) return Math.round(requiredCoverage * 100);

  const niceCoverage =
    niceToHave.filter((skill) => available.has(skillIdentity(skill))).length /
    niceToHave.length;
  return Math.round(requiredCoverage * 90 + niceCoverage * 10);
}

function findDescriptionQuote(description: string, skill: string): string {
  const candidates = description
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const quote = candidates.find((part) =>
    skillsFoundInText(part, 60).some(
      (found) => skillIdentity(found) === skillIdentity(skill),
    ),
  );
  if (!quote) return `The posting names ${skill} as a job skill.`;
  return quote.length > 220 ? `${quote.slice(0, 217).trimEnd()}...` : quote;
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
          descriptionQuote: findDescriptionQuote(description, name),
          practicalSuggestion: `Try a small ${name} project: build one core feature and document how you approached it.`,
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
        ? "A percentage needs at least three extracted skills, including one required skill."
        : niceToHaveSkills.length
          ? "Score = required skill coverage (90%) + nice-to-have coverage (10%)."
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
