"use client";

import { Spinner } from "@/components/app/SaveFeedback";
import React, { useEffect } from "react";
import { CheckCircle2, RotateCcw, X } from "lucide-react";
import type { ApplicationStatus } from "@/lib/api";

export const APPLICATION_STATUS_META: Record<
  ApplicationStatus,
  { label: string; badgeClass: string }
> = {
  viewed: {
    label: "Viewed",
    badgeClass:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
  saved: {
    label: "Saved",
    badgeClass:
      "border-indigo-200 bg-indigo-50 text-[#4F46E5] dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300",
  },
  apply_clicked: {
    label: "Apply clicked",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  applied: {
    label: "Applied",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  interview: {
    label: "Interviewing",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300",
  },
  offer: {
    label: "Offer",
    badgeClass:
      "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300",
  },
  rejected: {
    label: "Rejected",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  },
};

export function formatPostedLabel(isoDate: string | null | undefined): string {
  if (!isoDate) return "Posted recently";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Posted recently";

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const startOfPosted = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate(),
  ).getTime();

  const diffDays = Math.round(
    (startOfToday - startOfPosted) / (24 * 60 * 60 * 1000),
  );
  if (diffDays <= 0) return "Posted today";
  if (diffDays === 1) return "Yesterday";
  return `${diffDays} days ago`;
}

export function formatExperienceBadge(
  minExperience?: number | null,
  maxExperience?: number | null,
  fresherFriendly?: boolean,
): string | null {
  if (typeof minExperience === "number" && typeof maxExperience === "number") {
    if (minExperience === 0 && maxExperience <= 1) return "Fresher (0–1 yr)";
    return `${minExperience}–${maxExperience} yrs`;
  }
  if (typeof minExperience === "number") {
    if (minExperience === 0) return "Fresher (0+ yrs)";
    return `${minExperience}+ yrs`;
  }
  if (fresherFriendly) return "Entry Level";
  return null;
}

export function isAppliedOrLater(status?: ApplicationStatus | null): boolean {
  return (
    status === "applied" ||
    status === "interview" ||
    status === "offer" ||
    status === "rejected"
  );
}

export interface PendingApplyConfirmation {
  jobId: string;
  title: string;
  company: string | null;
}

export function ApplyConfirmationDialog({
  pending,
  submitting,
  onConfirmApplied,
  onNotYet,
  onClose,
  error,
  onAppliedEarlier,
}: {
  pending: PendingApplyConfirmation | null;
  submitting: boolean;
  onConfirmApplied: () => void;
  onNotYet: () => void;
  onClose: () => void;
  error?: string | null;
  onAppliedEarlier: () => void;
}) {
  if (!pending) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-confirm-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/70 dark:text-indigo-300">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2
          id="apply-confirm-title"
          className="mt-4 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100"
        >
          Did you apply to {pending.title} at{" "}
          {pending.company || "this company"}?
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Because applications are completed on the company&apos;s external
          site, confirm your progress here so your Application Tracker stays
          accurate.
        </p>

        {error && (
          <p role="alert" className="mt-3 text-red-500">
            {error}
          </p>
        )}
        {submitting && <Spinner />}
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirmApplied}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4338CA] disabled:opacity-60"
          >
            Yes, I applied
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onAppliedEarlier}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-xs font-semibold text-[#4F46E5] transition-colors hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950"
          >
            I applied earlier
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onNotYet}
            className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Not yet
          </button>
        </div>
      </div>
    </div>
  );
}

export interface UndoToastState {
  id: string;
  message: string;
  onUndo: () => Promise<void> | void;
}

export function UndoToast({
  toast,
  onDismiss,
}: {
  toast: UndoToastState | null;
  onDismiss: () => void;
}) {
  const [running, run] = React.useState("");
  const [error, fail] = React.useState<{ id: string; message: string }>();
  const busy = !!running;
  const failure = toast?.id === error?.id ? error?.message : undefined;
  useEffect(() => {
    if (!toast || busy || failure) return;
    const timer = setTimeout(onDismiss, 6000);
    return () => clearTimeout(timer);
  }, [toast, onDismiss, busy, failure]);
  const latest = React.useRef(toast);
  useEffect(() => {
    latest.current = toast;
  }, [toast]);
  if (!toast) return null;
  async function undo(current: UndoToastState) {
    run(current.id);
    try {
      await current.onUndo();
      if (latest.current?.id === current.id) onDismiss();
    } catch (e) {
      fail({
        id: current.id,
        message: e instanceof Error ? e.message : "Undo failed. Please retry.",
      });
    } finally {
      run("");
    }
  }
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
    >
      <span>{failure || toast.message}</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void undo(toast)}
        className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-400"
      >
        <RotateCcw className="h-3 w-3" />
        <span>{busy ? <Spinner /> : failure ? "Retry" : "Undo"}</span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="rounded p-0.5 text-slate-400 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
