import mongoose, { type Document, type Model, Schema, type Types } from "mongoose";
import { JOB_SOURCES, type JobSource } from "./Job.js";

export type SyncTrigger = "cron" | "manual" | "scheduler" | "cli" | "simulate";
export type SyncRunStatus = "running" | "success" | "partial" | "failed";
export type ProviderRunStatus = "success" | "failed" | "skipped";

export interface IProviderSyncResult {
  source: JobSource;
  status: ProviderRunStatus;
  fetchedCount: number;
  insertedCount: number;
  updatedCount: number;
  failedCount: number;
  durationMs: number;
  errorMessage?: string;
}

export interface ISyncLog extends Document {
  trigger: SyncTrigger;
  triggeredByUserId?: Types.ObjectId | null;
  status: SyncRunStatus;
  startedAt: Date;
  finishedAt?: Date | null;
  durationMs?: number | null;
  totals: {
    fetched: number;
    inserted: number;
    updated: number;
    failed: number;
  };
  providers: IProviderSyncResult[];
  notificationSent: boolean;
  notificationResult?: {
    attempted: number;
    sent: number;
    failed: number;
    removedExpired: number;
  };
  userNotificationResult?: {
    usersMatched: number;
    notificationsCreated: number;
    emailsQueued: number;
    emailsSent: number;
    emailsFailed: number;
    duplicatesSkipped: number;
  };
  linkCheckResult?: {
    checked: number;
    ok: number;
    blocked: number;
    broken: number;
    expired: number;
    redirected: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

const providerSyncResultSchema = new Schema<IProviderSyncResult>(
  {
    source: { type: String, enum: JOB_SOURCES, required: true },
    status: { type: String, enum: ["success", "failed", "skipped"], required: true },
    fetchedCount: { type: Number, required: true, default: 0 },
    insertedCount: { type: Number, required: true, default: 0 },
    updatedCount: { type: Number, required: true, default: 0 },
    failedCount: { type: Number, required: true, default: 0 },
    durationMs: { type: Number, required: true, default: 0 },
    errorMessage: { type: String, trim: true, maxlength: 1000 },
  },
  { _id: false }
);

const syncLogSchema = new Schema<ISyncLog>(
  {
    trigger: {
      type: String,
      enum: ["cron", "manual", "scheduler", "cli", "simulate"],
      required: true,
    },
    triggeredByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    status: {
      type: String,
      enum: ["running", "success", "partial", "failed"],
      required: true,
      default: "running",
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    finishedAt: {
      type: Date,
      default: null,
    },
    durationMs: {
      type: Number,
      default: null,
    },
    totals: {
      fetched: { type: Number, required: true, default: 0 },
      inserted: { type: Number, required: true, default: 0 },
      updated: { type: Number, required: true, default: 0 },
      failed: { type: Number, required: true, default: 0 },
    },
    providers: {
      type: [providerSyncResultSchema],
      default: [],
    },
    notificationSent: {
      type: Boolean,
      required: true,
      default: false,
    },
    notificationResult: {
      attempted: { type: Number, default: 0 },
      sent: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      removedExpired: { type: Number, default: 0 },
    },
    userNotificationResult: {
      usersMatched: { type: Number, default: 0 },
      notificationsCreated: { type: Number, default: 0 },
      emailsQueued: { type: Number, default: 0 },
      emailsSent: { type: Number, default: 0 },
      emailsFailed: { type: Number, default: 0 },
      duplicatesSkipped: { type: Number, default: 0 },
    },
    linkCheckResult: {
      checked: { type: Number, default: 0 },
      ok: { type: Number, default: 0 },
      blocked: { type: Number, default: 0 },
      broken: { type: Number, default: 0 },
      expired: { type: Number, default: 0 },
      redirected: { type: Number, default: 0 },
    },
  },
  {
    timestamps: true,
  }
);

syncLogSchema.index({ startedAt: -1 });

export const SyncLog: Model<ISyncLog> =
  mongoose.models.SyncLog || mongoose.model<ISyncLog>("SyncLog", syncLogSchema);

export interface IProviderState extends Document {
  source: JobSource;
  lastAttemptAt: Date;
  lastSuccessAt?: Date | null;
  lastStatus: ProviderRunStatus;
  lastError?: string | null;
  lastFetchedCount: number;
  lastInsertedCount: number;
  lastUpdatedCount: number;
  lastFailedCount: number;
}

const providerStateSchema = new Schema<IProviderState>(
  {
    source: { type: String, enum: JOB_SOURCES, required: true, unique: true },
    lastAttemptAt: { type: Date, required: true, default: Date.now },
    lastSuccessAt: { type: Date, default: null },
    lastStatus: {
      type: String,
      enum: ["success", "failed", "skipped"],
      required: true,
    },
    lastError: { type: String, default: null, maxlength: 1000 },
    lastFetchedCount: { type: Number, required: true, default: 0 },
    lastInsertedCount: { type: Number, required: true, default: 0 },
    lastUpdatedCount: { type: Number, required: true, default: 0 },
    lastFailedCount: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

export const ProviderState: Model<IProviderState> =
  mongoose.models.ProviderState ||
  mongoose.model<IProviderState>("ProviderState", providerStateSchema);

export interface ISyncLock {
  _id: string;
  lockedUntil: Date;
  runId: string;
  trigger: SyncTrigger;
  acquiredAt: Date;
}

const syncLockSchema = new Schema<ISyncLock>(
  {
    _id: { type: String, required: true },
    lockedUntil: { type: Date, required: true },
    runId: { type: String, required: true },
    trigger: { type: String, enum: ["cron", "manual", "scheduler", "cli", "simulate"], required: true },
    acquiredAt: { type: Date, required: true },
  },
  { versionKey: false }
);

export const SyncLock: Model<ISyncLock> =
  mongoose.models.SyncLock || mongoose.model<ISyncLock>("SyncLock", syncLockSchema);
