"use client";

import { authApi, jobsApi, type JobSkillMatchResult } from "@/lib/api";
import {
  AlertCircle,
  ChevronDown,
  CircleCheck,
  Loader2,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const card =
  "rounded-2xl border border-slate-200 bg-white p-5 text-slate-800 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200";

function SkillChip({
  name,
  importance,
  source,
  tone,
}: {
  name: string;
  importance: "required" | "niceToHave";
  source?: string;
  tone: "green" | "amber";
}) {
  const styles =
    tone === "green"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
      : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200";
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${styles}`}>
      <strong>{name}</strong>
      <span className="opacity-75">
        {importance === "required" ? "Required" : "Nice-to-have"}
      </span>
      {source ? <span className="font-semibold">{source}</span> : null}
    </span>
  );
}

function LoadingMatch() {
  return (
    <div aria-label="Loading resume and skill match" className="animate-pulse space-y-4">
      <div className="h-5 w-48 rounded bg-slate-200 dark:bg-slate-700" />
      <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800" />
      <div className="flex gap-2">
        <div className="h-8 w-28 rounded-lg bg-slate-100 dark:bg-slate-800" />
        <div className="h-8 w-36 rounded-lg bg-slate-100 dark:bg-slate-800" />
        <div className="h-8 w-24 rounded-lg bg-slate-100 dark:bg-slate-800" />
      </div>
    </div>
  );
}

export function ResumeSkillMatch({ jobId }: { jobId: string }) {
  const [data, setData] = useState<JobSkillMatchResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [savingSkill, setSavingSkill] = useState("");
  const [savedSkill, setSavedSkill] = useState("");
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    let cancelled = false;
    jobsApi
      .match(jobId)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not load the skill match.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jobId, retry]);

  async function addConfirmedSkill(skill: string) {
    if (!data || !confirmed.has(skill) || savingSkill) return;
    setSavingSkill(skill);
    setSavedSkill("");
    setSaveError("");
    try {
      const skills = [...data.profileSkills, skill];
      const response = await authApi.updateProfile({ skills });
      setData((current) =>
        current
          ? {
              ...current,
              profileSkills: response.user.skills,
            }
          : current,
      );
      setConfirmed((current) => {
        const next = new Set(current);
        next.delete(skill);
        return next;
      });
      setSavedSkill(skill);
      try {
        setData(await jobsApi.match(jobId));
      } catch {
        setSaveError(
          "Skill added, but the match could not refresh. Use Retry to update it.",
        );
      }
    } catch (reason) {
      setSaveError(
        reason instanceof Error
          ? reason.message
          : "Could not add that skill. Please retry.",
      );
    } finally {
      setSavingSkill("");
    }
  }

  return (
    <section className={card}>
      <details open className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
            <Sparkles className="h-4 w-4 text-indigo-500" />
            Resume &amp; Skill Match
          </span>
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
          />
        </summary>

        <div className="mt-4 space-y-5">
          {loading && !data ? <LoadingMatch /> : null}

          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </span>
              <button
                type="button"
                  onClick={() => {
                    setError("");
                    setLoading(true);
                    setRetry((current) => current + 1);
                  }}
                className="rounded-lg border border-current/20 px-3 py-1.5 text-xs font-semibold hover:bg-white/50 dark:hover:bg-black/20"
              >
                Retry
              </button>
            </div>
          ) : null}

          {data ? (
            <>
              {data.score === null ? (
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Not enough data to match
                </p>
              ) : (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {data.label}
                    </p>
                    <p className="text-xl font-bold tabular-nums text-indigo-700 dark:text-indigo-300">
                      {data.score}%
                    </p>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Resume and skill match score"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={data.score}
                    className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                  >
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-[width] dark:bg-indigo-400"
                      style={{ width: `${data.score}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {data.scoreFormula}
                  </p>
                </div>
              )}

              {data.limitedDetails ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  Based on limited job details
                </p>
              ) : null}

              {!data.hasResume || !data.hasPrimaryRole ? (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-sm dark:border-indigo-900 dark:bg-indigo-950/40">
                  <p className="font-semibold text-indigo-950 dark:text-indigo-100">
                    Upload your resume and choose your primary role for a better match
                  </p>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    {!data.hasResume ? (
                      <Link className="underline underline-offset-2" href="/profile#resume">
                        Upload your resume
                      </Link>
                    ) : null}
                    {!data.hasPrimaryRole ? (
                      <Link className="underline underline-offset-2" href="/profile#stack">
                        Choose your primary role
                      </Link>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                  Matched
                </h3>
                {data.matched.length ? (
                  <div className="flex flex-wrap gap-2">
                    {data.matched.map((skill) => (
                      <SkillChip
                        key={`${skill.name}-${skill.source}`}
                        name={skill.name}
                        importance={skill.importance}
                        source={skill.source}
                        tone="green"
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No extracted skills are saved in your profile yet.
                  </p>
                )}
              </div>

              {data.resumeOnly.length ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                    Missing but in your resume
                  </h3>
                  <div className="space-y-2">
                    {data.resumeOnly.map((skill) => (
                      <div
                        key={skill.name}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 dark:border-amber-900 dark:bg-amber-950/30"
                      >
                        <SkillChip
                          name={skill.name}
                          importance={skill.importance}
                          source="Resume"
                          tone="amber"
                        />
                        <label className="inline-flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={confirmed.has(skill.name)}
                            onChange={(event) =>
                              setConfirmed((current) => {
                                const next = new Set(current);
                                if (event.target.checked) next.add(skill.name);
                                else next.delete(skill.name);
                                return next;
                              })
                            }
                          />
                          I confirm I have experience with this skill
                        </label>
                        <button
                          type="button"
                          disabled={
                            !confirmed.has(skill.name) || Boolean(savingSkill)
                          }
                          onClick={() => void addConfirmedSkill(skill.name)}
                          className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-amber-800 dark:text-amber-100"
                        >
                          {savingSkill === skill.name
                            ? "Adding..."
                            : "Add to my skills"}
                        </button>
                      </div>
                    ))}
                  </div>
                  {savedSkill ? (
                    <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">
                      <CircleCheck className="mr-1 inline h-3.5 w-3.5" />
                      {savedSkill} added to your skills.
                    </p>
                  ) : null}
                  {saveError ? (
                    <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
                      {saveError}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                  Missing
                </h3>
                {data.missing.length ? (
                  <div className="flex flex-wrap gap-2">
                    {data.missing.map((skill) => (
                      <SkillChip
                        key={skill.name}
                        name={skill.name}
                        importance={skill.importance}
                        tone="amber"
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No other extracted skills are missing.
                  </p>
                )}
              </div>

              <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    How to improve your chances
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    These steps may improve your match; only claim skills and results you can verify.
                  </p>
                </div>

                {data.missing.length ? (
                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold">Skills to learn or add</h4>
                    {data.missing.map((skill) => (
                      <article
                        key={skill.name}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <p className="font-semibold">
                          {skill.importance === "required" ? "Required" : "Nice-to-have"}: {skill.name}
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">
                          Why it matters: “{skill.descriptionQuote}”
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">
                          Learn it first: {skill.practicalSuggestion}
                        </p>
                        <p className="mt-1 text-slate-500 dark:text-slate-400">
                          Add only if you have real experience with it.
                        </p>
                      </article>
                    ))}
                  </div>
                ) : null}

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold">Resume edits</h4>
                  {data.resumeEdits.suggestions.map((suggestion) => (
                    <p key={suggestion} className="text-xs text-slate-600 dark:text-slate-300">
                      {suggestion}
                    </p>
                  ))}
                  {data.resumeEdits.missingKeywords.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Keywords not found in your resume:
                      </span>
                      {data.resumeEdits.missingKeywords.map((keyword) => (
                        <span
                          key={keyword}
                          className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] dark:bg-slate-700"
                        >
                          {keyword}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {data.resumeEdits.templates.map((template, index) => (
                    <div
                      key={`${template.before}-${index}`}
                      className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-2"
                    >
                      <p>
                        <strong className="block text-slate-500">Before</strong>
                        {template.before}
                      </p>
                      <p>
                        <strong className="block text-slate-500">Template</strong>
                        {template.after}
                      </p>
                    </div>
                  ))}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Scores are guidance, not a prediction of the employer&apos;s decision.
                  </p>
                </div>
              </section>
            </>
          ) : null}

          {loading && data ? (
            <p role="status" className="inline-flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Refreshing match...
            </p>
          ) : null}
        </div>
      </details>
    </section>
  );
}
