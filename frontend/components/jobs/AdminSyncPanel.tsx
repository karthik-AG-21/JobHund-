"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Link2,
  Loader2,
  RefreshCw,
  Shield,
} from "lucide-react";
import { ApiError, jobsApi, type SyncStatusResponse } from "@/lib/api";

interface AdminSyncPanelProps {
  onSynced?: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  infopark: "Infopark",
  arbeitnow: "Arbeitnow",
  greenhouse: "Greenhouse",
  remotive: "Remotive",
  lever: "Lever",
};

const IS_DEV = process.env.NODE_ENV !== "production";

export function AdminSyncPanel({ onSynced }: AdminSyncPanelProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [statusData, setStatusData] = useState<SyncStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await jobsApi.getSyncStatus();
      setStatusData(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load sync status."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  function handleToggleDetails() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && !statusData && !loading) {
      void loadStatus();
    }
  }

  useEffect(() => {
    // Keep lightweight initially; loads full details on expand
  }, []);

  async function handleManualSync() {
    setSyncing(true);
    setError(null);
    setMessage(null);
    try {
      const res = await jobsApi.triggerSync();
      const { fetched, inserted, updated, failed } = res.syncRun.totals;
      setMessage(
        `Sync ${res.syncRun.status}: fetched ${fetched}, inserted ${inserted}, updated ${updated}, failed ${failed}.`
      );
      await loadStatus();
      onSynced?.();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Manual synchronization failed."
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleSimulateImport() {
    setSimulating(true);
    setError(null);
    setMessage(null);
    try {
      const res = await jobsApi.simulateImport();
      const s = res.summary;
      setMessage(
        `Simulated import complete: ${s.inserted} new jobs inserted · ${s.usersMatched} users matched · ${s.notificationsCreated} in-app notifications created · ${s.emailsQueued} emails queued (${s.emailsSent} sent, ${s.emailsFailed} failed) · ${s.duplicatesSkipped} duplicates skipped.`
      );
      await loadStatus();
      onSynced?.();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Simulated import failed."
      );
    } finally {
      setSimulating(false);
    }
  }

  return (
    <section className="rounded-2xl border border-indigo-200/80 bg-white shadow-xs dark:border-indigo-900/60 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300">
            <Shield className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Admin Synchronization &amp; Link Health
            </p>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
              Daily schedule: 6:00 AM IST · Active fresher IT jobs:{" "}
              {statusData ? statusData.totalActiveJobs.toLocaleString() : "—"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/links"
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>Link Health</span>
          </Link>

          {IS_DEV ? (
            <button
              type="button"
              onClick={handleSimulateImport}
              disabled={simulating || syncing}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-[#4F46E5] transition-colors hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              {simulating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              <span>{simulating ? "Simulating…" : "Simulate import"}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleManualSync}
            disabled={syncing || simulating}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-[#5246E5] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:opacity-60"
          >
            {syncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{syncing ? "Syncing all sources…" : "Run Sync Now"}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleDetails}
            className="inline-flex h-8.5 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <span>{open ? "Hide Details" : "Sync Status"}</span>
            {open ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {message ? (
        <div className="border-t border-slate-100 bg-emerald-50/70 px-5 py-2.5 text-xs font-medium text-emerald-700 dark:border-slate-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </div>
      ) : null}

      {error ? (
        <div className="border-t border-slate-100 bg-red-50/70 px-5 py-2.5 text-xs font-medium text-red-700 dark:border-slate-800 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {open ? (
        <div className="border-t border-slate-100 p-5 space-y-5 dark:border-slate-800">
          {loading && !statusData ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading provider sync status…</span>
            </div>
          ) : statusData ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {Object.entries(SOURCE_LABELS).map(([source, label]) => {
                  const state = statusData.providerStates.find(
                    (p) => p.source === source
                  );
                  const activeCount = statusData.countsBySource[source] ?? 0;

                  return (
                    <div
                      key={source}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {label}
                        </span>
                        {state?.lastStatus === "success" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : state?.lastStatus === "failed" ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
                        ) : null}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Active in DB:{" "}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {activeCount}
                        </strong>
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Last success:{" "}
                        {state?.lastSuccessAt
                          ? new Date(state.lastSuccessAt).toLocaleString()
                          : "Never"}
                      </p>
                      {state ? (
                        <p className="mt-1 text-[10.5px] text-slate-600 dark:text-slate-300">
                          +{state.lastInsertedCount} new · {state.lastUpdatedCount} upd ·{" "}
                          {state.lastFailedCount} err
                        </p>
                      ) : null}
                      {state?.lastError ? (
                        <p className="mt-1 line-clamp-2 text-[10.5px] text-red-600">
                          {state.lastError}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {statusData.recentRuns.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800">
                        <th className="py-2 pr-3">Started</th>
                        <th className="py-2 pr-3">Trigger</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Fetched</th>
                        <th className="py-2 pr-3">Inserted</th>
                        <th className="py-2 pr-3">Updated</th>
                        <th className="py-2 pr-3">Failed</th>
                        <th className="py-2">Push</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {statusData.recentRuns.slice(0, 5).map((run) => (
                        <tr key={run._id} className="text-slate-700 dark:text-slate-300">
                          <td className="py-2 pr-3 whitespace-nowrap">
                            {new Date(run.startedAt).toLocaleString()}
                          </td>
                          <td className="py-2 pr-3 capitalize">{run.trigger}</td>
                          <td className="py-2 pr-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize ${
                                run.status === "success"
                                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : run.status === "partial"
                                    ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                                    : run.status === "failed"
                                      ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                                      : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              }`}
                            >
                              {run.status}
                            </span>
                          </td>
                          <td className="py-2 pr-3">{run.totals.fetched}</td>
                          <td className="py-2 pr-3 font-semibold text-indigo-700 dark:text-indigo-300">
                            {run.totals.inserted}
                          </td>
                          <td className="py-2 pr-3">{run.totals.updated}</td>
                          <td className="py-2 pr-3">{run.totals.failed}</td>
                          <td className="py-2">
                            {run.notificationSent
                              ? `${run.notificationResult?.sent ?? 0} sent`
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
