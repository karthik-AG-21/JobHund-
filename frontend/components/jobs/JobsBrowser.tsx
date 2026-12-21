"use client";

import { JobCard, useJobsScroll } from "./JobCard";
import { Spinner } from "@/components/app/SaveFeedback";
import { loadProfile, Matches, type Data as ProfileData } from "@/components/profile/Matches";
import { ApplyGateDialog } from "@/components/profile/ApplyGateDialog";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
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
import { AdminSyncPanel } from "@/components/jobs/AdminSyncPanel";
import { NotificationControls } from "@/components/notifications/NotificationControls";
import {
  ApiError,
  APP_NAME,
  applicationsApi,
  type ApplicationStatus,
  type ListingApplication,
  type AuthUser,
  type JobListing,
  jobsApi,
  type JobSource,
  type JobsListResponse,
  type WorkMode,
} from "@/lib/api";

const SOURCE_DISPLAY: Record<JobSource, string> = {
  infopark: "Infopark",
  arbeitnow: "Arbeitnow",
  greenhouse: "Greenhouse",
  remotive: "Remotive",
  lever: "Lever",
};

const SOURCE_BADGE_STYLES: Record<JobSource, string> = {
  infopark:
    "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
  arbeitnow:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  greenhouse:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  remotive:
    "bg-indigo-50 text-[#4F46E5] border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800",
  lever:
    "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800",
};

const MODE_DISPLAY: Record<WorkMode, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
  unknown: "Flexible",
};

const PENDING_APPLY_STORAGE_KEY = "jobhund_pending_apply";

function buildSnippet(job: JobListing): string {
  const parts = [job.company, job.location].filter(Boolean).join(" · ");
  if (!job.hasRealDescription) {
    const summaryText =
      job.structuredSummary.length > 0
        ? job.structuredSummary.join(" ")
        : "The employer's full description isn't available here.";
    return parts ? `${parts} — ${summaryText}` : summaryText;
  }
  const desc = job.rawDescription
    ? job.rawDescription.replace(/\s+/g, " ").trim().slice(0, 145)
    : "";
  if (parts && desc) {
    return `${parts} — ${desc}${job.rawDescription && job.rawDescription.length > 145 ? "…" : ""}`;
  }
  return parts || desc || "View full job details and application link.";
}

function JobsBrowserInner({ user }: { user: AuthUser }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const jobIdsFilter = searchParams.get("jobIds") ?? "";

  const [searchInput, setSearchInput] = useState(
    searchParams.get("search") ?? "",
  );
  const [debouncedSearch, setDebouncedSearch] = useState(
    searchParams.get("search") ?? "",
  );
  const [source, setSource] = useState(searchParams.get("source") ?? "all");
  const [mode, setMode] = useState(searchParams.get("mode") ?? "all");
  const [category, setCategory] = useState(
    searchParams.get("category") ?? "all",
  );
  const [location, setLocation] = useState(
    searchParams.get("location") ?? "all",
  );
  const [employmentType, setEmploymentType] = useState(
    searchParams.get("employmentType") ?? "all",
  );
  const [experience, setExperience] = useState(
    searchParams.get("experience") ?? "all",
  );
  const [hideMinimalWithoutLink, setHideMinimalWithoutLink] = useState(
    searchParams.get("hideMinimalWithoutLink") === "true",
  );
  const [showBrokenLinks, setShowBrokenLinks] = useState(
    searchParams.get("showBrokenLinks") === "true",
  );
  const [posted, setPosted] = useState(searchParams.get("posted") ?? "any");
  const [sort, setSort] = useState<"newest" | "oldest">(
    searchParams.get("sort") === "oldest" ? "oldest" : "newest",
  );
  const [appStatus, setAppStatus] = useState<"all" | "not_applied" | "applied">(
    searchParams.get("appStatus") === "applied"
      ? "applied"
      : searchParams.get("appStatus") === "not_applied"
        ? "not_applied"
        : "all",
  );
  const [page, setPage] = useState(() => {
    const n = Number(searchParams.get("page"));
    return Number.isSafeInteger(n) && n > 0 ? n : 1;
  });

  const [data, setData] = useState<JobsListResponse | null>(null);
  const [statusMap, setStatusMap] = useState<
    Record<string, ListingApplication>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [pendingConfirm, setPendingConfirm] =
    useState<PendingApplyConfirmation | null>(null);
  const [applyGateJob, setApplyGateJob] = useState<JobListing | null>(null);
  const [profileReadiness, setProfileReadiness] = useState<ProfileData | null>(null);
  const [profileReadinessError, setProfileReadinessError] = useState("");
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const toastSeqRef = useRef(0);
  const visitedMarkedRef = useRef(false);

  useJobsScroll(!loading && !!data);
  useEffect(() => {
    let cancelled = false;
    loadProfile()
      .then((profile) => {
        if (!cancelled) {
          setProfileReadiness(profile);
          setProfileReadinessError("");
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setProfileReadinessError(
            error instanceof Error
              ? error.message
              : "Could not check the profile requirements.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    const url = new URL(window.location.href);
    const filters = {
      search: debouncedSearch,
      source,
      mode,
      category,
      location,
      employmentType,
      experience,
      hideMinimalWithoutLink,
      showBrokenLinks,
      posted,
      sort,
      appStatus,
      page,
    };
    const defaults = {
      search: "",
      source: "all",
      mode: "all",
      category: "all",
      location: "all",
      employmentType: "all",
      experience: "all",
      hideMinimalWithoutLink: false,
      showBrokenLinks: false,
      posted: "any",
      sort: "newest",
      appStatus: "all",
      page: 1,
    };
    for (const key of Object.keys(filters) as (keyof typeof filters)[]) {
      if (url.searchParams.get(key) === String(filters[key])) continue;
      if (filters[key] === defaults[key]) url.searchParams.delete(key);
      else url.searchParams.set(key, String(filters[key]));
    }
    url.searchParams.delete("includeStretch");
    if (url.href !== window.location.href)
      window.history.replaceState(null, "", url);
  }, [
    debouncedSearch,
    source,
    mode,
    category,
    location,
    employmentType,
    experience,
    hideMinimalWithoutLink,
    showBrokenLinks,
    posted,
    sort,
    appStatus,
    page,
  ]);

  useEffect(() => {
    if (searchInput === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await jobsApi.list({
          page,
          limit: 10,
          search: debouncedSearch,
          source,
          mode,
          category,
          location,
          employmentType,
          experience,
          hideMinimalWithoutLink,
          showBrokenLinks,
          posted,
          sort,
          appStatus,
          jobIds: jobIdsFilter,
        });
        if (cancelled) return;
        setData(response);
        const statuses: Record<string, ListingApplication> = {};
        for (const job of response.jobs) {
          if (job.application) statuses[job.id] = job.application;
        }
        setStatusMap(statuses);
        setError(null);

        if (!visitedMarkedRef.current) {
          visitedMarkedRef.current = true;
          void jobsApi.markVisited().catch((e) => {
            visitedMarkedRef.current = false;
            setActionError(
              e instanceof Error
                ? e.message
                : "Last visit could not be saved. Refresh to retry.",
            );
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load jobs right now. Please try again.",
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
  }, [
    page,
    debouncedSearch,
    source,
    mode,
    category,
    location,
    employmentType,
    experience,
    hideMinimalWithoutLink,
    showBrokenLinks,
    posted,
    sort,
    appStatus,
    jobIdsFilter,
    reloadKey,
  ]);

  const checkPendingConfirmation = useCallback(async () => {
    if (pendingConfirm) return;
    try {
      const raw = window.sessionStorage.getItem(PENDING_APPLY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PendingApplyConfirmation;
      if (!parsed?.jobId) return;

      const res = await applicationsApi.batchStatuses([parsed.jobId]);
      const current = res.statuses[parsed.jobId];
      if (current?.status === "apply_clicked") {
        setStatusMap((prev) => ({ ...prev, [parsed.jobId]: current }));
        setPendingConfirm(parsed);
      } else if (current && isAppliedOrLater(current.status)) {
        window.sessionStorage.removeItem(PENDING_APPLY_STORAGE_KEY);
      }
    } catch (e) {
      setActionError(
        e instanceof Error
          ? e.message
          : "Could not check the pending application.",
      );
    }
  }, [pendingConfirm]);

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

  const handleRefreshAfterSync = useCallback(() => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  }, []);

  function updateLocalStatus(
    jobId: string,
    status: ApplicationStatus | null,
    savedAt?: string | null,
  ) {
    setStatusMap((prev) => {
      const copy = { ...prev };
      if (!status) {
        delete copy[jobId];
      } else {
        copy[jobId] = {
          status,
          savedAt: savedAt === undefined ? copy[jobId]?.savedAt ?? null : savedAt,
        };
      }
      return copy;
    });
  }

  async function handleToggleSave(job: JobListing) {
    const prevStatus = statusMap[job.id]?.status ?? null;
    const isCurrentlySaved =
      prevStatus === "saved" || !!statusMap[job.id]?.savedAt;

    if (busyJobId) return;
    setBusyJobId(job.id);
    setActionError(null);
    try {
      if (isCurrentlySaved) {
        const res = await applicationsApi.unsave(job.id);
        const nextStatus = res.application?.status ?? null;
        updateLocalStatus(job.id, nextStatus, res.application?.savedAt ?? null);
        setUndoToast({
          id: `${job.id}-unsave-${++toastSeqRef.current}`,
          message: "Removed from Saved",
          onUndo: async () => {
            const restored = await applicationsApi.save(job.id);
            updateLocalStatus(
              job.id,
              restored.application.status,
              restored.application.savedAt,
            );
          },
        });
      } else {
        const res = await applicationsApi.save(job.id);
        updateLocalStatus(
          job.id,
          res.application.status,
          res.application.savedAt,
        );
        setUndoToast({
          id: `${job.id}-save-${++toastSeqRef.current}`,
          message: "Saved to Application Tracker",
          onUndo: async () => {
            const restored = await applicationsApi.unsave(job.id);
            updateLocalStatus(
              job.id,
              restored.application?.status ?? null,
              restored.application?.savedAt ?? null,
            );
          },
        });
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Could not update saved status.",
      );
    } finally {
      setBusyJobId(null);
    }
  }

  async function applyToJob(job: JobListing) {
    const applyTab = window.open("about:blank", "_blank");
    if (!applyTab) {
      throw new Error("Allow pop-ups to open the employer application.");
    }
    applyTab.opener = null;
    try {
      const res = await applicationsApi.applyClick(job.id);
      updateLocalStatus(
        job.id,
        res.application.status,
        res.application.savedAt,
      );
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
    }
  }

  async function handleApplyClick(job: JobListing) {
    if (busyJobId) return;
    setBusyJobId(job.id);
    setActionError(null);
    try {
      await applyToJob(job);
    } catch (error) {
      if (error instanceof ApiError && error.code === "PROFILE_INCOMPLETE") {
        setApplyGateJob(job);
      } else {
        setActionError(
          error instanceof Error
            ? error.message
            : "Could not start the application.",
        );
      }
    } finally {
      setBusyJobId(null);
    }
  }

  async function continueApply() {
    if (!applyGateJob || busyJobId) return;
    const target = applyGateJob;
    setBusyJobId(target.id);
    setActionError(null);
    try {
      await applyToJob(target);
      setApplyGateJob(null);
    } finally {
      setBusyJobId(null);
    }
  }

  async function handleConfirmApplied() {
    if (!pendingConfirm) return;
    const target = pendingConfirm;
    const prevStatus = statusMap[target.jobId]?.status ?? "apply_clicked";

    if (confirmSubmitting) return;
    setActionError(null);
    setConfirmSubmitting(true);
    try {
      const res = await applicationsApi.update(target.jobId, {
        status: "applied",
      });
      updateLocalStatus(target.jobId, res.application.status);
      window.sessionStorage.removeItem(PENDING_APPLY_STORAGE_KEY);
      setPendingConfirm(null);
      if (appStatus === "not_applied") {
        setReloadKey((k) => k + 1);
      }
      setUndoToast({
        id: `${target.jobId}-applied-${++toastSeqRef.current}`,
        message: `Marked "${target.title}" as Applied`,
        onUndo: async () => {
          await applicationsApi.update(target.jobId, { status: prevStatus });
          updateLocalStatus(target.jobId, prevStatus);
        },
      });
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Could not mark job as applied.",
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
        updateLocalStatus(id, application.status, application.savedAt);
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

  async function handleMarkNotApplied(job: JobListing) {
    const prevStatus = statusMap[job.id]?.status ?? "applied";
    const fallbackStatus: ApplicationStatus = statusMap[job.id]?.savedAt
      ? "saved"
      : "viewed";

    if (busyJobId) return;
    setBusyJobId(job.id);
    setActionError(null);
    try {
      const res = await applicationsApi.update(job.id, {
        status: fallbackStatus,
      });
      updateLocalStatus(
        job.id,
        res.application.status,
        res.application.savedAt,
      );
      window.sessionStorage.removeItem(PENDING_APPLY_STORAGE_KEY);
      if (appStatus === "applied") {
        setReloadKey((k) => k + 1);
      }
      setUndoToast({
        id: `${job.id}-not-applied-${++toastSeqRef.current}`,
        message: "Marked as not applied",
        onUndo: async () => {
          await applicationsApi.update(job.id, { status: prevStatus });
          updateLocalStatus(job.id, prevStatus);
        },
      });
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not update status.",
      );
    } finally {
      setBusyJobId(null);
    }
  }

  const hasActiveFilters = Boolean(
    searchInput ||
    source !== "all" ||
    mode !== "all" ||
    category !== "all" ||
    location !== "all" ||
    employmentType !== "all" ||
    experience !== "all" ||
    hideMinimalWithoutLink ||
    showBrokenLinks ||
    posted !== "any" ||
    sort !== "newest" ||
    appStatus !== "all" ||
    jobIdsFilter,
  );

  function resetAllFilters() {
    setLoading(true);
    setSearchInput("");
    setDebouncedSearch("");
    setSource("all");
    setMode("all");
    setCategory("all");
    setLocation("all");
    setEmploymentType("all");
    setExperience("all");
    setHideMinimalWithoutLink(false);
    setShowBrokenLinks(false);
    setPosted("any");
    setSort("newest");
    setAppStatus("all");
    if (jobIdsFilter) {
      router.replace("/jobs");
    }
    setPage(1);
  }

  const pagination = data?.pagination ?? {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
    hasPrev: false,
    hasNext: false,
  };

  const facets = data?.facets ?? {
    categories: [],
    sources: [],
    modes: [],
    locations: [],
    employmentTypes: [],
    experienceOptions: [],
  };

  const previousVisitMs = data?.meta.previousJobsVisitAt
    ? new Date(data.meta.previousJobsVisitAt).getTime()
    : null;

  const jobs = data?.jobs ?? [];
  const startItem =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endItem = Math.min(
    pagination.total,
    pagination.page * pagination.limit,
  );

  return (
    <div className="space-y-6">
      {profileReadiness && (
        <Matches data={profileReadiness} showCompletion />
      )}
      {!profileReadiness && profileReadinessError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <span>{profileReadinessError}</span>{" "}
          <button
            type="button"
            onClick={() => {
              setProfileReadinessError("");
              void loadProfile()
                .then(setProfileReadiness)
                .catch((error) =>
                  setProfileReadinessError(
                    error instanceof Error
                      ? error.message
                      : "Could not check the profile requirements.",
                  ),
                );
            }}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      ) : null}
      {profileReadiness && !profileReadiness.canApply ? (
        <aside
          aria-label="Required to apply"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="font-semibold">Complete these 3 items to apply</p>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            {profileReadiness.required
              .filter((item) => !item.complete)
              .map((item) => (
                <li key={item.id}>
                  <Link prefetch={false} className="underline" href={`/profile#${item.id}`}>
                    {item.label}
                  </Link>
                </li>
              ))}
          </ul>
        </aside>
      ) : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Jobs
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Fresher, Entry, and Stretch IT roles aggregated daily
            with verified descriptions and links.
          </p>
        </div>

        <NotificationControls variant="compact" />
      </div>

      {user.role === "admin" ? (
        <AdminSyncPanel onSynced={handleRefreshAfterSync} />
      ) : null}

      {jobIdsFilter ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-medium text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200">
          <span>Showing new matching jobs from your notification alert.</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              router.replace("/jobs");
            }}
            className="font-semibold underline underline-offset-2"
          >
            Show all jobs
          </button>
        </div>
      ) : null}

      <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/60 px-4 py-2.5 text-xs text-slate-700 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#4F46E5] dark:text-indigo-400" />
        <span>
          Applying opens the original company posting in a new tab. When you
          return to {APP_NAME}, confirm whether you applied so your{" "}
          <Link
            prefetch={false}
            href="/tracker"
            className="font-semibold text-[#4F46E5] underline underline-offset-2 dark:text-indigo-300"
          >
            Application Tracker
          </Link>{" "}
          stays accurate.
        </span>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search IT title, company, or stack..."
              aria-label="Search jobs"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={category}
              onChange={(e) => {
                setLoading(true);
                setCategory(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by IT category"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All IT Categories</option>
              {facets.categories.map((cat) => (
                <option key={cat.name} value={cat.name}>
                  {cat.name} ({cat.count.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={experience}
              onChange={(e) => {
                setLoading(true);
                setExperience(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by experience tier"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Experience Tiers</option>
              {facets.experienceOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} ({opt.count.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={posted}
              onChange={(e) => {
                setLoading(true);
                setPosted(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by posted date"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="any">Any time</option>
              <option value="24h">Last 24 hours</option>
              <option value="3d">Last 3 days</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-2">
            <select
              value={appStatus}
              onChange={(e) => {
                setLoading(true);
                setAppStatus(
                  e.target.value as "all" | "not_applied" | "applied",
                );
                setPage(1);
              }}
              aria-label="Filter by application status"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Jobs</option>
              <option value="not_applied">Not applied</option>
              <option value="applied">Applied</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={mode}
              onChange={(e) => {
                setLoading(true);
                setMode(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by work mode"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Modes</option>
              {facets.modes.map((m) => (
                <option key={m} value={m}>
                  {MODE_DISPLAY[m]}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={source}
              onChange={(e) => {
                setLoading(true);
                setSource(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by source"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Sources</option>
              {facets.sources.map((src) => (
                <option key={src} value={src}>
                  {SOURCE_DISPLAY[src]}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={location}
              onChange={(e) => {
                setLoading(true);
                setLocation(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by location"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Locations</option>
              {facets.locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={employmentType}
              onChange={(e) => {
                setLoading(true);
                setEmploymentType(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by job type"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Types</option>
              {facets.employmentTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex items-center gap-2">
            <select
              value={sort}
              onChange={(e) => {
                setLoading(true);
                setSort(e.target.value as "newest" | "oldest");
                setPage(1);
              }}
              aria-label="Sort jobs"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetAllFilters}
                aria-label="Reset all filters"
                className="inline-flex h-10 shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Reset
              </button>
            ) : null}
          </div>
        </div>

        {/* Toggle settings row */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={hideMinimalWithoutLink}
              onChange={(e) => {
                setLoading(true);
                setHideMinimalWithoutLink(e.target.checked);
                setPage(1);
              }}
              className="h-3.5 w-3.5 rounded accent-[#5246E5]"
            />
            <span>Hide minimal jobs with no direct link</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showBrokenLinks}
              onChange={(e) => {
                setLoading(true);
                setShowBrokenLinks(e.target.checked);
                setPage(1);
              }}
              className="h-3.5 w-3.5 rounded accent-[#5246E5]"
            />
            <span>Show expired / broken postings</span>
          </label>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:text-slate-400">
          <span>
            Showing{" "}
            <strong className="font-semibold text-slate-700 dark:text-slate-200">
              {startItem}–{endItem}
            </strong>{" "}
            of{" "}
            <strong className="font-semibold text-slate-700 dark:text-slate-200">
              {pagination.total.toLocaleString()}
            </strong>{" "}
            matching IT jobs
          </span>
          <span>
            Synced daily 6:00 AM IST
            {facets.sources.length > 0
              ? ` · ${facets.sources.map((s) => SOURCE_DISPLAY[s]).join(" · ")}`
              : ""}
            {data?.meta.lastSyncedAt
              ? ` · Updated ${formatPostedLabel(data.meta.lastSyncedAt)}`
              : ""}
          </span>
        </div>
      </section>

      {error || actionError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {error ?? actionError}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No matching IT jobs found
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Try widening your date range or resetting filters.
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-4 inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Reset Filters
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => {
            const appInfo = statusMap[job.id];
            const currentStatus = appInfo?.status ?? null;
            const isSaved = currentStatus === "saved" || !!appInfo?.savedAt;
            const expBadge = formatExperienceBadge(
              job.minExperience,
              job.maxExperience,
              job.fresherFriendly,
            );
            const showMarkNotApplied =
              currentStatus === "apply_clicked" ||
              isAppliedOrLater(currentStatus);
            const isLinkDead =
              job.linkStatus === "broken" || job.linkStatus === "expired";
            const postedMs = job.postedDate
              ? new Date(job.postedDate).getTime()
              : 0;
            const isNewSinceVisit =
              previousVisitMs !== null && postedMs > previousVisitMs;

            return (
              <JobCard
                key={job.id}
                job={job}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                badges={
                  <div className="flex flex-wrap items-center gap-2 text-xs [&>span:not(:last-child)]:relative [&>span:not(:last-child)]:z-[1] [&>span:not(:last-child)]:cursor-default">
                    {isNewSinceVisit ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-500 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-white">
                        New
                      </span>
                    ) : null}
                    {typeof job.matchScore === "number" ? (
                      <span
                        aria-label={`Resume and skill match: ${job.matchScore}%`}
                        className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
                      >
                        {job.matchScore}%
                      </span>
                    ) : null}

                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        SOURCE_BADGE_STYLES[job.source]
                      }`}
                    >
                      {SOURCE_DISPLAY[job.source]}
                    </span>

                    {job.category ? (
                      <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#4F46E5] dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {job.category}
                      </span>
                    ) : null}

                    {job.hasRealDescription ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <FileText className="h-3 w-3" />
                        Full description
                      </span>
                    ) : null}

                    {job.experienceTier === "stretch" ? (
                      <span
                        title="Asks for 2–5 years. Strong projects and skills can compensate."
                        className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      >
                        <Sparkles className="h-3 w-3" />
                        Stretch role
                      </span>
                    ) : null}

                    {expBadge ? (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {expBadge}
                      </span>
                    ) : null}

                    {job.workMode !== "unknown" ? (
                      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {MODE_DISPLAY[job.workMode]}
                      </span>
                    ) : null}

                    {currentStatus ? (
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          APPLICATION_STATUS_META[currentStatus].badgeClass
                        }`}
                      >
                        {APPLICATION_STATUS_META[currentStatus].label}
                      </span>
                    ) : null}

                    <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                      {formatPostedLabel(
                        job.postedDate ?? job.publishedAt ?? job.fetchedAt,
                      )}
                    </span>
                  </div>
                }
                tags={
                  job.skills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5 [&>span]:relative [&>span]:z-[1] [&>span]:cursor-default">
                      {job.skills.slice(0, 5).map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : null
                }
                actions={
                  <>
                    <button
                      type="button"
                      disabled={!!busyJobId}
                      onClick={() => void handleToggleSave(job)}
                      aria-label={
                        isSaved ? `Unsave ${job.title}` : `Save ${job.title}`
                      }
                      className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-60 ${
                        isSaved
                          ? "border-indigo-200 bg-indigo-50 text-[#4F46E5] dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {busyJobId === job.id ? (
                        <Spinner />
                      ) : isSaved ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" />
                      )}
                      <span>{isSaved ? "Saved" : "Save"}</span>
                    </button>

                    {showMarkNotApplied ? (
                      <button
                        type="button"
                        disabled={!!busyJobId}
                        onClick={() => void handleMarkNotApplied(job)}
                        aria-label={`Mark ${job.title} as not applied`}
                        className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Mark as not applied</span>
                      </button>
                    ) : null}

                    {isLinkDead ? (
                      <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Posting no longer available</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!!busyJobId}
                        onClick={() => void handleApplyClick(job)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <span>
                          {!job.applyLinkSpecific
                            ? "Visit careers page"
                            : job.source === "remotive"
                              ? "Via Remotive"
                              : "Apply"}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </>
                }
              >
                <span className="text-[17px] font-semibold text-slate-900 transition-colors hover:text-[#4F46E5] dark:text-slate-100 dark:hover:text-indigo-300">
                  {job.title}
                </span>
                <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {buildSnippet(job)}
                </p>
                {job.experienceTier === "stretch" ? (
                  <p className="mt-1 text-[11.5px] font-medium text-amber-700 dark:text-amber-300">
                    Asks for 2–5 years. Strong projects and skills can
                    compensate.
                  </p>
                ) : null}
              </JobCard>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Page {pagination.page} of {pagination.totalPages}
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!pagination.hasPrev || loading}
            onClick={() => {
              setLoading(true);
              setPage((p) => Math.max(1, p - 1));
            }}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {loading && pagination.page > 1 ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
            <span>Previous</span>
          </button>

          <button
            type="button"
            disabled={!pagination.hasNext || loading}
            onClick={() => {
              setLoading(true);
              setPage((p) => p + 1);
            }}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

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
        open={!!applyGateJob}
        onProfileLoaded={setProfileReadiness}
        onClose={() => setApplyGateJob(null)}
        onContinue={continueApply}
      />

      <UndoToast toast={undoToast} onDismiss={() => setUndoToast(null)} />
    </div>
  );
}

export function JobsBrowser({ user }: { user: AuthUser }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      }
    >
      <JobsBrowserInner user={user} />
    </Suspense>
  );
}
