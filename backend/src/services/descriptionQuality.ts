export type DescriptionQuality = "full" | "minimal";

export interface DescriptionEvaluationResult {
  rawDescription: string | null;
  descriptionQuality: DescriptionQuality;
  hasRealDescription: boolean;
  structuredSummary: string[];
  reason: string;
}

const MIN_FULL_DESCRIPTION_CHARS = 200;

const PLACEHOLDER_PHRASES = [
  "does not contain",
  "not provided",
  "as an ai",
  "no specific job description",
  "not specified in the data",
  "not available in the data",
  "no job description available",
  "description not available",
  "description is not available",
  "full description isn't available",
  "full description is not available",
  "cannot provide a job description",
  "i don't have access",
  "i do not have access",
  "i am an ai",
  "unable to generate",
  "no description provided",
  "coming soon",
  "lorem ipsum",
];

const EXACT_FILLER_REGEX = /^(?:n\/?a|none|null|undefined|tbd|to be decided|not specified|no description|\.+|-+)$/i;

function endsTruncated(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (/(?:\.\.\.|…|\[\s*\.{2,}\s*\]|\(more\)|read\s+more|continue\s+reading)\s*$/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Extracts existing factual sentences from partial real text without inventing anything.
 */
function extractFactualSummary(text: string): string[] {
  const withoutEllipsis = text
    .replace(/(?:\.\.\.|…)+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!withoutEllipsis || withoutEllipsis.length < 30) {
    return [];
  }

  const parts = withoutEllipsis
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && !PLACEHOLDER_PHRASES.some((p) => s.toLowerCase().includes(p)));

  return parts.slice(0, 4);
}

/**
 * Reusable detector that rejects empty, short (<200 chars), truncated, or AI/placeholder descriptions.
 */
export function evaluateDescriptionQuality(
  cleanedText?: string | null
): DescriptionEvaluationResult {
  const text = (cleanedText ?? "").trim();

  if (!text || EXACT_FILLER_REGEX.test(text)) {
    return {
      rawDescription: null,
      descriptionQuality: "minimal",
      hasRealDescription: false,
      structuredSummary: [],
      reason: "Description is empty or filler",
    };
  }

  const lower = text.toLowerCase();
  const matchedPlaceholder = PLACEHOLDER_PHRASES.find((phrase) =>
    lower.includes(phrase)
  );
  if (matchedPlaceholder) {
    return {
      rawDescription: null,
      descriptionQuality: "minimal",
      hasRealDescription: false,
      structuredSummary: [],
      reason: `Detected placeholder/AI phrase ("${matchedPlaceholder}")`,
    };
  }

  if (endsTruncated(text)) {
    return {
      rawDescription: null,
      descriptionQuality: "minimal",
      hasRealDescription: false,
      structuredSummary: extractFactualSummary(text),
      reason: "Description ends truncated",
    };
  }

  if (text.length < MIN_FULL_DESCRIPTION_CHARS) {
    return {
      rawDescription: null,
      descriptionQuality: "minimal",
      hasRealDescription: false,
      structuredSummary: extractFactualSummary(text),
      reason: `Description is under ${MIN_FULL_DESCRIPTION_CHARS} characters (${text.length})`,
    };
  }

  return {
    rawDescription: text,
    descriptionQuality: "full",
    hasRealDescription: true,
    structuredSummary: [],
    reason: "Valid full description",
  };
}
