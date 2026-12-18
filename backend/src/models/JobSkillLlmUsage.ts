import mongoose, { type Model, Schema } from "mongoose";

export interface IJobSkillLlmUsage {
  _id: string;
  calls: number;
  expiresAt: Date;
}

const jobSkillLlmUsageSchema = new Schema<IJobSkillLlmUsage>(
  {
    _id: { type: String, required: true },
    calls: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

jobSkillLlmUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const JobSkillLlmUsage: Model<IJobSkillLlmUsage> =
  mongoose.models.JobSkillLlmUsage ||
  mongoose.model<IJobSkillLlmUsage>("JobSkillLlmUsage", jobSkillLlmUsageSchema);
