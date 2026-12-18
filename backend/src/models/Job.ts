import mongoose, { type Document, type Model, Schema } from "mongoose";
import type { DescriptionQuality } from "../services/descriptionQuality.js";
import { EXPERIENCE_TIERS, type ExperienceTier } from "../services/fresherFilter.js";
import { IT_CATEGORIES, type ITCategory } from "../services/itJobClassifier.js";
import { LINK_STATUSES, type LinkStatus } from "../services/linkValidation.js";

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

export type FieldProvenanceSource = "source" | "estimated";

export interface IFieldProvenance {
  workMode?: FieldProvenanceSource;
  employmentType?: FieldProvenanceSource;
  experience?: FieldProvenanceSource;
  salary?: FieldProvenanceSource;
  category?: FieldProvenanceSource;
}

export interface IJob extends Document {
  title: string;
  company?: string | null;
  description?: string | null;
  skillExtraction?: {
    inputHash: string;
    required: string[];
    niceToHave: string[];
    source: "llm" | "title" | "catalog";
    limitedDetails: boolean;
    updatedAt: Date;
    lockedHash?: string;
    lockedUntil?: Date;
  };
  rawDescription: string | null;
  descriptionQuality: DescriptionQuality;
  hasRealDescription: boolean;
  structuredSummary: string[];
  location?: string | null;
  workMode: WorkMode;
  employmentType?: string | null;
  experienceLevel?: string | null;
  experienceTier: ExperienceTier;
  minExperience: number | null;
  maxExperience: number | null;
  fresherFriendly: boolean;
  category: ITCategory;
  sourceCategory?: string | null;
  salary?: string | null;
  benefits?: string | null;
  skills: string[];
  fieldProvenance: IFieldProvenance;
  source: JobSource;
  externalId: string;
  applyUrl: string;
  originalUrl: string;
  applyLinkSpecific: boolean;
  linkStatus: LinkStatus;
  lastCheckedAt: Date | null;
  checkFailures: number;
  lastFailureDate: string | null;
  finalUrl: string | null;
  httpStatus: number | null;
  dedupeKey: string;
  normalizedApplyUrl: string;
  postedDate: Date;
  publishedAt?: Date | null;
  fetchedAt: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const provenanceField = {
  type: String,
  enum: ["source", "estimated"],
};

const jobSchema = new Schema<IJob>(
  {
    skillExtraction: {
      type: new Schema(
        {
          inputHash: { type: String, required: true },
          required: { type: [String], default: [] },
          niceToHave: { type: [String], default: [] },
          source: { type: String, enum: ["llm", "title", "catalog"], required: true },
          limitedDetails: { type: Boolean, required: true, default: false },
          updatedAt: { type: Date, required: true },
          lockedHash: String,
          lockedUntil: Date,
        },
        { _id: false },
      ),
      default: undefined,
    },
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
      default: null,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 12000,
      default: null,
    },
    rawDescription: {
      type: String,
      trim: true,
      maxlength: 12000,
      default: null,
    },
    descriptionQuality: {
      type: String,
      enum: ["full", "minimal"],
      required: true,
      default: "minimal",
    },
    hasRealDescription: {
      type: Boolean,
      required: true,
      default: false,
    },
    structuredSummary: {
      type: [String],
      default: [],
    },
    location: {
      type: String,
      trim: true,
      maxlength: 240,
      default: null,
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
      default: null,
    },
    experienceLevel: {
      type: String,
      trim: true,
      maxlength: 80,
      default: null,
    },
    experienceTier: {
      type: String,
      enum: EXPERIENCE_TIERS,
      required: true,
      default: "fresher",
    },
    minExperience: {
      type: Number,
      default: null,
    },
    maxExperience: {
      type: Number,
      default: null,
    },
    fresherFriendly: {
      type: Boolean,
      required: true,
      default: false,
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
      default: null,
    },
    salary: {
      type: String,
      trim: true,
      maxlength: 160,
      default: null,
    },
    benefits: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    skills: {
      type: [String],
      default: [],
    },
    fieldProvenance: {
      workMode: provenanceField,
      employmentType: provenanceField,
      experience: provenanceField,
      salary: provenanceField,
      category: provenanceField,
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
    originalUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    applyLinkSpecific: {
      type: Boolean,
      required: true,
      default: true,
    },
    linkStatus: {
      type: String,
      enum: LINK_STATUSES,
      required: true,
      default: "unchecked",
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    checkFailures: {
      type: Number,
      required: true,
      default: 0,
    },
    lastFailureDate: {
      type: String,
      default: null,
    },
    finalUrl: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    httpStatus: {
      type: Number,
      default: null,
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
    postedDate: {
      type: Date,
      required: true,
      default: Date.now,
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
    autoIndex: false,
  }
);

// Prevent duplicate jobs across provider ID, normalized (title, company, location), and canonical apply URL
jobSchema.index({ source: 1, externalId: 1 }, { unique: true });
jobSchema.index({ dedupeKey: 1 }, { unique: true });
jobSchema.index({ normalizedApplyUrl: 1 }, { unique: true });

// Indexes for listing, description quality sorting, experience tiers, date, and link validation
jobSchema.index({ isActive: 1, fresherFriendly: 1, hasRealDescription: -1, postedDate: -1 });
jobSchema.index(
  { isActive: 1, fresherFriendly: 1, hasRealDescription: -1, postedDate: -1, _id: -1 },
  { name: "jobs_active_fresher_description_newest_id" }
);
jobSchema.index({ isActive: 1, fresherFriendly: 1, linkStatus: 1, postedDate: -1 });
jobSchema.index({ isActive: 1, fresherFriendly: 1, experienceTier: 1, postedDate: -1 });
jobSchema.index({ postedDate: -1 });
jobSchema.index({ isActive: 1, fresherFriendly: 1, minExperience: 1, maxExperience: 1 });
jobSchema.index({ isActive: 1, fresherFriendly: 1, category: 1, postedDate: -1 });
jobSchema.index({ isActive: 1, source: 1, postedDate: -1 });
jobSchema.index({ isActive: 1, workMode: 1, postedDate: -1 });
jobSchema.index({ isActive: 1, location: 1 });
jobSchema.index({ isActive: 1, employmentType: 1 });
jobSchema.index({ isActive: 1, experienceLevel: 1 });
jobSchema.index({ linkStatus: 1, lastCheckedAt: 1 });

export const Job: Model<IJob> =
  mongoose.models.Job || mongoose.model<IJob>("Job", jobSchema);
