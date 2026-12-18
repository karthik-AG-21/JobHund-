import mongoose, { type Document, type Model, Schema, Types } from "mongoose";

export type MatchImportance = "required" | "niceToHave";
export type MatchSource = "Profile" | "Resume" | "Both";

export interface MatchedJobSkill {
  name: string;
  importance: MatchImportance;
  source: MatchSource;
}

export interface MissingJobSkill {
  name: string;
  importance: MatchImportance;
  descriptionQuote: string;
  practicalSuggestion: string;
}

export interface ResumeEditTemplate {
  before: string;
  after: string;
}

export interface JobMatchResult {
  requiredSkills: string[];
  niceToHaveSkills: string[];
  matched: MatchedJobSkill[];
  resumeOnly: MatchedJobSkill[];
  missing: MissingJobSkill[];
  score: number | null;
  label: string;
  scoreFormula: string;
  limitedDetails: boolean;
  hasResume: boolean;
  hasPrimaryRole: boolean;
  profileSkills: string[];
  resumeEdits: {
    missingKeywords: string[];
    suggestions: string[];
    templates: ResumeEditTemplate[];
  };
}

export interface IJobMatchCache extends Document {
  userId: Types.ObjectId;
  jobId: Types.ObjectId;
  profileHash: string;
  jobHash: string;
  result: JobMatchResult;
  expiresAt: Date;
}

const jobMatchCacheSchema = new Schema<IJobMatchCache>(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    jobId: { type: Schema.Types.ObjectId, required: true },
    profileHash: { type: String, required: true },
    jobHash: { type: String, required: true },
    result: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

jobMatchCacheSchema.index({ userId: 1, jobId: 1 }, { unique: true });
jobMatchCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const JobMatchCache: Model<IJobMatchCache> =
  mongoose.models.JobMatchCache ||
  mongoose.model<IJobMatchCache>("JobMatchCache", jobMatchCacheSchema);
