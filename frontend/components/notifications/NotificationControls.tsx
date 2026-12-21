"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { ApiError, notificationsApi } from "@/lib/api";
import {
  type BrowserPermissionState,
  getBrowserPermissionState,
  getExistingPushSubscription,
  isPushSupported,
  registerAndSubscribePush,
  unsubscribeFromPush,
} from "@/lib/pushNotifications";

interface NotificationControlsProps {
  variant?: "compact" | "card";
}

export function NotificationControls({
  variant = "compact",
}: NotificationControlsProps) {
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [supported, setSupported] = useState(true);
  const [permission, setPermission] = useState<BrowserPermissionState>("default");
  const [pushAvailable, setPushAvailable] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [subscriptionCount, setSubscriptionCount] = useState(0);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const syncStatusFromServer = useCallback(async () => {
    const browserSupported = isPushSupported();
    try {
      const [statusRes, localSub] = await Promise.all([
        notificationsApi.getStatus(),
        browserSupported ? getExistingPushSubscription() : Promise.resolve(null),
      ]);

      setSupported(browserSupported);
      setPermission(getBrowserPermissionState());
      setPushAvailable(statusRes.pushAvailable);
      setVapidPublicKey(statusRes.vapidPublicKey);
      setSubscriptionCount(statusRes.subscriptionCount);
      setSubscribed(Boolean(localSub) && statusRes.subscribed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const browserSupported = isPushSupported();

    async function loadInitialStatus() {
      try {
        const [statusRes, localSub] = await Promise.all([
          notificationsApi.getStatus(),
          browserSupported ? getExistingPushSubscription() : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setSupported(browserSupported);
        setPermission(getBrowserPermissionState());
        setPushAvailable(statusRes.pushAvailable);
        setVapidPublicKey(statusRes.vapidPublicKey);
        setSubscriptionCount(statusRes.subscriptionCount);
        setSubscribed(Boolean(localSub) && statusRes.subscribed);
      } catch (err) {
        if (cancelled) return;
        setSupported(browserSupported);
        setPermission(getBrowserPermissionState());
        setFeedback({
          type: "error",
          text:
            err instanceof ApiError
              ? err.message
              : "Unable to check notification status.",
        });
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitialStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleEnable() {
    if (!vapidPublicKey) {
      setFeedback({
        type: "error",
        text: "Push notifications are not configured on the server yet.",
      });
      return;
    }

    setMutating(true);
    setFeedback(null);
    try {
      await registerAndSubscribePush(vapidPublicKey);
      setPermission(getBrowserPermissionState());
      setSubscribed(true);
      setSubscriptionCount((c) => Math.max(1, c));
      setFeedback({
        type: "success",
        text: "Daily job alerts enabled for this browser.",
      });
    } catch (err) {
      setPermission(getBrowserPermissionState());
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Unable to enable push notifications.",
      });
    } finally {
      setMutating(false);
    }
  }

  async function handleDisable() {
    setMutating(true);
    setFeedback(null);
    try {
      await unsubscribeFromPush();
      setSubscribed(false);
      await syncStatusFromServer();
      setFeedback({
        type: "success",
        text: "Push notifications disabled for this browser.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Unable to disable push notifications.",
      });
    } finally {
      setMutating(false);
    }
  }

  const isUnavailable = !supported || !pushAvailable;
  const isDenied = supported && permission === "denied";

  if (variant === "compact") {
    return (
      <div className="flex flex-col items-start gap-1.5 sm:items-end">
        <div className="flex flex-wrap items-center gap-2">
          {loading ? (
            <span className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Checking alerts…
            </span>
          ) : isUnavailable ? (
            <span
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
              title="Browser push notifications are unavailable in this environment"
            >
              <BellOff className="h-3.5 w-3.5" />
              Notifications unavailable
            </span>
          ) : isDenied ? (
            <span
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 text-xs font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              title="Enable notification permissions in your browser site settings"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              Notifications blocked in browser
            </span>
          ) : subscribed ? (
            <button
              type="button"
              onClick={handleDisable}
              disabled={mutating}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900"
            >
              {mutating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BellRing className="h-3.5 w-3.5" />
              )}
              <span>Daily Alerts Active · Disable</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEnable}
              disabled={mutating}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-[#4F46E5] transition-colors hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900"
            >
              {mutating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Bell className="h-3.5 w-3.5" />
              )}
              <span>Enable Notifications</span>
            </button>
          )}
        </div>

        {feedback ? (
          <p
            className={`text-[11.5px] font-medium ${
              feedback.type === "error" ? "text-red-600 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"
            }`}
          >
            {feedback.text}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300">
            {subscribed ? (
              <BellRing className="h-5 w-5" />
            ) : (
              <Bell className="h-5 w-5" />
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Daily Job Push Notifications
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Receive one concise browser alert at 6:00 AM IST whenever new jobs are
              discovered across our five job sources.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {loading ? (
            <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading…
            </span>
          ) : isUnavailable ? (
            <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              <BellOff className="h-4 w-4" />
              Unavailable
            </span>
          ) : subscribed ? (
            <button
              type="button"
              onClick={handleDisable}
              disabled={mutating}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {mutating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BellOff className="h-4 w-4" />
              )}
              <span>Disable Notifications</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEnable}
              disabled={mutating || isDenied}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {mutating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Bell className="h-4 w-4" />
              )}
              <span>Enable Notifications</span>
            </button>
          )}
        </div>
      </div>

      <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3 dark:border-slate-800">
        <div>
          <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Browser permission</dt>
          <dd className={`mt-1 text-sm font-semibold capitalize ${permission === "granted" ? "text-emerald-700 dark:text-emerald-300" : "text-slate-800 dark:text-slate-100"}`}>
            {permission === "unsupported" ? "Not supported" : permission}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">This device</dt>
          <dd className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold">
            {subscribed ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Subscribed
              </span>
            ) : (
              <span className="text-slate-600 dark:text-slate-300">Not subscribed</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Active devices</dt>
          <dd className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
            {subscriptionCount}
          </dd>
        </div>
      </dl>

      {isDenied ? (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Notifications are currently blocked in your browser. Click the site
            settings icon in your browser&apos;s address bar, allow notifications for
            this site, and refresh.
          </span>
        </div>
      ) : null}

      {!supported ? (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <BellOff className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Your current browser or context does not support Service Workers and the
            Web Push API.
          </span>
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300"
              : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}
    </section>
  );
}
