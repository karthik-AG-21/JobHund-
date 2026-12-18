import mongoose, { type Document, type Model, Schema, type Types } from "mongoose";

export const APPLICATION_STATUSES = [
  "viewed",
  "saved",
  "apply_clicked",
  "applied",
  "interview",
  "offer",
  "rejected",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const TRACKER_COLUMN_STATUSES = [
  "saved",
  "applied",
  "interview",
  "offer",
  "rejected",
] as const;

export type TrackerColumnStatus = (typeof TRACKER_COLUMN_STATUSES)[number];

export interface IStatusHistoryEntry {
  status: ApplicationStatus;
  date: Date;
}

export interface IApplication extends Document {
  userId: Types.ObjectId;
  jobId: Types.ObjectId;
  status: ApplicationStatus;
  notes: string;
  statusHistory: IStatusHistoryEntry[];
  viewedAt: Date | null;
  savedAt: Date | null;
  appliedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const statusHistorySchema = new Schema<IStatusHistoryEntry>(
  {
    status: {
      type: String,
      enum: APPLICATION_STATUSES,
      required: true,
    },
    date: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { _id: false }
);

const applicationSchema = new Schema<IApplication>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    jobId: {
      type: Schema.Types.ObjectId,
      ref: "Job",
      required: true,
    },
    status: {
      type: String,
      enum: APPLICATION_STATUSES,
      required: true,
      default: "viewed",
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: "",
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    viewedAt: {
      type: Date,
      default: null,
    },
    savedAt: {
      type: Date,
      default: null,
    },
    appliedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    optimisticConcurrency:true,
  }
);

// Prevent duplicate application records for the same user + job
applicationSchema.index({ userId: 1, jobId: 1 }, { unique: true });
applicationSchema.index({ userId: 1, status: 1, updatedAt: -1 });
applicationSchema.index({ jobId: 1 });

export const Application: Model<IApplication> =
  mongoose.models.Application ||
  mongoose.model<IApplication>("Application", applicationSchema);

const STATUS_PROGRESSION_RANK: Record<ApplicationStatus, number> = {
  viewed: 0,
  saved: 1,
  apply_clicked: 2,
  applied: 3,
  interview: 4,
  offer: 5,
  rejected: 5,
};

export function isStatusAtLeast(
  current: ApplicationStatus,
  target: ApplicationStatus
): boolean {
  return STATUS_PROGRESSION_RANK[current] >= STATUS_PROGRESSION_RANK[target];
}
