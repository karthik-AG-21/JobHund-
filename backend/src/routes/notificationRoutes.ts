import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  getNotificationPreferences,
  getNotificationStatus,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribePush,
  unsubscribeEmailWithToken,
  unsubscribePush,
  updateNotificationPreferences,
} from "../controllers/notificationController.js";
import { requireAuth } from "../middleware/auth.js";
import { noPayload,validateBody } from "../middleware/validate.js";
import {
  notificationPreferencesSchema,
  pushSubscriptionSchema,
  removePushSubscriptionSchema,
} from "../validators/jobSchemas.js";

export const notificationRouter = Router();

const unsubscribeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

// Public signed-token email unsubscribe route
notificationRouter.get("/unsubscribe", unsubscribeLimiter, unsubscribeEmailWithToken);

// All other notification routes require authentication (user's own data only)
notificationRouter.use(requireAuth);

notificationRouter.get("/", listNotifications);
notificationRouter.get("/unread-count", getUnreadNotificationCount);
notificationRouter.patch("/read-all", noPayload, markAllNotificationsRead);
notificationRouter.patch("/:id/read", noPayload, markNotificationRead);

notificationRouter.get("/preferences", getNotificationPreferences);
notificationRouter.put(
  "/preferences",
  validateBody(notificationPreferencesSchema),
  updateNotificationPreferences
);

// Web Push subscription endpoints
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
