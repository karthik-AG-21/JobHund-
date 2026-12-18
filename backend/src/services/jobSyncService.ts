import crypto from "node:crypto";
import type { AnyBulkWriteOperation, Types } from "mongoose";
import { type IFieldProvenance, type IJob, Job, type JobSource } from "../models/Job.js";
import {
  type IProviderSyncResult,
  type ISyncLog,
  ProviderState,
  SyncLock,
  SyncLog,
  type SyncRunStatus,
  type SyncTrigger,
} from "../models/SyncLog.js";
import { AppError } from "../utils/AppError.js";
import { safeErrorName } from "../utils/safeErrorName.js";
import {
  type DescriptionQuality,
  evaluateDescriptionQuality,
} from "./descriptionQuality.js";
import {
  evaluateExperienceTier,
  type ExperienceTier,
  formatExperienceRangeBadge,
} from "./fresherFilter.js";
import { classifyItJob, type ITCategory } from "./itJobClassifier.js";
import {
  buildJobDedupeKey,
  inferExperienceLevel,
  isSpecificJobApplyUrl,
  normalizeApplyUrl,
} from "./jobDeduplication.js";
import { runLinkCheckerBatch } from "./linkCheckerService.js";
import { validateAndNormalizeJobUrl } from "./linkValidation.js";
import { getActiveProviders, type JobProvider, type NormalizedJob } from "./providers/index.js";
import { type PushSendFn, sendNewJobsPushNotification } from "./pushService.js";
import {
  type DigestMailerFn,
  notifyUsersForNewJobs,
} from "./userNotificationService.js";

const LOCK_ID = "daily_job_sync";
const LOCK_TTL_MS = 15 * 60 * 1000;
const BULK_CHUNK_SIZE = 500;

export interface PreparedItJob extends NormalizedJob {
  itCategory: ITCategory;
  sourceCategory?: string | null;
  rawDescription: string | null;
  descriptionQuality: DescriptionQuality;
  hasRealDescription: boolean;
  structuredSummary: string[];
  experienceTier: ExperienceTier;
  minExperience: number | null;
  maxExperience: number | null;
  fresherFriendly: boolean;
  fieldProvenance: IFieldProvenance;
  cleanedApplyUrl: string;
  cleanedOriginalUrl: string;
  applyLinkSpecific: boolean;
  postedDate: Date;
  dedupeKey: string;
  normalizedApplyUrl: string;
}

async function acquireSyncLock(trigger: SyncTrigger): Promise<string> {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + LOCK_TTL_MS);
  const runId = crypto.randomUUID();

  try {
    const acquired = await SyncLock.findOneAndUpdate(
      {
        _id: LOCK_ID,
        $or: [{ lockedUntil: { $lte: now } }, { lockedUntil: { $exists: false } }],
      },
      {
        $set: {
          lockedUntil,
          runId,
          trigger,
          acquiredAt: now,
        },
      },
      { upsert: true, returnDocument: "after" }
    );

    if (!acquired || acquired.runId !== runId) {
      throw new AppError("A job synchronization run is already in progress.", 409, {
        code: "SYNC_IN_PROGRESS",
      });
    }

    return runId;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      throw new AppError("A job synchronization run is already in progress.", 409, {
        code: "SYNC_IN_PROGRESS",
      });
    }
    throw err;
  }
}

async function releaseSyncLock(runId: string): Promise<void> {
  await SyncLock.deleteOne({ _id: LOCK_ID, runId }).catch((err) => {
    console.error("[sync] Failed to release sync lock:", safeErrorName(err));
  });
}

/**
 * Filters out non-IT, invalid-URL, and non-fresher/senior jobs, evaluates description quality
 * and experience tiers, builds dedupe keys, and removes intra-batch duplicates.
 */
export function prepareAndDeduplicateItJobs(
  jobs: NormalizedJob[],
  fallbackPostedDate = new Date()
): {
  acceptedJobs: PreparedItJob[];
  skippedNonItCount: number;
  skippedNonFresherCount: number;
  skippedInvalidUrlCount: number;
  skippedBatchDuplicateCount: number;
} {
  const seenExternal = new Set<string>();
  const seenDedupeKey = new Set<string>();
  const seenApplyUrl = new Set<string>();

  const acceptedJobs: PreparedItJob[] = [];
  let skippedNonItCount = 0;
  let skippedNonFresherCount = 0;
  let skippedInvalidUrlCount = 0;
  let skippedBatchDuplicateCount = 0;

  for (const job of jobs) {
    const urlCheck = validateAndNormalizeJobUrl(job.applyUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      skippedInvalidUrlCount += 1;
      continue;
    }

    const origCheck = job.originalUrl
      ? validateAndNormalizeJobUrl(job.originalUrl)
      : urlCheck;
    const cleanedApplyUrl = urlCheck.normalizedUrl;
    const cleanedOriginalUrl = origCheck.normalizedUrl ?? cleanedApplyUrl;

    const classification = classifyItJob({
      title: job.title,
      sourceCategory: job.category,
      tags: job.tags,
      skills: job.skills,
    });

    if (!classification.accepted || !classification.category) {
      skippedNonItCount += 1;
      continue;
    }

    const expEval = evaluateExperienceTier({
      title: job.title,
      description: job.description,
      experience:
        typeof job.minExperience === "number" || typeof job.maxExperience === "number"
          ? { min: job.minExperience ?? null, max: job.maxExperience ?? null }
          : undefined,
      experienceText: job.experienceText,
    });

    if (!expEval.accepted || !expEval.fresherFriendly || !expEval.experienceTier) {
      skippedNonFresherCount += 1;
      continue;
    }

    const dedupeKey = buildJobDedupeKey({
      title: job.title,
      company: job.company,
      location: job.location,
    });
    const normalizedApplyUrl = normalizeApplyUrl(cleanedApplyUrl);
    const externalKey = `${job.source}::${job.externalId}`;

    if (
      seenExternal.has(externalKey) ||
      seenDedupeKey.has(dedupeKey) ||
      (normalizedApplyUrl && seenApplyUrl.has(normalizedApplyUrl))
    ) {
      skippedBatchDuplicateCount += 1;
      continue;
    }

    seenExternal.add(externalKey);
    seenDedupeKey.add(dedupeKey);
    if (normalizedApplyUrl) {
      seenApplyUrl.add(normalizedApplyUrl);
    }

    const descEval = evaluateDescriptionQuality(job.description);
    const derivedLevel =
      formatExperienceRangeBadge(
        expEval.minExperience,
        expEval.maxExperience,
        expEval.fresherFriendly
      ) ??
      job.experienceLevel ??
      inferExperienceLevel([job.title]) ??
      null;

    acceptedJobs.push({
      ...job,
      description: descEval.rawDescription,
      rawDescription: descEval.rawDescription,
      descriptionQuality: descEval.descriptionQuality,
      hasRealDescription: descEval.hasRealDescription,
      structuredSummary: descEval.structuredSummary,
      itCategory: classification.category,
      sourceCategory: job.category ?? null,
      experienceTier: expEval.experienceTier,
      minExperience: expEval.minExperience,
      maxExperience: expEval.maxExperience,
      fresherFriendly: expEval.fresherFriendly,
      experienceLevel: derivedLevel,
      fieldProvenance: {
        workMode: job.fieldProvenance?.workMode,
        employmentType: job.fieldProvenance?.employmentType,
        experience:
          job.fieldProvenance?.experience ??
          (job.experienceText || typeof job.minExperience === "number"
            ? "source"
            : "estimated"),
        salary: job.fieldProvenance?.salary,
        category: job.fieldProvenance?.category ?? "estimated",
      },
      cleanedApplyUrl,
      cleanedOriginalUrl,
      applyLinkSpecific: isSpecificJobApplyUrl(cleanedApplyUrl),
      postedDate: job.publishedAt ?? fallbackPostedDate,
      dedupeKey,
      normalizedApplyUrl: normalizedApplyUrl || cleanedApplyUrl,
    });
  }

  return {
    acceptedJobs,
    skippedNonItCount,
    skippedNonFresherCount,
    skippedInvalidUrlCount,
    skippedBatchDuplicateCount,
  };
}

interface ExistingJobMatch {
  _id: Types.ObjectId;
  source: JobSource;
  externalId: string;
  dedupeKey?: string;
  normalizedApplyUrl?: string;
}

async function upsertProviderJobs(
  jobs: PreparedItJob[],
  fetchedAt: Date
): Promise<{
  insertedIds: Types.ObjectId[];
  insertedCount: number;
  updatedCount: number;
  failedCount: number;
}> {
  const insertedIds: Types.ObjectId[] = [];
  let insertedCount = 0;
  let updatedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < jobs.length; i += BULK_CHUNK_SIZE) {
    const chunk = jobs.slice(i, i + BULK_CHUNK_SIZE);

    const externalPairs = chunk.map((j) => ({
      source: j.source,
      externalId: j.externalId,
    }));
    const dedupeKeys = chunk.map((j) => j.dedupeKey);
    const applyUrls = chunk.map((j) => j.normalizedApplyUrl);

    const existingDocs = await Job.find({
      $or: [
        { $or: externalPairs },
        { dedupeKey: { $in: dedupeKeys } },
        { normalizedApplyUrl: { $in: applyUrls } },
      ],
    })
      .select("_id source externalId dedupeKey normalizedApplyUrl")
      .lean<ExistingJobMatch[]>();

    const byExternal = new Map<string, ExistingJobMatch>();
    const byDedupeKey = new Map<string, ExistingJobMatch>();
    const byApplyUrl = new Map<string, ExistingJobMatch>();

    for (const doc of existingDocs) {
      byExternal.set(`${doc.source}::${doc.externalId}`, doc);
      if (doc.dedupeKey) byDedupeKey.set(doc.dedupeKey, doc);
      if (doc.normalizedApplyUrl) byApplyUrl.set(doc.normalizedApplyUrl, doc);
    }

    const ops: AnyBulkWriteOperation<IJob>[] = [];

    for (const job of chunk) {
      const extMatch = byExternal.get(`${job.source}::${job.externalId}`);
      const keyMatch = byDedupeKey.get(job.dedupeKey);
      const urlMatch = byApplyUrl.get(job.normalizedApplyUrl);
      const matched = extMatch ?? keyMatch ?? urlMatch;

      const commonSetFields: Record<string, unknown> = {
        title: job.title,
        company: job.company ?? null,
        description: job.rawDescription,
        rawDescription: job.rawDescription,
        descriptionQuality: job.descriptionQuality,
        hasRealDescription: job.hasRealDescription,
        structuredSummary: job.structuredSummary,
        location: job.location ?? null,
        workMode: job.workMode,
        employmentType: job.employmentType ?? null,
        experienceLevel: job.experienceLevel ?? null,
        experienceTier: job.experienceTier,
        minExperience: job.minExperience,
        maxExperience: job.maxExperience,
        fresherFriendly: job.fresherFriendly,
        category: job.itCategory,
        sourceCategory: job.sourceCategory ?? null,
        salary: job.salary ?? null,
        benefits: job.benefits ?? null,
        skills: job.skills,
        fieldProvenance: job.fieldProvenance,
        applyUrl: job.cleanedApplyUrl,
        originalUrl: job.cleanedOriginalUrl,
        applyLinkSpecific: job.applyLinkSpecific,
        postedDate: job.postedDate,
        publishedAt: job.publishedAt ?? null,
        fetchedAt,
        isActive: job.isActive,
      };

      if (matched) {
        const keyCollision = keyMatch && String(keyMatch._id) !== String(matched._id);
        const urlCollision = urlMatch && String(urlMatch._id) !== String(matched._id);

        if (!keyCollision) {
          commonSetFields.dedupeKey = job.dedupeKey;
        }
        if (!urlCollision) {
          commonSetFields.normalizedApplyUrl = job.normalizedApplyUrl;
        }

        ops.push({
          updateOne: {
            filter: { _id: matched._id },
            update: { $set: commonSetFields },
          },
        });
      } else {
        ops.push({
          updateOne: {
            filter: { source: job.source, externalId: job.externalId },
            update: {
              $set: {
                ...commonSetFields,
                dedupeKey: job.dedupeKey,
                normalizedApplyUrl: job.normalizedApplyUrl,
              },
              $setOnInsert: {
                source: job.source,
                externalId: job.externalId,
                linkStatus: "unchecked",
                checkFailures: 0,
              },
            },
            upsert: true,
          },
        });
      }
    }

    if (ops.length === 0) continue;

    try {
      const result = await Job.bulkWrite(ops, { ordered: false });
      insertedCount += result.upsertedCount ?? 0;
      updatedCount += result.modifiedCount ?? 0;
      if (result.upsertedIds) {
        for (const id of Object.values(result.upsertedIds)) {
          if (id) insertedIds.push(id as Types.ObjectId);
        }
      }
    } catch (err) {
      const bulkErr = err as {
        result?: {
          upsertedCount?: number;
          modifiedCount?: number;
          upsertedIds?: Record<string, Types.ObjectId>;
        };
        writeErrors?: Array<{ index?: number; errmsg?: string }>;
      };
      insertedCount += bulkErr.result?.upsertedCount ?? 0;
      updatedCount += bulkErr.result?.modifiedCount ?? 0;
      if (bulkErr.result?.upsertedIds) {
        for (const id of Object.values(bulkErr.result.upsertedIds)) {
          if (id) insertedIds.push(id);
        }
      }
      const errCount = bulkErr.writeErrors?.length ?? 0;
      failedCount += errCount;
      console.error(
        `[sync] Bulk write partial failure (${errCount} errors):`,
        safeErrorName(err),
      );
    }
  }

  return { insertedIds, insertedCount, updatedCount, failedCount };
}

async function syncSingleProvider(
  provider: JobProvider,
  fetchedAt: Date
): Promise<{
  providerResult: IProviderSyncResult;
  insertedIds: Types.ObjectId[];
}> {
  const startMs = Date.now();
  const source: JobSource = provider.source;

  try {
    const rawNormalizedJobs = await provider.fetchJobs();
    const {
      acceptedJobs,
      skippedNonItCount,
      skippedNonFresherCount,
      skippedInvalidUrlCount,
      skippedBatchDuplicateCount,
    } = prepareAndDeduplicateItJobs(rawNormalizedJobs, fetchedAt);

    const { insertedIds, insertedCount, updatedCount, failedCount } =
      await upsertProviderJobs(acceptedJobs, fetchedAt);

    const durationMs = Date.now() - startMs;
    const providerResult: IProviderSyncResult = {
      source,
      status: "success",
      fetchedCount: acceptedJobs.length,
      insertedCount,
      updatedCount,
      failedCount,
      durationMs,
    };

    await ProviderState.findOneAndUpdate(
      { source },
      {
        $set: {
          lastAttemptAt: fetchedAt,
          lastSuccessAt: fetchedAt,
          lastStatus: "success",
          lastError: null,
          lastFetchedCount: providerResult.fetchedCount,
          lastInsertedCount: providerResult.insertedCount,
          lastUpdatedCount: providerResult.updatedCount,
          lastFailedCount: providerResult.failedCount,
        },
      },
      { upsert: true }
    );

    console.info(
      `[sync] Provider "${source}" completed in ${durationMs}ms: raw=${rawNormalizedJobs.length}, accepted=${acceptedJobs.length}, skippedNonIt=${skippedNonItCount}, skippedNonFresher=${skippedNonFresherCount}, skippedUrl=${skippedInvalidUrlCount}, skippedDupes=${skippedBatchDuplicateCount}, inserted=${insertedCount}, updated=${updatedCount}, failed=${failedCount}`
    );

    return { providerResult, insertedIds };
  } catch (err) {
    const durationMs = Date.now() - startMs;
    const errorMessage = safeErrorName(err);

    await ProviderState.findOneAndUpdate(
      { source },
      {
        $set: {
          lastAttemptAt: fetchedAt,
          lastStatus: "failed",
          lastError: errorMessage.slice(0, 1000),
          lastFetchedCount: 0,
          lastInsertedCount: 0,
          lastUpdatedCount: 0,
          lastFailedCount: 1,
        },
      },
      { upsert: true }
    );

    console.error(`[sync] Provider "${source}" failed in ${durationMs}ms: ${errorMessage}`);

    return {
      providerResult: {
        source,
        status: "failed",
        fetchedCount: 0,
        insertedCount: 0,
        updatedCount: 0,
        failedCount: 1,
        durationMs,
        errorMessage: errorMessage.slice(0, 1000),
      },
      insertedIds: [],
    };
  }
}

export interface RunJobSyncOptions {
  trigger: SyncTrigger;
  triggeredByUserId?: Types.ObjectId | string | null;
  providers?: JobProvider[];
  skipPush?: boolean;
  skipUserNotifications?: boolean;
  skipLinkCheck?: boolean;
  sendNotificationFn?: PushSendFn;
  sendEmailFn?: DigestMailerFn;
}

export async function runJobSync(options: RunJobSyncOptions): Promise<ISyncLog> {
  const runId = await acquireSyncLock(options.trigger);
  const startedAt = new Date();

  const syncLog = await SyncLog.create({
    trigger: options.trigger,
    triggeredByUserId: options.triggeredByUserId ?? null,
    status: "running",
    startedAt,
    totals: { fetched: 0, inserted: 0, updated: 0, failed: 0 },
    providers: [],
    notificationSent: false,
  }).catch(async error=>{await releaseSyncLock(runId);throw error});

  try {
    const providers = options.providers ?? getActiveProviders();
    const settled = await Promise.allSettled(
      providers.map((provider) => syncSingleProvider(provider, startedAt))
    );

    const allInsertedIds: Types.ObjectId[] = [];
    const providerResults: IProviderSyncResult[] = settled.map((entry, idx) => {
      if (entry.status === "fulfilled") {
        allInsertedIds.push(...entry.value.insertedIds);
        return entry.value.providerResult;
      }
      const source = providers[idx].source;
      return {
        source,
        status: "failed",
        fetchedCount: 0,
        insertedCount: 0,
        updatedCount: 0,
        failedCount: 1,
        durationMs: Date.now() - startedAt.getTime(),
          errorMessage: safeErrorName(entry.reason),
      };
    });

    const totals = providerResults.reduce(
      (acc, r) => ({
        fetched: acc.fetched + r.fetchedCount,
        inserted: acc.inserted + r.insertedCount,
        updated: acc.updated + r.updatedCount,
        failed: acc.failed + r.failedCount,
      }),
      { fetched: 0, inserted: 0, updated: 0, failed: 0 }
    );

    const successCount = providerResults.filter((r) => r.status === "success").length;
    const failedProvidersCount = providerResults.filter((r) => r.status === "failed").length;

    let status: SyncRunStatus = "success";
    if (successCount === 0 && failedProvidersCount > 0) {
      status = "failed";
    } else if (failedProvidersCount > 0) {
      status = "partial";
    }

    // Check newly imported job links right after import
    let linkCheckResult:
      | {
          checked: number;
          ok: number;
          blocked: number;
          broken: number;
          expired: number;
          redirected: number;
        }
      | undefined;

    if (!options.skipLinkCheck && allInsertedIds.length > 0) {
      const linkSummary = await runLinkCheckerBatch({
        jobIds: allInsertedIds.map((id) => id.toString()),
      });
      linkCheckResult = {
        checked: linkSummary.checked,
        ok: linkSummary.ok,
        blocked: linkSummary.blocked,
        broken: linkSummary.broken,
        expired: linkSummary.expired,
        redirected: linkSummary.redirected,
      };
    }

    // Notify subscribed users via Web Push (summarized) and in-app/email grouped notifications
    let notificationSent = false;
    let notificationResult:
      | { attempted: number; sent: number; failed: number; removedExpired: number }
      | undefined;
    let userNotificationResult:
      | {
          usersMatched: number;
          notificationsCreated: number;
          emailsQueued: number;
          emailsSent: number;
          emailsFailed: number;
          duplicatesSkipped: number;
        }
      | undefined;

    if (!options.skipPush && totals.inserted > 0) {
      notificationResult = await sendNewJobsPushNotification(totals.inserted, {
        sendNotificationFn: options.sendNotificationFn,
      });
      notificationSent = notificationResult.sent > 0;
    }

    if (!options.skipUserNotifications && allInsertedIds.length > 0) {
      userNotificationResult = await notifyUsersForNewJobs(
        allInsertedIds,
        syncLog._id,
        { sendEmailFn: options.sendEmailFn }
      );
      if (userNotificationResult.notificationsCreated > 0) {
        notificationSent = true;
      }
    }

    const finishedAt = new Date();
    const updatedLog = await SyncLog.findByIdAndUpdate(
      syncLog._id,
      {
        $set: {
          status,
          finishedAt,
          durationMs: finishedAt.getTime() - startedAt.getTime(),
          totals,
          providers: providerResults,
          notificationSent,
          ...(notificationResult ? { notificationResult } : {}),
          ...(userNotificationResult ? { userNotificationResult } : {}),
          ...(linkCheckResult ? { linkCheckResult } : {}),
        },
      },
      { returnDocument: "after" }
    );

    console.info(
      `[sync] Run ${String(syncLog._id)} finished (${status}): fetched=${totals.fetched}, inserted=${totals.inserted}, updated=${totals.updated}, failed=${totals.failed}, inAppNotifs=${userNotificationResult?.notificationsCreated ?? 0}, pushSent=${notificationResult?.sent ?? 0}`
    );

    if(!updatedLog)throw new Error("Sync log could not be saved.")
    return updatedLog;
  } catch (err) {
    const finishedAt = new Date();
    await SyncLog.findByIdAndUpdate(syncLog._id, {
      $set: {
        status: "failed",
        finishedAt,
        durationMs: finishedAt.getTime() - startedAt.getTime(),
      },
    });
    throw err;
  } finally {
    await releaseSyncLock(runId);
  }
}
