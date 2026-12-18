export const EXPERIENCE_TIERS = ["fresher", "entry", "stretch"] as const;
export type ExperienceTier = (typeof EXPERIENCE_TIERS)[number];

export interface ExperienceInput {
  title: string;
  description?: string | null;
  experience?: {
    min?: number | null;
    max?: number | null;
  } | null;
  experienceText?: string | null;
}

export interface ExperienceTierEvaluation {
  accepted: boolean;
  experienceTier: ExperienceTier | null;
  minExperience: number | null;
  maxExperience: number | null;
  fresherFriendly: boolean;
  isStretch: boolean;
  reason: string;
}

const SENIOR_TITLE_REGEX =
  /\b(?:senior|sr\.?|lead|principal|architect|manager|head|director|staff)\b/i;

const ENTRY_LEVEL_KEYWORDS_REGEX =
  /\b(?:fresher|freshers|graduate|graduates|new\s+grad(?:uate)?s?|trainee|intern|internship|junior|jr\.?|entry[\s-]+level)\b/i;

const RANGE_REGEXES = [
  /\b(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/gi,
  /(?:experience|exp)\s*[:\-]?\s*(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)?\b/gi,
];

const SINGLE_EXP_REGEXES = [
  /\b(?:min(?:imum)?\.?|at\s+least|requires?|required|with)?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp|work\s+experience|relevant\s+experience|software|development|engineering)\b/gi,
  /\b(?:min(?:imum)?\.?|at\s+least)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/gi,
  /\b(?:experience|exp)\s*[:\-]?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/gi,
];

const UP_TO_EXP_REGEX =
  /\bup\s+to\s+(\d{1,2})\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)\b/gi;

function isValidYears(n: number): boolean {
  return Number.isFinite(n) && n >= 0 && n <= 40;
}

function parseExperienceRangeFromText(text: string): {
  min: number;
  max: number | null;
} | null {
  if (!text || !text.trim()) return null;

  const candidates: Array<{ min: number; max: number | null }> = [];

  for (const regex of RANGE_REGEXES) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const a = Number(match[1]);
      const b = Number(match[2]);
      if (isValidYears(a) && isValidYears(b) && a <= b) {
        candidates.push({ min: a, max: b });
      }
    }
  }

  for (const regex of SINGLE_EXP_REGEXES) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const a = Number(match[1]);
      if (isValidYears(a)) {
        candidates.push({ min: a, max: null });
      }
    }
  }

  UP_TO_EXP_REGEX.lastIndex = 0;
  let upToMatch: RegExpExecArray | null;
  while ((upToMatch = UP_TO_EXP_REGEX.exec(text)) !== null) {
    const maxVal = Number(upToMatch[1]);
    if (isValidYears(maxVal)) {
      candidates.push({ min: 0, max: maxVal });
    }
  }

  return candidates[0] ?? null;
}

export function hasSeniorTitle(title: string): boolean {
  return SENIOR_TITLE_REGEX.test(title ?? "");
}

/**
 * Classifies a job into experience tiers ("fresher", "entry", "stretch") or rejects it.
 * - Rejects senior titles (Senior, Sr, Lead, Principal, Architect, Manager, Head, Director, Staff).
 * - Rejects minimum experience > 3 years.
 * - "fresher": min 0..1, or title contains intern/trainee/graduate/junior/entry level (with min <= 1 or missing).
 * - "stretch": min 2..3 and max 4..5 (e.g. "2-5 Yrs", "3-5 Yrs").
 * - "entry": min 2..3 (and max <= 3 or unspecified).
 */
export function evaluateExperienceTier(
  input: ExperienceInput
): ExperienceTierEvaluation {
  const title = (input.title ?? "").trim();
  const description = (input.description ?? "").trim();
  const experienceText = (input.experienceText ?? "").trim();

  if (!title) {
    return {
      accepted: false,
      experienceTier: null,
      minExperience: null,
      maxExperience: null,
      fresherFriendly: false,
      isStretch: false,
      reason: "Missing job title",
    };
  }

  if (hasSeniorTitle(title)) {
    return {
      accepted: false,
      experienceTier: null,
      minExperience: null,
      maxExperience: null,
      fresherFriendly: false,
      isStretch: false,
      reason: "Removed senior/leadership title",
    };
  }

  let minExp: number | null =
    typeof input.experience?.min === "number" && Number.isFinite(input.experience.min)
      ? input.experience.min
      : null;
  let maxExp: number | null =
    typeof input.experience?.max === "number" && Number.isFinite(input.experience.max)
      ? input.experience.max
      : null;

  if (minExp === null) {
    const parsedFromExplicit =
      parseExperienceRangeFromText(experienceText) ??
      parseExperienceRangeFromText(title) ??
      parseExperienceRangeFromText(description);

    if (parsedFromExplicit) {
      minExp = parsedFromExplicit.min;
      maxExp = parsedFromExplicit.max;
    }
  }

  // Missing numeric experience -> accept only when entry-level/fresher signal exists
  if (minExp === null) {
    const combinedText = `${experienceText} ${title} ${description}`.trim();
    if (ENTRY_LEVEL_KEYWORDS_REGEX.test(combinedText)) {
      return {
        accepted: true,
        experienceTier: "fresher",
        minExperience: 0,
        maxExperience: 1,
        fresherFriendly: true,
        isStretch: false,
        reason: "Entry-level / fresher keyword detected",
      };
    }

    return {
      accepted: false,
      experienceTier: null,
      minExperience: null,
      maxExperience: null,
      fresherFriendly: false,
      isStretch: false,
      reason: "Experience missing and no entry-level signal in title or description",
    };
  }

  if (minExp > 3) {
    return {
      accepted: false,
      experienceTier: null,
      minExperience: minExp,
      maxExperience: maxExp,
      fresherFriendly: false,
      isStretch: false,
      reason: `Minimum experience (${minExp} yrs) exceeds 3 years`,
    };
  }

  // If title explicitly indicates intern/trainee/graduate/junior/entry level and min <= 1
  if (minExp <= 1) {
    return {
      accepted: true,
      experienceTier: "fresher",
      minExperience: minExp,
      maxExperience: maxExp,
      fresherFriendly: true,
      isStretch: false,
      reason: `Fresher tier (${minExp}${maxExp !== null ? `-${maxExp}` : ""} yrs)`,
    };
  }

  // minExp is 2 or 3
  if (maxExp !== null && maxExp >= 4 && maxExp <= 5) {
    return {
      accepted: true,
      experienceTier: "stretch",
      minExperience: minExp,
      maxExperience: maxExp,
      fresherFriendly: true,
      isStretch: true,
      reason: `Stretch tier (${minExp}-${maxExp} yrs)`,
    };
  }

  if (maxExp !== null && maxExp > 5) {
    // High upper bound like 3-8 or 2-10 is outside 2-5 stretch
    return {
      accepted: false,
      experienceTier: null,
      minExperience: minExp,
      maxExperience: maxExp,
      fresherFriendly: false,
      isStretch: false,
      reason: `Upper experience (${maxExp} yrs) exceeds stretch limit of 5 years`,
    };
  }

  return {
    accepted: true,
    experienceTier: "entry",
    minExperience: minExp,
    maxExperience: maxExp,
    fresherFriendly: true,
    isStretch: false,
    reason: `Entry tier (${minExp}${maxExp !== null ? `-${maxExp}` : ""} yrs)`,
  };
}

// Keep backward-compatible alias for existing callers
export function evaluateFresherEligibility(input: ExperienceInput) {
  return evaluateExperienceTier(input);
}

export function formatExperienceRangeBadge(
  minExperience?: number | null,
  maxExperience?: number | null,
  fresherFriendly?: boolean
): string | null {
  if (typeof minExperience === "number" && typeof maxExperience === "number") {
    if (minExperience === 0 && maxExperience <= 1) return "Fresher (0–1 yr)";
    return `${minExperience}–${maxExperience} yrs`;
  }
  if (typeof minExperience === "number") {
    if (minExperience === 0) return "Fresher (0+ yrs)";
    return `${minExperience}+ yrs`;
  }
  if (fresherFriendly) return "Entry Level";
  return null;
}

