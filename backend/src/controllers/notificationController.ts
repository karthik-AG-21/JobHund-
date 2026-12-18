import type { Request, Response } from "express";
import mongoose from "mongoose";
import { env, isProduction, isWebPushConfigured } from "../config/env.js";
import { Notification, NotificationPreference } from "../models/Notification.js";
import { PushSubscription } from "../models/PushSubscription.js";
import { AppError } from "../utils/AppError.js";
import {
  getOrCreateNotificationPreference,
  verifyUnsubscribeToken,
} from "../services/userNotificationService.js";
import { listNotificationsQuerySchema } from "../validators/jobSchemas.js";

// --- In-app Notifications & Digest Preferences ---

export async function listNotifications(req: Request, res: Response): Promise<void> {
  const parsed = listNotificationsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      { code: "VALIDATION_ERROR" }
    );
  }

  const userId = req.user!.id;
  const { page, limit } = parsed.data;
  const skip = (page - 1) * limit;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find({ userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notification.countDocuments({ userId }),
    Notification.countDocuments({ userId, readAt: null }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  res.status(200).json({
    success: true,
    notifications: items.map((n) => ({
      id: n._id.toString(),
      type: n.type,
      title: n.title,
      message: n.message,
      link: n.link,
      jobIds: (n.jobIds ?? []).map((id) => id.toString()),
      readAt: n.readAt ? new Date(n.readAt).toISOString() : null,
      createdAt: new Date(n.createdAt).toISOString(),
    })),
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasPrev: page > 1,
      hasNext: page < totalPages,
    },
  });
}

export async function getUnreadNotificationCount(
  req: Request,
  res: Response
): Promise<void> {
  const userId = req.user!.id;
  const unreadCount = await Notification.countDocuments({
    userId,
    readAt: null,
  });

  res.status(200).json({
    success: true,
    unreadCount,
  });
}

export async function markNotificationRead(
  req: Request,
  res: Response
): Promise<void> {
  const userId = req.user!.id;
  const { id } = req.params;
  if (!id || typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    throw new AppError("Invalid notification ID", 400, { code: "INVALID_ID" });
  }

  const now = new Date();
  const updated = await Notification.findOneAndUpdate(
    { _id: id, userId },
    [{ $set: { readAt: { $ifNull: ["$readAt",now] } } }],
    { returnDocument: "after",updatePipeline:true }
  );

  if (!updated) {
    throw new AppError("Notification not found", 404, { code: "NOT_FOUND" });
  }

  const unreadCount = await Notification.countDocuments({
    userId,
    readAt: null,
  });

  res.status(200).json({
    success: true,
    unreadCount,
    notification: {
      id: updated._id.toString(),
      readAt: updated.readAt ? updated.readAt.toISOString() : null,
    },
  });
}

export async function markAllNotificationsRead(
  req: Request,
  res: Response
): Promise<void> {
  const userId = req.user!.id;
  const result = await Notification.updateMany(
    { userId, readAt: null },
    { $set: { readAt: new Date() } }
  );

  res.status(200).json({
    success: true,
    markedCount: result.modifiedCount ?? 0,
    unreadCount: await Notification.countDocuments({userId,readAt:null}),
  });
}

export async function getNotificationPreferences(
  req: Request,
  res: Response
): Promise<void> {
  const pref = await getOrCreateNotificationPreference(req.user!.id);

  res.status(200).json({
    success: true,
    preferences: {
      inApp: pref.inApp,
      email: pref.email,
      frequency: pref.frequency,
      categories: pref.categories,
      locations: pref.locations,
      workModes: pref.workModes,
      keywords: pref.keywords,
      experienceTiers: pref.experienceTiers,
      lastDigestSentAt: pref.lastDigestSentAt
        ? pref.lastDigestSentAt.toISOString()
        : null,
    },
  });
}

export async function updateNotificationPreferences(
  req: Request,
  res: Response
): Promise<void> {
  const userId = req.user!.id;
  // validateBody limits the update to explicitly supplied preference keys.
  const updated = await NotificationPreference.findOneAndUpdate(
    {userId}, {$set:req.body},
    {upsert:true,returnDocument:"after",runValidators:true}
  )
  res.status(200).json({
    success: true,
    message: "Notification preferences saved.",
    preferences: {
      inApp: updated.inApp,
      email: updated.email,
      frequency: updated.frequency,
      categories: updated.categories,
      locations: updated.locations,
      workModes: updated.workModes,
      keywords: updated.keywords,
      experienceTiers: updated.experienceTiers,
      lastDigestSentAt: updated.lastDigestSentAt
        ? updated.lastDigestSentAt.toISOString()
        : null,
    },
  });
}

export async function unsubscribeEmailWithToken(
  req: Request,
  res: Response
): Promise<void> {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  const userId = verifyUnsubscribeToken(token);

  if (!userId) {
    res.status(400).send(
      `<html><body style="font-family:sans-serif;padding:40px;max-width:520px;margin:auto;"><h2>Invalid or expired unsubscribe link</h2><p>Please sign in to JobHund and manage your alert preferences from Notification Settings.</p></body></html>`
    );
    return;
  }

  await NotificationPreference.findOneAndUpdate(
    { userId },
    { $set: { email: false } },
    { upsert: true }
  );

  const acceptsJson = req.accepts(["html", "json"]) === "json";
  if (acceptsJson) {
    res.status(200).json({
      success: true,
      message: "You have been unsubscribed from JobHund email job alerts.",
    });
    return;
  }

  const appUrl = (env.PUBLIC_APP_URL || env.FRONTEND_URL).replace(/\/+$/, "");
  res.status(200).send(
    `<!doctype html><html><head><title>Unsubscribed — JobHund</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f8fafc;padding:48px 16px;color:#0f172a;"><div style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;"><h1 style="margin:0 0 12px;font-size:20px;">Unsubscribed from JobHund email alerts</h1><p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">You will no longer receive email job digests. You can re-enable email notifications anytime in your notification settings.</p><a href="${appUrl}/notifications/settings" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;font-size:13px;font-weight:600;padding:10px 18px;border-radius:10px;">Manage Notification Settings</a></div></body></html>`
  );
}

// --- Web Push Subscription Endpoints ---

export async function getNotificationStatus(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id;
  const activeCount = await PushSubscription.countDocuments({
    userId,
    isActive: true,
  });

  res.status(200).json({
    success: true,
    pushAvailable: isWebPushConfigured,
    vapidPublicKey: isWebPushConfigured ? env.VAPID_PUBLIC_KEY : null,
    subscribed: activeCount > 0,
    subscriptionCount: activeCount,
  });
}

export async function subscribePush(req: Request, res: Response): Promise<void> {
  if (!isWebPushConfigured) {
    throw new AppError("Push notifications are not configured on the server.", 503, {
      code: "PUSH_NOT_CONFIGURED",
    });
  }

  const userId = req.user!.id;
  const { endpoint, keys } = req.body as {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };
  const userAgent = req.get("user-agent")?.slice(0, 500);

  const subscription = await PushSubscription.findOneAndUpdate(
    { endpoint, userId },
    {
      $set: {
        userId,
        endpoint,
        keys: {
          p256dh: keys.p256dh,
          auth: keys.auth,
        },
        userAgent,
        isActive: true,
      },
    },
    { upsert: true, returnDocument: "after" }
  );

  res.status(201).json({
    success: true,
    message: "Push notifications enabled.",
    subscriptionId: subscription._id.toString(),
  });
}

export async function unsubscribePush(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id;
  const { endpoint } = (req.body ?? {}) as { endpoint?: string };

  const filter = endpoint ? { userId, endpoint } : { userId };
  const result = await PushSubscription.deleteMany(filter);

  res.status(200).json({
    success: true,
    message: "Push notifications disabled.",
    removedCount: result.deletedCount ?? 0,
  });
}

export function ensureDevOnly(
  _req: Request,
  _res: Response,
  next: (err?: unknown) => void
): void {
  if (isProduction) {
    next(
      new AppError("Simulation endpoint is disabled in production", 403, {
        code: "FORBIDDEN_IN_PRODUCTION",
      })
    );
    return;
  }
  next();
}
