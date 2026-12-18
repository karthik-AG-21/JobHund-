"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Wallet,
} from "lucide-react";
import { ApiError, type JobListing, jobsApi, type JobSource } from "@/lib/api";

const SOURCE_DISPLAY: Record<JobSource, string> = {
  infopark: "Infopark",
  arbeitnow: "Arbeitnow",
  greenhouse: "Greenhouse",
  remotive: "Remotive",
  lever: "Lever",
};

export default function JobDetailsPage() {
  const params = useParams<{ id: string }>();
  const jobId = typeof params?.id === "string" ? params.id : "";

  const [job, setJob] = useState<JobListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;

    async function loadJob() {
      setLoading(true);
      setError(null);
      try {
        const res = await jobsApi.getById(jobId);
        if (!cancelled) {
          setJob(res.job);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "Failed to load job details."
          );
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

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/jobs"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-[#4F46E5]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to all jobs</span>
        </Link>
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading job details…</span>
          </div>
        </div>
      ) : error || !job ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {error ?? "Job not found."}
        </div>
      ) : (
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-col gap-5 border-b border-slate-100 pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#4F46E5]">
                  {SOURCE_DISPLAY[job.source]}
                </span>
                {job.workMode !== "unknown" ? (
                  <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-700">
                    {job.workMode === "onsite" ? "On-site" : job.workMode}
                  </span>
                ) : null}
                {job.employmentType ? (
                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {job.employmentType}
                  </span>
                ) : null}
                {job.experienceLevel ? (
                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {job.experienceLevel}
                  </span>
                ) : null}
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {job.title}
              </h1>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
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
                    <span>{job.category}</span>
                  </span>
                ) : null}
                {job.salary ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                    <Wallet className="h-4 w-4" />
                    <span>{job.salary}</span>
                  </span>
                ) : null}
              </div>
            </div>

            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#5246E5] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#4338CA]"
            >
              <span>
                {job.source === "remotive"
                  ? "Apply on Remotive"
                  : `Apply via ${SOURCE_DISPLAY[job.source]}`}
              </span>
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>

          <div className="mt-5 flex flex-wrap gap-6 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              <span>
                Published:{" "}
                {job.publishedAt
                  ? new Date(job.publishedAt).toLocaleDateString()
                  : "Not specified"}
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
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Skills &amp; Tags
              </h2>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {job.skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-6 border-t border-slate-100 pt-6">
            <h2 className="text-sm font-bold text-slate-900">Job Description</h2>
            <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {job.description ??
                "No detailed description was supplied by the source provider. Use the apply button above to view the original posting."}
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
