import { Router } from "express";
import {
  deleteApplication,
  getBatchApplicationStatuses,
  listUserApplications,
  recordApplyClick,
  recordJobView,
  saveJob,
  unsaveJob,
  updateApplication,
} from "../controllers/applicationController.js";
import { requireAuth } from "../middleware/auth.js";
import { noPayload, validateBody } from "../middleware/validate.js";
import {
  jobIdBodySchema,
  updateApplicationSchema,
} from "../validators/applicationSchemas.js";

import mongoose from "mongoose";
import type { RequestHandler } from "express";
// A concurrent view, save or note edit may win the initial insert/version race.
// Re-read the owner-scoped record and reapply only the requested fields.
function retryConflict(handler: typeof saveJob): RequestHandler {
  return async (req, res, next) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await handler(req, res);
      } catch (e) {
        const conflict =
          e instanceof mongoose.Error.VersionError ||
          (e instanceof mongoose.mongo.MongoServerError && e.code === 11000);
        if (!conflict || attempt >= 2 || res.headersSent) return next(e);
      }
    }
  };
}
export const applicationRouter = Router();

// All application routes require an authenticated verified user
applicationRouter.use(requireAuth);

applicationRouter.get("/", listUserApplications);
applicationRouter.get("/status", getBatchApplicationStatuses);

applicationRouter.post(
  "/view",
  validateBody(jobIdBodySchema),
  retryConflict(recordJobView),
);
applicationRouter.post(
  "/save",
  validateBody(jobIdBodySchema),
  retryConflict(saveJob),
);
applicationRouter.delete("/save", retryConflict(unsaveJob));
applicationRouter.post(
  "/apply-click",
  validateBody(jobIdBodySchema),
  retryConflict(recordApplyClick),
);

applicationRouter.patch(
  "/:jobId",
  validateBody(updateApplicationSchema),
  retryConflict(updateApplication),
);
applicationRouter.delete("/:jobId", noPayload, deleteApplication);
