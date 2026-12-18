"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Search,
} from "lucide-react";
import { AdminSyncPanel } from "@/components/jobs/AdminSyncPanel";
import { NotificationControls } from "@/components/notifications/NotificationControls";
import {
  ApiError,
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
  infopark: "bg-sky-50 text-sky-700 border-sky-200",
  arbeitnow: "bg-amber-50 text-amber-800 border-amber-200",
  greenhouse: "bg-emerald-50 text-emerald-700 border-emerald-200",
  remotive: "bg-indigo-50 text-[#4F46E5] border-indigo-200",
  lever: "bg-violet-50 text-violet-700 border-violet-200",
};

const MODE_DISPLAY: Record<WorkMode, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
  unknown: "Flexible",
};

function formatRelativeTime(isoDate: string | null): string {
  if (!isoDate) return "Recently";
  const timeMs = new Date(isoDate).getTime();
  if (Number.isNaN(timeMs)) return "Recently";

  const diffSec = Math.max(0, Math.floor((Date.now() - timeMs) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(isoDate).toLocaleDateString();
}

function buildSnippet(job: JobListing): string {
  const parts = [job.company, job.location].filter(Boolean).join(" · ");
  const desc = job.description
    ? job.description.replace(/\s+/g, " ").trim().slice(0, 145)
    : "";
  if (parts && desc) {
    return `${parts} — ${desc}${job.description && job.description.length > 145 ? "…" : ""}`;
  }
  return parts || desc || "View full job details and application link.";
}

export function JobsBrowser({ user }: { user: AuthUser }) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [source, setSource] = useState<string>("all");
  const [mode, setMode] = useState<string>("all");
  const [category, setCategory] = useState<string>("all");
  const [location, setLocation] = useState<string>("all");
  const [employmentType, setEmploymentType] = useState<string>("all");
  const [experience, setExperience] = useState<string>("all");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<JobsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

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
        });
        if (!cancelled) {
          setData(response);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load jobs right now. Please try again."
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
    reloadKey,
  ]);

  const handleRefreshAfterSync = useCallback(() => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  }, []);

  const hasActiveFilters = Boolean(
    searchInput ||
      source !== "all" ||
      mode !== "all" ||
      category !== "all" ||
      location !== "all" ||
      employmentType !== "all" ||
      experience !== "all"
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
    experienceLevels: [],
  };

  const jobs = data?.jobs ?? [];
  const startItem =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endItem = Math.min(pagination.total, pagination.page * pagination.limit);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Jobs
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Discover deduplicated IT &amp; software engineering roles aggregated daily
            across verified tech job boards.
          </p>
        </div>

        <NotificationControls variant="compact" />
      </div>

      {user.role === "admin" ? (
        <AdminSyncPanel onSynced={handleRefreshAfterSync} />
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search IT title, company, or stack..."
              aria-label="Search jobs"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 focus:outline-none"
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
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            >
              <option value="all">All IT Categories</option>
              {facets.categories.map((cat) => (
                <option key={cat.name} value={cat.name}>
                  {cat.name} ({cat.count.toLocaleString()})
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
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 focus:outline-none"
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
              value={mode}
              onChange={(e) => {
                setLoading(true);
                setMode(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by work mode"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            >
              <option value="all">All Modes</option>
              {facets.modes.map((m) => (
                <option key={m} value={m}>
                  {MODE_DISPLAY[m]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <select
              value={location}
              onChange={(e) => {
                setLoading(true);
                setLocation(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by location"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            >
              <option value="all">All Locations</option>
              {facets.locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              value={employmentType}
              onChange={(e) => {
                setLoading(true);
                setEmploymentType(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by job type"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            >
              <option value="all">All Types</option>
              {facets.employmentTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            <select
              value={experience}
              onChange={(e) => {
                setLoading(true);
                setExperience(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by experience"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            >
              <option value="all">All Experience</option>
              {facets.experienceLevels.map((exp) => (
                <option key={exp} value={exp}>
                  {exp}
                </option>
              ))}
            </select>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex h-10 shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Reset
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Showing{" "}
            <strong className="font-semibold text-slate-700">
              {startItem}–{endItem}
            </strong>{" "}
            of{" "}
            <strong className="font-semibold text-slate-700">
              {pagination.total.toLocaleString()}
            </strong>{" "}
            deduplicated IT jobs
          </span>
          <span>
            Synced daily 6:00 AM IST
            {facets.sources.length > 0
              ? ` · ${facets.sources.map((s) => SOURCE_DISPLAY[s]).join(" · ")}`
              : ""}
            {data?.meta.lastSyncedAt
              ? ` · Updated ${formatRelativeTime(data.meta.lastSyncedAt)}`
              : ""}
          </span>
        </div>
      </section>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs">
          <p className="text-base font-semibold text-slate-900">
            No matching IT jobs found
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Try clearing your filters or search terms. New IT &amp; software roles are
            synchronized daily at 6:00 AM IST.
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-4 inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <article
              key={job.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-md"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        SOURCE_BADGE_STYLES[job.source]
                      }`}
                    >
                      {SOURCE_DISPLAY[job.source]}
                    </span>

                    {job.category ? (
                      <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#4F46E5]">
                        {job.category}
                      </span>
                    ) : null}

                    {job.workMode !== "unknown" ? (
                      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {MODE_DISPLAY[job.workMode]}
                      </span>
                    ) : null}

                    {job.employmentType ? (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                        {job.employmentType}
                      </span>
                    ) : null}

                    {job.experienceLevel ? (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                        {job.experienceLevel}
                      </span>
                    ) : null}

                    {job.salary ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                        {job.salary}
                      </span>
                    ) : null}

                    <span className="text-[11.5px] text-slate-400">
                      {formatRelativeTime(job.publishedAt ?? job.fetchedAt)}
                    </span>
                  </div>

                  <div>
                    <Link
                      href={`/jobs/${job.id}`}
                      className="text-[17px] font-semibold text-slate-900 transition-colors hover:text-[#4F46E5]"
                    >
                      {job.title}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-slate-600">
                      {buildSnippet(job)}
                    </p>
                  </div>

                  {job.skills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {job.skills.slice(0, 5).map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={job.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <span>
                      {job.source === "remotive" ? "Via Remotive" : "Apply"}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  <Link
                    href={`/jobs/${job.id}`}
                    className="inline-flex h-9 items-center rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4338CA]"
                  >
                    View
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <p className="text-xs font-medium text-slate-500">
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
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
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
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
