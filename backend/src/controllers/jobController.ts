import type { Request, Response } from "express";
import mongoose from "mongoose";
import { Application } from "../models/Application.js";
import { Job, type JobSource, type WorkMode } from "../models/Job.js";
import { LinkReport } from "../models/LinkReport.js";
import { ProviderState, SyncLog } from "../models/SyncLog.js";
import { User } from "../models/User.js";
import {
  type ExperienceTier,
} from "../services/fresherFilter.js";
import { IT_CATEGORIES, type ITCategory } from "../services/itJobClassifier.js";
import { runJobSync } from "../services/jobSyncService.js";
import { runLinkCheckerBatch } from "../services/linkCheckerService.js";
import type { LinkStatus } from "../services/linkValidation.js";
import {
  calculateMatchScore,
  getJobSkillExtraction,
  getVisibleJobSkills,
  type MatchableJob,
  type MatchableProfile,
} from "../services/jobSkillMatch.js";
import { skillsFoundInText } from "../services/skillsCatalog.js";
import type { JobProvider } from "../services/providers/types.js";
import { AppError } from "../utils/AppError.js";
import { listJobsQuerySchema } from "../validators/jobSchemas.js";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function serializeJob(
  doc: Record<string, unknown>,
  matchScore: number | null = null,
) {
  const posted = doc.postedDate ?? doc.publishedAt ?? doc.fetchedAt ?? null;
  const rawDescription =
    typeof doc.rawDescription === "string"
      ? doc.rawDescription
      : typeof doc.description === "string" && doc.hasRealDescription !== false
        ? doc.description
        : null;
  const hasRealDescription =
    typeof doc.hasRealDescription === "boolean"
      ? doc.hasRealDescription
      : Boolean(rawDescription && rawDescription.length >= 200);

  return {
    id: String(doc._id),
    title: doc.title,
    company: doc.company ?? null,
    description: rawDescription,
    rawDescription,
    descriptionQuality:
      doc.descriptionQuality ?? (hasRealDescription ? "full" : "minimal"),
    hasRealDescription,
    structuredSummary: Array.isArray(doc.structuredSummary)
      ? doc.structuredSummary
      : [],
    location: doc.location ?? null,
    workMode: doc.workMode ?? "unknown",
    employmentType: doc.employmentType ?? null,
    experienceLevel: doc.experienceLevel ?? null,
    experienceTier: doc.experienceTier ?? "fresher",
    minExperience: typeof doc.minExperience === "number" ? doc.minExperience : null,
    maxExperience: typeof doc.maxExperience === "number" ? doc.maxExperience : null,
    fresherFriendly: Boolean(doc.fresherFriendly),
    category: doc.category ?? null,
    salary: doc.salary ?? null,
    benefits: doc.benefits ?? null,
    skills: getVisibleJobSkills(doc as unknown as MatchableJob),
    matchScore,
    fieldProvenance:
      doc.fieldProvenance && typeof doc.fieldProvenance === "object"
        ? doc.fieldProvenance
        : {},
    source: doc.source,
    externalId: doc.externalId,
    applyUrl: doc.applyUrl,
    originalUrl: doc.originalUrl ?? doc.applyUrl,
    applyLinkSpecific:
      typeof doc.applyLinkSpecific === "boolean" ? doc.applyLinkSpecific : true,
    linkStatus: doc.linkStatus ?? "unchecked",
    lastCheckedAt: doc.lastCheckedAt
      ? new Date(doc.lastCheckedAt as string).toISOString()
      : null,
    finalUrl: doc.finalUrl ?? null,
    httpStatus: typeof doc.httpStatus === "number" ? doc.httpStatus : null,
    postedDate: posted ? new Date(posted as string).toISOString() : null,
    publishedAt: doc.publishedAt ? new Date(doc.publishedAt as string).toISOString() : null,
    fetchedAt: doc.fetchedAt ? new Date(doc.fetchedAt as string).toISOString() : null,
    isActive: Boolean(doc.isActive),
  };
}

const SENIOR_TITLE_EXCLUSION_REGEX =
  /\b(?:senior|sr\.?|lead|principal|architect|manager|head|director|staff)\b/i;

// Enforces IT-only + fresher/entry/stretch (min <= 3) rules at query time
const BASE_IT_FRESHER_MATCH: Record<string, unknown> = {
  isActive: true,
  category: { $in: IT_CATEGORIES },
  fresherFriendly: true,
  $or: [{ minExperience: { $lte: 3 } }, { minExperience: null }],
  title: { $not: SENIOR_TITLE_EXCLUSION_REGEX },
};

function getPostedCutoffDate(posted: "any" | "24h" | "3d" | "7d" | "30d"): Date | null {
  const nowMs = Date.now();
  const hourMs = 60 * 60 * 1000;
  const dayMs = 24 * hourMs;
  if (posted === "24h") return new Date(nowMs - 24 * hourMs);
  if (posted === "3d") return new Date(nowMs - 3 * dayMs);
  if (posted === "7d") return new Date(nowMs - 7 * dayMs);
  if (posted === "30d") return new Date(nowMs - 30 * dayMs);
  return null;
}

export async function listJobs(req: Request, res: Response): Promise<void> {
  const parsed = listJobsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      { code: "VALIDATION_ERROR" }
    );
  }

  const {
    page,
    limit,
    search,
    source,
    mode,
    category,
    location,
    employmentType,
    experience,
    hideMinimalWithoutLink,
    showBrokenLinks,
    posted,
    sort,
    appStatus,
    jobIds: jobIdsRaw,
  } = parsed.data;

  const previousJobsVisitAt = req.user?.lastJobsVisitAt ?? null;

  // Profile and sync metadata are independent of tracked-job visibility.
  const [userApps, profile, lastSync] = await Promise.all([
    req.user?.id
      ? Application.find({ userId: req.user.id }).select("jobId status savedAt").lean()
      : [],
    req.user?.id
      ? User.findById(req.user.id)
          .select("skills primaryStack resumeFile +resume")
          .lean()
      : null,
    SyncLog.findOne({ status: { $in: ["success", "partial"] } })
      .sort({ finishedAt: -1 })
      .select("finishedAt status totals")
      .lean(),
  ]);

  const trackedJobIds = userApps
    .filter((a) =>
      ["saved", "apply_clicked", "applied", "interview", "offer", "rejected"].includes(
        a.status
      )
    )
    .map((a) => a.jobId);

  const appliedJobIds = userApps
    .filter((a) =>
      ["applied", "interview", "offer", "rejected"].includes(a.status)
    )
    .map((a) => a.jobId);

  const andClauses: Array<Record<string, unknown>> = [BASE_IT_FRESHER_MATCH];

  // Specific jobIds filter (e.g. clicking a grouped notification link)
  if (jobIdsRaw) {
    const requestedIds = jobIdsRaw
      .split(",")
      .map((id) => id.trim())
      .filter((id) => mongoose.isValidObjectId(id))
      .slice(0, 100);
    if (requestedIds.length > 0) {
      andClauses.push({
        _id: { $in: requestedIds.map((id) => new mongoose.Types.ObjectId(id)) },
      });
    }
  }

  // Hide broken & expired jobs by default unless showBrokenLinks=true or saved/applied by student
  if (!showBrokenLinks) {
    if (trackedJobIds.length > 0) {
      andClauses.push({
        $or: [
          { linkStatus: { $nin: ["broken", "expired"] } },
          { _id: { $in: trackedJobIds } },
        ],
      });
    } else {
      andClauses.push({ linkStatus: { $nin: ["broken", "expired"] } });
    }
  }

  if (hideMinimalWithoutLink) {
    andClauses.push({
      $or: [{ hasRealDescription: true }, { applyLinkSpecific: true }],
    });
  }

  if (source !== "all") {
    andClauses.push({ source });
  }

  if (mode !== "all") {
    andClauses.push({ workMode: mode });
  }

  if (category !== "all") {
    andClauses.push({ category });
  }

  if (location && location !== "all") {
    andClauses.push({ location });
  }

  if (employmentType && employmentType !== "all") {
    andClauses.push({ employmentType });
  }

  if (experience !== "all") {
    andClauses.push({ experienceTier: experience });
  }

  const postedCutoff = getPostedCutoffDate(posted);
  if (postedCutoff) {
    andClauses.push({ postedDate: { $gte: postedCutoff } });
  }

  if (appStatus !== "all") {
    if (appStatus === "applied") {
      andClauses.push({ _id: { $in: appliedJobIds } });
    } else {
      andClauses.push({ _id: { $nin: appliedJobIds } });
    }
  }

  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    andClauses.push({
      $or: [
        { title: pattern },
        { company: pattern },
        { location: pattern },
        { category: pattern },
        { employmentType: pattern },
        { skills: pattern },
      ],
    });
  }

  // Facets match only healthy (or visible) fresher IT jobs
  const facetBaseMatch =
    !showBrokenLinks && trackedJobIds.length === 0
      ? { ...BASE_IT_FRESHER_MATCH, linkStatus: { $nin: ["broken", "expired"] } }
      : BASE_IT_FRESHER_MATCH;

  const filter = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };
  // Sort jobs with real descriptions first, then by postedDate
  const sortOrder: Record<string, 1 | -1> =
    sort === "oldest"
      ? { hasRealDescription: -1, postedDate: 1, _id: 1 }
      : { hasRealDescription: -1, postedDate: -1, _id: -1 };

  const skip = (page - 1) * limit;

  // All three reads need the visibility filters, but none needs another's result.
  const [facetAgg, pageDocs, total] = await Promise.all([
    Job.aggregate<{
      categories: Array<{ _id: ITCategory; count: number }>;
      sources: Array<{ _id: JobSource; count: number }>;
      modes: Array<{ _id: WorkMode; count: number }>;
      locations: Array<{ _id: string; count: number }>;
      employmentTypes: Array<{ _id: string; count: number }>;
      experienceTiers: Array<{ _id: ExperienceTier; count: number }>;
    }>([
      { $match: facetBaseMatch },
      {
        $facet: {
          categories: [{ $group: { _id: "$category", count: { $sum: 1 } } }],
          sources: [{ $group: { _id: "$source", count: { $sum: 1 } } }],
          modes: [
            { $match: { workMode: { $ne: "unknown" } } },
            { $group: { _id: "$workMode", count: { $sum: 1 } } },
          ],
          locations: [
            { $match: { location: { $nin: [null, ""] } } },
            { $group: { _id: "$location", count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
            { $limit: 100 },
          ],
          employmentTypes: [
            { $match: { employmentType: { $nin: [null, ""] } } },
            { $group: { _id: "$employmentType", count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
          ],
          experienceTiers: [
            { $group: { _id: "$experienceTier", count: { $sum: 1 } } },
          ],
        },
      },
    ]),
    Job.find(filter).sort(sortOrder).skip(skip).limit(limit).lean(),
    Job.countDocuments(filter),
  ]);
  const matchableProfile = profile as unknown as MatchableProfile | null;
  const resumeSkills = skillsFoundInText(matchableProfile?.resume ?? "", 100);
  const applicationsByJob = new Map(userApps.map((app) => [String(app.jobId), app]));
  const serializedJobs = pageDocs.map((doc) => {
    const matchableJob = doc as unknown as MatchableJob;
    const extraction = getJobSkillExtraction(matchableJob);
    const matchScore = matchableProfile
      ? calculateMatchScore(
          extraction.required,
          extraction.niceToHave,
          matchableProfile.skills ?? [],
          resumeSkills,
        )
      : null;
    const app = applicationsByJob.get(String(doc._id));
    return {
      ...serializeJob(doc as unknown as Record<string, unknown>, matchScore),
      application: app
        ? { status: app.status, savedAt: app.savedAt?.toISOString() ?? null }
        : null,
    };
  });

  const facetsDoc = facetAgg[0];

  const categoryCountMap = new Map<ITCategory, number>();
  for (const entry of facetsDoc?.categories ?? []) {
    if (entry._id && entry.count > 0) {
      categoryCountMap.set(entry._id, entry.count);
    }
  }

  const categories = IT_CATEGORIES.filter((cat) => (categoryCountMap.get(cat) ?? 0) > 0).map(
    (cat) => ({
      name: cat,
      count: categoryCountMap.get(cat)!,
    })
  );

  const sources = (facetsDoc?.sources ?? [])
    .filter((s) => s._id && s.count > 0)
    .map((s) => s._id)
    .sort((a, b) => a.localeCompare(b));

  const modes = (facetsDoc?.modes ?? [])
    .filter((m) => m._id && m.count > 0)
    .map((m) => m._id);

  const locations = (facetsDoc?.locations ?? [])
    .filter((l) => typeof l._id === "string" && l._id.trim().length > 0)
    .map((l) => l._id);

  const employmentTypes = (facetsDoc?.employmentTypes ?? [])
    .filter((t) => typeof t._id === "string" && t._id.trim().length > 0)
    .map((t) => t._id);

  const tierCountMap = new Map<ExperienceTier, number>();
  for (const entry of facetsDoc?.experienceTiers ?? []) {
    if (entry._id && entry.count > 0) {
      tierCountMap.set(entry._id, entry.count);
    }
  }

  const experienceOptions = [
    {
      value: "fresher" as const,
      label: "Fresher (0–1 yr)",
      count: tierCountMap.get("fresher") ?? 0,
    },
    {
      value: "entry" as const,
      label: "Entry (2–3 yrs)",
      count: tierCountMap.get("entry") ?? 0,
    },
    {
      value: "stretch" as const,
      label: "Stretch (2–5 yrs)",
      count: tierCountMap.get("stretch") ?? 0,
    },
  ].filter((opt) => opt.count > 0);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  res.set("Cache-Control", "private, no-store").status(200).json({
    success: true,
    jobs: serializedJobs,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasPrev: page > 1,
      hasNext: page < totalPages,
    },
    facets: {
      categories,
      sources,
      modes,
      locations,
      employmentTypes,
      experienceOptions,
    },
    meta: {
      lastSyncedAt: lastSync?.finishedAt
        ? new Date(lastSync.finishedAt).toISOString()
        : null,
      previousJobsVisitAt,
    },
  });
}

export async function markJobsVisited(req: Request, res: Response): Promise<void> {
  if (req.user?.id) {
    await User.updateOne(
      { _id: req.user.id },
      { $set: { lastJobsVisitAt: new Date() } }
    );
  }
  res.status(200).json({ success: true });
}

export async function getJobById(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!id || typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    throw new AppError("Invalid job ID", 400, { code: "INVALID_JOB_ID" });
  }

  let job = await Job.findOne({ _id: id, ...BASE_IT_FRESHER_MATCH }).lean();
  if (!job && req.user?.id) {
    const userApp = await Application.exists({ userId: req.user.id, jobId: id });
    if (userApp) {
      job = await Job.findById(id).lean();
    }
  }

  if (!job) {
    throw new AppError("Job not found", 404, { code: "JOB_NOT_FOUND" });
  }

  // Include similar active jobs when this posting's link is broken or expired
  let similarJobs: Array<Record<string, unknown>> = [];
  if (job.linkStatus === "broken" || job.linkStatus === "expired") {
    const related = await Job.find({
      _id: { $ne: job._id },
      ...BASE_IT_FRESHER_MATCH,
      category: job.category,
      linkStatus: { $nin: ["broken", "expired"] },
    })
      .sort({ hasRealDescription: -1, postedDate: -1 })
      .limit(3)
      .lean();
    similarJobs = related.map((doc) =>
      serializeJob(doc as unknown as Record<string, unknown>)
    );
  }

  res.status(200).json({
    success: true,
    job: serializeJob(job as unknown as Record<string, unknown>),
    similarJobs,
  });
}

export async function reportBrokenJobLink(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!id || typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    throw new AppError("Invalid job ID", 400, { code: "INVALID_JOB_ID" });
  }

  const job = await Job.findById(id).select("_id");
  if (!job) {
    throw new AppError("Job not found", 404, { code: "JOB_NOT_FOUND" });
  }

  const { reason } = req.body as { reason?: string };

  await LinkReport.findOneAndUpdate(
    { jobId: job._id, userId: req.user!.id },
    { $setOnInsert: { jobId: job._id, userId: req.user!.id, reason } },
    { upsert: true }
  );

  const reportCount = await LinkReport.countDocuments({ jobId: job._id });
  let recheckTriggered = false;

  if (reportCount >= 3) {
    recheckTriggered = true;
    await runLinkCheckerBatch({ jobIds: [job._id.toString()] });
  }

  res.status(200).json({
    success: true,
    message: recheckTriggered
      ? "Thank you — 3 student reports reached, so we immediately re-checked this link."
      : "Thank you for reporting this link. We'll verify it automatically after 3 student reports.",
    reportCount,
    recheckTriggered,
  });
}

export async function listProblemLinks(req: Request, res: Response): Promise<void> {
  const statusParam = typeof req.query.status === "string" ? req.query.status : "all";
  const allowedStatuses: LinkStatus[] = ["broken", "expired", "blocked"];
  const matchStatuses: LinkStatus[] = allowedStatuses.includes(statusParam as LinkStatus)
    ? [statusParam as LinkStatus]
    : allowedStatuses;

  const [jobs, countsAgg, reportCountsAgg] = await Promise.all([
    Job.find({ linkStatus: { $in: matchStatuses } })
      .sort({ lastCheckedAt: -1, updatedAt: -1 })
      .limit(100)
      .select(
        "_id title company source applyUrl originalUrl finalUrl linkStatus httpStatus checkFailures lastCheckedAt"
      )
      .lean(),
    Job.aggregate<{ _id: string; count: number }>([
      { $match: { linkStatus: { $in: allowedStatuses } } },
      { $group: { _id: "$linkStatus", count: { $sum: 1 } } },
    ]),
    LinkReport.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $group: { _id: "$jobId", count: { $sum: 1 } } },
    ]),
  ]);

  const counts = { broken: 0, expired: 0, blocked: 0 };
  for (const row of countsAgg) {
    if (row._id in counts) {
      counts[row._id as keyof typeof counts] = row.count;
    }
  }

  const reportMap = new Map<string, number>();
  for (const r of reportCountsAgg) {
    reportMap.set(r._id.toString(), r.count);
  }

  res.status(200).json({
    success: true,
    counts,
    links: jobs.map((j) => ({
      id: j._id.toString(),
      title: j.title,
      company: j.company ?? null,
      source: j.source,
      applyUrl: j.applyUrl,
      originalUrl: j.originalUrl,
      finalUrl: j.finalUrl ?? null,
      linkStatus: j.linkStatus,
      httpStatus: j.httpStatus ?? null,
      checkFailures: j.checkFailures ?? 0,
      lastCheckedAt: j.lastCheckedAt
        ? new Date(j.lastCheckedAt).toISOString()
        : null,
      reportCount: reportMap.get(j._id.toString()) ?? 0,
    })),
  });
}

export async function recheckSingleJobLink(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!id || typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    throw new AppError("Invalid job ID", 400, { code: "INVALID_JOB_ID" });
  }

  const exists = await Job.exists({ _id: id });
  if (!exists) {
    throw new AppError("Job not found", 404, { code: "JOB_NOT_FOUND" });
  }

  const summary = await runLinkCheckerBatch({ jobIds: [id] });
  const updated = await Job.findById(id)
    .select("linkStatus httpStatus checkFailures lastCheckedAt finalUrl")
    .lean();

  res.status(200).json({
    success: true,
    message: "Link re-check completed.",
    summary,
    jobLink: updated,
  });
}

export async function simulateDevImport(req: Request, res: Response): Promise<void> {
  const stamp = Date.now();
  const fakeProvider: JobProvider = {
    source: "lever",
    async fetchJobs() {
      return [
        {
          title: `Junior React & TypeScript Developer (0-1 Yrs) [${stamp}]`,
          company: "JobHund Demo Labs",
          description:
            "Build responsive React and TypeScript interfaces for our fresher engineering platform. You will collaborate with product designers, write accessible components, consume REST APIs, and write automated tests across our Next.js web application.",
          location: "Remote",
          workMode: "remote",
          employmentType: "Full-time",
          experienceText: "0-1 years",
          minExperience: 0,
          maxExperience: 1,
          category: "Web Development",
          tags: ["React", "TypeScript", "Next.js", "Tailwind CSS"],
          skills: ["React", "TypeScript", "Next.js", "Tailwind CSS"],
          fieldProvenance: {
            workMode: "source",
            employmentType: "source",
            experience: "source",
            category: "estimated",
          },
          source: "lever",
          externalId: `sim-react-${stamp}`,
          applyUrl: `https://example.com/careers/sim-react-${stamp}`,
          originalUrl: `https://example.com/careers/sim-react-${stamp}`,
          publishedAt: new Date(),
          isActive: true,
        },
        {
          title: `Graduate Node.js & MongoDB Backend Engineer [${stamp}]`,
          company: "CloudScale India",
          description:
            "Join our backend engineering cohort working on Express.js microservices, MongoDB indexing, and API reliability. Ideal for fresh graduates and junior developers with strong JavaScript/TypeScript fundamentals and SQL or NoSQL database projects.",
          location: "Bengaluru, India",
          workMode: "hybrid",
          employmentType: "Full-time",
          experienceText: "0-2 years",
          minExperience: 0,
          maxExperience: 2,
          category: "Software Development",
          tags: ["Node.js", "Express", "MongoDB", "TypeScript"],
          skills: ["Node.js", "Express", "MongoDB", "TypeScript"],
          fieldProvenance: {
            workMode: "source",
            employmentType: "source",
            experience: "source",
            category: "estimated",
          },
          source: "lever",
          externalId: `sim-node-${stamp}`,
          applyUrl: `https://example.com/careers/sim-node-${stamp}`,
          originalUrl: `https://example.com/careers/sim-node-${stamp}`,
          publishedAt: new Date(),
          isActive: true,
        },
        {
          title: `Junior QA Automation & Playwright Engineer (1-2 Yrs) [${stamp}]`,
          company: "QualityPulse Tech",
          description:
            "Design and maintain end-to-end automated test suites using Playwright and TypeScript. Work closely with software developers to validate API contracts, accessibility, and CI/CD test reliability across daily releases.",
          location: "Kochi, Kerala",
          workMode: "onsite",
          employmentType: "Full-time",
          experienceText: "1-2 years",
          minExperience: 1,
          maxExperience: 2,
          category: "QA & Testing",
          tags: ["Playwright", "TypeScript", "QA Automation"],
          skills: ["Playwright", "TypeScript", "QA Automation"],
          fieldProvenance: {
            workMode: "source",
            employmentType: "source",
            experience: "source",
            category: "estimated",
          },
          source: "lever",
          externalId: `sim-qa-${stamp}`,
          applyUrl: `https://example.com/careers/sim-qa-${stamp}`,
          originalUrl: `https://example.com/careers/sim-qa-${stamp}`,
          publishedAt: new Date(),
          isActive: true,
        },
      ];
    },
  };

  const syncRun = await runJobSync({
    trigger: "simulate",
    triggeredByUserId: req.user?.id ?? null,
    providers: [fakeProvider],
    skipLinkCheck: true,
    skipPush: true,
  });

  if(syncRun.status==="failed")throw new AppError("The simulated job import failed. Retry or check sync history.",502)
  res.status(200).json({
    success: true,
    message: "Simulated import completed.",
    summary: {
      runId: syncRun._id.toString(),
      inserted: syncRun.totals.inserted,
      usersMatched: syncRun.userNotificationResult?.usersMatched ?? 0,
      notificationsCreated:
        syncRun.userNotificationResult?.notificationsCreated ?? 0,
      emailsQueued: syncRun.userNotificationResult?.emailsQueued ?? 0,
      emailsSent: syncRun.userNotificationResult?.emailsSent ?? 0,
      emailsFailed: syncRun.userNotificationResult?.emailsFailed ?? 0,
      duplicatesSkipped: syncRun.userNotificationResult?.duplicatesSkipped ?? 0,
    },
  });
}

export async function triggerManualSync(req: Request, res: Response): Promise<void> {
  const log = await runJobSync({
    trigger: "manual",
    triggeredByUserId: req.user?.id ?? null,
  });

  if(log.status==="failed")throw new AppError("No provider completed the job sync. Check provider status and retry.",502)
  res.status(200).json({
    success: true,
    message: "Job synchronization completed.",
    syncRun: log,
  });
}

export async function triggerCronSync(_req: Request, res: Response): Promise<void> {
  const log = await runJobSync({ trigger: "cron" });

  if(log.status==="failed")throw new AppError("Scheduled job sync failed. Check provider status.",502)
  res.status(200).json({
    success: true,
    message: "Scheduled job synchronization completed.",
    syncRun: log,
  });
}

export async function getSyncStatus(_req: Request, res: Response): Promise<void> {
  const [recentRuns, providerStates, activeJobCounts] = await Promise.all([
    SyncLog.find().sort({ startedAt: -1 }).limit(10).lean(),
    ProviderState.find().sort({ source: 1 }).lean(),
    Job.aggregate<{ _id: string; count: number }>([
      { $match: BASE_IT_FRESHER_MATCH },
      { $group: { _id: "$source", count: { $sum: 1 } } },
    ]),
  ]);

  const countsBySource: Record<string, number> = {};
  let totalActiveJobs = 0;
  for (const row of activeJobCounts) {
    countsBySource[row._id] = row.count;
    totalActiveJobs += row.count;
  }

  res.status(200).json({
    success: true,
    totalActiveJobs,
    countsBySource,
    providerStates,
    recentRuns,
  });
}
