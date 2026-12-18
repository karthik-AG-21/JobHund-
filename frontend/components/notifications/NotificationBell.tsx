"use client";
import { useWrite } from "@/components/app/SaveFeedback";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { Bell, CheckCheck, Loader2, Settings, Sparkles } from "lucide-react";
import { ApiError, type InAppNotification, notificationsApi } from "@/lib/api";

const POLL_INTERVAL_MS = 60_000;

export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const write = useWrite();
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<InAppNotification[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const dropdownOpen = useEffectEvent(() => open);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active: AbortController | undefined;

    function stop() {
      clearTimeout(timer);
      active?.abort();
      active = undefined;
    }

    async function poll(resuming = false) {
      if (document.visibilityState !== "visible" || active) return;
      const controller = new AbortController();
      active = controller;
      try {
        if (resuming && dropdownOpen()) {
          const res = await notificationsApi.list(1, 6, controller.signal);
          if (controller.signal.aborted) return;
          setItems(res.notifications);
          setError(null);
          setUnreadCount(res.unreadCount);
        } else {
          const res = await notificationsApi.unreadCount(controller.signal);
          if (!controller.signal.aborted) setUnreadCount(res.unreadCount);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Cannot refresh unread count.",
          );
        }
      } finally {
        if (active === controller) {
          active = undefined;
          timer = setTimeout(poll, POLL_INTERVAL_MS);
        }
      }
    }

    function visibilityChanged() {
      if (document.visibilityState !== "visible") stop();
      else if (!active) {
        clearTimeout(timer);
        void poll(true);
      }
    }

    function onRead(event: Event) {
      stop();
      if (event instanceof CustomEvent && typeof event.detail === "number") {
        setUnreadCount(event.detail);
        if (document.visibilityState === "visible") {
          timer = setTimeout(poll, POLL_INTERVAL_MS);
        }
      } else {
        void poll();
      }
    }

    window.addEventListener("jobhund-read", onRead);
    document.addEventListener("visibilitychange", visibilityChanged);
    timer = setTimeout(poll, 0);
    return () => {
      window.removeEventListener("jobhund-read", onRead);
      document.removeEventListener("visibilitychange", visibilityChanged);
      stop();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  async function loadDropdownItems() {
    setLoadingList(true);
    setError(null);
    try {
      const res = await notificationsApi.list(1, 6);
      setItems(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load notifications.",
      );
    } finally {
      setLoadingList(false);
    }
  }

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadDropdownItems();
    }
  }

  async function handleMarkRead(id: string) {
    return write.run(async () => {
      const res = await notificationsApi.markRead(id);
      setUnreadCount(res.unreadCount);
      setItems((curr) =>
        curr.map((n) =>
          n.id === id ? { ...n, readAt: res.notification.readAt } : n,
        ),
      );
      window.dispatchEvent(
        new CustomEvent("jobhund-read", { detail: res.unreadCount }),
      );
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
      window.dispatchEvent(
        new CustomEvent("jobhund-read", { detail: res.unreadCount }),
      );
    }, "Marked all as read");
  }
  async function handleOpenNotification(notif: InAppNotification) {
    if (!notif.readAt && !(await handleMarkRead(notif.id))) return;
    setOpen(false);
    router.push(notif.link || "/jobs");
  }
  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#5246E5] px-1 text-[10px] font-bold text-white shadow-xs">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="region"
          aria-label="Recent notifications"
          className="absolute right-0 z-40 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Notifications
            </span>
            <div className="flex items-center gap-2">
              {unreadCount > 0 ? (
                <button
                  type="button"
                  disabled={write.busy}
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline dark:text-indigo-300"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark all read</span>
                </button>
              ) : null}
              <Link
                href="/notifications/settings"
                onClick={() => setOpen(false)}
                aria-label="Notification settings"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <Settings className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {write.feedback}
            {loadingList ? (
              <div className="flex items-center justify-center gap-2 p-6 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading alerts…</span>
              </div>
            ) : error ? (
              <div className="p-4 text-xs text-red-600 dark:text-red-400">
                {error}
              </div>
            ) : items.length === 0 ? (
              <div className="p-6 text-center">
                <Sparkles className="mx-auto h-5 w-5 text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  No notifications yet
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Matching fresher IT jobs and reminders will appear here.
                </p>
              </div>
            ) : (
              items.map((notif) => (
                <button
                  key={notif.id}
                  type="button"
                  disabled={write.busy}
                  onClick={() => void handleOpenNotification(notif)}
                  className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 ${
                    !notif.readAt ? "bg-indigo-50/40 dark:bg-indigo-950/25" : ""
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      !notif.readAt ? "bg-[#5246E5]" : "bg-transparent"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {notif.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11.5px] text-slate-600 dark:text-slate-400">
                      {notif.message}
                    </p>
                    <p className="mt-1 text-[10.5px] text-slate-400">
                      {new Date(notif.createdAt).toLocaleString()}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs dark:border-slate-800">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="font-semibold text-[#4F46E5] hover:underline dark:text-indigo-300"
            >
              View all notifications
            </Link>
            <Link
              href="/notifications/settings"
              onClick={() => setOpen(false)}
              className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Preferences
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
