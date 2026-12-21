"use client";
import { JobCard } from "@/components/jobs/JobCard";
import { Spinner, useUnsaved } from "@/components/app/SaveFeedback";
import { openPosting } from "@/components/profile/Matches";

import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  type KeyboardCoordinateGetter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";

import {
  AlertCircle,
  Bookmark,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  GripVertical,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  MoreVertical,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  APPLICATION_STATUS_META,
  UndoToast,
  type UndoToastState,
} from "@/components/applications/ApplicationHelpers";
import {
  ApiError,
  applicationsApi,
  type ApplicationRecord,
  type ApplicationStatus,
  type TrackerColumnStatus,
} from "@/lib/api";

interface ColumnConfig {
  id: TrackerColumnStatus;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accentBorder: string;
  iconBg: string;
  countBadge: string;
}

const COLUMNS: ColumnConfig[] = [
  {
    id: "saved",
    label: "Saved",
    icon: Bookmark,
    accentBorder: "border-t-indigo-500",
    iconBg:
      "bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300",
    countBadge:
      "bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300",
  },
  {
    id: "applied",
    label: "Applied",
    icon: Send,
    accentBorder: "border-t-emerald-500",
    iconBg:
      "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300",
    countBadge:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  {
    id: "interview",
    label: "Interviewing",
    icon: Sparkles,
    accentBorder: "border-t-violet-500",
    iconBg:
      "bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-300",
    countBadge:
      "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
  },
  {
    id: "offer",
    label: "Offer",
    icon: Gift,
    accentBorder: "border-t-teal-500",
    iconBg: "bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-300",
    countBadge:
      "bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300",
  },
  {
    id: "rejected",
    label: "Rejected",
    icon: XCircle,
    accentBorder: "border-t-rose-400",
    iconBg: "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300",
    countBadge:
      "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  },
];

const TRACKER_COLUMN_IDS = new Set<string>(COLUMNS.map((c) => c.id));
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function isFollowUpDue(app: ApplicationRecord): boolean {
  if (app.status !== "applied") return false;
  const refDate = app.appliedAt ?? app.updatedAt;
  if (!refDate) return false;
  return Date.now() - new Date(refDate).getTime() > SEVEN_DAYS_MS;
}

function getCompanyInitial(company?: string | null, title?: string): string {
  const source = (company || title || "J").trim();
  return source ? source[0].toUpperCase() : "J";
}

function getDisplayDate(app: ApplicationRecord): string {
  const target =
    app.status === "saved"
      ? (app.savedAt ?? app.updatedAt)
      : (app.appliedAt ?? app.updatedAt);
  return new Date(target).toLocaleDateString();
}

function normalize(value: string) {
  return value.trim().replace(/\s+/g, " ");
}
function matches(app: ApplicationRecord, query: string) {
  return [app.job?.title, app.job?.company, app.job?.location, app.notes].some(
    (value) =>
      value && normalize(value).toLowerCase().includes(query.toLowerCase()),
  );
}
const SearchContext = React.createContext("");
function Highlight({ text }: { text: string }) {
  const query = React.useContext(SearchContext);
  if (!query) return text;
  const escaped = query.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&");
  return normalize(text)
    .split(new RegExp("(" + escaped + ")", "i"))
    .map((part, i) =>
      i % 2 ? (
        <mark key={i} className="rounded bg-amber-200 text-slate-900">
          {part}
        </mark>
      ) : (
        part
      ),
    );
}
const keyboardColumn: KeyboardCoordinateGetter = (
  event,
  { context, currentCoordinates },
) => {
  const step = (
    { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<
      string,
      number
    >
  )[event.code];
  if (!step) return;
  event.preventDefault();
  const index = COLUMNS.findIndex(
    (c) => c.id === (context.over?.id ?? context.active?.data.current?.status),
  );
  const next = COLUMNS[index + step];
  const rect = next && context.droppableRects.get(next.id);
  if (rect) return { x: rect.left + 8, y: rect.top + 12 };
  return currentCoordinates;
};
function TrackerCard({
  app,
  isDraggingOverlay = false,
  onOpenPanel,
  onMoveStatus,
  onMarkNotApplied,
  onRemove,
}: {
  app: ApplicationRecord;
  isDraggingOverlay?: boolean;
  onOpenPanel: (app: ApplicationRecord, focusNotes?: boolean) => void;
  onMoveStatus: (app: ApplicationRecord, nextStatus: ApplicationStatus) => void;
  onMarkNotApplied: (app: ApplicationRecord) => void;
  onRemove: (app: ApplicationRecord) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();

  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } =
    useDraggable({
      id: isDraggingOverlay ? "overlay" : app.jobId,
      data: { status: app.status, title: app.job?.title },
      disabled: isDraggingOverlay,
    });

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  const query = React.useContext(SearchContext);
  const job = app.job;
  if (!job) return null;

  const followUp = isFollowUpDue(app);
  const initial = getCompanyInitial(job.company, job.title);

  return (
    <JobCard
      job={job}
      panel={() => onOpenPanel(app, false)}
      nodeRef={setNodeRef}

      className={`group relative rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 lg:p-2 transition-shadow hover:border-indigo-200 hover:bg-white hover:shadow-sm dark:border-slate-700/80 dark:bg-slate-800/70 dark:hover:border-indigo-700 dark:hover:bg-slate-800 ${
        isDragging ? "border-dashed opacity-30" : ""
      } ${isDraggingOverlay ? "scale-105 rotate-1 shadow-2xl ring-2 ring-[#5246E5]" : ""}`}
    >
      <div className="flex items-start gap-2.5 lg:gap-1">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...listeners}
          {...attributes}
          title="Drag to move"
          aria-label={`Drag ${job.title}`}
          className="grid size-9 shrink-0 cursor-grab place-items-center rounded-lg text-indigo-500 hover:bg-indigo-100 hover:text-indigo-700 dark:text-indigo-400 active:cursor-grabbing dark:hover:bg-slate-700 dark:hover:text-slate-200"
        >
          <GripVertical className="size-6" />
        </button>

        <div
          onClick={(e) => {
            e.stopPropagation();
            if (!window.getSelection()?.toString()) onOpenPanel(app, false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOpenPanel(app, false);
            }
          }}
          role="button"
          tabIndex={0}
          className="min-w-0 flex-1 cursor-pointer text-left focus:outline-none"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex lg:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-xs font-bold text-[#4F46E5] dark:bg-indigo-950 dark:text-indigo-300">
              {initial}
            </div>
            <div className="min-w-0">
              <p className="break-words text-[13px] font-semibold text-slate-900 group-hover:text-[#4F46E5] dark:text-slate-100 dark:group-hover:text-indigo-300">
                <Highlight text={job.title} />
              </p>
              <p className="break-words text-[11.5px] text-slate-500 dark:text-slate-400">
                <Highlight text={job.company || "Unknown company"} />
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            {job.location ? (
              <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-white px-2 py-0.5 text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="break-words">
                  <Highlight text={job.location} />
                </span>
              </span>
            ) : null}

            {job.workMode !== "unknown" ? (
              <span className="rounded-md bg-white px-2 py-0.5 capitalize text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                {job.workMode === "onsite" ? "On-site" : job.workMode}
              </span>
            ) : null}

            {followUp ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                <Clock className="h-3 w-3" />
                <span>Follow up</span>
              </span>
            ) : null}
          </div>

          {query &&
            app.notes &&
            normalize(app.notes)
              .toLowerCase()
              .includes(query.toLowerCase()) && (
              <p className="mt-2 text-xs break-words dark:text-slate-300">
                <Highlight text={app.notes} />
              </p>
            )}
          <div className="mt-2 flex flex-wrap items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
            <span>
              {app.status === "saved" ? "Saved" : "Updated"}{" "}
              {getDisplayDate(app)}
            </span>
            {app.notes ? (
              <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                <MessageSquare className="h-3 w-3" />
                <span>Note</span>
              </span>
            ) : null}
          </div>
        </div>

        {!isDraggingOverlay ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={`Actions for ${job.title}`}
              aria-expanded={menuOpen}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 z-30 mt-1 w-52 rounded-xl border border-slate-200 bg-white py-1.5 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                <Link
                  href={`/jobs/${job.id}`}
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Briefcase className="h-3.5 w-3.5" />
                  <span>View job details</span>
                </Link>
                <button
                  onClick={() =>
                    void openPosting(app.jobId, job!.applyUrl, () =>
                      router.push(`/jobs/${app.jobId}`),
                    )
                  }
                  role="menuitem"

                  className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open original link</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenPanel(app, true);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>{app.notes ? "Edit note" : "Add note"}</span>
                </button>

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <p className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                  Move to
                </p>
                {COLUMNS.filter((c) => c.id !== app.status).map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onMoveStatus(app, col.id);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <col.icon className="h-3.5 w-3.5" />
                    <span>{col.label}</span>
                  </button>
                ))}

                {app.status !== "saved" ? (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onMarkNotApplied(app);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Mark as not applied</span>
                    </button>
                  </>
                ) : null}

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRemove(app);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove from tracker</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </JobCard>
  );
}

function TrackerColumn({
  col,
  sort,
  dragged,
  total,
  visible,
  items,
  onOpenPanel,
  onMoveStatus,
  onMarkNotApplied,
  onRemove,
}: {
  col: ColumnConfig;
  sort: "newest" | "oldest" | "company_asc";
  dragged: ApplicationRecord | null;
  total: number;
  visible: boolean;
  items: ApplicationRecord[];
  onOpenPanel: (app: ApplicationRecord, focusNotes?: boolean) => void;
  onMoveStatus: (app: ApplicationRecord, nextStatus: ApplicationStatus) => void;
  onMarkNotApplied: (app: ApplicationRecord) => void;
  onRemove: (app: ApplicationRecord) => void;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: col.id });
  const query = React.useContext(SearchContext);
  const Icon = col.icon;
  const placeholderIndex =
    sort === "newest"
      ? 0
      : sort === "oldest"
        ? items.length
        : items.filter(
            (item) =>
              (item.job?.company ?? "").localeCompare(
                dragged?.job?.company ?? "",
              ) <= 0,
          ).length;
  const placeholder =
    isOver && dragged?.status !== col.id ? (
      <div className="rounded-xl border-2 border-dashed border-indigo-500 p-5 text-center text-indigo-500">
        Drop here
      </div>
    ) : null;

  return (
    <section
      ref={setNodeRef}
      aria-label={`${col.label} column`}
      className={`${visible ? "flex" : "hidden"} lg:flex min-w-0 min-h-[340px] flex-col rounded-2xl border border-t-4 border-slate-200 bg-white p-4 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900 ${
        col.accentBorder
      } ${
        isOver
          ? "ring-2 ring-[#5246E5] bg-indigo-50/30 dark:bg-indigo-950/20"
          : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <span
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${col.iconBg}`}
          >
            <Icon className="h-4 w-4" />
          </span>
          <span>{col.label}</span>
        </h2>
        <span
          className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${col.countBadge}`}
        >
          {items.length}
          {query && " of " + total}
        </span>
      </div>

      <div className="mt-3.5 flex-1 space-y-2.5">
        {items.length === 0 && placeholder ? (
          placeholder
        ) : items.length === 0 ? (
          <div className="flex h-full min-h-[190px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 p-4 text-center dark:border-slate-800">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {query ? "No matching jobs" : "No jobs in " + col.label}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
              Drag a card here or browse new IT roles.
            </p>
          </div>
        ) : (
          items.map((app, index) => (
            <React.Fragment key={app.jobId}>
              {index === placeholderIndex && placeholder}
              <TrackerCard
                app={app}
                onOpenPanel={onOpenPanel}
                onMoveStatus={onMoveStatus}
                onMarkNotApplied={onMarkNotApplied}
                onRemove={onRemove}
              />
              {index === items.length - 1 &&
                placeholderIndex === items.length &&
                placeholder}
            </React.Fragment>
          ))
        )}
      </div>
    </section>
  );
}

export function ApplicationTrackerBoard() {
  const router = useRouter();
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [stats, setStats] = useState({
    totalTracked: 0,
    appliedThisWeek: 0,
    interviews: 0,
    offers: 0,
  });

  const params = useSearchParams();
  const [searchInput, setSearchInput] = useState(params.get("q") ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(
    normalize(searchInput),
  );
  const [workMode, setWorkMode] = useState<string>("all");
  const [sort, setSort] = useState<"newest" | "oldest" | "company_asc">(
    "newest",
  );
  const [mobileTab, setMobileTab] = useState<TrackerColumnStatus>("saved");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);

  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!localStorage.getItem("tracker-hint"))
      requestAnimationFrame(() => setHint(true));
  }, []);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [selectedApp, setSelectedApp] = useState<ApplicationRecord | null>(
    null,
  );
  const [notesDraft, setNotesDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [notesSaved, showSaved] = useState(false);
  const dirty = !!selectedApp && notesDraft !== (selectedApp.notes ?? "");
  useUnsaved(dirty);
  function closePanel() {
    if (!savingNotes && (!dirty || confirm("Discard unsaved notes?")))
      setSelectedApp(null);
  }
  const [savingNotes, setSavingNotes] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const notesInputRef = useRef<HTMLTextAreaElement | null>(null);
  const toastSeqRef = useRef(0);

  const sensors = useSensors(
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardColumn }),
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      const query = normalize(searchInput);
      setDebouncedSearch(query);
      const url = new URL(location.href);
      if (query) url.searchParams.set("q", query);
      else url.searchParams.delete("q");
      if (url.href !== location.href) history.replaceState(null, "", url);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;

    async function fetchApplications() {
      try {
        const res = await applicationsApi.list({
          workMode,
          sort,
        });
        if (cancelled) return;
        setApplications(
          res.applications
            .map((app) =>
              app.status === "apply_clicked" && app.savedAt
                ? { ...app, status: "saved" as const }
                : app,
            )
            .filter((app) => TRACKER_COLUMN_IDS.has(app.status)),
        );
        setStats(res.stats);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load your Application Tracker.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchApplications();
    return () => {
      cancelled = true;
    };
  }, [workMode, sort, reloadTick]);

  const loadApplications = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  function openSidePanel(app: ApplicationRecord, focusNotes = false) {
    setSelectedApp(app);
    showSaved(false);
    setNotesDraft(app.notes ?? "");
    if (focusNotes) {
      setTimeout(() => notesInputRef.current?.focus(), 60);
    }
  }

  async function handleMoveStatus(
    app: ApplicationRecord,
    nextStatus: ApplicationStatus,
  ) {
    if (pending || savingNotes || app.status === nextStatus) return;
    setPending(true);

    const prevStatus = app.status;
    const nowIso = new Date().toISOString();

    // Optimistic update
    setApplications((curr) => {
      if (!TRACKER_COLUMN_IDS.has(nextStatus)) {
        return curr.filter((a) => a.jobId !== app.jobId);
      }
      return curr.map((a) =>
        a.jobId === app.jobId
          ? {
              ...a,
              status: nextStatus,
              updatedAt: nowIso,
              appliedAt:
                nextStatus === "applied" && !a.appliedAt ? nowIso : a.appliedAt,
              statusHistory: [
                ...a.statusHistory,
                { status: nextStatus, date: nowIso },
              ],
            }
          : a,
      );
    });

    if (selectedApp?.jobId === app.jobId) {
      setSelectedApp((curr) =>
        curr
          ? {
              ...curr,
              status: nextStatus,
              updatedAt: nowIso,
              statusHistory: [
                ...curr.statusHistory,
                { status: nextStatus, date: nowIso },
              ],
            }
          : null,
      );
    }

    setToastError(null);
    try {
      const res = await applicationsApi.update(app.jobId, {
        status: nextStatus,
      });
      setApplications((curr) =>
        TRACKER_COLUMN_IDS.has(res.application.status)
          ? curr.map((a) =>
              a.jobId === app.jobId ? { ...res.application, job: a.job } : a,
            )
          : curr.filter((a) => a.jobId !== app.jobId),
      );
      if (selectedApp?.jobId === app.jobId) {
        setSelectedApp((curr) =>
          curr?.jobId === app.jobId
            ? { ...res.application, job: curr.job }
            : curr,
        );
      }
      void loadApplications();

      setUndoToast({
        id: `move-${app.jobId}-${++toastSeqRef.current}`,
        message: `Moved to ${APPLICATION_STATUS_META[nextStatus].label}`,
        onUndo: async () => {
          const { application } = await applicationsApi.update(app.jobId, {
            status: prevStatus,
          });
          setSelectedApp((curr) =>
            curr?.jobId === app.jobId
              ? { ...application, job: curr.job }
              : curr,
          );
          loadApplications();
        },
      });
    } catch (err) {
      setApplications((curr) =>
        curr.map((row) => (row.jobId === app.jobId ? app : row)),
      );
      if (!TRACKER_COLUMN_IDS.has(nextStatus)) loadApplications();
      if (TRACKER_COLUMN_IDS.has(app.status))
        setMobileTab(app.status as TrackerColumnStatus);
      if (selectedApp?.jobId === app.jobId) {
        setSelectedApp((curr) => (curr?.jobId === app.jobId ? app : curr));
      }
      setToastError(
        err instanceof ApiError
          ? err.message
          : "Failed to move application. Changes were reverted.",
      );
    } finally {
      setPending(false);
    }
  }

  async function handleMarkNotApplied(app: ApplicationRecord) {
    const target: ApplicationStatus = app.savedAt ? "saved" : "viewed";
    await handleMoveStatus(app, target);
  }

  async function handleRemove(app: ApplicationRecord) {
    if (pending || savingNotes) return;
    setPending(true);
    setApplications((curr) => curr.filter((a) => a.jobId !== app.jobId));
    if (selectedApp?.jobId === app.jobId) {
      setSelectedApp(null);
    }

    setToastError(null);
    try {
      await applicationsApi.remove(app.jobId);
      void loadApplications();
      setUndoToast({
        id: `del-${app.jobId}-${++toastSeqRef.current}`,
        message: "Removed from tracker",
        onUndo: async () => {
          await applicationsApi.update(app.jobId, {
            status: app.status,
            notes: app.notes,
          });
          await loadApplications();
        },
      });
    } catch (err) {
      setApplications((curr) =>
        curr.some((a) => a.jobId === app.jobId) ? curr : [...curr, app],
      );
      setToastError(
        err instanceof ApiError ? err.message : "Could not remove application.",
      );
    } finally {
      setPending(false);
    }
  }

  async function handleSaveNotes() {
    if (!selectedApp || pending || savingNotes) return;
    setSavingNotes(true);
    setToastError(null);
    try {
      const res = await applicationsApi.update(selectedApp.jobId, {
        notes: notesDraft,
      });
      setApplications((curr) =>
        curr.map((a) =>
          a.jobId === selectedApp.jobId
            ? {
                ...a,
                notes: res.application.notes,
                updatedAt: res.application.updatedAt,
              }
            : a,
        ),
      );
      setNotesDraft(res.application.notes);
      showSaved(true);
      loadApplications();
      setSelectedApp((curr) =>
        curr?.jobId === selectedApp.jobId
          ? {
              ...curr,
              notes: res.application.notes,
              updatedAt: res.application.updatedAt,
            }
          : curr,
      );
    } catch (err) {
      setToastError(
        err instanceof ApiError ? err.message : "Failed to save notes.",
      );
    } finally {
      setSavingNotes(false);
    }
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveDragId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over) return;

    const jobId = String(active.id);
    const targetCol = String(over.id);
    if (!TRACKER_COLUMN_IDS.has(targetCol)) return;

    const app = applications.find((a) => a.jobId === jobId);
    if (!app || app.status === targetCol) return;

    setMobileTab(targetCol as TrackerColumnStatus);
    void handleMoveStatus(app, targetCol as TrackerColumnStatus);
  }

  const columnsByStatus = useMemo(() => {
    const grouped: Record<TrackerColumnStatus, ApplicationRecord[]> = {
      saved: [],
      applied: [],
      interview: [],
      offer: [],
      rejected: [],
    };
    for (const app of applications) {
      if (app.status in grouped) {
        grouped[app.status as TrackerColumnStatus].push(app);
      }
    }
    return grouped;
  }, [applications]);

  const filtered = (id: TrackerColumnStatus) =>
    debouncedSearch
      ? columnsByStatus[id].filter((a) => matches(a, debouncedSearch))
      : columnsByStatus[id];
  const activeDragApp = useMemo(
    () => applications.find((a) => a.jobId === activeDragId) ?? null,
    [applications, activeDragId],
  );

  const hasAnyTracked = stats.totalTracked > 0 || applications.length > 0;

  return (
    <div className="space-y-6">
      {hint && (
        <div className="rounded-xl bg-indigo-500/10 p-4 text-sm dark:text-indigo-200">
          Drag cards between columns, or use the &#8943; menu &gt; Move to.{" "}
          <button
            className="underline"
            onClick={() => {
              localStorage.setItem("tracker-hint", "1");
              setHint(false);
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Application Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Keep every fresher IT application stage organized from Saved to
            Offer.
          </p>
        </div>

        <Link
          href="/jobs"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4338CA]"
        >
          <Briefcase className="h-4 w-4" />
          <span>Browse Fresher IT Jobs</span>
        </Link>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total tracked
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {stats.totalTracked}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Applied this week
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {stats.appliedThisWeek}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Interviewing
          </p>
          <p className="mt-1 text-2xl font-bold text-violet-600 dark:text-violet-400">
            {stats.interviews}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Offers
          </p>
          <p className="mt-1 text-2xl font-bold text-teal-600 dark:text-teal-400">
            {stats.offers}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <select
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value)}
              aria-label="Filter tracker by work mode"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All Work Modes</option>
              <option value="remote">Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site</option>
            </select>
          </div>

          <div className="md:col-span-6">
            <select
              value={sort}
              onChange={(e) =>
                setSort(e.target.value as "newest" | "oldest" | "company_asc")
              }
              aria-label="Sort tracked applications"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="newest">Newest updated</option>
              <option value="oldest">Oldest updated</option>
              <option value="company_asc">Company A–Z</option>
            </select>
          </div>
        </div>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search saved jobs by title, company or location"
            aria-label="Search tracked applications"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#5246E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          {searchInput && (
            <button
              aria-label="Clear search"
              onClick={() => setSearchInput("")}
              className="absolute right-1 top-1 grid size-8 place-items-center text-slate-500 dark:text-slate-300"
            >
              <X size={18} />
            </button>
          )}
        </div>
        {debouncedSearch &&
          !loading &&
          !applications.some((a) => matches(a, debouncedSearch)) && (
            <p role="status" className="mt-3 text-sm dark:text-slate-200">
              No matching jobs.{" "}
              <button className="underline" onClick={() => setSearchInput("")}>
                Clear search
              </button>
            </p>
          )}
      </section>

      {toastError ? (
        <div
          role="alert"
          className="fixed bottom-6 left-1/2 z-[100] -translate-x-1/2 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{toastError}</span>
          </span>
          <button
            type="button"
            onClick={() => setToastError(null)}
            aria-label="Dismiss error"
            className="rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
          {COLUMNS.map((col) => (
            <div
              key={col.id}
              className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs dark:border-red-900 dark:bg-slate-900">
          <AlertCircle className="mx-auto h-8 w-8 text-red-500" />
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {error}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadApplications();
            }}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : !hasAnyTracked && !debouncedSearch && workMode === "all" ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300">
            <Layers className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            Your Application Tracker is empty
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Save jobs or apply to fresher IT openings from the Jobs board to
            start tracking your progress from Saved to Offer.
          </p>
          <Link
            href="/jobs"
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#5246E5] px-5 text-xs font-semibold text-white shadow-xs hover:bg-[#4338CA]"
          >
            <Briefcase className="h-4 w-4" />
            <span>Explore Fresher IT Jobs</span>
          </Link>
        </div>
      ) : (
        <fieldset className="min-w-0" disabled={pending || savingNotes}>
          {pending && <Spinner />}
          <SearchContext.Provider value={debouncedSearch}>
            <DndContext
              id="application-tracker"
              accessibility={{
                screenReaderInstructions: {
                  draggable:
                    "Press Space to pick up, arrow keys to change column, Space to drop or Escape to cancel.",
                },
                announcements: {
                  onDragStart: ({ active }) =>
                    "Picked up " + active.data.current?.title,
                  onDragOver: ({ over }) =>
                    over ? "Over " + over.id : "Outside columns",
                  onDragEnd: ({ over }) =>
                    over ? "Dropped in " + over.id : "Move cancelled",
                  onDragCancel: () => "Move cancelled",
                },
              }}
              sensors={sensors}
              collisionDetection={(args) =>
                args.pointerCoordinates
                  ? pointerWithin(args)
                  : rectIntersection(args)
              }
              onDragCancel={() => setActiveDragId(null)}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              {/* Mobile column tabs */}
              <div
                role="tablist"
                aria-label="Application stages"
                className="flex gap-2 overflow-x-auto pb-1 lg:hidden"
              >
                {COLUMNS.map((col) => {
                  const isSelected = mobileTab === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setMobileTab(col.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        isSelected
                          ? "border-[#5246E5] bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300"
                          : "border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                      }`}
                    >
                      <span>{col.label}</span>
                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-800">
                        {filtered(col.id).length}
                        {debouncedSearch &&
                          " of " + columnsByStatus[col.id].length}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
                {COLUMNS.map((col) => (
                  <TrackerColumn
                    key={col.id}
                    col={col}
                    sort={sort}
                    dragged={activeDragApp}
                    visible={mobileTab === col.id || !!activeDragId}
                    total={columnsByStatus[col.id].length}
                    items={filtered(col.id)}
                    onOpenPanel={openSidePanel}
                    onMoveStatus={(app, s) => void handleMoveStatus(app, s)}
                    onMarkNotApplied={(app) => void handleMarkNotApplied(app)}
                    onRemove={(app) => void handleRemove(app)}
                  />
                ))}
              </div>

              <DragOverlay>
                {activeDragApp ? (
                  <TrackerCard
                    app={activeDragApp}
                    isDraggingOverlay
                    onOpenPanel={() => {}}
                    onMoveStatus={() => {}}
                    onMarkNotApplied={() => {}}
                    onRemove={() => {}}
                  />
                ) : null}
              </DragOverlay>
            </DndContext>
          </SearchContext.Provider>
        </fieldset>
      )}

      {/* Side Panel Drawer */}
      {selectedApp && selectedApp.job ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tracker-drawer-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePanel();
          }}
        >
          <aside className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    APPLICATION_STATUS_META[selectedApp.status].badgeClass
                  }`}
                >
                  {APPLICATION_STATUS_META[selectedApp.status].label}
                </span>
                <h2
                  id="tracker-drawer-title"
                  className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100"
                >
                  {selectedApp.job.title}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {selectedApp.job.company || "Company"}
                  {selectedApp.job.location
                    ? ` · ${selectedApp.job.location}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={closePanel}
                aria-label="Close details panel"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href={`/jobs/${selectedApp.job.id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Briefcase className="h-3.5 w-3.5" />
                <span>View Job Details</span>
              </Link>
              <button
                onClick={() =>
                  openPosting(
                    selectedApp.jobId,
                    selectedApp.job!.applyUrl,
                    () => router.push(`/jobs/${selectedApp.jobId}`),
                  )
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#5246E5] px-3 text-xs font-semibold text-white hover:bg-[#4338CA]"
              >
                <span>Open Original Link</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-6">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Quick Status Update
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {COLUMNS.map((col) => {
                  const active = selectedApp.status === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      disabled={pending || savingNotes}
                      onClick={() => void handleMoveStatus(selectedApp, col.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "border-[#5246E5] bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {active ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                      <span>{col.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6">
              <label
                htmlFor="tracker-notes-textarea"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                Notes
              </label>
              <textarea
                id="tracker-notes-textarea"
                ref={notesInputRef}
                rows={4}
                value={notesDraft}
                disabled={savingNotes}
                onChange={(e) => {
                  showSaved(false);
                  setNotesDraft(e.target.value);
                }}
                placeholder="Add dates, recruiter contacts, or follow-up reminders..."
                className="mt-2 min-h-28 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-600 dark:placeholder:text-slate-400 focus:border-[#5246E5] focus:bg-white dark:focus:bg-slate-800 dark:focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-400/50 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  disabled={savingNotes || pending}
                  onClick={() => void handleSaveNotes()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#5246E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
                >
                  {savingNotes ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  <span>
                    {savingNotes
                      ? "Saving..."
                      : notesSaved
                        ? "Notes saved"
                        : "Save Notes"}
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Status History
              </h3>
              <ul className="mt-3 space-y-2.5">
                {selectedApp.statusHistory.length === 0 ? (
                  <li className="text-xs text-slate-400">
                    No history recorded yet.
                  </li>
                ) : (
                  [...selectedApp.statusHistory].reverse().map((entry, idx) => (
                    <li
                      key={`${entry.status}-${entry.date}-${idx}`}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        <span>
                          {APPLICATION_STATUS_META[entry.status].label}
                        </span>
                      </span>
                      <span className="text-slate-400 dark:text-slate-500">
                        {new Date(entry.date).toLocaleString()}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </div>

            {selectedApp.job.description ? (
              <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Job Summary
                </h3>
                <p className="mt-2 line-clamp-6 whitespace-pre-line text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {selectedApp.job.description}
                </p>
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}

      <UndoToast toast={undoToast} onDismiss={() => setUndoToast(null)} />
    </div>
  );
}
