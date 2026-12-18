import crypto from "node:crypto";
import type { AnyBulkWriteOperation, Types } from "mongoose";
import { type IJob, Job, type JobSource } from "../models/Job.js";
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
import { classifyItJob, type ITCategory } from "./itJobClassifier.js";
import {
  buildJobDedupeKey,
  inferExperienceLevel,
  normalizeApplyUrl,
} from "./jobDeduplication.js";
import { getActiveProviders, type JobProvider, type NormalizedJob } from "./providers/index.js";
import { type PushSendFn, sendNewJobsPushNotification } from "./pushService.js";

const LOCK_ID = "daily_job_sync";
const LOCK_TTL_MS = 15 * 60 * 1000;
const BULK_CHUNK_SIZE = 500;

export interface PreparedItJob extends NormalizedJob {
  itCategory: ITCategory;
  sourceCategory?: string;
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
    console.error("[sync] Failed to release sync lock:", err);
  });
}

/**
 * Filters out non-IT jobs, assigns one of the 9 IT categories, builds dedupe keys,
 * and removes intra-batch duplicates by (source+externalId), dedupeKey, or applyUrl.
 */
export function prepareAndDeduplicateItJobs(jobs: NormalizedJob[]): {
  acceptedJobs: PreparedItJob[];
  skippedNonItCount: number;
  skippedBatchDuplicateCount: number;
} {
  const seenExternal = new Set<string>();
  const seenDedupeKey = new Set<string>();
  const seenApplyUrl = new Set<string>();

  const acceptedJobs: PreparedItJob[] = [];
  let skippedNonItCount = 0;
  let skippedBatchDuplicateCount = 0;

  for (const job of jobs) {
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

    const dedupeKey = buildJobDedupeKey({
      title: job.title,
      company: job.company,
      location: job.location,
    });
    const normalizedApplyUrl = normalizeApplyUrl(job.applyUrl);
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

    acceptedJobs.push({
      ...job,
      itCategory: classification.category,
      sourceCategory: job.category,
      experienceLevel: job.experienceLevel ?? inferExperienceLevel([job.title]),
      dedupeKey,
      normalizedApplyUrl: normalizedApplyUrl || job.applyUrl,
    });
  }

  return {
    acceptedJobs,
    skippedNonItCount,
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
  insertedCount: number;
  updatedCount: number;
  failedCount: number;
}> {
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
        company: job.company,
        description: job.description,
        location: job.location,
        workMode: job.workMode,
        employmentType: job.employmentType,
        experienceLevel: job.experienceLevel,
        category: job.itCategory,
        sourceCategory: job.sourceCategory,
        salary: job.salary,
        skills: job.skills,
        applyUrl: job.applyUrl,
        publishedAt: job.publishedAt ?? null,
        fetchedAt,
        isActive: job.isActive,
      };

      if (matched) {
        // Only update dedupeKey/normalizedApplyUrl if they don't collide with a different DB record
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
    } catch (err) {
      const bulkErr = err as {
        result?: { upsertedCount?: number; modifiedCount?: number };
        writeErrors?: Array<{ index?: number; errmsg?: string }>;
      };
      insertedCount += bulkErr.result?.upsertedCount ?? 0;
      updatedCount += bulkErr.result?.modifiedCount ?? 0;
      const errCount = bulkErr.writeErrors?.length ?? 0;
      failedCount += errCount;
      console.error(
        `[sync] Bulk write partial failure (${errCount} errors):`,
        err instanceof Error ? err.message : err
      );
    }
  }

  return { insertedCount, updatedCount, failedCount };
}

async function syncSingleProvider(
  provider: JobProvider,
  fetchedAt: Date
): Promise<IProviderSyncResult> {
  const startMs = Date.now();
  const source: JobSource = provider.source;

  try {
    const rawNormalizedJobs = await provider.fetchJobs();
    const { acceptedJobs, skippedNonItCount, skippedBatchDuplicateCount } =
      prepareAndDeduplicateItJobs(rawNormalizedJobs);

    const { insertedCount, updatedCount, failedCount } = await upsertProviderJobs(
      acceptedJobs,
      fetchedAt
    );

    const durationMs = Date.now() - startMs;
    const result: IProviderSyncResult = {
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
          lastFetchedCount: result.fetchedCount,
          lastInsertedCount: result.insertedCount,
          lastUpdatedCount: result.updatedCount,
          lastFailedCount: result.failedCount,
        },
      },
      { upsert: true }
    );

    console.info(
      `[sync] Provider "${source}" completed in ${durationMs}ms: raw=${rawNormalizedJobs.length}, itAccepted=${acceptedJobs.length}, skippedNonIt=${skippedNonItCount}, skippedDupes=${skippedBatchDuplicateCount}, inserted=${insertedCount}, updated=${updatedCount}, failed=${failedCount}`
    );

    return result;
  } catch (err) {
    const durationMs = Date.now() - startMs;
    const errorMessage = err instanceof Error ? err.message : String(err);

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
      source,
      status: "failed",
      fetchedCount: 0,
      insertedCount: 0,
      updatedCount: 0,
      failedCount: 1,
      durationMs,
      errorMessage: errorMessage.slice(0, 1000),
    };
  }
}

export interface RunJobSyncOptions {
  trigger: SyncTrigger;
  triggeredByUserId?: Types.ObjectId | string | null;
  providers?: JobProvider[];
  skipPush?: boolean;
  sendNotificationFn?: PushSendFn;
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
  });

  try {
    const providers = options.providers ?? getActiveProviders();
    const settled = await Promise.allSettled(
      providers.map((provider) => syncSingleProvider(provider, startedAt))
    );

    const providerResults: IProviderSyncResult[] = settled.map((entry, idx) => {
      if (entry.status === "fulfilled") {
        return entry.value;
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
        errorMessage:
          entry.reason instanceof Error ? entry.reason.message : String(entry.reason),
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

    let notificationSent = false;
    let notificationResult:
      | { attempted: number; sent: number; failed: number; removedExpired: number }
      | undefined;

    if (!options.skipPush && totals.inserted > 0) {
      notificationResult = await sendNewJobsPushNotification(totals.inserted, {
        sendNotificationFn: options.sendNotificationFn,
      });
      notificationSent = notificationResult.sent > 0;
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
        },
      },
      { returnDocument: "after" }
    );

    console.info(
      `[sync] Run ${String(syncLog._id)} finished (${status}): fetched=${totals.fetched}, inserted=${totals.inserted}, updated=${totals.updated}, failed=${totals.failed}, pushSent=${notificationResult?.sent ?? 0}`
    );

    return updatedLog ?? syncLog;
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
