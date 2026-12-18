import type { Request, Response } from "express";
import { env, isWebPushConfigured } from "../config/env.js";
import { PushSubscription } from "../models/PushSubscription.js";
import { AppError } from "../utils/AppError.js";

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
    { endpoint },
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
