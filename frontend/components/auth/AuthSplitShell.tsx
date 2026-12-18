"use client";

import React, { useState } from "react";
import {
  Briefcase,
  ListChecks,
  Moon,
  Sun,
  TrendingUp,
  Wand2,
} from "lucide-react";
import { APP_NAME } from "@/lib/api";
import { JobHundMark } from "./JobHundLogo";

export function AuthSplitShell({ children }: { children: React.ReactNode }) {
  const [darkRight, setDarkRight] = useState(false);

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2">
      {/* Left Brand & Value Proposition Panel */}
      <aside className="relative overflow-hidden bg-gradient-to-br from-[#4F46E5] via-[#5E3DF5] to-[#7C3AED] text-white px-6 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-10 flex flex-col justify-between">
        {/* Decorative soft ambient circles */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-72 w-72 rounded-full bg-white/[0.08]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-white/[0.07]"
        />

        {/* Top brand bar */}
        <header className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#4F46E5] shadow-sm">
              <JobHundMark className="h-5 w-5" />
            </div>
            <span className="text-[18px] font-bold tracking-tight text-white">
              {APP_NAME}
            </span>
          </div>

          <span className="inline-flex items-center rounded-full border border-white/10 bg-[#221652]/45 px-3.5 py-1.5 text-[11px] font-medium text-white/90 backdrop-blur-sm">
            AI Career Portal
          </span>
        </header>

        {/* Center hero + features + preview card */}
        <div className="relative z-10 my-8 lg:my-auto py-2 lg:py-8 max-w-[430px]">
          <h1 className="text-[28px] sm:text-[34px] font-bold leading-[1.16] tracking-tight text-white">
            Bridge the gap
            <br />
            to your next job
          </h1>
          <p className="mt-3 text-[13.5px] sm:text-[14px] leading-relaxed text-white/85">
            Turn every job description into a clear action plan with skill
            matching, resume guidance, and application tracking.
          </p>

          <ul className="mt-7 space-y-4">
            <li className="flex items-start gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/15 text-white">
                <TrendingUp className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[13.5px] font-semibold text-white leading-snug">
                  Skill match
                </p>
                <p className="mt-0.5 text-[12px] text-white/75 leading-relaxed">
                  See how your skills line up with each role&apos;s requirements.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/15 text-white">
                <Wand2 className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[13.5px] font-semibold text-white leading-snug">
                  Resume improvement
                </p>
                <p className="mt-0.5 text-[12px] text-white/75 leading-relaxed">
                  Get tailored bullet edits before you hit apply.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/15 text-white">
                <ListChecks className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[13.5px] font-semibold text-white leading-snug">
                  Application Tracker
                </p>
                <p className="mt-0.5 text-[12px] text-white/75 leading-relaxed">
                  Track saved jobs, application stages, and notes.
                </p>
              </div>
            </li>
          </ul>

          {/* Sample job preview card */}
          <div className="mt-7 hidden sm:block rounded-2xl border border-white/15 bg-[#24155A]/60 p-4 shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#5246E5] shadow-sm">
                  <Briefcase className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.12em] text-white/65">
                    Sample
                  </p>
                  <p className="truncate text-[13.5px] font-semibold text-white leading-tight">
                    Junior Developer
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] text-white/70">
                    TechNova · Bengaluru · Hybrid
                  </p>
                </div>
              </div>

              <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-bold text-emerald-900">
                Fresher friendly
              </span>
            </div>

            <div className="mt-3.5 text-[10.5px] font-medium text-white/75">
              New <span className="px-1">·</span> Posted today
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-medium text-white/95">
                React
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-medium text-white/95">
                JavaScript
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-medium text-white/95">
                Node.js
              </span>
            </div>
          </div>
        </div>

        {/* Left footer */}
        <footer className="relative z-10 text-[11.5px] text-white/65">
          Private &amp; encrypted with httpOnly JWT Auth
        </footer>
      </aside>

      {/* Right Authentication Form Panel */}
      <main
        data-theme={darkRight ? "dark" : "light"}
        className={`flex flex-col justify-between px-6 py-6 sm:px-10 lg:px-12 transition-colors ${
          darkRight ? "bg-slate-950 text-slate-100" : "bg-white text-slate-900"
        }`}
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setDarkRight((prev) => !prev)}
            aria-label={darkRight ? "Switch to light form theme" : "Switch to dark form theme"}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              darkRight
                ? "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
            }`}
          >
            {darkRight ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <div className="mx-auto my-auto w-full max-w-[376px] py-6">
          <div className={darkRight ? "auth-dark-surface" : ""}>{children}</div>
        </div>

        <footer
          className={`pt-4 text-center text-[11px] ${
            darkRight ? "text-slate-500" : "text-slate-400"
          }`}
        >
          Protected by httpOnly JWT Cookies &amp; Rate Limiting
        </footer>
      </main>
    </div>
  );
}
