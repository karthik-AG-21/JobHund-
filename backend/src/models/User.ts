import mongoose, { type Document, type Model, Schema } from "mongoose";
import { env } from "../config/env.js";

export type UserRole = "user" | "admin";

export interface IUser extends Document {
  secondaryStacks?: string[];
  headline?: string;
  primaryStack?: string;
  targetRole?: string;
  experienceLevel?: string;
  education?: string;
  experience?: string;
  projects?: string;
  links?: string;
  resume?: string;
  resumeFile?: { key: string; name: string; size: number; type: string };
  resumeBytes?: Buffer;

  fullName: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  skills: string[];
  lastJobsVisitAt: Date | null;
  isVerified: boolean;
  verifiedAt: Date | null;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  skills: string[];
  lastJobsVisitAt: string | null;
  isVerified: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

const userSchema = new Schema<IUser>(
  {
    secondaryStacks: [String],
    headline: String,
    primaryStack: String,
    targetRole: String,
    experienceLevel: String,
    education: String,
    experience: String,
    projects: String,
    links: String,
    resume: { type: String, select: false },
    resumeFile: {
      type: new Schema(
        { key: String, name: String, size: Number, type: String },
        { _id: false },
      ),
      default: undefined,
    },
    resumeBytes: { type: Buffer, select: false },
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
      required: true,
    },
    skills: {
      type: [String],
      default: [],
    },
    lastJobsVisitAt: {
      type: Date,
      default: null,
    },
    isVerified: {
      type: Boolean,
      default: false,
      required: true,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", userSchema);

export function resolveUserRole(user: Pick<IUser, "email" | "role">): UserRole {
  if (
    user.role === "admin" ||
    env.ADMIN_EMAILS.includes(user.email.toLowerCase())
  ) {
    return "admin";
  }
  return "user";
}

export function toSafeUser(user: IUser): SafeUser {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    role: resolveUserRole(user),
    skills: Array.isArray(user.skills) ? user.skills : [],
    lastJobsVisitAt: user.lastJobsVisitAt
      ? user.lastJobsVisitAt.toISOString()
      : null,
    isVerified: user.isVerified,
    verifiedAt: user.verifiedAt ? user.verifiedAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}
