import { Router } from "express";
import {
  forgotPassword,
  login,
  logout,
  me,
  register,
  resendVerification,
  resetPassword,
  updateProfile,
  verifyEmail,
} from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";
import {
  authGeneralLimiter,
  authLoginLimiter,
  authStrictLimiter,
} from "../middleware/rateLimiters.js";
import { noPayload,validateBody } from "../middleware/validate.js";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from "../validators/authSchemas.js";

import { User } from "../models/User.js";
import { Job } from "../models/Job.js";
import { IT_CATEGORIES } from "../services/itJobClassifier.js";
import {
  completeness,
  rank,
  infer,
  stacks,
  levels,
  matchingProfileSkills,
} from "../services/profile.js";
import { skillIdentity } from "../services/skillNormalization.js";
import { skillsFoundInText } from "../services/skillsCatalog.js";
import { resumeRouter } from "./resumeRoutes.js";
export const authRouter = Router();

authRouter.use(authGeneralLimiter);
authRouter.use("/profile/resume", resumeRouter);

authRouter.post(
  "/register",
  authStrictLimiter,
  validateBody(registerSchema),
  register,
);
authRouter.post(
  "/verify-email",
  authStrictLimiter,
  validateBody(verifyEmailSchema),
  verifyEmail,
);
authRouter.post(
  "/resend-verification",
  authStrictLimiter,
  validateBody(resendVerificationSchema),
  resendVerification,
);
authRouter.post("/login", authLoginLimiter, validateBody(loginSchema), login);
authRouter.post("/logout", noPayload, logout);
authRouter.get("/me", requireAuth, me);
authRouter.get("/profile", requireAuth, async (req, res) => {
  const u = await User.findById(req.user!.id)
    .select(
      "fullName skills primaryStack secondaryStacks targetRole experienceLevel resumeFile resume headline education projects experience links",
    )
    .select("+resume")
    .orFail();
  const jobs = u.primaryStack || u.skills.length
    ? await Job.find({
        isActive: true,
        fresherFriendly: true,
        category: { $in: IT_CATEGORIES },
        linkStatus: { $in: ["ok", "redirected"] },
        checkFailures: 0,
      }).select("title category description skills company postedDate experienceTier")
    : [];
  const ranked = rank(jobs, u);
  const counts = new Map<string, number>();
  const recommendations = [true, false].flatMap((exact) => {
    const group = ranked.filter((r) => r.exact === exact);
    if (exact)
      for (const r of group)
        for (const s of r.missing) {
          const k = s.toLowerCase();
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
    return group.slice(0, 4).map(({ job, reason, missing }) => ({
      id: job.id,
      title: job.title,
      company: job.company,
      reason,
      exact,
      missing: missing.length,
    }));
  });
  const recommendationIds = new Set(recommendations.map(({ id }) => id));
  const skillRecommendations = jobs
    .filter((job) => !recommendationIds.has(job.id))
    .map((job) => ({ job, matched: matchingProfileSkills(job, u.skills) }))
    .filter(({ matched }) => matched.length > 0)
    .sort(
      (a, b) =>
        b.matched.length - a.matched.length ||
        (b.job.postedDate?.getTime() ?? 0) -
          (a.job.postedDate?.getTime() ?? 0),
    )
    .slice(0, 4)
    .map(({ job, matched }) => {
      const known = new Set(u.skills.map(skillIdentity));
      const missing = job.skills.filter((skill) => !known.has(skillIdentity(skill)));
      return {
        id: job.id,
        title: job.title,
        company: job.company,
        reason: "Matches your " + matched.slice(0, 3).join(" and ") + " skills",
        exact: false,
        matchType: "skill" as const,
        missing: missing.length,
      };
    });
  recommendations.push(...skillRecommendations);
  const learn = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([s]) => s);
  const { resume, resumeFile, ...profile } = u.toObject();
  res.set("Cache-Control", "private, no-store").json({
    success:true,
    profile: { ...profile, resume: resumeFile?.name ?? "" },
    hasLegacyResume: !!resume && !resumeFile,
    resumeSize: resumeFile?.size ?? 0,
    foundInResume: skillsFoundInText(resume ?? ""),
    stacks,
    levels,
    suggestion: infer(
      [...u.skills, resumeFile ? (resume ?? "") : ""].join(" "),
    ),
    ...completeness(u),
    recommendations,
    learn,
  });
});
authRouter.patch(
  "/profile",
  requireAuth,
  validateBody(updateProfileSchema),
  updateProfile,
);
authRouter.post(
  "/forgot-password",
  authStrictLimiter,
  validateBody(forgotPasswordSchema),
  forgotPassword,
);
authRouter.post(
  "/reset-password",
  authStrictLimiter,
  validateBody(resetPasswordSchema),
  resetPassword,
);
