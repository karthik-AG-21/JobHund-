import { redirect } from "next/navigation";
import React, { Suspense } from "react";
import { AppNavbar } from "@/components/app/AppNavbar";
import { getServerSessionUser } from "@/lib/serverAuth";

async function AuthenticatedDashboardShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FC] text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <AppNavbar user={user} />
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F9FC] dark:bg-slate-950">
          <div aria-label="Loading navigation" role="status" className="h-14 animate-pulse border-b border-slate-200 bg-white md:h-16 dark:border-slate-800 dark:bg-slate-900" />
          <div className="mx-auto max-w-6xl p-6">
            <div className="h-64 animate-pulse rounded-2xl bg-white border border-slate-200 dark:border-slate-800 dark:bg-slate-900" />
          </div>
        </div>
      }
    >
      <AuthenticatedDashboardShell>{children}</AuthenticatedDashboardShell>
    </Suspense>
  );
}
