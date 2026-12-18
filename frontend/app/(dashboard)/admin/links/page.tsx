"use client";

import Link from "next/link";
import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  Link2Off,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { ApiError, jobsApi, type ProblemLinkRow } from "@/lib/api";

export default function AdminLinksPage() {
  const [statusFilter, setStatusFilter] = useState<"all" | "broken" | "expired" | "blocked">("all");
  const [counts, setCounts] = useState({ broken: 0, expired: 0, blocked: 0 });
  const [links, setLinks] = useState<ProblemLinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback,notice]=useState("")
  const [recheckingId, setRecheckingId] = useState<string | null>(null);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function fetchLinks() {
      try {
        const res = await jobsApi.listProblemLinks(statusFilter);
        if (cancelled) return;
        setCounts(res.counts);
        setLinks(res.links);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load link health records."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchLinks();
    return () => {
      cancelled = true;
    };
  }, [statusFilter, reloadTick]);

  async function handleRecheck(id: string) {
    if(recheckingId)return
    notice("")
    setRecheckingId(id);
    setError(null);
    try {
      const result=await jobsApi.recheckLink(id);
      notice(result.message)
      setReloadTick((t) => t + 1);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to re-check link."
      );
    } finally {
      setRecheckingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback&&<p role="status">{feedback}</p>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/jobs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#4F46E5] dark:text-slate-400 dark:hover:text-indigo-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Jobs</span>
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Admin Link Health Monitor
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Inspect broken, expired, and bot-blocked external posting URLs and trigger
            manual re-checks.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setStatusFilter(statusFilter === "broken" ? "all" : "broken");
          }}
          className={`rounded-2xl border p-4 text-left shadow-xs transition-colors ${
            statusFilter === "broken"
              ? "border-rose-400 bg-rose-50/50 dark:bg-rose-950/30"
              : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          }`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Broken links
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {counts.broken}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setStatusFilter(statusFilter === "expired" ? "all" : "expired");
          }}
          className={`rounded-2xl border p-4 text-left shadow-xs transition-colors ${
            statusFilter === "expired"
              ? "border-amber-400 bg-amber-50/50 dark:bg-amber-950/30"
              : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          }`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Expired links
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {counts.expired}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setStatusFilter(statusFilter === "blocked" ? "all" : "blocked");
          }}
          className={`rounded-2xl border p-4 text-left shadow-xs transition-colors ${
            statusFilter === "blocked"
              ? "border-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/30"
              : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          }`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Blocked (401/403/429/999)
          </p>
          <p className="mt-1 text-2xl font-bold text-[#4F46E5] dark:text-indigo-300">
            {counts.blocked}
          </p>
        </button>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      ) : links.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <Link2Off className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            No {statusFilter === "all" ? "broken, expired, or blocked" : statusFilter} links found
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-4 py-3">Job</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">HTTP</th>
                <th className="px-4 py-3">Failures</th>
                <th className="px-4 py-3">Reports</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {links.map((item) => (
                <tr key={item.id} className="text-slate-700 dark:text-slate-300">
                  <td className="px-4 py-3">
                    <Link
                      href={`/jobs/${item.id}`}
                      className="font-semibold text-slate-900 hover:text-[#4F46E5] dark:text-slate-100 dark:hover:text-indigo-300"
                    >
                      {item.title}
                    </Link>
                    <p className="text-[11px] text-slate-500">
                      {item.company || "Company"}
                    </p>
                  </td>
                  <td className="px-4 py-3 capitalize">{item.source}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        item.linkStatus === "broken"
                          ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                          : item.linkStatus === "expired"
                            ? "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            : "bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300"
                      }`}
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {item.linkStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">{item.httpStatus ?? "—"}</td>
                  <td className="px-4 py-3">{item.checkFailures}</td>
                  <td className="px-4 py-3">{item.reportCount}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <a
                        href={item.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <span>Open</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        disabled={!!recheckingId}
                        onClick={() => void handleRecheck(item.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#5246E5] px-2.5 text-[11px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
                      >
                        {recheckingId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        <span>Re-check</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
