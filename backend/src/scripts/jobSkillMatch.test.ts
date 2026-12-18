import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  buildJobMatchResult,
  calculateMatchScore,
  getJobSkillExtraction,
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

test("job skill extraction ignores source department and requisition tags", () => {
  const extraction = getJobSkillExtraction({
    ...job,
    skills: ["8582 Optimized Checkout - Eng", "Department: Platform"],
  });
  assert.deepEqual(extraction.required.slice().sort(), [
    "Docker",
    "Node.js",
    "React",
    "TypeScript",
  ]);
  assert.equal(extraction.niceToHave.length, 0);
});

test("skill aliases resolve Node.js without treating its suffix as JavaScript", () => {
  assert.deepEqual(skillsFoundInText("Node.js"), ["Node.js"]);
  assert.deepEqual(skillsFoundInText("node"), ["Node.js"]);
  assert.deepEqual(skillsFoundInText("reactjs"), ["React"]);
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
