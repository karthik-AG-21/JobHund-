import assert from "node:assert/strict";
import test from "node:test";
import { classifyItJob, IT_CATEGORIES } from "../services/itJobClassifier.js";
import {
  buildJobDedupeKey,
  normalizeApplyUrl,
  normalizeDedupeText,
} from "../services/jobDeduplication.js";
import { prepareAndDeduplicateItJobs } from "../services/jobSyncService.js";
import type { NormalizedJob } from "../services/providers/types.js";

test("IT classifier accepts valid IT roles across all 9 categories", () => {
  const cases: Array<{ title: string; expected: (typeof IT_CATEGORIES)[number] }> = [
    { title: "React Developer", expected: "Web Development" },
    { title: "Senior Frontend Engineer (Next.js / TypeScript)", expected: "Web Development" },
    { title: "Backend Java Developer", expected: "Software Development" },
    { title: "Full-Stack Software Engineer", expected: "Software Development" },
    { title: "Android Kotlin Developer", expected: "Mobile" },
    { title: "iOS Swift Engineer", expected: "Mobile" },
    { title: "Machine Learning Engineer", expected: "Data & AI" },
    { title: "Senior Data Scientist", expected: "Data & AI" },
    { title: "DevOps & Cloud Infrastructure Engineer", expected: "DevOps & Cloud" },
    { title: "Site Reliability Engineer (Kubernetes)", expected: "DevOps & Cloud" },
    { title: "Cybersecurity Analyst", expected: "Cybersecurity" },
    { title: "Application Security Engineer", expected: "Cybersecurity" },
    { title: "QA Automation Engineer", expected: "QA & Testing" },
    { title: "SDET - Playwright", expected: "QA & Testing" },
    { title: "Senior UI/UX Designer", expected: "UI/UX Design" },
    { title: "Product Designer", expected: "UI/UX Design" },
    { title: "IT Support Specialist", expected: "IT Support & Networking" },
    { title: "Network Administrator (CCNA)", expected: "IT Support & Networking" },
  ];

  for (const tc of cases) {
    const res = classifyItJob({ title: tc.title });
    assert.equal(res.accepted, true, `Expected "${tc.title}" to be accepted (${res.reason})`);
    assert.equal(res.category, tc.expected, `Unexpected category for "${tc.title}"`);
  }
});

test("IT classifier rejects non-IT roles including at software/tech companies", () => {
  const rejectedTitles = [
    "Sales Executive at a software company",
    "Account Executive, AI Sales",
    "Business Development Representative - SaaS",
    "Marketing Manager, Developer Tools",
    "Digital Marketing Specialist",
    "Technical Recruiter",
    "HR Business Partner",
    "Senior Accountant",
    "Finance Analyst",
    "Customer Service Representative",
    "Customer Success Manager",
    "High School Teacher",
    "Registered Nurse",
    "Mechanical Engineer",
    "Civil Site Engineer",
    "Hospitality Manager",
    "Security Guard",
    "Quality Control Inspector",
    "Office Manager",
    "Operations Coordinator",
  ];

  for (const title of rejectedTitles) {
    const res = classifyItJob({ title, sourceCategory: "Software Development" });
    assert.equal(res.accepted, false, `Expected "${title}" to be rejected`);
    assert.equal(res.category, null);
  }
});

test("IT classifier enforces whole-word matching for short tokens like IT and QA", () => {
  // Words containing "it" or "qa" substrings must not false-match
  assert.equal(classifyItJob({ title: "Hospitality Manager" }).accepted, false);
  assert.equal(classifyItJob({ title: "Digital Strategist" }).accepted, false);
  assert.equal(classifyItJob({ title: "Audit Associate" }).accepted, false);
  assert.equal(classifyItJob({ title: "Square Footage Estimator" }).accepted, false);

  // Explicit whole-word IT / QA roles do match
  assert.equal(classifyItJob({ title: "IT Engineer" }).category, "IT Support & Networking");
  assert.equal(classifyItJob({ title: "QA Engineer" }).category, "QA & Testing");
});

test("IT classifier skips jobs that fit no IT category", () => {
  const res = classifyItJob({
    title: "Associate",
    sourceCategory: "General",
    tags: ["Teamwork"],
  });
  assert.equal(res.accepted, false);
  assert.equal(res.category, null);
});

test("Deduplication key normalizes title, company, and location", () => {
  assert.equal(
    normalizeDedupeText("  Senior  React.js Developer!! "),
    "senior react js developer"
  );

  const keyA = buildJobDedupeKey({
    title: "React Developer (Frontend)",
    company: "Acme, Inc.",
    location: " Bengaluru,  India ",
  });
  const keyB = buildJobDedupeKey({
    title: "  react developer - frontend ",
    company: "acme inc",
    location: "bengaluru india",
  });

  assert.equal(keyA, keyB);
  assert.equal(keyA, "react developer frontend|acme inc|bengaluru india");
});

test("Apply URL normalization strips tracking params and trailing slashes", () => {
  const urlA = normalizeApplyUrl(
    "https://www.Example.com/jobs/123/?utm_source=linkedin&gh_jid=99&ref=abc"
  );
  const urlB = normalizeApplyUrl("https://example.com/jobs/123?gh_jid=99");
  assert.equal(urlA, urlB);
  assert.equal(urlA, "https://example.com/jobs/123?gh_jid=99");
});

test("prepareAndDeduplicateItJobs filters non-IT and deduplicates by ID, key, and applyUrl", () => {
  const sampleJobs: NormalizedJob[] = [
    {
      title: "React Developer",
      company: "TechCorp",
      location: "Remote",
      workMode: "remote",
      skills: ["React"],
      source: "remotive",
      externalId: "1",
      applyUrl: "https://example.com/jobs/react-1",
      isActive: true,
    },
    {
      title: "Sales Executive at a software company",
      company: "TechCorp",
      location: "Remote",
      workMode: "remote",
      skills: [],
      source: "remotive",
      externalId: "2",
      applyUrl: "https://example.com/jobs/sales-2",
      isActive: true,
    },
    {
      // Duplicate by normalized title+company+location (different externalId & applyUrl)
      title: "React  Developer!",
      company: "TechCorp.",
      location: "remote",
      workMode: "remote",
      skills: ["React"],
      source: "remotive",
      externalId: "3",
      applyUrl: "https://example.com/jobs/react-3",
      isActive: true,
    },
    {
      // Duplicate by canonical applyUrl
      title: "Frontend React Engineer",
      company: "TechCorp Labs",
      location: "US",
      workMode: "remote",
      skills: ["React"],
      source: "remotive",
      externalId: "4",
      applyUrl: "https://www.example.com/jobs/react-1/?utm_source=feed",
      isActive: true,
    },
  ];

  const prepared = prepareAndDeduplicateItJobs(sampleJobs);
  assert.equal(prepared.skippedNonItCount, 1);
  assert.equal(prepared.skippedBatchDuplicateCount, 2);
  assert.equal(prepared.acceptedJobs.length, 1);
  assert.equal(prepared.acceptedJobs[0].itCategory, "Web Development");
});
