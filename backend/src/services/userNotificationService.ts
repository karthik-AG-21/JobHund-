import crypto from "node:crypto";
import mongoose, { type Types } from "mongoose";
import { env, publicAppUrl } from "../config/env.js";
import { Application } from "../models/Application.js";
import { type IJob, Job } from "../models/Job.js";
import {
  type DigestFrequency,
  type INotificationPreference,
  Notification,
  NotificationPreference,
  NotifiedJob,
  ReminderSent,
} from "../models/Notification.js";
import { matchingProfileSkills, rank } from "./profile.js";
import { User } from "../models/User.js";
import type { ExperienceTier } from "./fresherFilter.js";
import { IT_CATEGORIES, type ITCategory } from "./itJobClassifier.js";
import { type DigestEmailJobItem, sendJobDigestEmail } from "./mailer.js";
import { safeErrorName } from "../utils/safeErrorName.js";

const VALID_APP_PREFIXES = [
  "/jobs",
  "/tracker",
  "/profile",
  "/notifications",
  "/notifications/settings",
];

const EMAIL_BATCH_RATE_LIMIT_MS = 120;

export function signUnsubscribeToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId }), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", env.JWT_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", env.JWT_SECRET)
    .update(payload)
    .digest("base64url");

  const bufA = Buffer.from(providedSig, "utf8");
  const bufB = Buffer.from(expectedSig, "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return null;
  if (!crypto.timingSafeEqual(bufA, bufB)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { uid?: unknown };
    if (typeof parsed.uid === "string" && mongoose.isValidObjectId(parsed.uid)) {
      return parsed.uid;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildUnsubscribeUrl(userId: string): string {
  const token = signUnsubscribeToken(userId);
  return `${publicAppUrl}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`;
}

/**
 * Validates that every internal notification link points to an existing route
 * and falls back to /jobs if a referenced job was removed.
 */
export async function validateNotificationLink(
  rawLink: string,
  referencedJobIds?: Array<string | Types.ObjectId>
): Promise<string> {
  const trimmed = (rawLink ?? "").trim();
  if (!trimmed.startsWith("/")) {
    return "/jobs";
  }

  const [pathname] = trimmed.split("?");
  const isKnownRoute = VALID_APP_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (!isKnownRoute) {
    return "/jobs";
  }

  // If link targets /jobs/:id, verify job exists
  const detailMatch = /^\/jobs\/([a-fA-F0-9]{24})$/.exec(pathname);
  if (detailMatch) {
    const exists = await Job.exists({ _id: detailMatch[1], isActive: true });
    return exists ? trimmed : "/jobs";
  }

  if (referencedJobIds && referencedJobIds.length === 1 && pathname === "/jobs") {
    const exists = await Job.exists({ _id: referencedJobIds[0], isActive: true });
    if (!exists) return "/jobs";
  }

  return trimmed;
}

export function doesJobMatchUserPreference(params: {
  job: Pick<
    IJob,
    | "title"
    | "category"
    | "location"
    | "workMode"
    | "skills"
    | "experienceTier"
    | "minExperience"
    | "maxExperience"
    | "description"
  >;
  preference: Pick<
    INotificationPreference,
    "categories" | "locations" | "workModes" | "keywords" | "experienceTiers"
  >;
  userSkills: string[];
}): boolean {
  const { job, preference, userSkills } = params;

  const allowedTiers: ExperienceTier[] =
    preference.experienceTiers.length > 0
      ? preference.experienceTiers
      : ["fresher", "entry"];

  const tierMatches = allowedTiers.includes(job.experienceTier);
  if (!tierMatches) {
    return false;
  }

  if (
    preference.categories.length > 0 &&
    !preference.categories.includes(job.category as ITCategory)
  ) {
    return false;
  }

  if (preference.workModes.length > 0) {
    if (
      job.workMode === "unknown" ||
      !preference.workModes.includes(
        job.workMode as "remote" | "hybrid" | "onsite"
      )
    ) {
      return false;
    }
  }

  if (preference.locations.length > 0) {
    const jobLoc = (job.location ?? "").toLowerCase();
    const locMatch = preference.locations.some((loc) =>
      jobLoc.includes(loc.trim().toLowerCase())
    );
    if (!locMatch) return false;
  }

  if (preference.keywords.length > 0) {
    const haystack = [
      job.title,
      job.category,
      ...(job.skills ?? []),
      job.description ?? "",
    ]
      .join(" ")
      .toLowerCase();
    const kwMatch = preference.keywords.some((kw) =>
      haystack.includes(kw.trim().toLowerCase())
    );
    if (!kwMatch && !matchingProfileSkills(job, userSkills).length) return false;
  }

  return true;
}

export interface NotificationDispatchSummary {
  usersMatched: number;
  notificationsCreated: number;
  emailsQueued: number;
  emailsSent: number;
  emailsFailed: number;
  duplicatesSkipped: number;
}

export async function getOrCreateNotificationPreference(
  userId: string | Types.ObjectId
): Promise<INotificationPreference> {
  return NotificationPreference.findOneAndUpdate(
    {userId},{$setOnInsert:{userId}},
    {upsert:true,returnDocument:"after",setDefaultsOnInsert:true,timestamps:false}
  ).orFail();
}

export type DigestMailerFn = typeof sendJobDigestEmail;

/**
 * Finds only genuinely newly inserted fresher IT jobs, matches each user's preferences & profile skills,
 * records NotifiedJob (userId + jobId unique) so no job is ever notified twice, and creates ONE grouped
 * notification per user per import.
 */
export async function notifyUsersForNewJobs(
  insertedJobIds: Array<string | Types.ObjectId>,
  importRunId?: Types.ObjectId | string | null,
  options?: { sendEmailFn?: DigestMailerFn; skipEmail?: boolean }
): Promise<NotificationDispatchSummary> {
  const summary: NotificationDispatchSummary = {
    usersMatched: 0,
    notificationsCreated: 0,
    emailsQueued: 0,
    emailsSent: 0,
    emailsFailed: 0,
    duplicatesSkipped: 0,
  };

  if (!insertedJobIds || insertedJobIds.length === 0) {
    return summary;
  }

  // Only notify for active jobs that pass IT + fresher filters
  const candidateJobs = await Job.find({
    _id: { $in: insertedJobIds },
    isActive: true,
    fresherFriendly: true,
    category: { $in: IT_CATEGORIES },
    linkStatus: { $in: ["ok","redirected","unchecked"] },
    checkFailures: 0,
  }).lean<IJob[]>();

  if (candidateJobs.length === 0) {
    return summary;
  }

  const users = await User.find({ isVerified: true })
    .select("_id fullName email skills primaryStack secondaryStacks experienceLevel")
    .lean<
      Array<{
        _id: Types.ObjectId;
        fullName: string;
        email: string;
        skills?: string[]; primaryStack?:string;secondaryStacks?:string[];experienceLevel?:string;
      }>
    >();

  if (users.length === 0) {
    return summary;
  }

  const existingPrefs = await NotificationPreference.find({
    userId: { $in: users.map((u) => u._id) },
  }).lean<INotificationPreference[]>();

  const prefByUser = new Map<string, INotificationPreference>();
  for (const p of existingPrefs) {
    prefByUser.set(p.userId.toString(), p);
  }

  const sendMail = options?.sendEmailFn ?? sendJobDigestEmail;
  const now = new Date();

  for (const user of users) {
    const uid = user._id.toString();
    const pref = prefByUser.get(uid) ?? {
      userId: user._id,
      inApp: true,
      email: true,
      frequency: "instant" as DigestFrequency,
      categories: [] as ITCategory[],
      locations: [] as string[],
      workModes: [] as Array<"remote" | "hybrid" | "onsite">,
      keywords: [] as string[],
      experienceTiers: ["fresher", "entry"] as ExperienceTier[],
      lastDigestSentAt: null,
    };

    if (!pref.inApp && !pref.email) {
      continue;
    }

    const skills = user.skills ?? [];
    const roleMatches = user.primaryStack
      ? rank(candidateJobs, { ...user, skills }).map((row) => row.job)
      : [];
    const skillMatches = skills.length
      ? candidateJobs.filter((job) => matchingProfileSkills(job, skills).length)
      : [];
    const personalized = new Map(
      [...roleMatches, ...skillMatches].map((job) => [job._id.toString(), job]),
    );
    const candidates =
      user.primaryStack || skills.length
        ? [...personalized.values()]
        : candidateJobs;
    const matchedJobs = candidates.filter((job) =>
      doesJobMatchUserPreference({
        job,
        preference: pref,
        userSkills: user.skills ?? [],
      })
    );

    if (matchedJobs.length === 0) {
      continue;
    }

    // Check existing NotifiedJob entries first so duplicates are counted accurately
    const matchedIds = matchedJobs.map((j) => j._id);
    const alreadyNotified = await NotifiedJob.find({
      userId: user._id,
      jobId: { $in: matchedIds },
    })
      .select("jobId")
      .lean();
    const alreadySet = new Set(alreadyNotified.map((n) => n.jobId.toString()));

    const freshJobs = matchedJobs.filter((j) => !alreadySet.has(j._id.toString()));
    summary.duplicatesSkipped += matchedJobs.length - freshJobs.length;

    if (freshJobs.length === 0) {
      continue;
    }

    // Insert NotifiedJob records atomically (unique on userId + jobId)
    const insertedNotifiedIds: Types.ObjectId[] = [];
    for (const job of freshJobs) {
      try {
        await NotifiedJob.create({
          userId: user._id,
          jobId: job._id,
          importRunId: importRunId ?? null,
          inAppNotifiedAt: pref.inApp ? now : null,
          emailDigestSentAt: null,
        });
        insertedNotifiedIds.push(job._id);
      } catch (err) {
        if (
          typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code?: number }).code === 11000
        ) {
          summary.duplicatesSkipped += 1;
        } else {
          throw err;
        }
      }
    }

    if (insertedNotifiedIds.length === 0) {
      continue;
    }

    summary.usersMatched += 1;

    const freshJobSet = new Set(insertedNotifiedIds.map((id) => id.toString()));
    const finalJobs = freshJobs.filter((j) => freshJobSet.has(j._id.toString()));
    const count = finalJobs.length;

    // Create ONE grouped in-app notification for instant (or always when inApp is enabled)
    if (pref.inApp && pref.frequency === "instant") {
      const idParam = finalJobs.map((j) => j._id.toString()).slice(0, 50).join(",");
      const link = await validateNotificationLink(
        `/jobs?jobIds=${idParam}`,
        insertedNotifiedIds
      );
      const topTitles = finalJobs
        .slice(0, 2)
        .map((j) => j.title)
        .join(", ");

      await Notification.create({
        userId: user._id,
        type: "new_jobs",
        title: `${count} new ${count === 1 ? "job matches" : "jobs match"} you`,
        message: `${topTitles}${count > 2 ? ` and ${count - 2} more` : ""}.`,
        link,
        jobIds: insertedNotifiedIds,
        readAt: null,
        createdAt: now,
      });

      summary.notificationsCreated += 1;
    }

    // Send instant email digest if configured
    if (!options?.skipEmail && pref.email && pref.frequency === "instant") {
      summary.emailsQueued += 1;
      try {
        const emailItems: DigestEmailJobItem[] = finalJobs.map((j) => ({
          id: j._id.toString(),
          title: j.title,
          company: j.company,
          location: j.location,
          category: j.category,
          experienceTier: j.experienceTier,
          jobUrl: `${publicAppUrl}/jobs/${j._id.toString()}`,
        }));
        const idParam = finalJobs.map((j) => j._id.toString()).slice(0, 50).join(",");
        await sendMail({
          to: user.email,
          fullName: user.fullName,
          frequencyLabel: "Instant",
          jobs: emailItems,
          viewAllUrl: `${publicAppUrl}/jobs?jobIds=${encodeURIComponent(idParam)}`,
          unsubscribeUrl: buildUnsubscribeUrl(uid),
        });

        await NotifiedJob.updateMany(
          { userId: user._id, jobId: { $in: insertedNotifiedIds } },
          { $set: { emailDigestSentAt: new Date() } }
        );
        summary.emailsSent += 1;
      } catch (err) {
        summary.emailsFailed += 1;
        console.error(
          "[notifications] Instant digest email delivery failed:",
          safeErrorName(err),
        );
      }
    }
  }

  return summary;
}

/**
 * Sends scheduled daily or weekly email digests for pending NotifiedJob items without duplicates.
 */
export async function sendScheduledDigests(
  frequency: "daily" | "weekly",
  options?: { sendEmailFn?: DigestMailerFn }
): Promise<{
  usersProcessed: number;
  emailsSent: number;
  emailsFailed: number;
}> {
  const sendMail = options?.sendEmailFn ?? sendJobDigestEmail;
  const prefs = await NotificationPreference.find({
    frequency,
    $or: [{ email: true }, { inApp: true }],
  }).lean<INotificationPreference[]>();

  let usersProcessed = 0;
  let emailsSent = 0;
  let emailsFailed = 0;

  for (const pref of prefs) {
    const pendingEntries = await NotifiedJob.find({
      userId: pref.userId,
      emailDigestSentAt: null,
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    if (pendingEntries.length === 0) continue;

    const user = await User.findById(pref.userId)
      .select("_id fullName email isVerified")
      .lean();
    if (!user || !user.isVerified) continue;

    const jobIds = pendingEntries.map((e) => e.jobId);
    const jobs = await Job.find({
      _id: { $in: jobIds },
      fresherFriendly:true, category:{$in:IT_CATEGORIES}, isActive: true,
      linkStatus: { $in: ["ok","redirected","unchecked"] },
    checkFailures: 0,
    }).lean<IJob[]>();

    if (jobs.length === 0) {
      await NotifiedJob.updateMany(
        { userId: pref.userId, jobId: { $in: jobIds } },
        { $set: { emailDigestSentAt: new Date() } }
      );
      continue;
    }

    usersProcessed += 1;
    const count = jobs.length;
    const idParam = jobs.map((j) => j._id.toString()).slice(0, 50).join(",");

    if (pref.inApp) {
      const link = await validateNotificationLink(`/jobs?jobIds=${idParam}`, jobIds);
      await Notification.create({
        userId: pref.userId,
        type: "new_jobs",
        title: `${count} new ${count === 1 ? "job matches" : "jobs match"} you (${frequency} digest)`,
        message: jobs
          .slice(0, 2)
          .map((j) => j.title)
          .join(", "),
        link,
        jobIds: jobs.map((j) => j._id),
        readAt: null,
        createdAt: new Date(),
      });
    }

    if (pref.email) {
      try {
        await sendMail({
          to: user.email,
          fullName: user.fullName,
          frequencyLabel: frequency === "daily" ? "Daily" : "Weekly",
          jobs: jobs.map((j) => ({
            id: j._id.toString(),
            title: j.title,
            company: j.company,
            location: j.location,
            category: j.category,
            experienceTier: j.experienceTier,
            jobUrl: `${publicAppUrl}/jobs/${j._id.toString()}`,
          })),
          viewAllUrl: `${publicAppUrl}/jobs?jobIds=${encodeURIComponent(idParam)}`,
          unsubscribeUrl: buildUnsubscribeUrl(user._id.toString()),
        });

        await NotifiedJob.updateMany(
          { userId: pref.userId, jobId: { $in: jobIds } },
          { $set: { emailDigestSentAt: new Date() } }
        );
        await NotificationPreference.updateOne(
          { _id: pref._id },
          { $set: { lastDigestSentAt: new Date() } }
        );
        emailsSent += 1;
        await new Promise((r) => setTimeout(r, EMAIL_BATCH_RATE_LIMIT_MS));
      } catch (err) {
        emailsFailed += 1;
        console.error(
          `[digest:${frequency}] Email delivery failed:`,
          safeErrorName(err),
        );
      }
    }
  }

  return { usersProcessed, emailsSent, emailsFailed };
}

/**
 * Generates application reminders (at most once per job per type):
 * - Stuck in "apply_clicked" for > 24 hours
 * - In "applied" with no update after 7 days
 */
export async function generateApplicationReminders(): Promise<{
  applyClickedReminders: number;
  followUpReminders: number;
}> {
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  let applyClickedReminders = 0;
  let followUpReminders = 0;

  const stuckClicked = await Application.find({
    status: "apply_clicked",
    updatedAt: { $lte: oneDayAgo },
  })
    .populate<{ jobId: Pick<IJob, "_id" | "title" | "company"> | null }>(
      "jobId",
      "title company"
    )
    .lean();

  for (const app of stuckClicked) {
    if (!app.jobId) continue;
    try {
      await ReminderSent.create({
        userId: app.userId,
        jobId: app.jobId._id,
        reminderType: "apply_clicked",
      });
    } catch (error) {
      if (
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === 11000
      ) {
        continue;
      }
      throw error;
    }

    const link = await validateNotificationLink(`/jobs/${app.jobId._id.toString()}`);
    await Notification.create({
      userId: app.userId,
      type: "application_reminder",
      title: `Did you finish applying to ${app.jobId.title}?`,
      message: `Confirm your application status for ${app.jobId.title} at ${app.jobId.company || "this company"}.`,
      link,
      jobIds: [app.jobId._id],
      readAt: null,
      createdAt: new Date(),
    });
    applyClickedReminders += 1;
  }

  const staleApplied = await Application.find({
    status: "applied",
    updatedAt: { $lte: sevenDaysAgo },
  })
    .populate<{ jobId: Pick<IJob, "_id" | "title" | "company"> | null }>(
      "jobId",
      "title company"
    )
    .lean();

  for (const app of staleApplied) {
    if (!app.jobId) continue;
    try {
      await ReminderSent.create({
        userId: app.userId,
        jobId: app.jobId._id,
        reminderType: "applied_followup_7d",
      });
    } catch (error) {
      if (
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === 11000
      ) {
        continue;
      }
      throw error;
    }

    const link = await validateNotificationLink("/tracker");
    await Notification.create({
      userId: app.userId,
      type: "application_reminder",
      title: `Follow up on ${app.jobId.title}`,
      message: `It's been 7 days since you applied to ${app.jobId.title} at ${app.jobId.company || "the company"}. Consider following up or updating its stage.`,
      link,
      jobIds: [app.jobId._id],
      readAt: null,
      createdAt: new Date(),
    });
    followUpReminders += 1;
  }

  return { applyClickedReminders, followUpReminders };
}
