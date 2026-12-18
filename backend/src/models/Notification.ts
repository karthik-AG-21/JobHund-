import mongoose, { type Document, type Model, Schema, type Types } from "mongoose";
import { EXPERIENCE_TIERS, type ExperienceTier } from "../services/fresherFilter.js";
import { IT_CATEGORIES, type ITCategory } from "../services/itJobClassifier.js";

export const NOTIFICATION_TYPES = [
  "new_jobs",
  "application_reminder",
  "system",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification extends Document {
  userId: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  link: string;
  jobIds: Types.ObjectId[];
  readAt: Date | null;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    link: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
      default: "/jobs",
    },
    jobIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "Job" }],
      default: [],
    },
    readAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
// Expire notifications automatically after 60 days
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

export const Notification: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>("Notification", notificationSchema);

export const DIGEST_FREQUENCIES = ["instant", "daily", "weekly"] as const;
export type DigestFrequency = (typeof DIGEST_FREQUENCIES)[number];

export interface INotificationPreference extends Document {
  userId: Types.ObjectId;
  inApp: boolean;
  email: boolean;
  frequency: DigestFrequency;
  categories: ITCategory[];
  locations: string[];
  workModes: Array<"remote" | "hybrid" | "onsite">;
  keywords: string[];
  experienceTiers: ExperienceTier[];
  lastDigestSentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const notificationPreferenceSchema = new Schema<INotificationPreference>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    inApp: {
      type: Boolean,
      required: true,
      default: true,
    },
    email: {
      type: Boolean,
      required: true,
      default: true,
    },
    frequency: {
      type: String,
      enum: DIGEST_FREQUENCIES,
      required: true,
      default: "instant",
    },
    categories: {
      type: [String],
      enum: IT_CATEGORIES,
      default: [],
    },
    locations: {
      type: [String],
      default: [],
    },
    workModes: {
      type: [String],
      enum: ["remote", "hybrid", "onsite"],
      default: [],
    },
    keywords: {
      type: [String],
      default: [],
    },
    experienceTiers: {
      type: [String],
      enum: EXPERIENCE_TIERS,
      default: ["fresher", "entry"],
    },
    lastDigestSentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export const NotificationPreference: Model<INotificationPreference> =
  mongoose.models.NotificationPreference ||
  mongoose.model<INotificationPreference>(
    "NotificationPreference",
    notificationPreferenceSchema
  );

export interface INotifiedJob extends Document {
  userId: Types.ObjectId;
  jobId: Types.ObjectId;
  importRunId?: Types.ObjectId | null;
  inAppNotifiedAt: Date | null;
  emailDigestSentAt: Date | null;
  createdAt: Date;
}

const notifiedJobSchema = new Schema<INotifiedJob>(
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
    importRunId: {
      type: Schema.Types.ObjectId,
      ref: "SyncLog",
      default: null,
    },
    inAppNotifiedAt: {
      type: Date,
      default: null,
    },
    emailDigestSentAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { versionKey: false }
);

// Guarantees no job is notified twice to the same user
notifiedJobSchema.index({ userId: 1, jobId: 1 }, { unique: true });
notifiedJobSchema.index({ userId: 1, emailDigestSentAt: 1, createdAt: -1 });

export const NotifiedJob: Model<INotifiedJob> =
  mongoose.models.NotifiedJob ||
  mongoose.model<INotifiedJob>("NotifiedJob", notifiedJobSchema);

export interface IReminderSent extends Document {
  userId: Types.ObjectId;
  jobId: Types.ObjectId;
  reminderType: "apply_clicked" | "applied_followup_7d";
  sentAt: Date;
}

const reminderSentSchema = new Schema<IReminderSent>(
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
    reminderType: {
      type: String,
      enum: ["apply_clicked", "applied_followup_7d"],
      required: true,
    },
    sentAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { versionKey: false }
);

reminderSentSchema.index(
  { userId: 1, jobId: 1, reminderType: 1 },
  { unique: true }
);

export const ReminderSent: Model<IReminderSent> =
  mongoose.models.ReminderSent ||
  mongoose.model<IReminderSent>("ReminderSent", reminderSentSchema);
