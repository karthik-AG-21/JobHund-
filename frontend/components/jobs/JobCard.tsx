"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode, type Ref } from "react";

type Job = { id: string; title: string; company?: string | null };
type Props = {
  job: Job;
  children: ReactNode;
  className: string;
  badges?: ReactNode;
  tags?: ReactNode;
  actions?: ReactNode;
  panel?: () => void;
  nodeRef?: Ref<HTMLDivElement>;
};

// Same-tab navigation only. Other tabs have their own history and scroll position.
let origin: { url: string; top: number; detail: string } | undefined;
export function useJobsScroll(ready: boolean) {
  useEffect(() => {
    if (!ready || !origin || origin.url !== window.location.href) return;
    const target = origin;
    const frame = requestAnimationFrame(() => {
      if (origin !== target) return;
      window.scrollTo({ top: target.top, behavior: "instant" });
      origin = undefined;
    });
    return () => cancelAnimationFrame(frame);
  }, [ready]);
}

export function BackToJobs({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  const router = useRouter();
  return (
    <Link
      prefetch={false}
      href="/jobs"
      className={className}
      onNavigate={(event) => {
        if (origin?.detail === window.location.pathname) {
          event.preventDefault();
          router.back();
        }
      }}
    >
      {children}
    </Link>
  );
}

function selecting(element: HTMLElement) {
  const selection = window.getSelection();
  return (
    !!selection &&
    !selection.isCollapsed &&
    element.contains(selection.anchorNode)
  );
}

export function JobCard({
  job,
  className,
  children,
  badges,
  tags,
  actions,
  panel,
  nodeRef,
}: Props) {
  const href = "/jobs/" + job.id;
  const label = "View " + job.title + (job.company ? " at " + job.company : "");
  const style =
    "relative cursor-pointer transition-shadow hover:shadow-md focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 " +
    className;
  function remember() {
    origin =
      window.location.pathname === "/jobs"
        ? { url: window.location.href, top: window.scrollY, detail: href }
        : undefined;
  }
  if (panel)
    return (
      <div
        ref={nodeRef}
        className={style}
        onClick={(e) => {
          if (
            (e.target as Element).closest(
              "button,a,[role=button],[role=menu]",
            ) ||
            selecting(e.currentTarget)
          )
            return;
          panel();
        }}
      >
        {children}
      </div>
    );

  // Stretch only the primary link. Its text stays above the hit area so it
  // remains selectable. Actions and tags are siblings, never nested links.
  const primary = (
    <Link
      prefetch={false}
      href={href}
      aria-label={label}
      draggable={false}
      onNavigate={remember}
      onClick={(e) => {
        if (e.detail && selecting(e.currentTarget)) e.preventDefault();
      }}
      className="block select-text outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <div className="relative z-[1]">{children}</div>
    </Link>
  );
  if (!actions) return <article className={style}>{primary}</article>;
  return (
    <article className={style}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          {badges}
          {primary}
          {tags}
        </div>
        <div
          className="flex shrink-0 flex-wrap items-center gap-2 [&>*]:relative [&>*]:z-[1]"
          onClick={(e) => e.stopPropagation()}
        >
          {actions}
          <Link
            prefetch={false}
            href={href}
            onNavigate={remember}
            className="inline-flex h-9 items-center rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4338CA]"
          >
            View
          </Link>
        </div>
      </div>
    </article>
  );
}
