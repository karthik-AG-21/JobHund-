import Link from "next/link";
import React from "react";
import { ArrowLeft, Compass } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8F9FC] px-4 text-center dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300">
          <Compass className="h-6 w-6" />
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-widest text-[#4F46E5] dark:text-indigo-400">
          404 · Page Not Found
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          We couldn&apos;t find that page
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          The page may have moved or the URL may be incorrect. Head back to the
          centralized fresher IT Jobs board to keep exploring.
        </p>
        <Link
          href="/jobs"
          className="mt-6 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#5246E5] px-5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4338CA]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Jobs Page</span>
        </Link>
      </div>
    </div>
  );
}
