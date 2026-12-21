import { redirect } from "next/navigation";
import React, { Suspense } from "react";
import { JobsBrowser } from "@/components/jobs/JobsBrowser";
import { getServerSessionUser } from "@/lib/serverAuth";

async function AuthenticatedJobsView() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=/jobs");
  }

  return <JobsBrowser user={user} />;
}

export default function JobsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      }
    >
      <AuthenticatedJobsView />
    </Suspense>
  );
}
