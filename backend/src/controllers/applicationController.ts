import type { Request, Response } from "express";
import mongoose from "mongoose";
import {
  Application,
  type ApplicationStatus,
  type IApplication,
  isStatusAtLeast,
} from "../models/Application.js";
import { Job } from "../models/Job.js";
import { AppError } from "../utils/AppError.js";
import { listApplicationsQuerySchema } from "../validators/applicationSchemas.js";

function assertValidObjectId(id: string | undefined, label = "jobId"): string {
  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError(`Invalid ${label}`, 400, { code: "INVALID_ID" });
  }
  return id;
}

async function ensureJobExists(jobId: string): Promise<void> {
  const exists = await Job.exists({ _id: jobId });
  if (!exists) {
    throw new AppError("Job not found", 404, { code: "JOB_NOT_FOUND" });
  }
}

function serializeApplication(app: IApplication) {
  return {
    id: app._id.toString(),
    userId: app.userId.toString(),
    jobId: app.jobId.toString(),
    status: app.status,
    notes: app.notes ?? "",
    statusHistory: app.statusHistory.map((h) => ({
      status: h.status,
      date: new Date(h.date).toISOString(),
    })),
    viewedAt: app.viewedAt ? app.viewedAt.toISOString() : null,
    savedAt: app.savedAt ? app.savedAt.toISOString() : null,
    appliedAt: app.appliedAt ? app.appliedAt.toISOString() : null,
    createdAt: app.createdAt.toISOString(),
    updatedAt: app.updatedAt.toISOString(),
  };
}

export async function recordJobView(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.id;
  const { jobId } = req.body as { jobId: string };
  await ensureJobExists(jobId);

  const now = new Date();
  const existing = await Application.findOne({ userId, jobId });

  if (!existing) {
    const created = await Application.create({
      userId,
      jobId,
      status: "viewed",
      viewedAt: now,
      statusHistory: [{ status: "viewed", date: now }],
    });
    res.status(201).json({
      success: true,
      application: serializeApplication(created),
    });
    return;
  }

  // Never lower an existing status
  if (!existing.viewedAt) {
    existing.viewedAt = now;
    await existing.save();
  }

  res.status(200).json({
    success: true,
    application: serializeApplication(existing),
  });
}

export async function saveJob(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id;
  const { jobId } = req.body as { jobId: string };
  await ensureJobExists(jobId);

  const now = new Date();
  const existing = await Application.findOne({ userId, jobId });

  if (!existing) {
    const created = await Application.create({
      userId,
      jobId,
      status: "saved",
      savedAt: now,
      statusHistory: [{ status: "saved", date: now }],
    });
    res.status(201).json({
      success: true,
      message: "Job saved to tracker.",
      application: serializeApplication(created),
    });
    return;
  }

  let changed = false;
  if (!existing.savedAt) {
    existing.savedAt = now;
    changed = true;
  }

  // Only advance from viewed -> saved; never lower apply_clicked / applied / interview / offer / rejected
  if (!isStatusAtLeast(existing.status, "saved")) {
    existing.status = "saved";
    existing.statusHistory.push({ status: "saved", date: now });
    changed = true;
  }

  if (changed) {
    await existing.save();
  }

  res.status(200).json({
    success: true,
    message: "Job saved to tracker.",
    application: serializeApplication(existing),
  });
}

export async function unsaveJob(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id;
  const rawJobId =
    (typeof req.body?.jobId === "string" ? req.body.jobId : undefined) ??
    (typeof req.query.jobId === "string" ? req.query.jobId : undefined);
  const jobId = assertValidObjectId(rawJobId, "jobId");

  const existing = await Application.findOne({ userId, jobId });
  if (!existing) {
    res.status(200).json({
      success: true,
      message: "Job is not saved.",
      application: null,
    });
    return;
  }

  // A bookmark is independent of the application stage. Preserve notes and history.
  existing.savedAt = null;
  if (existing.status === "saved") {
    existing.status = "viewed";
    existing.statusHistory.push({ status: "viewed", date: new Date() });
  }
  if (existing.isModified()) await existing.save();
  res.status(200).json({
    success: true,
    message: "Bookmark removed.",
    application: serializeApplication(existing),
  });
}

import { User } from "../models/User.js";
import { completeness } from "../services/profile.js";
export async function recordApplyClick(
  req: Request,
  res: Response,
): Promise<void> {
  const student = await User.findById(req.user!.id);
  if (!student) throw new AppError("User not found", 404);
  const missing = completeness(student).missing.filter((m) => m.required);
  if (missing.length) {
    res
      .status(403)
      .json({
        code: "PROFILE_INCOMPLETE",
        message: "Complete your profile to apply",
        missing,
        errors: { missing: missing.map((m) => m.id) },
      });
    return;
  }
  const userId = req.user!.id;
  const { jobId } = req.body as { jobId: string };
  await ensureJobExists(jobId);

  const now = new Date();
  const existing = await Application.findOne({ userId, jobId });

  if (!existing) {
    const created = await Application.create({
      userId,
      jobId,
      status: "apply_clicked",
      viewedAt: now,
      statusHistory: [{ status: "apply_clicked", date: now }],
    });
    res.status(201).json({
      success: true,
      application: serializeApplication(created),
    });
    return;
  }

  if (!isStatusAtLeast(existing.status, "apply_clicked")) {
    existing.status = "apply_clicked";
    existing.statusHistory.push({ status: "apply_clicked", date: now });
    await existing.save();
  }

  res.status(200).json({
    success: true,
    application: serializeApplication(existing),
  });
}

export async function updateApplication(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.id;
  const jobId = assertValidObjectId(
    typeof req.params.jobId === "string" ? req.params.jobId : undefined,
  );
  await ensureJobExists(jobId);

  const { status, notes } = req.body as {
    status?: ApplicationStatus;
    notes?: string;
  };

  const now = new Date();
  let existing = await Application.findOne({ userId, jobId });

  if (!existing) {
    const initialStatus: ApplicationStatus = status ?? "saved";
    existing = await Application.create({
      userId,
      jobId,
      status: initialStatus,
      notes: notes ?? "",
      savedAt: initialStatus === "saved" ? now : null,
      appliedAt: initialStatus === "applied" ? now : null,
      statusHistory: [{ status: initialStatus, date: now }],
    });

    res.status(201).json({
      success: true,
      application: serializeApplication(existing),
    });
    return;
  }

  if (status !== undefined && status !== existing.status) {
    existing.status = status;
    existing.statusHistory.push({ status, date: now });

    if (status === "saved" && !existing.savedAt) {
      existing.savedAt = now;
    }
    if (status === "applied" && !existing.appliedAt) {
      existing.appliedAt = now;
    }
    if (
      status === "viewed" ||
      status === "saved" ||
      status === "apply_clicked"
    ) {
      // Clear appliedAt when user explicitly marks as not applied
      existing.appliedAt = null;
    }
  }

  if (status === "viewed") existing.savedAt = null;
  if (notes !== undefined) {
    existing.notes = notes;
  }

  await existing.save();

  res.status(200).json({
    success: true,
    application: serializeApplication(existing),
  });
}

export async function deleteApplication(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.id;
  const jobId = assertValidObjectId(
    typeof req.params.jobId === "string" ? req.params.jobId : undefined,
  );

  const deleted = await Application.findOneAndDelete({ userId, jobId });
  if (!deleted) {
    throw new AppError("Application record not found", 404, {
      code: "APPLICATION_NOT_FOUND",
    });
  }

  res.status(200).json({
    success: true,
    message: "Application removed from tracker.",
  });
}

export async function getBatchApplicationStatuses(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.id;
  const rawIds = typeof req.query.jobIds === "string" ? req.query.jobIds : "";

  const ids = rawIds
    .split(",")
    .map((id) => id.trim())
    .filter((id) => mongoose.isValidObjectId(id))
    .slice(0, 100);

  if (ids.length === 0) {
    res.status(200).json({ success: true, statuses: {} });
    return;
  }

  const docs = await Application.find({
    userId,
    jobId: { $in: ids },
  })
    .select(
      "jobId status notes viewedAt savedAt appliedAt updatedAt statusHistory",
    )
    .lean();

  const statuses: Record<
    string,
    {
      status: ApplicationStatus;
      notes: string;
      viewedAt: string | null;
      savedAt: string | null;
      appliedAt: string | null;
      updatedAt: string;
      statusHistory: Array<{ status: ApplicationStatus; date: string }>;
    }
  > = {};

  for (const doc of docs) {
    statuses[doc.jobId.toString()] = {
      status: doc.status,
      notes: doc.notes ?? "",
      viewedAt: doc.viewedAt ? new Date(doc.viewedAt).toISOString() : null,
      savedAt: doc.savedAt ? new Date(doc.savedAt).toISOString() : null,
      appliedAt: doc.appliedAt ? new Date(doc.appliedAt).toISOString() : null,
      updatedAt: new Date(doc.updatedAt).toISOString(),
      statusHistory: (doc.statusHistory ?? []).map((h) => ({
        status: h.status,
        date: new Date(h.date).toISOString(),
      })),
    };
  }

  res.status(200).json({ success: true, statuses });
}

interface PopulatedJobShape {
  _id: mongoose.Types.ObjectId;
  title: string;
  company?: string;
  description?: string;
  location?: string;
  workMode: string;
  employmentType?: string;
  experienceLevel?: string;
  minExperience?: number | null;
  maxExperience?: number | null;
  fresherFriendly?: boolean;
  category?: string;
  salary?: string;
  skills?: string[];
  source: string;
  externalId: string;
  applyUrl: string;
  postedDate?: Date | null;
  publishedAt?: Date | null;
}

export async function listUserApplications(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.id;
  const parsed = listApplicationsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      { code: "VALIDATION_ERROR" },
    );
  }

  const { status, search, workMode, sort } = parsed.data;
  const allApps = await Application.find({ userId })
    .populate<{ jobId: PopulatedJobShape | null }>({
      path: "jobId",
      select:
        "title company description location workMode employmentType experienceLevel minExperience maxExperience fresherFriendly category salary skills source externalId applyUrl postedDate publishedAt",
    })
    .lean();

  const trackerColumns = new Set([
    "saved",
    "applied",
    "interview",
    "offer",
    "rejected",
  ]);
  const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  let totalTracked = 0;
  let appliedThisWeek = 0;
  let interviews = 0;
  let offers = 0;

  const validItems = allApps.filter((app) => Boolean(app.jobId));

  for (const app of validItems) {
    if (
      trackerColumns.has(app.status) ||
      (app.status === "apply_clicked" && app.savedAt)
    ) {
      totalTracked += 1;
    }
    if (
      (app.status === "applied" ||
        app.status === "interview" ||
        app.status === "offer" ||
        app.status === "rejected") &&
      app.appliedAt &&
      new Date(app.appliedAt).getTime() >= weekAgoMs
    ) {
      appliedThisWeek += 1;
    }
    if (app.status === "interview") interviews += 1;
    if (app.status === "offer") offers += 1;
  }

  const searchLower = search.trim().toLowerCase();

  let filtered = validItems.filter((app) => {
    if (status !== "all" && app.status !== status) {
      return false;
    }
    const job = app.jobId!;
    if (workMode !== "all" && job.workMode !== workMode) {
      return false;
    }
    if (searchLower) {
      const titleMatch = job.title.toLowerCase().includes(searchLower);
      const companyMatch = (job.company ?? "")
        .toLowerCase()
        .includes(searchLower);
      if (!titleMatch && !companyMatch) return false;
    }
    return true;
  });

  filtered = filtered.sort((a, b) => {
    if (sort === "company_asc") {
      const ca = (a.jobId?.company ?? "").toLowerCase();
      const cb = (b.jobId?.company ?? "").toLowerCase();
      return ca.localeCompare(cb);
    }
    const ta = new Date(a.updatedAt).getTime();
    const tb = new Date(b.updatedAt).getTime();
    return sort === "oldest" ? ta - tb : tb - ta;
  });

  res.status(200).json({
    success: true,
    stats: {
      totalTracked,
      appliedThisWeek,
      interviews,
      offers,
    },
    applications: filtered.map((app) => {
      const job = app.jobId!;
      return {
        id: app._id.toString(),
        jobId: job._id.toString(),
        status: app.status,
        notes: app.notes ?? "",
        statusHistory: (app.statusHistory ?? []).map((h) => ({
          status: h.status,
          date: new Date(h.date).toISOString(),
        })),
        viewedAt: app.viewedAt ? new Date(app.viewedAt).toISOString() : null,
        savedAt: app.savedAt ? new Date(app.savedAt).toISOString() : null,
        appliedAt: app.appliedAt ? new Date(app.appliedAt).toISOString() : null,
        createdAt: new Date(app.createdAt).toISOString(),
        updatedAt: new Date(app.updatedAt).toISOString(),
        job: {
          id: job._id.toString(),
          title: job.title,
          company: job.company ?? null,
          description: job.description ?? null,
          location: job.location ?? null,
          workMode: job.workMode ?? "unknown",
          employmentType: job.employmentType ?? null,
          experienceLevel: job.experienceLevel ?? null,
          minExperience: job.minExperience ?? null,
          maxExperience: job.maxExperience ?? null,
          fresherFriendly: Boolean(job.fresherFriendly),
          category: job.category ?? null,
          salary: job.salary ?? null,
          skills: Array.isArray(job.skills) ? job.skills : [],
          source: job.source,
          externalId: job.externalId,
          applyUrl: job.applyUrl,
          postedDate: job.postedDate
            ? new Date(job.postedDate).toISOString()
            : job.publishedAt
              ? new Date(job.publishedAt).toISOString()
              : null,
        },
      };
    }),
  });
}
