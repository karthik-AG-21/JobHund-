"use client";
import { JobCard, BackToJobs } from "@/components/jobs/JobCard";
import { ResumeSkillMatch } from "@/components/jobs/ResumeSkillMatch";
import { Spinner } from "@/components/app/SaveFeedback";
import { ApplyGateDialog } from "@/components/profile/ApplyGateDialog";

import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  ExternalLink,
  Flag,
  Info,
  Layers,
  Loader2,
  MapPin,
  RotateCcw,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  APPLICATION_STATUS_META,
  ApplyConfirmationDialog,
  formatExperienceBadge,
  formatPostedLabel,
  isAppliedOrLater,
  type PendingApplyConfirmation,
  UndoToast,
  type UndoToastState,
} from "@/components/applications/ApplicationHelpers";
import {
  ApiError,
  applicationsApi,
  type ApplicationStatus,
  type JobListing,
  jobsApi,
  type JobSource,
} from "@/lib/api";

const SOURCE_DISPLAY: Record<JobSource, string> = {
  infopark: "Infopark",
  arbeitnow: "Arbeitnow",
  greenhouse: "Greenhouse",
  remotive: "Remotive",
  lever: "Lever",
};

const PENDING_APPLY_STORAGE_KEY = "jobhund_pending_apply";

export default function JobDetailsPage() {
  const params = useParams<{ id: string }>();
  const jobId = typeof params?.id === "string" ? params.id : "";

  const [job, setJob] = useState<JobListing | null>(null);
  const [similarJobs, setSimilarJobs] = useState<JobListing[]>([]);
  const [appStatus, setAppStatus] = useState<ApplicationStatus | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [mutating, setMutating] = useState(false);

  const [reportingBroken, setReportingBroken] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  const [pendingConfirm, setPendingConfirm] =
    useState<PendingApplyConfirmation | null>(null);
  const [applyGateOpen, setApplyGateOpen] = useState(false);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const toastSeqRef = useRef(0);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;

    async function loadJob() {
      setLoading(true);
      setError(null);
      setNotFound(false);
      try {
        const res = await jobsApi.getById(jobId);
        if (cancelled) return;
        setJob(res.job);
        setSimilarJobs(res.similarJobs ?? []);

        try {
          const viewRes = await applicationsApi.recordView(jobId);
          if (!cancelled) {
            setAppStatus(viewRes.application.status);
            setSavedAt(viewRes.application.savedAt);
          }
        } catch (e) {
          if (!cancelled)
            setActionError(
              e instanceof Error
                ? e.message
                : "View could not be saved. Refresh to retry.",
            );
        }
      } catch (err) {
        if (!cancelled) {
          if (
            err instanceof ApiError &&
            (err.status === 404 || err.status === 400)
          ) {
            setNotFound(true);
          } else {
            setError(
              err instanceof ApiError
                ? err.message
                : "Failed to load job details.",
            );
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadJob();
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  const checkPendingConfirmation = useCallback(async () => {
    if (!job || pendingConfirm) return;
    try {
      const raw = window.sessionStorage.getItem(PENDING_APPLY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PendingApplyConfirmation;
      if (parsed.jobId !== job.id) return;

      const res = await applicationsApi.batchStatuses([job.id]);
      const current = res.statuses[job.id];
      if (current?.status === "apply_clicked") {
        setSavedAt(current.savedAt);
        setAppStatus("apply_clicked");
        setPendingConfirm(parsed);
      } else if (current && isAppliedOrLater(current.status)) {
        setAppStatus(current.status);
        window.sessionStorage.removeItem(PENDING_APPLY_STORAGE_KEY);
      }
    } catch (e) {
      setActionError(
        e instanceof Error
          ? e.message
          : "Could not check the pending application.",
      );
    }
  }, [job, pendingConfirm]);

  useEffect(() => {
    function handleReturn() {
      if (document.visibilityState === "visible") {
        void checkPendingConfirmation();
      }
    }
    handleReturn();
    window.addEventListener("focus", handleReturn);
    document.addEventListener("visibilitychange", handleReturn);
    return () => {
      window.removeEventListener("focus", handleReturn);
      document.removeEventListener("visibilitychange", handleReturn);
    };
  }, [checkPendingConfirmation]);

  async function handleToggleSave() {
    if (!job) return;
    if (mutating) return;
    setActionError(null);
    setMutating(true);
    try {
      if (appStatus === "saved" || !!savedAt) {
        const res = await applicationsApi.unsave(job.id);
        setAppStatus(res.application?.status ?? null);
        setSavedAt(res.application?.savedAt ?? null);
        setUndoToast({
          id: `detail-unsave-${++toastSeqRef.current}`,
          message: "Removed from Saved",
          onUndo: async () => {
            const restored = await applicationsApi.save(job.id);
            setAppStatus(restored.application.status);
            setSavedAt(restored.application.savedAt);
          },
        });
      } else {
        const res = await applicationsApi.save(job.id);
        setAppStatus(res.application.status);
        setSavedAt(res.application.savedAt);
        setUndoToast({
          id: `detail-save-${++toastSeqRef.current}`,
          message: "Saved to Application Tracker",
          onUndo: async () => {
            const restored = await applicationsApi.unsave(job.id);
            setAppStatus(restored.application?.status ?? null);
            setSavedAt(restored.application?.savedAt ?? null);
          },
        });
      }
    } catch (e) {
      setActionError(
        e instanceof Error
          ? e.message
          : "Application update failed. Try again.",
      );
    } finally {
      setMutating(false);
    }
  }

  async function handleApplyClick() {
    if (!job || mutating) return;
    setActionError(null);
    setMutating(true);
    const applyTab = window.open("about:blank", "_blank");
    if (!applyTab) {
      setActionError("Allow pop-ups to open the employer application.");
      setMutating(false);
      return;
    }
    applyTab.opener = null;
    try {
      const res = await applicationsApi.applyClick(job.id);
      setAppStatus(res.application.status);
      if (res.application.status === "apply_clicked") {
        window.sessionStorage.setItem(
          PENDING_APPLY_STORAGE_KEY,
          JSON.stringify({
            jobId: job.id,
            title: job.title,
            company: job.company,
          }),
        );
      }
      applyTab.location.href = job.applyUrl;
    } catch (e) {
      applyTab.close();
      if (e instanceof ApiError && e.code === "PROFILE_INCOMPLETE") {
        setApplyGateOpen(true);
      } else {
        setActionError(
          e instanceof Error ? e.message : "Could not start the application.",
        );
      }
    } finally {
      setMutating(false);
    }
  }

  async function continueApply() {
    if (!job || mutating) return;
    setActionError(null);
    setMutating(true);
    const applyTab = window.open("about:blank", "_blank");
    if (!applyTab) {
      setMutating(false);
      throw new Error("Allow pop-ups to open the employer application.");
    }
    applyTab.opener = null;
    try {
      const res = await applicationsApi.applyClick(job.id);
      setAppStatus(res.application.status);
      if (res.application.status === "apply_clicked") {
        window.sessionStorage.setItem(
          PENDING_APPLY_STORAGE_KEY,
          JSON.stringify({
            jobId: job.id,
            title: job.title,
            company: job.company,
          }),
        );
      }
      applyTab.location.href = job.applyUrl;
    } catch (error) {
      applyTab.close();
      throw error;
    } finally {
      setMutating(false);
    }
  }

  async function handleConfirmApplied() {
    if (!job || !pendingConfirm) return;
    const prev = appStatus ?? "apply_clicked";
    if (confirmSubmitting) return;
    setActionError(null);
    setConfirmSubmitting(true);
    try {
      const res = await applicationsApi.update(job.id, { status: "applied" });
      setAppStatus(res.application.status);
      window.sessionStorage.removeItem(PENDING_APPLY_STORAGE_KEY);
      setPendingConfirm(null);
      setUndoToast({
        id: `detail-applied-${++toastSeqRef.current}`,
        message: `Marked "${job.title}" as Applied`,
        onUndo: async () => {
          await applicationsApi.update(job.id, { status: prev });
          setAppStatus(prev);
        },
      });
    } catch (e) {
      setActionError(
        e instanceof Error
          ? e.message
          : "Could not confirm application. Try again.",
      );
    } finally {
      setConfirmSubmitting(false);
    }
  }

  async function handleNotYet() {
    if (!pendingConfirm || confirmSubmitting) return;
    const id = pendingConfirm.jobId;
    setActionError(null);
    setConfirmSubmitting(true);
    try {
      const info = (await applicationsApi.batchStatuses([id])).statuses[id];
      if (info?.status === "apply_clicked") {
        const { application } = await applicationsApi.update(id, {
          status: info.savedAt ? "saved" : "viewed",
        });
        setAppStatus(application.status);
        setSavedAt(application.savedAt);
      }
      closePrompt();
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Unable to update application. Retry.",
      );
    } finally {
      setConfirmSubmitting(false);
    }
  }
  function closePrompt() {
    window.sessionStorage.removeItem(PENDING_APPLY_STORAGE_KEY);
    setPendingConfirm(null);
  }

  async function handleMarkNotApplied() {
    if (!job) return;
    const prev = appStatus ?? "applied";
    const target: ApplicationStatus = savedAt ? "saved" : "viewed";
    if (mutating) return;
    setActionError(null);
    setMutating(true);
    try {
      const res = await applicationsApi.update(job.id, { status: target });
      setAppStatus(res.application.status);
      window.sessionStorage.removeItem(PENDING_APPLY_STORAGE_KEY);
      setUndoToast({
        id: `detail-not-applied-${++toastSeqRef.current}`,
        message: "Marked as not applied",
        onUndo: async () => {
          await applicationsApi.update(job.id, { status: prev });
          setAppStatus(prev);
        },
      });
    } catch (e) {
      setActionError(
        e instanceof Error
          ? e.message
          : "Application update failed. Try again.",
      );
    } finally {
      setMutating(false);
    }
  }

  async function handleReportBroken() {
    if (!job) return;
    setReportingBroken(true);
    setReportFeedback(null);
    try {
      const res = await jobsApi.reportBrokenLink(job.id);
      setReportFeedback(res.message);
    } catch (err) {
      setReportFeedback(
        err instanceof ApiError ? err.message : "Could not submit report.",
      );
    } finally {
      setReportingBroken(false);
    }
  }

  const expBadge = job
    ? formatExperienceBadge(
        job.minExperience,
        job.maxExperience,
        job.fresherFriendly,
      )
    : null;
  const showMarkNotApplied =
    appStatus === "apply_clicked" || isAppliedOrLater(appStatus);
  const isLinkDead =
    job?.linkStatus === "broken" || job?.linkStatus === "expired";

  return (
    <div className="space-y-5">
      {actionError && (
        <p role="alert" className="text-red-500">
          {actionError}
        </p>
      )}
      <div>
        <BackToJobs className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-[#4F46E5] dark:text-slate-400 dark:hover:text-indigo-300">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to all jobs</span>
        </BackToJobs>
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading job details…</span>
          </div>
        </div>
      ) : notFound ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
          <h1 className="mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">
            Job not found or removed
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            This job posting may have been removed, expired, or filtered out
            during cleanup.
          </p>
          <Link
            href="/jobs"
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#5246E5] px-5 text-xs font-semibold text-white hover:bg-[#4338CA]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Jobs Page</span>
          </Link>
        </div>
      ) : error || !job ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {error ?? "Job not found."}
        </div>
      ) : (
        <>
          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-5 border-b border-slate-100 pb-6 sm:flex-row sm:items-start sm:justify-between dark:border-slate-800">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#4F46E5] dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {SOURCE_DISPLAY[job.source]}
                  </span>
                  {job.workMode !== "unknown" ? (
                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {job.workMode === "onsite" ? "On-site" : job.workMode}
                      {job.fieldProvenance?.workMode === "estimated"
                        ? " (Estimated)"
                        : ""}
                    </span>
                  ) : null}
                  {job.employmentType ? (
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {job.employmentType}
                      {job.fieldProvenance?.employmentType === "estimated"
                        ? " (Estimated)"
                        : ""}
                    </span>
                  ) : null}
                  {expBadge ? (
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {expBadge}
                      {job.fieldProvenance?.experience === "estimated"
                        ? " (Estimated)"
                        : ""}
                    </span>
                  ) : null}
                  {job.experienceTier === "stretch" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      <Sparkles className="h-3 w-3" />
                      Stretch role
                    </span>
                  ) : null}
                  {appStatus ? (
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        APPLICATION_STATUS_META[appStatus].badgeClass
                      }`}
                    >
                      {APPLICATION_STATUS_META[appStatus].label}
                    </span>
                  ) : null}
                </div>

                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {job.title}
                </h1>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600 dark:text-slate-400">
                  {job.company ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="h-4 w-4 text-slate-400" />
                      <span>{job.company}</span>
                    </span>
                  ) : null}
                  {job.location ? (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-slate-400" />
                      <span>{job.location}</span>
                    </span>
                  ) : null}
                  {job.category ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="h-4 w-4 text-slate-400" />
                      <span>
                        {job.category}
                        {job.fieldProvenance?.category === "estimated"
                          ? " (Estimated)"
                          : ""}
                      </span>
                    </span>
                  ) : null}
                  {job.salary ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                      <Wallet className="h-4 w-4" />
                      <span>
                        {job.salary}
                        {job.fieldProvenance?.salary === "estimated"
                          ? " (Estimated)"
                          : ""}
                      </span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleToggleSave()}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-4 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    appStatus === "saved" || !!savedAt
                      ? "border-indigo-200 bg-indigo-50 text-[#4F46E5] dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  {appStatus === "saved" || !!savedAt ? (
                    <BookmarkCheck className="h-4 w-4" />
                  ) : (
                    <Bookmark className="h-4 w-4" />
                  )}
                  {mutating && <Spinner />}
                  <span>
                    {appStatus === "saved" || !!savedAt ? "Saved" : "Save"}
                  </span>
                </button>

                {showMarkNotApplied ? (
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void handleMarkNotApplied()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Mark as not applied</span>
                  </button>
                ) : null}

                {isLinkDead ? (
                  <span
                    aria-disabled="true"
                    className="inline-flex h-10 cursor-not-allowed items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    <span>Posting no longer available</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void handleApplyClick()}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#5246E5] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#4338CA]"
                  >
                    <span>
                      {!job.applyLinkSpecific
                        ? "Visit company careers page"
                        : job.hasRealDescription
                          ? job.source === "remotive"
                            ? "Apply on Remotive"
                            : `Apply via ${SOURCE_DISPLAY[job.source]}`
                          : "View original posting"}
                    </span>
                    <ExternalLink className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-5">
              <ResumeSkillMatch key={job.id} jobId={job.id} />
            </div>

            {job.experienceTier === "stretch" ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Stretch role:</strong> This position typically asks
                  for 2–5 years of experience.
                </span>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <span className="inline-flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-indigo-400" />
                <span>
                  Applying opens the original employer listing in a new tab.
                  When you return here, confirm if you submitted your
                  application to track it.
                </span>
              </span>

              <button
                type="button"
                disabled={reportingBroken}
                onClick={() => void handleReportBroken()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Flag className="h-3 w-3" />
                <span>
                  {reportingBroken ? "Reporting…" : "Report broken link"}
                </span>
              </button>
            </div>

            {reportFeedback ? (
              <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {reportFeedback}
              </p>
            ) : null}

            <div className="mt-5 flex flex-wrap gap-6 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                <span>
                  {formatPostedLabel(
                    job.postedDate ?? job.publishedAt ?? job.fetchedAt,
                  )}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5" />
                <span>
                  Source: {SOURCE_DISPLAY[job.source]} (ID: {job.externalId})
                </span>
              </span>
            </div>

            {job.skills.length > 0 ? (
              <div className="mt-6">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Skills &amp; Tags
                </h2>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {job.skills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-6 border-t border-slate-100 pt-6 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Job Description
              </h2>
              {job.hasRealDescription && job.rawDescription ? (
                <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {job.rawDescription}
                </div>
              ) : (
                <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    The employer&apos;s full description isn&apos;t available
                    here.
                  </p>
                  {job.structuredSummary && job.structuredSummary.length > 0 ? (
                    <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-slate-300">
                      {job.structuredSummary.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                  {!isLinkDead ? (
                    <div>
                      <button
                        disabled={mutating}
                        onClick={() => void handleApplyClick()}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] hover:underline dark:text-indigo-300"
                      >
                        <span>
                          {job.applyLinkSpecific
                            ? "View original posting"
                            : "Visit company careers page"}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </article>

          {isLinkDead && similarJobs.length > 0 ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Similar Active IT Jobs
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {similarJobs.map((sim) => (
                  <JobCard
                    job={sim}
                    key={sim.id}
                    className="rounded-xl border border-slate-200 p-3.5 transition-colors hover:border-indigo-300 dark:border-slate-800"
                  >
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {sim.title}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      {sim.company || "Company"}
                      {sim.location ? ` · ${sim.location}` : ""}
                    </p>
                  </JobCard>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      <ApplyConfirmationDialog
        pending={pendingConfirm}
        submitting={confirmSubmitting}
        onConfirmApplied={() => void handleConfirmApplied()}
        onAppliedEarlier={() => void handleConfirmApplied()}
        error={actionError}
        onClose={closePrompt}
        onNotYet={() => void handleNotYet()}
      />

      <ApplyGateDialog
        open={applyGateOpen}
        onClose={() => setApplyGateOpen(false)}
        onContinue={continueApply}
      />

      <UndoToast toast={undoToast} onDismiss={() => setUndoToast(null)} />
    </div>
  );
}
