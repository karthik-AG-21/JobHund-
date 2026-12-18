"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  Briefcase,
  KanbanSquare,
  Loader2,
  LogOut,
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

export function AppNavbar({ user }: { user: AuthUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const darkMode = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  function toggleTheme() {
    const next = !darkMode;
    try {
      window.localStorage.setItem("jobhund_theme", next ? "dark" : "light");
    } catch {
      alert("Theme could not be saved. Browser storage is unavailable.")
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await authApi.logout();
      router.replace("/login");
      router.refresh();
    } catch(error) {
      setLoggingOut(false);
      alert(error instanceof Error?error.message:"Sign out failed. Try again.");
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link prefetch={false} href="/jobs" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#5246E5] text-white shadow-sm">
              <JobHundMark className="h-4.5 w-4.5" />
            </div>
            <span className="text-[17px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {APP_NAME}
            </span>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  prefetch={false}
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    isActive
                      ? "bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden sm:block text-right">
            <p className="text-[12.5px] font-semibold text-slate-900 leading-tight dark:text-slate-100">
              {user.fullName}
            </p>
            <p className="text-[11px] text-slate-500 leading-tight dark:text-slate-400">
              {user.email}
            </p>
          </div>

          <NotificationBell />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            title={darkMode ? "Light mode" : "Dark mode"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {loggingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {loggingOut ? "Logging out..." : "Log out"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
