"use client";

import styles from "./AppNavbar.module.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Briefcase,
  KanbanSquare,
  Loader2,
  LogOut,
  Menu,
  Settings,
  X,
  Moon,
  Sun,
  UserCircle2,
} from "lucide-react";
import { JobHundMark } from "@/components/auth/JobHundLogo";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { APP_NAME, authApi, type AuthUser } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/tracker", label: "Tracker", icon: KanbanSquare },
  { href: "/profile", label: "Profile", icon: UserCircle2 },
];

const THEME_EVENT = "jobhund-theme-change";

function subscribeTheme(callback: () => void) {
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getThemeSnapshot(): boolean {
  try {
    const stored = window.localStorage.getItem("jobhund_theme");
    if (stored === "dark") return true;
    if (stored === "light") return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

function getServerThemeSnapshot(): boolean {
  return false;
}

export function useNavbarTheme() {
  return useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );
}

type Panel = "navigation" | "account" | "notifications";
const control =
  "grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-700 transition-colors duration-150 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";
const popup =
  "absolute top-full right-3 mt-1 max-h-[calc(100dvh-5rem)] w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-2 text-sm text-slate-900 shadow-xl md:right-6 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const row =
  "flex w-full items-center gap-2 rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-slate-100 dark:hover:bg-slate-800";

export function AppNavbar({ user }: { user: AuthUser | null }) {
  const pathname = usePathname();
  const logoutStarted = useRef(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const darkMode = useNavbarTheme();
  const [panel, setPanel] = useState<Panel | null>(null);
  const header = useRef<HTMLElement>(null);
  const initials =
    user?.fullName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || user?.email[0]?.toUpperCase();

  function toggle(next: Panel) {
    setPanel((current) => (current === next ? null : next));
  }

  useEffect(() => {
    if (!panel) return;
    const trigger = header.current?.querySelector<HTMLButtonElement>(
      'button[aria-expanded="true"]',
    );
    function dismiss(event: Event) {
      if (
        !(event.target instanceof Node) ||
        !trigger?.parentElement?.contains(event.target)
      ) {
        setPanel(null);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPanel(null);
        trigger?.focus();
      }
    }
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [panel]);

  useEffect(() => {
    if (panel !== "navigation") return;
    const desktop = matchMedia("(min-width: 48rem)");
    const close = () => setPanel(null);
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, [panel]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  function toggleTheme() {
    const next = !darkMode;
    try {
      window.localStorage.setItem("jobhund_theme", next ? "dark" : "light");
    } catch {
      alert("Theme could not be saved. Browser storage is unavailable.");
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  async function handleLogout() {
    if (logoutStarted.current) return;
    logoutStarted.current = true;
    setLoggingOut(true);
    try {
      await authApi.logout();
    } catch {
      // Only the same-origin server can expire the HttpOnly cookie if Render is down.
      await fetch("/api/clear-session", {
        method: "POST",
        headers: { "X-Clear-Session": "1" },
        signal: AbortSignal.timeout(1_500),
      }).catch(() => undefined);
    } finally {
      setPanel(null);
      setLoggingOut(false);
      // Discard the dashboard's server-provided user and cached route tree.
      window.location.replace("/login");
    }
  }

  function links() {
    return NAV_ITEMS.map(({ href, icon: Icon, label }) => {
      const active = pathname === href || pathname.startsWith(href + "/");
      return (
        <Link
          key={href}
          href={href}
          prefetch={false}
          aria-current={active ? "page" : undefined}
          className={
            active
              ? "flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2.5 font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200"
              : row
          }
        >
          <Icon size={16} />
          {label}
        </Link>
      );
    });
  }

  return (
    <header
      ref={header}
      className={styles.header}
      onClick={(event) => {
        if ((event.target as Element).closest("a")) setPanel(null);
      }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded-lg focus:bg-indigo-600 focus:p-2 focus:text-white"
      >
        Skip to content
      </a>
      <div className="relative mx-auto flex h-full max-w-6xl items-center gap-2 whitespace-nowrap px-3 text-sm font-medium sm:px-6 md:gap-4">
        <Link
          prefetch={false}
          href={user ? "/jobs" : "/"}
          aria-label={APP_NAME}
          className="flex shrink-0 items-center gap-2 rounded-lg text-[17px] font-bold tracking-tight"
        >
          <span className="grid size-8 place-items-center rounded-lg bg-[#5246E5] text-white">
            <JobHundMark />
          </span>
          <span className={user ? "" : "hidden min-[355px]:inline"}>
            {APP_NAME}
          </span>
        </Link>
        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {links()}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {user && (
            <NotificationBell
              open={panel === "notifications"}
              setOpen={(open) => setPanel(open ? "notifications" : null)}
            />
          )}
          <button
            type="button"
            onClick={toggleTheme}
            className={control}
            aria-label={
              darkMode ? "Switch to light mode" : "Switch to dark mode"
            }
          >
            {darkMode ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          {user ? (
            <div>
              <button
                type="button"
                aria-label={"Account menu for " + user.fullName}
                aria-expanded={panel === "account"}
                onClick={() => toggle("account")}
                className="flex items-center gap-2 rounded-full text-xs font-semibold"
              >
                <span className="grid size-9 place-items-center rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-100">
                  {initials}
                </span>
                <span className="hidden max-w-36 truncate lg:block">
                  {user.fullName}
                </span>
              </button>
              {panel === "account" && (
                <div className={popup}>
                  <div className="mb-1 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
                    <p className="truncate font-semibold">{user.fullName}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {user.email}
                    </p>
                  </div>
                  <Link className={row} href="/profile">
                    <UserCircle2 size={16} />
                    Profile
                  </Link>
                  <Link className={row} href="/notifications/settings">
                    <Settings size={16} />
                    Notification settings
                  </Link>
                  <button
                    type="button"
                    className={row}
                    onClick={handleLogout}
                    disabled={loggingOut}
                  >
                    {loggingOut ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <LogOut size={16} />
                    )}
                    {loggingOut ? "Logging out..." : "Log out"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link
                href="/login"
                aria-current={pathname === "/login" ? "page" : undefined}
                className="rounded-lg px-1 py-2 text-xs hover:underline aria-[current=page]:underline md:px-3 md:text-sm"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                aria-current={pathname === "/signup" ? "page" : undefined}
                className="rounded-lg bg-indigo-600 px-2 py-2 text-xs font-semibold text-white hover:bg-indigo-700 aria-[current=page]:underline md:px-4 md:text-sm"
              >
                Sign up
              </Link>
            </>
          )}
          <div className="md:hidden">
            <button
              type="button"
              className={control}
              aria-label="Navigation menu"
              aria-expanded={panel === "navigation"}
              onClick={() => toggle("navigation")}
            >
              {panel === "navigation" ? <X size={20} /> : <Menu size={20} />}
            </button>
            {panel === "navigation" && (
              <nav className={popup} aria-label="Primary">
                {links()}
              </nav>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
