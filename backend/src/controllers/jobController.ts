import type { Request, Response } from "express";
import mongoose from "mongoose";
import { Job, type JobSource, type WorkMode } from "../models/Job.js";
import { ProviderState, SyncLog } from "../models/SyncLog.js";
import { IT_CATEGORIES, type ITCategory } from "../services/itJobClassifier.js";
import { runJobSync } from "../services/jobSyncService.js";
import { AppError } from "../utils/AppError.js";
import { listJobsQuerySchema } from "../validators/jobSchemas.js";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function serializeJob(doc: Record<string, unknown>) {
  return {
    id: String(doc._id),
    title: doc.title,
    company: doc.company ?? null,
    description: doc.description ?? null,
    location: doc.location ?? null,
    workMode: doc.workMode ?? "unknown",
    employmentType: doc.employmentType ?? null,
    experienceLevel: doc.experienceLevel ?? null,
    category: doc.category ?? null,
    salary: doc.salary ?? null,
    skills: Array.isArray(doc.skills) ? doc.skills : [],
    source: doc.source,
    externalId: doc.externalId,
    applyUrl: doc.applyUrl,
    publishedAt: doc.publishedAt ? new Date(doc.publishedAt as string).toISOString() : null,
    fetchedAt: doc.fetchedAt ? new Date(doc.fetchedAt as string).toISOString() : null,
    isActive: Boolean(doc.isActive),
  };
}

const BASE_IT_MATCH = {
  isActive: true,
  category: { $in: IT_CATEGORIES },
};

const EXPERIENCE_ORDER = [
  "Internship",
  "Entry Level",
  "Mid Level",
  "Senior",
  "Lead / Principal",
];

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
  } = parsed.data;

  const filter: Record<string, unknown> = { ...BASE_IT_MATCH };

  if (source !== "all") {
    filter.source = source;
  }

  if (mode !== "all") {
    filter.workMode = mode;
  }

  if (category !== "all") {
    filter.category = category;
  }

  if (location && location !== "all") {
    filter.location = location;
  }

  if (employmentType && employmentType !== "all") {
    filter.employmentType = employmentType;
  }

  if (experience && experience !== "all") {
    filter.experienceLevel = experience;
  }

  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { title: pattern },
      { company: pattern },
      { location: pattern },
      { category: pattern },
      { employmentType: pattern },
      { experienceLevel: pattern },
      { skills: pattern },
    ];
  }

  const skip = (page - 1) * limit;

  const [items, total, facetAgg, lastSync] = await Promise.all([
    Job.find(filter)
      .sort({ publishedAt: -1, fetchedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Job.countDocuments(filter),
    Job.aggregate<{
      categories: Array<{ _id: ITCategory; count: number }>;
      sources: Array<{ _id: JobSource; count: number }>;
      modes: Array<{ _id: WorkMode; count: number }>;
      locations: Array<{ _id: string; count: number }>;
      employmentTypes: Array<{ _id: string; count: number }>;
      experienceLevels: Array<{ _id: string; count: number }>;
    }>([
      { $match: BASE_IT_MATCH },
      {
        $facet: {
          categories: [
            { $group: { _id: "$category", count: { $sum: 1 } } },
          ],
          sources: [
            { $group: { _id: "$source", count: { $sum: 1 } } },
          ],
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
          experienceLevels: [
            { $match: { experienceLevel: { $nin: [null, ""] } } },
            { $group: { _id: "$experienceLevel", count: { $sum: 1 } } },
          ],
        },
      },
    ]),
    SyncLog.findOne({ status: { $in: ["success", "partial"] } })
      .sort({ finishedAt: -1 })
      .select("finishedAt status totals")
      .lean(),
  ]);

  const facetsDoc = facetAgg[0];

  const categoryCountMap = new Map<ITCategory, number>();
  for (const entry of facetsDoc?.categories ?? []) {
    if (entry._id && entry.count > 0) {
      categoryCountMap.set(entry._id, entry.count);
    }
  }

  // Show only the 9 IT categories that currently have jobs, with counts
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

  const experienceLevels = (facetsDoc?.experienceLevels ?? [])
    .filter((e) => typeof e._id === "string" && e._id.trim().length > 0)
    .map((e) => e._id)
    .sort((a, b) => {
      const ia = EXPERIENCE_ORDER.indexOf(a);
      const ib = EXPERIENCE_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

  const totalPages = Math.max(1, Math.ceil(total / limit));

  res.status(200).json({
    success: true,
    jobs: items.map((doc) => serializeJob(doc as unknown as Record<string, unknown>)),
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
      experienceLevels,
    },
    meta: {
      lastSyncedAt: lastSync?.finishedAt
        ? new Date(lastSync.finishedAt).toISOString()
        : null,
    },
  });
}

export async function getJobById(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!id || typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    throw new AppError("Invalid job ID", 400, { code: "INVALID_JOB_ID" });
  }

  const job = await Job.findOne({ _id: id, ...BASE_IT_MATCH }).lean();
  if (!job) {
    throw new AppError("Job not found", 404, { code: "JOB_NOT_FOUND" });
  }

  res.status(200).json({
    success: true,
    job: serializeJob(job as unknown as Record<string, unknown>),
  });
}

export async function triggerManualSync(req: Request, res: Response): Promise<void> {
  const log = await runJobSync({
    trigger: "manual",
    triggeredByUserId: req.user?.id ?? null,
  });

  res.status(200).json({
    success: true,
    message: "Job synchronization completed.",
    syncRun: log,
  });
}

export async function triggerCronSync(_req: Request, res: Response): Promise<void> {
  const log = await runJobSync({ trigger: "cron" });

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
      { $match: BASE_IT_MATCH },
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
