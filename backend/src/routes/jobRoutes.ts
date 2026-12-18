import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  getJobById,
  getSyncStatus,
  listJobs,
  listProblemLinks,
  markJobsVisited,
  recheckSingleJobLink,
  reportBrokenJobLink,
  simulateDevImport,
  triggerCronSync,
  triggerManualSync,
} from "../controllers/jobController.js";
import { getJobMatch } from "../controllers/jobMatchController.js";
import { ensureDevOnly } from "../controllers/notificationController.js";
import { requireAdmin, requireAuth, requireCronSecret } from "../middleware/auth.js";
import { noPayload,validateBody } from "../middleware/validate.js";
import { reportBrokenLinkSchema } from "../validators/jobSchemas.js";

export const jobRouter = Router();
const jobMatchLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: "RATE_LIMIT_EXCEEDED",
    message: "Too many match requests. Please try again later.",
  },
});

// Cron endpoint authenticated via shared CRON_SECRET header
jobRouter.post("/sync/cron", requireCronSecret, noPayload, triggerCronSync);

// All user/admin job routes require an authenticated verified session
jobRouter.use(requireAuth);

// Admin synchronization, simulation, and link health endpoints (declared before /:id)
jobRouter.get("/sync/status", requireAdmin, getSyncStatus);
jobRouter.post("/sync", requireAdmin, noPayload, triggerManualSync);
jobRouter.post("/simulate-import", requireAdmin, ensureDevOnly, noPayload, simulateDevImport);

jobRouter.get("/admin/links", requireAdmin, listProblemLinks);
jobRouter.post("/admin/links/:id/recheck", requireAdmin, noPayload, recheckSingleJobLink);

// Centralized job browsing & student feedback endpoints
jobRouter.post("/visited", noPayload, markJobsVisited);
jobRouter.get("/", listJobs);
jobRouter.post(
  "/:id/report-broken",
  validateBody(reportBrokenLinkSchema),
  reportBrokenJobLink
);
jobRouter.get("/:id/match", jobMatchLimiter, getJobMatch);
jobRouter.get("/:id", getJobById);
