import { Router } from "express";
import {
  getNotificationStatus,
  subscribePush,
  unsubscribePush,
} from "../controllers/notificationController.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  pushSubscriptionSchema,
  removePushSubscriptionSchema,
} from "../validators/jobSchemas.js";

export const notificationRouter = Router();

notificationRouter.use(requireAuth);

notificationRouter.get("/status", getNotificationStatus);
notificationRouter.post(
  "/subscribe",
  validateBody(pushSubscriptionSchema),
  subscribePush
);
notificationRouter.delete(
  "/subscribe",
  validateBody(removePushSubscriptionSchema),
  unsubscribePush
);
