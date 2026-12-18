"use client";
import { useWrite } from "@/components/app/SaveFeedback";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Settings,
} from "lucide-react";
import { ApiError, type InAppNotification, notificationsApi } from "@/lib/api";

export default function NotificationsPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<InAppNotification[]>([]);
  const write = useWrite();
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [hasPrev, setHasPrev] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await notificationsApi.list(page, 15);
        if (cancelled) return;
        setItems(res.notifications);
        setUnreadCount(res.unreadCount);
        setTotalPages(res.pagination.totalPages);
        setHasPrev(res.pagination.hasPrev);
        setHasNext(res.pagination.hasNext);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load notifications.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [page, reloadTick]);

  async function handleMarkRead(id: string) {
    return write.run(async () => {
      const res = await notificationsApi.markRead(id);
      setUnreadCount(res.unreadCount);
      setItems((curr) =>
        curr.map((n) =>
          n.id === id ? { ...n, readAt: res.notification.readAt } : n,
        ),
      );
      window.dispatchEvent(new CustomEvent("jobhund-read", { detail: res.unreadCount }));
    }, "Marked as read");
  }
  async function handleMarkAllRead() {
    await write.run(async () => {
      const res = await notificationsApi.markAllRead();
      setUnreadCount(res.unreadCount);
      setItems((curr) =>
        curr.map((n) => ({
          ...n,
          readAt: n.readAt ?? new Date().toISOString(),
        })),
      );
      window.dispatchEvent(new CustomEvent("jobhund-read", { detail: res.unreadCount }));
    }, "Marked all as read");
  }
  async function handleOpenNotification(notif: InAppNotification) {
    if (!notif.readAt && !(await handleMarkRead(notif.id))) return;

    router.push(notif.link || "/jobs");
  }
  return (
    <div className="space-y-6">
      {write.feedback}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Grouped new-job alerts and application follow-up reminders (
            {unreadCount} unread).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 ? (
            <button
              type="button"
              disabled={write.busy}
              onClick={() => void handleMarkAllRead()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Mark all read</span>
            </button>
          ) : null}

          <Link
            href="/notifications/settings"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#4338CA]"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Notification Settings</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs dark:border-red-900 dark:bg-slate-900">
          <AlertCircle className="mx-auto h-8 w-8 text-red-500" />
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {error}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setReloadTick((t) => t + 1);
            }}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300">
            <Bell className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-slate-100">
            No notifications yet
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Customize your categories, skills, and experience tiers in Settings
            to get grouped alerts whenever matching IT jobs arrive.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Link
              href="/notifications/settings"
              className="inline-flex h-9 items-center rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA]"
            >
              Configure Preferences
            </Link>
            <Link
              href="/jobs"
              className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Browse Jobs
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((notif) => (
            <article
              key={notif.id}
              className={`rounded-2xl border p-5 shadow-xs transition-colors ${
                notif.readAt
                  ? "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  : "border-indigo-200 bg-indigo-50/40 dark:border-indigo-800 dark:bg-indigo-950/30"
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {notif.type.replace("_", " ")}
                    </span>
                    {!notif.readAt ? (
                      <span className="rounded-full bg-[#5246E5] px-2 py-0.5 text-[10.5px] font-semibold text-white">
                        Unread
                      </span>
                    ) : null}
                    <span className="text-xs text-slate-400">
                      {new Date(notif.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {notif.title}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {notif.message}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {!notif.readAt ? (
                    <button
                      type="button"
                      disabled={write.busy}
                      onClick={() => void handleMarkRead(notif.id)}
                      className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Mark read</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={write.busy}
                    onClick={() => void handleOpenNotification(notif)}
                    className="inline-flex h-9 items-center rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA]"
                  >
                    View Matching Jobs
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-between pt-1">
          <p className="text-xs text-slate-500">
            Page {page} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasPrev || loading}
              onClick={() => {
                setLoading(true);
                setPage((p) => Math.max(1, p - 1));
              }}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ChevronLeft className="h-3.5 w-3.5" />
              )}
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={!hasNext || loading}
              onClick={() => {
                setLoading(true);
                setPage((p) => p + 1);
              }}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
