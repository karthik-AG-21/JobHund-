import type { Request, Response } from "express";
import mongoose from "mongoose";
import { JobMatchCache } from "../models/JobMatchCache.js";
import { Job } from "../models/Job.js";
import { User } from "../models/User.js";
import { ensureJobSkillExtraction } from "../services/jobSkillExtraction.js";
import {
  buildJobMatchResult,
  getJobSkillInputHash,
  getProfileInputHash,
  type MatchableJob,
  type MatchableProfile,
} from "../services/jobSkillMatch.js";
import { AppError } from "../utils/AppError.js";

export async function getJobMatch(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.params;
  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError("Invalid job ID.", 400, { code: "INVALID_JOB_ID" });
  }
  if (!req.user?.id) {
    throw new AppError("Authentication required.", 401, {
      code: "UNAUTHORIZED",
    });
  }

  const [job, profile] = await Promise.all([
    Job.findById(id)
      .select("title description rawDescription hasRealDescription skillExtraction")
      .lean(),
    User.findById(req.user.id)
      .select("skills primaryStack resumeFile +resume")
      .lean(),
  ]);
  if (!job) throw new AppError("Job not found.", 404, { code: "JOB_NOT_FOUND" });
  if (!profile) {
    throw new AppError("Profile not found.", 404, { code: "PROFILE_NOT_FOUND" });
  }

  const matchableJob = job as unknown as MatchableJob & {
    _id: mongoose.Types.ObjectId;
  };
  const matchableProfile = profile as unknown as MatchableProfile;
  const extraction = await ensureJobSkillExtraction(matchableJob);
  const jobHash = getJobSkillInputHash(matchableJob);
  const profileHash = getProfileInputHash(matchableProfile);

  const cached = await JobMatchCache.findOne({
    userId: req.user.id,
    jobId: id,
    profileHash,
    jobHash,
  }).lean();
  if (cached) {
    res.set("Cache-Control", "private, no-store").json({
      success: true,
      ...cached.result,
    });
    return;
  }

  const result = buildJobMatchResult(matchableJob, matchableProfile, extraction);
  await JobMatchCache.findOneAndUpdate(
    { userId: req.user.id, jobId: id },
    {
      $set: {
        profileHash,
        jobHash,
        result,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  res.set("Cache-Control", "private, no-store").json({
    success: true,
    ...result,
  });
}
