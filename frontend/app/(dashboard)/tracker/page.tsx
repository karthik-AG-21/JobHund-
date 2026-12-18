import { redirect } from "next/navigation";
import React, { Suspense } from "react";
import { ApplicationTrackerBoard } from "@/components/tracker/ApplicationTrackerBoard";
import { getServerSessionUser } from "@/lib/serverAuth";

async function AuthenticatedTrackerView() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=/tracker");
  }

  return <ApplicationTrackerBoard />;
}

export default function TrackerPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="h-16 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        </div>
      }
    >
      <AuthenticatedTrackerView />
    </Suspense>
  );
}
