import mongoose, { type Document, type Model, Schema } from "mongoose";
import { IT_CATEGORIES, type ITCategory } from "../services/itJobClassifier.js";

export const JOB_SOURCES = [
  "infopark",
  "arbeitnow",
  "greenhouse",
  "remotive",
  "lever",
] as const;

export type JobSource = (typeof JOB_SOURCES)[number];

export const WORK_MODES = ["remote", "hybrid", "onsite", "unknown"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export interface IJob extends Document {
  title: string;
  company?: string;
  description?: string;
  location?: string;
  workMode: WorkMode;
  employmentType?: string;
  experienceLevel?: string;
  category: ITCategory;
  sourceCategory?: string;
  salary?: string;
  skills: string[];
  source: JobSource;
  externalId: string;
  applyUrl: string;
  dedupeKey: string;
  normalizedApplyUrl: string;
  publishedAt?: Date | null;
  fetchedAt: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const jobSchema = new Schema<IJob>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    company: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 12000,
    },
    location: {
      type: String,
      trim: true,
      maxlength: 240,
    },
    workMode: {
      type: String,
      enum: WORK_MODES,
      default: "unknown",
      required: true,
    },
    employmentType: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    experienceLevel: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    category: {
      type: String,
      enum: IT_CATEGORIES,
      required: true,
      trim: true,
    },
    sourceCategory: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    salary: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    skills: {
      type: [String],
      default: [],
    },
    source: {
      type: String,
      enum: JOB_SOURCES,
      required: true,
    },
    externalId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    applyUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    dedupeKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 450,
    },
    normalizedApplyUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    fetchedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  {
    timestamps: true,
    // Indexes are explicitly synced after cleanup or during setup
    autoIndex: false,
  }
);

// Prevent duplicate jobs across provider ID, normalized (title, company, location), and canonical apply URL
jobSchema.index({ source: 1, externalId: 1 }, { unique: true });
jobSchema.index({ dedupeKey: 1 }, { unique: true });
jobSchema.index({ normalizedApplyUrl: 1 }, { unique: true });

// Indexes for listing, filtering, and sorting
jobSchema.index({ isActive: 1, publishedAt: -1, fetchedAt: -1 });
jobSchema.index({ isActive: 1, source: 1, publishedAt: -1 });
jobSchema.index({ isActive: 1, workMode: 1, publishedAt: -1 });
jobSchema.index({ isActive: 1, category: 1, publishedAt: -1 });
jobSchema.index({ isActive: 1, location: 1 });
jobSchema.index({ isActive: 1, employmentType: 1 });
jobSchema.index({ isActive: 1, experienceLevel: 1 });

export const Job: Model<IJob> =
  mongoose.models.Job || mongoose.model<IJob>("Job", jobSchema);
