import assert from "node:assert/strict";
import test from "node:test";
import { evaluateDescriptionQuality } from "../services/descriptionQuality.js";
import { evaluateExperienceTier } from "../services/fresherFilter.js";
import { classifyItJob, IT_CATEGORIES } from "../services/itJobClassifier.js";
import {
  buildJobDedupeKey,
  isSpecificJobApplyUrl,
  normalizeApplyUrl,
  normalizeDedupeText,
} from "../services/jobDeduplication.js";
import { prepareAndDeduplicateItJobs } from "../services/jobSyncService.js";
import { computeNextJobLinkState } from "../services/linkCheckerService.js";
import {
  assertSafeExternalUrl,
  classifyHttpResult,
  isPrivateOrInternalIp,
  validateAndNormalizeJobUrl,
} from "../services/linkValidation.js";
import type { NormalizedJob } from "../services/providers/types.js";

test("IT classifier accepts valid IT roles across all 9 categories", () => {
  const cases: Array<{ title: string; expected: (typeof IT_CATEGORIES)[number] }> = [
    { title: "React Developer", expected: "Web Development" },
    { title: "Junior Frontend Engineer (Next.js / TypeScript)", expected: "Web Development" },
    { title: "Backend Java Developer", expected: "Software Development" },
    { title: "Full-Stack Software Engineer", expected: "Software Development" },
    { title: "Android Kotlin Developer", expected: "Mobile" },
    { title: "iOS Swift Engineer", expected: "Mobile" },
    { title: "Machine Learning Engineer", expected: "Data & AI" },
    { title: "Junior Data Scientist", expected: "Data & AI" },
    { title: "DevOps & Cloud Infrastructure Engineer", expected: "DevOps & Cloud" },
    { title: "Site Reliability Engineer (Kubernetes)", expected: "DevOps & Cloud" },
    { title: "Cybersecurity Analyst", expected: "Cybersecurity" },
    { title: "Application Security Engineer", expected: "Cybersecurity" },
    { title: "QA Automation Engineer", expected: "QA & Testing" },
    { title: "SDET - Playwright", expected: "QA & Testing" },
    { title: "Junior UI/UX Designer", expected: "UI/UX Design" },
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
    "Technical Recruiter",
    "HR Business Partner",
    "Senior Accountant",
    "Customer Service Representative",
    "Customer Success Manager",
    "Mechanical Engineer",
    "Civil Site Engineer",
  ];

  for (const title of rejectedTitles) {
    const res = classifyItJob({ title, sourceCategory: "Software Development" });
    assert.equal(res.accepted, false, `Expected "${title}" to be rejected`);
    assert.equal(res.category, null);
  }
});

test("IT classifier enforces whole-word matching for short tokens like IT and QA", () => {
  assert.equal(classifyItJob({ title: "Hospitality Manager" }).accepted, false);
  assert.equal(classifyItJob({ title: "Digital Strategist" }).accepted, false);
  assert.equal(classifyItJob({ title: "IT Engineer" }).category, "IT Support & Networking");
  assert.equal(classifyItJob({ title: "QA Engineer" }).category, "QA & Testing");
});

test("Placeholder description detector rejects empty, short, truncated, and AI filler text", () => {
  assert.equal(evaluateDescriptionQuality("").hasRealDescription, false);
  assert.equal(evaluateDescriptionQuality("Short text under 200 chars").hasRealDescription, false);
  assert.equal(
    evaluateDescriptionQuality(
      "This is a decent length engineering description that explains React and TypeScript responsibilities in detail across our web platform, but unfortunately it gets cut off right at the end..."
    ).hasRealDescription,
    false
  );

  for (const phrase of [
    "The provided context does not contain a job description for this role, only metadata.",
    "Job responsibilities were not provided in the source payload.",
    "As an AI language model, I cannot invent missing job requirements.",
    "There is no specific job description available for this position at this time.",
    "Salary and duties are not specified in the data supplied by the employer.",
  ]) {
    const padded = `${phrase} ${"x".repeat(220)}`;
    const res = evaluateDescriptionQuality(padded);
    assert.equal(res.hasRealDescription, false, `Should reject: ${phrase}`);
    assert.equal(res.rawDescription, null);
    assert.equal(res.descriptionQuality, "minimal");
  }

  const validDesc =
    "Join our web engineering team to build fast, accessible React and TypeScript applications. You will partner with product designers, implement REST API integrations with Node.js and Express, write unit and integration tests, and participate in daily code reviews.";
  const validRes = evaluateDescriptionQuality(validDesc);
  assert.equal(validRes.hasRealDescription, true);
  assert.equal(validRes.descriptionQuality, "full");
  assert.equal(validRes.rawDescription, validDesc);
});

test("Experience tier classifier categorizes Fresher, Entry, Stretch, and removes Senior/>3 yrs", () => {
  const r02 = evaluateExperienceTier({ title: "Java Developer, 0-2 Yrs" });
  assert.equal(r02.accepted, true);
  assert.equal(r02.experienceTier, "fresher");

  const r23 = evaluateExperienceTier({ title: "Backend Engineer, 2-3 Yrs" });
  assert.equal(r23.accepted, true);
  assert.equal(r23.experienceTier, "entry");

  const r25 = evaluateExperienceTier({ title: "Software Engineer, 2-5 Yrs" });
  assert.equal(r25.accepted, true);
  assert.equal(r25.experienceTier, "stretch");
  assert.equal(r25.isStretch, true);

  const r35 = evaluateExperienceTier({ title: "Cloud Engineer, 3-5 Yrs" });
  assert.equal(r35.accepted, true);
  assert.equal(r35.experienceTier, "stretch");

  assert.equal(evaluateExperienceTier({ title: "QA Engineer, 5-10 Yrs" }).accepted, false);
  assert.equal(evaluateExperienceTier({ title: "Senior QA Analyst, 6-10 Yrs" }).accepted, false);
  assert.equal(evaluateExperienceTier({ title: "Network Team Lead, 12-20 Yrs" }).accepted, false);
  assert.equal(
    evaluateExperienceTier({
      title: "Senior Java Developer",
      experience: { min: 0, max: 3 },
    }).accepted,
    false
  );
});

test("URL validation, tracking stripping, generic link detection, and SSRF protection", async () => {
  assert.equal(validateAndNormalizeJobUrl("javascript:alert(1)").valid, false);
  assert.equal(validateAndNormalizeJobUrl("data:text/html,hi").valid, false);
  assert.equal(validateAndNormalizeJobUrl("not a url").valid, false);

  const cleaned = validateAndNormalizeJobUrl(
    "  https://company.com/jobs/123?utm_source=x&ai_ref=y&gh_jid=55 \n"
  );
  assert.equal(cleaned.valid, true);
  assert.equal(cleaned.normalizedUrl, "https://company.com/jobs/123?gh_jid=55");

  assert.equal(isSpecificJobApplyUrl("https://www.accenture.com/in-en/careers"), false);
  assert.equal(isSpecificJobApplyUrl("https://www.amazon.jobs/"), false);
  assert.equal(
    isSpecificJobApplyUrl("https://www.amazon.jobs/en/jobs/10623018/sde-i"),
    true
  );

  // SSRF IP & hostname checks
  assert.equal(isPrivateOrInternalIp("127.0.0.1"), true);
  assert.equal(isPrivateOrInternalIp("10.1.2.3"), true);
  assert.equal(isPrivateOrInternalIp("192.168.1.10"), true);
  assert.equal(isPrivateOrInternalIp("172.16.0.5"), true);
  assert.equal(isPrivateOrInternalIp("169.254.169.254"), true);
  assert.equal(isPrivateOrInternalIp("::1"), true);
  assert.equal(isPrivateOrInternalIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrInternalIp("93.184.216.34"), false);

  await assert.rejects(
    () => assertSafeExternalUrl("http://localhost:5000/api/health"),
    /SSRF/
  );
  await assert.rejects(
    () => assertSafeExternalUrl("http://169.254.169.254/latest/meta-data/"),
    /SSRF/
  );
  await assert.rejects(
    () =>
      assertSafeExternalUrl("https://evil.example.com/job", {
        dnsLookupFn: async () => [{ address: "10.0.0.1" }],
      }),
    /SSRF/
  );
});

test("HTTP link result classification treats 403 as blocked and confirms broken after repeated failures", () => {
  assert.equal(
    classifyHttpResult({
      httpStatus: 403,
      initialUrl: "https://example.com/job/1",
      finalUrl: "https://example.com/job/1",
    }).status,
    "blocked"
  );
  assert.equal(
    classifyHttpResult({
      httpStatus: 200,
      initialUrl: "https://example.com/job/1",
      finalUrl: "https://example.com/careers",
    }).status,
    "expired"
  );
  assert.equal(
    classifyHttpResult({
      httpStatus: 200,
      initialUrl: "https://example.com/job/1",
      finalUrl: "https://example.com/job/1",
      bodySnippet: "Sorry, this position has been filled.",
    }).status,
    "expired"
  );

  // First 404 increments checkFailures to 1 without marking broken immediately
  const first404 = computeNextJobLinkState({
    currentStatus: "unchecked",
    currentFailures: 0,
    lastFailureDate: null,
    probe: {
      outcome: "broken",
      httpStatus: 404,
      finalUrl: "https://example.com/job/1",
      isTransientFailure: false,
      isNetworkError: false,
      reason: "HTTP 404",
    },
    now: new Date("2026-12-18T10:00:00Z"),
  });
  assert.equal(first404.checkFailures, 1);
  assert.equal(first404.linkStatus, "unchecked");

  // Second confirmed 404 marks linkStatus = "broken"
  const second404 = computeNextJobLinkState({
    currentStatus: first404.linkStatus,
    currentFailures: first404.checkFailures,
    lastFailureDate: first404.lastFailureDate,
    probe: {
      outcome: "broken",
      httpStatus: 404,
      finalUrl: "https://example.com/job/1",
      isTransientFailure: false,
      isNetworkError: false,
      reason: "HTTP 404",
    },
    now: new Date("2026-12-18T11:00:00Z"),
  });
  assert.equal(second404.checkFailures, 2);
  assert.equal(second404.linkStatus, "broken");
});

test("Deduplication key and batch preparation filter non-IT, non-fresher, invalid URLs, and dupes", () => {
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

  const urlA = normalizeApplyUrl(
    "https://www.Example.com/jobs/123/?utm_source=linkedin&ai_ref=gpt&gh_jid=99"
  );
  const urlB = normalizeApplyUrl("https://example.com/jobs/123?gh_jid=99");
  assert.equal(urlA, urlB);

  const sampleJobs: NormalizedJob[] = [
    {
      title: "Junior React Developer (0-2 Yrs)",
      company: "TechCorp",
      location: "Remote",
      workMode: "remote",
      skills: ["React"],
      source: "remotive",
      externalId: "1",
      applyUrl: "https://example.com/jobs/react-1?utm_source=test",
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
      title: "Junior React Developer (0-2 Yrs)",
      company: "TechCorp",
      location: "Remote",
      workMode: "remote",
      skills: ["React"],
      source: "remotive",
      externalId: "bad-url",
      applyUrl: "javascript:alert(1)",
      isActive: true,
    },
    {
      title: "Junior React Developer (0-2 Yrs)!",
      company: "TechCorp.",
      location: "remote",
      workMode: "remote",
      skills: ["React"],
      source: "remotive",
      externalId: "3",
      applyUrl: "https://example.com/jobs/react-3",
      isActive: true,
    },
  ];

  const prepared = prepareAndDeduplicateItJobs(sampleJobs);
  assert.equal(prepared.skippedNonItCount, 1);
  assert.equal(prepared.skippedInvalidUrlCount, 1);
  assert.equal(prepared.skippedBatchDuplicateCount, 1);
  assert.equal(prepared.acceptedJobs.length, 1);
  assert.equal(prepared.acceptedJobs[0].cleanedApplyUrl, "https://example.com/jobs/react-1");
});
