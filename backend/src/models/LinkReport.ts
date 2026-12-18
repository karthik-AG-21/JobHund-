import mongoose, { type Document, type Model, Schema, type Types } from "mongoose";

export interface ILinkReport extends Document {
  jobId: Types.ObjectId;
  userId: Types.ObjectId;
  reason?: string;
  createdAt: Date;
}

const linkReportSchema = new Schema<ILinkReport>(
  {
    jobId: {
      type: Schema.Types.ObjectId,
      ref: "Job",
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { versionKey: false }
);

// Each student can report a given job's link once
linkReportSchema.index({ jobId: 1, userId: 1 }, { unique: true });

export const LinkReport: Model<ILinkReport> =
  mongoose.models.LinkReport ||
  mongoose.model<ILinkReport>("LinkReport", linkReportSchema);
