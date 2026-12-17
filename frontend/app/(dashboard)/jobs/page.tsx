import React from "react";
import { Briefcase, CheckCircle2, TrendingUp } from "lucide-react";

const SAMPLE_JOBS = [
  {
    id: "1",
    title: "Senior Frontend Engineer",
    company: "LinearFlow · Remote",
    match: 85,
    skills: ["React", "TypeScript", "Next.js"],
  },
  {
    id: "2",
    title: "Full-Stack Product Engineer",
    company: "Northstar Labs · Hybrid",
    match: 78,
    skills: ["Node.js", "Express", "MongoDB"],
  },
  {
    id: "3",
    title: "Platform UI Engineer",
    company: "Cloudbridge · Remote",
    match: 72,
    skills: ["TypeScript", "Tailwind CSS", "REST APIs"],
  },
];

export default function JobsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Jobs Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Explore matched roles, inspect skill gaps, and launch tailored prep.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Authenticated session active</span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {SAMPLE_JOBS.map((job) => (
          <article
            key={job.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-[#4F46E5]">
                  <Briefcase className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-[15px] font-semibold text-slate-900">
                    {job.title}
                  </h2>
                  <p className="truncate text-xs text-slate-500">{job.company}</p>
                </div>
              </div>

              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-[#4F46E5]">
                <TrendingUp className="h-3 w-3" />
                {job.match}%
              </span>
            </div>

            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-[#5246E5]"
                style={{ width: `${job.match}%` }}
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {job.skills.map((skill) => (
                <span
                  key={skill}
                  className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                >
                  {skill}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
