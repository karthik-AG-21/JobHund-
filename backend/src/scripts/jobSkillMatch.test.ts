import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Job } from "../models/Job.js";
import { ensureJobSkillExtraction } from "../services/jobSkillExtraction.js";
import {
  buildJobMatchResult,
  calculateMatchScore,
  getJobSkillExtraction,
  getJobSkillInputHash,
  getProfileInputHash,
} from "../services/jobSkillMatch.js";
import { skillsFoundInText } from "../services/skillsCatalog.js";

const job = {
  title: "Stripe Frontend Engineer",
  description:
    "Required: React and Node.js. Nice to have: TypeScript and Docker.",
  rawDescription:
    "Required: React and Node.js. Nice to have: TypeScript and Docker.",
  hasRealDescription: true,
};

test("job skill extraction classifies required vs nice-to-have and ignores source tags", () => {
  const extraction = getJobSkillExtraction({
    ...job,
    skills: ["8582 Optimized Checkout - Eng", "Department: Platform"],
  });
  assert.deepEqual(extraction.required.slice().sort(), ["Node.js", "React"]);
  assert.deepEqual(extraction.niceToHave.slice().sort(), [
    "Docker",
    "TypeScript",
  ]);
});

test("skill aliases and whole-word matching avoid Java/JavaScript false positives", () => {
  assert.deepEqual(skillsFoundInText("Node.js"), ["Node.js"]);
  assert.deepEqual(skillsFoundInText("node"), ["Node.js"]);
  assert.deepEqual(skillsFoundInText("reactjs and react.js"), ["React"]);
  assert.deepEqual(skillsFoundInText("js and JavaScript"), ["JavaScript"]);
  assert.equal(skillsFoundInText("Experience with JavaScript").includes("Java"), false);
});

test("rule-based Stripe Frontend Engineer match works without AI and marks Profile, Resume, Both", () => {
  const stripeJob = {
    title: "Frontend Engineer, Checkout",
    description:
      "You must have experience with React, TypeScript, and JavaScript. CSS is required. Familiarity with GraphQL and Docker is nice to have.",
    rawDescription:
      "You must have experience with React, TypeScript, and JavaScript. CSS is required. Familiarity with GraphQL and Docker is nice to have.",
    hasRealDescription: true,
  };
  const result = buildJobMatchResult(stripeJob, {
    skills: ["reactjs", "css"],
    resume: "Built Stripe-like checkout UI with React, TypeScript, and js.",
    resumeFile: { key: "resume.pdf", size: 1200 },
  });

  assert.deepEqual(result.requiredSkills.slice().sort(), [
    "CSS",
    "JavaScript",
    "React",
    "TypeScript",
  ]);
  assert.deepEqual(result.niceToHaveSkills.slice().sort(), [
    "Docker",
    "GraphQL",
  ]);
  assert.deepEqual(
    result.matched.map(({ name, source }) => ({ name, source })),
    [
      { name: "React", source: "Both" },
      { name: "CSS", source: "Profile" },
    ],
  );
  assert.deepEqual(
    result.resumeOnly.map(({ name, source }) => ({ name, source })),
    [
      { name: "TypeScript", source: "Resume" },
      { name: "JavaScript", source: "Resume" },
    ],
  );
  assert.deepEqual(
    result.missing.map(({ name }) => name),
    ["GraphQL", "Docker"],
  );
  assert.equal(result.score, 100);
  assert.ok(result.missing[0].descriptionQuote.includes("GraphQL"));
  assert.ok(result.missing[0].practicalSuggestion.includes("GraphQL"));
});

test("aliases match canonical skills for profile and resume text", () => {
  const result = buildJobMatchResult(
    job,
    {
      skills: ["reactjs"],
      resume: "Experience with node and TypeScript.",
      resumeFile: { key: "resume.pdf", size: 100 },
    },
    {
      inputHash: "fixture",
      required: ["React", "Node.js", "TypeScript"],
      niceToHave: [],
      source: "llm",
      limitedDetails: false,
    },
  );
  assert.deepEqual(
    result.matched.map(({ name, source }) => ({ name, source })),
    [{ name: "React", source: "Profile" }],
  );
  assert.deepEqual(
    result.resumeOnly.map(({ name, source }) => ({ name, source })),
    [
      { name: "Node.js", source: "Resume" },
      { name: "TypeScript", source: "Resume" },
    ],
  );
});

test("profile-only, resume-only, and both matches each count once", () => {
  const required = ["React", "Node.js", "TypeScript"];
  assert.equal(
    calculateMatchScore(required, [], ["React", "Node.js"], []),
    67,
  );
  assert.equal(
    calculateMatchScore(required, [], [], ["React", "Node.js"]),
    67,
  );
  assert.equal(
    calculateMatchScore(required, [], ["React"], ["React"]),
    33,
  );
});

test("jobs with fewer than three extracted skills have no percentage", () => {
  assert.equal(calculateMatchScore(["React", "Node.js"], [], ["React"], []), null);
});

test("missing-skill guidance does not mark profile skills as owned or matched", () => {
  const result = buildJobMatchResult(
    {
      ...job,
      description: "Required: React and Node.js.",
      rawDescription: "Required: React and Node.js.",
    },
    { skills: ["React"] },
    {
      inputHash: "fixture",
      required: ["React", "Node.js", "TypeScript"],
      niceToHave: [],
      source: "llm",
      limitedDetails: false,
    },
  );
  assert.deepEqual(result.matched.map(({ name }) => name), ["React"]);
  assert.deepEqual(result.missing.map(({ name }) => name), ["Node.js", "TypeScript"]);
});

test("job match route is registered after authentication middleware", async () => {
  const source = await readFile(
    new URL("../routes/jobRoutes.ts", import.meta.url),
    "utf8",
  );
  const authIndex = source.indexOf("jobRouter.use(requireAuth)");
  const matchRouteIndex = source.indexOf('jobRouter.get("/:id/match"');
  assert.ok(authIndex >= 0);
  assert.ok(matchRouteIndex > authIndex);
});

test("nice-to-have skills add a small bonus without hiding required coverage", () => {
  assert.equal(
    calculateMatchScore(["React", "TypeScript"], ["Docker", "GraphQL"], ["React"], []),
    50,
  );
  assert.equal(
    calculateMatchScore(
      ["React", "TypeScript"],
      ["Docker", "GraphQL"],
      ["React", "Docker", "GraphQL"],
      [],
    ),
    60,
  );
});

test("ensureJobSkillExtraction works without OpenAI and falls back if OpenAI fails", async () => {
  const originalUpdateOne = Job.updateOne;
  Job.updateOne = (async () => ({ modifiedCount: 1 })) as unknown as typeof Job.updateOne;

  try {
    const target = {
      _id: "507f1f77bcf86cd799439011",
      ...job,
    };

    const withoutAi = await ensureJobSkillExtraction(target, {
      openAiEnabled: false,
    });
    assert.equal(withoutAi.source, "catalog");
    assert.deepEqual(withoutAi.required.slice().sort(), ["Node.js", "React"]);
    assert.deepEqual(withoutAi.niceToHave.slice().sort(), ["Docker", "TypeScript"]);

    const fallbackFromError = await ensureJobSkillExtraction(target, {
      openAiEnabled: true,
      llmClassifier: async () => {
        throw new Error("OpenAI unavailable");
      },
    });
    assert.equal(fallbackFromError.source, "catalog");
    assert.deepEqual(fallbackFromError.required.slice().sort(), ["Node.js", "React"]);
    assert.deepEqual(fallbackFromError.niceToHave.slice().sort(), ["Docker", "TypeScript"]);
  } finally {
    Job.updateOne = originalUpdateOne;
  }
});

test("match cache hashes recompute when profile, resume, or job changes", () => {
  const baseProfile = { skills: ["React"], primaryStack: "Frontend", resume: "React developer" };
  const baseHash = getProfileInputHash(baseProfile);
  assert.notEqual(
    getProfileInputHash({ ...baseProfile, skills: ["React", "TypeScript"] }),
    baseHash,
  );
  assert.notEqual(
    getProfileInputHash({ ...baseProfile, resume: "React and Node.js developer" }),
    baseHash,
  );

  const jobHash = getJobSkillInputHash(job);
  assert.notEqual(
    getJobSkillInputHash({ ...job, description: `${job.description} GraphQL.` }),
    jobHash,
  );
});
