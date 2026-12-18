"use client";
import { JobCard } from "@/components/jobs/JobCard";
import { useEffect, useState } from "react";
import { ApiError, applicationsApi, request } from "@/lib/api";
export type ProfileRequirement = {
  id: "resume" | "stack" | "skills";
  label: string;
  complete: boolean;
};
export type Data = {
  profile: Record<string, string | string[]>;
  hasLegacyResume?: boolean;
  foundInResume?: string[];
  alertError?: string;
  resumeSize: number;
  stacks: string[];
  levels: string[];
  suggestion: string;
  score: number;
  required: ProfileRequirement[];
  completedRequired: number;
  canApply: boolean;
  missing: { id: string; label: string; required: boolean }[];
  recommendations: {
    id: string;
    title: string;
    company: string;
    reason: string;
    exact: boolean;
    matchType?: "skill";
    missing: number;
  }[];
  learn: string[];
};
export const loadProfile = () =>
  request<Data>("/api/auth/profile", { cache: "no-store" });
export function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-block rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
      {children}
    </span>
  );
}
export const card =
  "space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200";
export function Matches({ data }: { data?: Data }) {
  const [error, fail] = useState("");
  const [loaded, set] = useState<Data>();
  useEffect(() => {
    if (!data)
      loadProfile()
        .then(set)
        .catch((e) =>
          fail(e instanceof Error ? e.message : "Could not load your matches."),
        );
  }, [data]);
  const d = data ?? loaded;
  if (!d)
    return error ? (
      <p role="alert">
        {error} <button onClick={() => window.location.reload()}>Retry</button>
      </p>
    ) : null;
  return (
    <section className={card}>
      {!data && d.score < 100 && (
        <a
          className="block text-indigo-500"
          href={"/profile#" + d.missing[0].id}
        >
          Profile {d.score}% complete &middot;{" "}
          {d.canApply
            ? "Improve your profile"
            : "Complete required items before applying"}
        </a>
      )}
      <h2 className="text-base font-bold">Recommended for you</h2>
      {!d.profile.primaryStack ? (
        <a href="/profile#stack">Choose a primary role &rarr;</a>
      ) : !d.recommendations.length ? (
        <p>No verified matches yet.</p>
      ) : (
        [true, false].map((exact) => {
          const rows = d.recommendations.filter(
            (r) => r.exact === exact && r.matchType !== "skill",
          );
          return rows.length ? (
            <div key={String(exact)}>
              {!exact && <h3 className="font-bold">Similar roles</h3>}
              <div className="grid gap-2 sm:grid-cols-2">
                {rows.map((r) => (
                  <JobCard
                    job={r}
                    key={r.id}
                    className="rounded-xl border border-slate-500/30 p-3 hover:border-indigo-500"
                  >
                    <strong>
                      {r.title} &middot; {r.company}
                    </strong>
                    <p>
                      {r.reason} &middot; {r.missing} missing skills
                    </p>
                  </JobCard>
                ))}
              </div>
            </div>
          ) : null;
        })
      )}
      {d.recommendations.some((r) => r.matchType === "skill") && (
        <div>
          <h3 className="font-bold">Skill matches</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {d.recommendations
              .filter((r) => r.matchType === "skill")
              .map((r) => (
                <JobCard
                  job={r}
                  key={r.id}
                  className="rounded-xl border border-slate-500/30 p-3 hover:border-indigo-500"
                >
                  <strong>
                    {r.title} &middot; {r.company}
                  </strong>
                  <p>
                    {r.reason} &middot; {r.missing} missing skills
                  </p>
                </JobCard>
              ))}
          </div>
        </div>
      )}
      {!!d.learn.length && (
        <div className="flex flex-wrap items-center gap-2">
          Skills to learn next{" "}
          {d.learn.map((s) => (
            <Chip key={s}>{s}</Chip>
          ))}
        </div>
      )}
    </section>
  );
}
export async function openPosting(
  id: string,
  url: string,
  onProfileIncomplete: () => void,
) {
  const tab = window.open("about:blank", "_blank");
  if (!tab) {
    window.alert("Allow pop-ups to open the employer page.");
    return;
  }
  tab.opener = null;
  try {
    await applicationsApi.applyClick(id);
    tab.location.href = url;
  } catch (error) {
    tab.close();
    if (error instanceof ApiError && error.code === "PROFILE_INCOMPLETE") {
      onProfileIncomplete();
      return;
    }
    window.alert(
      error instanceof Error ? error.message : "Could not open the employer page.",
    );
  }
}
