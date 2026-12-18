import type { IJob } from "../models/Job.js";
import { skillIdentity } from "./skillNormalization.js";
export const stacks = [
  "Full-Stack MERN",
  "Frontend",
  "Backend Node.js",
  "Java Backend",
  "Python Backend",
  "Mobile",
  "Data Analyst",
  "Data Science / ML",
  "DevOps and Cloud",
  "QA and Testing",
  "Cybersecurity",
  "UI/UX",
  "IT Support and Networking",
] as const;
export const levels = [
  "Fresher",
  "Intern experience",
  "1-2 years",
  "2-3 years",
] as const;
const patterns = [
  /full[ -]?stack|\bmern\b/i,
  /front[ -]?end|react(?! native)|angular|vue|next\.?js/i,
  /\bnode(?:\.?js)?\b|express\.?js/i,
  /\bjava\b|spring/i,
  /python|django|flask|fastapi/i,
  /mobile|android|ios\b|flutter|react native/i,
  /analyst|power bi|tableau/i,
  /machine learning|data scien|\bml\b|\bai\b|tensorflow/i,
  /devops|cloud|aws|kubernetes|sre\b/i,
  /\bqa\b|test|quality assurance|selenium/i,
  /security|soc analyst/i,
  /ui.?ux|ux design|figma/i,
  /support|network/i,
];
const generic = "Software Engineer";
export const similar: Record<string, string[]> = {
  [stacks[0]]: [stacks[1], stacks[2], generic],
  [stacks[1]]: [stacks[0], stacks[5], generic],
  [stacks[2]]: [stacks[0], stacks[3], stacks[4], generic],
  [stacks[3]]: [stacks[2], stacks[4], generic],
  [stacks[4]]: [stacks[2], stacks[7], generic],
  [stacks[5]]: [stacks[1], generic],
  [stacks[6]]: [stacks[7]],
  [stacks[7]]: [stacks[6], stacks[4]],
  [stacks[8]]: [stacks[12], stacks[10]],
  [stacks[9]]: [generic],
  [stacks[10]]: [stacks[8], stacks[12]],
  [stacks[11]]: [stacks[1]],
  [stacks[12]]: [stacks[8], stacks[10]],
};
export function infer(text: string) {
  if (/react/i.test(text) && /node/i.test(text) && /mongo/i.test(text))
    return stacks[0];
  return stacks[patterns.findIndex((p) => p.test(text))] ?? "";
}
export interface Profile {
  fullName: string;
  skills: string[];
  headline?: string;
  primaryStack?: string;
  secondaryStacks?: string[];
  targetRole?: string;
  experienceLevel?: string;
  resumeFile?: {key:string;size:number};
  education?: string;
  projects?: string;
  experience?: string;
  links?: string;
}
const normalize = (s: string) => skillIdentity(s);
type JobSkillSource = Pick<IJob, "title" | "category" | "skills" | "description">;

export function matchingProfileSkills(
  job: JobSkillSource,
  skills: string[],
): string[] {
  const text = [job.title, job.category, ...(job.skills ?? []), job.description ?? ""]
    .filter(Boolean)
    .join(" ");
  return skills.filter((value) => {
    const skill = value.trim();
    if (skill.length < 2) return false;
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(
      `(^|[^\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
      "iu",
    ).test(text);
  });
}

export function completeness(u: Profile) {
  const requiredChecks: [string, string, number, boolean][] = [
    ["resume", "Resume uploaded", 20, Boolean(u.resumeFile?.key && u.resumeFile.size > 0)],
    ["stack", "Primary role selected", 15, stacks.includes(u.primaryStack as (typeof stacks)[number])],
    [
      "skills",
      "At least 3 skills added",
      15,
      new Set((u.skills ?? []).map(normalize).filter(Boolean)).size >= 3,
    ],
  ];
  const optionalChecks: [string, string, number, boolean][] = [
    ["basic", "Name", 5, Boolean(u.fullName?.trim())],
    ["basic", "Headline", 5, Boolean(u.headline?.trim())],
    ["stack", "Additional roles", 5, Boolean(u.secondaryStacks?.length)],
    ["stack", "Target role", 5, Boolean(u.targetRole?.trim())],
    ["stack", "Experience level", 5, Boolean(u.experienceLevel?.trim())],
    ["education", "Education", 10, Boolean(u.education?.trim())],
    ["experience", "Experience and internships", 5, Boolean(u.experience?.trim())],
    ["projects", "Projects", 5, Boolean(u.projects?.trim())],
    ["links", "Links", 5, Boolean(u.links?.trim())],
  ];
  const required = requiredChecks.map(([id, label, , complete]) => ({
    id,
    label,
    complete,
  }));
  const missing = [
    ...requiredChecks
      .filter(([, , , complete]) => !complete)
      .map(([id, label]) => ({ id, label, required: true })),
    ...optionalChecks
      .filter(([, , , complete]) => !complete)
      .map(([id, label]) => ({ id, label, required: false })),
  ];
  const checks = [...requiredChecks, ...optionalChecks];
  return {
    score: checks.reduce((sum, [, , points, complete]) => sum + (complete ? points : 0), 0),
    required,
    completedRequired: required.filter((item) => item.complete).length,
    missing,
    canApply: required.every((item) => item.complete),
  };
}
export function rank<
  T extends Pick<IJob, "title" | "skills" | "experienceTier" | "postedDate">,
>(
  jobs: T[],
  u: Pick<
    Profile,
    "primaryStack" | "skills" | "secondaryStacks" | "experienceLevel"
  >,
  now = Date.now(),
) {
  const stack = u.primaryStack;
  if (!stack) return [];
  const known = new Set(u.skills.map(normalize));
  return jobs
    .flatMap((job) => {
      const skills = [
        ...new Map(job.skills.map((s) => [normalize(s), s])).values(),
      ];
      const role =
        infer(job.title) ||
        (/software (engineer|developer)|backend/i.test(job.title)
          ? generic
          : infer(skills.join(" ")));
      const exact = role === stack;
      if (
        !exact &&
        !similar[stack]?.includes(role) &&
        !u.secondaryStacks?.includes(role)
      )
        return [];
      const matched = skills.filter((s) => known.has(normalize(s)));
      const missing = skills.filter((s) => !known.has(normalize(s)));
      const tier =
        u.experienceLevel === levels[3]
          ? "stretch"
          : u.experienceLevel === levels[2]
            ? "entry"
            : "fresher";
      const age = Math.max(
        0,
        (now - (job.postedDate?.getTime() ?? 0)) / 86400000,
      );
      const tierRelevant = tier === job.experienceTier;
      const skillRelevance = matched.length;
      const reason = exact
        ? matched.length
          ? "Matches your " + matched.slice(0, 3).join(" and ") + " skills"
          : "Matches your " + stack + " stack"
        : "Similar to your " + stack + " stack";
      return [{ job, exact, missing, tierRelevant, skillRelevance, age, reason }];
    })
    .sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        b.skillRelevance - a.skillRelevance ||
        Number(b.tierRelevant) - Number(a.tierRelevant) ||
        a.age - b.age,
    );
}
