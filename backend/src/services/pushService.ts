import { createRequire } from "node:module";
import type { Types } from "mongoose";
import type WebPushType from "web-push";
import { env, isWebPushConfigured } from "../config/env.js";
import { PushSubscription } from "../models/PushSubscription.js";
import { safeErrorName } from "../utils/safeErrorName.js";

const require = createRequire(import.meta.url);
const webpush = require("web-push") as typeof WebPushType;

let vapidInitialized = false;

function ensureVapidConfigured(): boolean {
  if (!isWebPushConfigured) {
    return false;
  }
  if (!vapidInitialized) {
    webpush.setVapidDetails(
      env.VAPID_SUBJECT,
      env.VAPID_PUBLIC_KEY,
      env.VAPID_PRIVATE_KEY
    );
    vapidInitialized = true;
  }
  return true;
}

export interface NewJobsBroadcastResult {
  attempted: number;
  sent: number;
  failed: number;
  removedExpired: number;
}

export type PushSendFn = typeof WebPushType.sendNotification;

export interface SendPushOptions {
  sendNotificationFn?: PushSendFn;
}

export async function sendNewJobsPushNotification(
  newJobCount: number,
  options?: SendPushOptions
): Promise<NewJobsBroadcastResult> {
  if (newJobCount <= 0) {
    return { attempted: 0, sent: 0, failed: 0, removedExpired: 0 };
  }

  if (!ensureVapidConfigured()) {
    console.warn("[push] Skipping push broadcast: VAPID keys are not configured.");
    return { attempted: 0, sent: 0, failed: 0, removedExpired: 0 };
  }

  const sendFn = options?.sendNotificationFn ?? webpush.sendNotification.bind(webpush);

  const subscriptions = await PushSubscription.find({ isActive: true }).lean();
  if (subscriptions.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, removedExpired: 0 };
  }

  const noun = newJobCount === 1 ? "job opportunity has" : "job opportunities have";
  const payload = JSON.stringify({
    title: `${env.APP_NAME} – New Jobs Available!`,
    body: `${newJobCount} new ${noun} been added. Explore the latest openings.`,
    url: "/jobs",
    tag: "jobhund-daily-jobs",
    count: newJobCount,
  });

  let sent = 0;
  let failed = 0;
  let removedExpired = 0;
  const expiredIds: Types.ObjectId[] = [];
  const deliveredIds: Types.ObjectId[] = [];

  const BATCH_SIZE = 25;
  for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
    const batch = subscriptions.slice(i, i + BATCH_SIZE);

    await Promise.all(
      batch.map(async (sub) => {
        try {
          await sendFn(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.keys.p256dh,
                auth: sub.keys.auth,
              },
            },
            payload,
            { TTL: 60 * 60 * 12 }
          );
          sent += 1;
          deliveredIds.push(sub._id);
        } catch (err) {
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : undefined;

          if (statusCode === 404 || statusCode === 410) {
            expiredIds.push(sub._id);
            removedExpired += 1;
          } else {
            failed += 1;
            console.error(
              `[push] Delivery failed (status=${statusCode ?? "unknown"}):`,
              safeErrorName(err),
            );
          }
        }
      })
    );
  }

  if (expiredIds.length > 0) {
    await PushSubscription.deleteMany({ _id: { $in: expiredIds } });
    console.info(`[push] Removed ${expiredIds.length} expired/gone push subscriptions.`);
  }

  if (deliveredIds.length > 0) {
    await PushSubscription.updateMany(
      { _id: { $in: deliveredIds } },
      { $set: { lastNotifiedAt: new Date() } }
    );
  }

  return {
    attempted: subscriptions.length,
    sent,
    failed,
    removedExpired,
  };
}
