import { redirect } from "next/navigation";
import React, { Suspense } from "react";
import { Mail, ShieldCheck, UserCheck } from "lucide-react";
import { NotificationControls } from "@/components/notifications/NotificationControls";
import { getServerSessionUser } from "@/lib/serverAuth";

async function ProfileDetails() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=/profile");
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex items-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-[#4F46E5]">
          <UserCheck className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900">{user.fullName}</h2>
          <p className="flex items-center gap-1.5 text-sm text-slate-500">
            <Mail className="h-3.5 w-3.5" />
            <span>{user.email}</span>
          </p>
        </div>
      </div>

      <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-medium text-slate-500">Account status</dt>
          <dd className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
            <ShieldCheck className="h-4 w-4" />
            <span>{user.isVerified ? "Email Verified" : "Pending"}</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">User ID</dt>
          <dd className="mt-1 font-mono text-xs text-slate-700">{user.id}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Member since</dt>
          <dd className="mt-1 text-sm text-slate-700">
            {new Date(user.createdAt).toLocaleDateString()}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Your verified JobHund account details and session information.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        }
      >
        <ProfileDetails />
      </Suspense>

      <NotificationControls variant="card" />
    </div>
  );
}
