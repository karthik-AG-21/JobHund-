import { Router } from "express";
import {
  getJobById,
  getSyncStatus,
  listJobs,
  triggerCronSync,
  triggerManualSync,
} from "../controllers/jobController.js";
import { requireAdmin, requireAuth, requireCronSecret } from "../middleware/auth.js";

export const jobRouter = Router();

// Cron endpoint authenticated via shared CRON_SECRET header
jobRouter.post("/sync/cron", requireCronSecret, triggerCronSync);

// All user/admin job routes require an authenticated verified session
jobRouter.use(requireAuth);

// Admin synchronization endpoints (declared before /:id)
jobRouter.get("/sync/status", requireAdmin, getSyncStatus);
jobRouter.post("/sync", requireAdmin, triggerManualSync);

// Centralized job browsing endpoints
jobRouter.get("/", listJobs);
jobRouter.get("/:id", getJobById);
