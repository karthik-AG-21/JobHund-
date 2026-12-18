import mongoose, { type Document, type Model, Schema } from "mongoose";
import { env } from "../config/env.js";

export type UserRole = "user" | "admin";

export interface IUser extends Document {
  fullName: string;
  email: string;
  passwordHash: string;
  role: UserRole;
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
  isVerified: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

const userSchema = new Schema<IUser>(
  {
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
  }
);

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", userSchema);

export function resolveUserRole(user: Pick<IUser, "email" | "role">): UserRole {
  if (user.role === "admin" || env.ADMIN_EMAILS.includes(user.email.toLowerCase())) {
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
    isVerified: user.isVerified,
    verifiedAt: user.verifiedAt ? user.verifiedAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}
