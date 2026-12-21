"use client";

import { useUnsaved } from "@/components/app/SaveFeedback";

import Link from "next/link";
import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Loader2, Save } from "lucide-react";
import { NotificationControls } from "@/components/notifications/NotificationControls";
import {
  APP_NAME,
  ApiError,
  type ExperienceTier,
  notificationsApi,
  type NotificationPreferenceData,
} from "@/lib/api";

const IT_CATEGORY_OPTIONS = [
  "Software Development",
  "Web Development",
  "Mobile",
  "Data & AI",
  "DevOps & Cloud",
  "Cybersecurity",
  "QA & Testing",
  "UI/UX Design",
  "IT Support & Networking",
] as const;

const EXPERIENCE_TIER_OPTIONS: Array<{
  id: ExperienceTier;
  label: string;
  hint: string;
}> = [
  {
    id: "fresher",
    label: "Fresher (0–1 yr)",
    hint: "Intern, trainee, graduate, junior",
  },
  { id: "entry", label: "Entry (2–3 yrs)", hint: "Early-career IT roles" },
  {
    id: "stretch",
    label: "Stretch (2–5 yrs)",
    hint: "Roles where strong projects & skills can compensate",
  },
];

const WORK_MODE_OPTIONS: Array<{
  id: "remote" | "hybrid" | "onsite";
  label: string;
}> = [
  { id: "remote", label: "Remote" },
  { id: "hybrid", label: "Hybrid" },
  { id: "onsite", label: "On-site" },
];

export default function NotificationSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [dirty, change] = useState(false);
  const [ready, readySet] = useState(false);
  useUnsaved(dirty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<
    Omit<NotificationPreferenceData, "lastDigestSentAt">
  >({
    inApp: true,
    email: true,
    frequency: "instant",
    categories: [],
    locations: [],
    workModes: [],
    keywords: [],
    experienceTiers: ["fresher", "entry"],
  });
  const [locationsText, setLocationsText] = useState("");
  const [keywordsText, setKeywordsText] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await notificationsApi.getPreferences();
        if (cancelled) return;
        const p = res.preferences;
        readySet(true);
        setPrefs({
          inApp: p.inApp,
          email: p.email,
          frequency: p.frequency,
          categories: p.categories,
          locations: p.locations,
          workModes: p.workModes,
          keywords: p.keywords,
          experienceTiers: p.experienceTiers,
        });
        setLocationsText(p.locations.join(", "));
        setKeywordsText(p.keywords.join(", "));
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Failed to load notification preferences.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleCategory(cat: string) {
    setPrefs((curr) => ({
      ...curr,
      categories: curr.categories.includes(cat)
        ? curr.categories.filter((c) => c !== cat)
        : [...curr.categories, cat],
    }));
  }

  function toggleTier(tier: ExperienceTier) {
    setPrefs((curr) => {
      const exists = curr.experienceTiers.includes(tier);
      const next = exists
        ? curr.experienceTiers.filter((t) => t !== tier)
        : [...curr.experienceTiers, tier];
      return {
        ...curr,
        experienceTiers: next.length > 0 ? next : [tier],
      };
    });
  }

  function toggleWorkMode(mode: "remote" | "hybrid" | "onsite") {
    setPrefs((curr) => ({
      ...curr,
      workModes: curr.workModes.includes(mode)
        ? curr.workModes.filter((m) => m !== mode)
        : [...curr.workModes, mode],
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    setSavedMsg(null);

    const parsedLocations = locationsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedKeywords = keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await notificationsApi.updatePreferences({
        ...prefs,
        locations: parsedLocations,
        keywords: parsedKeywords,
      });
      setPrefs({
        inApp: res.preferences.inApp,
        email: res.preferences.email,
        frequency: res.preferences.frequency,
        categories: res.preferences.categories,
        locations: res.preferences.locations,
        workModes: res.preferences.workModes,
        keywords: res.preferences.keywords,
        experienceTiers: res.preferences.experienceTiers,
      });
      setLocationsText(res.preferences.locations.join(", "));
      setKeywordsText(res.preferences.keywords.join(", "));
      change(false);
      setSavedMsg("Notification preferences saved.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save preferences.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/notifications"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#4F46E5] dark:text-slate-400 dark:hover:text-indigo-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to notifications</span>
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Notification Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Control how and when {APP_NAME} notifies you about matching fresher IT
          roles.
        </p>
      </div>

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      ) : (
        <form
          onChange={() => {
            change(true);
            setSavedMsg(null);
          }}
          onClick={(e) => {
            if ((e.target as Element).closest('button[type="button"]')) {
              change(true);
              setSavedMsg(null);
            }
          }}
          onSubmit={handleSubmit}
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          {!ready && (
            <button type="button" onClick={() => window.location.reload()}>
              Retry loading settings
            </button>
          )}
          <fieldset disabled={!ready || saving} className="space-y-6">
            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                {error}
              </div>
            ) : null}

            {savedMsg ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>{savedMsg}</span>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3.5 text-sm dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={prefs.inApp}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, inApp: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-[#5246E5]"
                />
                <div>
                  <span className="block font-semibold text-slate-900 dark:text-slate-100">
                    In-app alerts
                  </span>
                  <span className="text-xs text-slate-500">
                    Bell icon &amp; feed
                  </span>
                </div>
              </label>

              <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3.5 text-sm dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={prefs.email}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, email: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-[#5246E5]"
                />
                <div>
                  <span className="block font-semibold text-slate-900 dark:text-slate-100">
                    Email digests
                  </span>
                  <span className="text-xs text-slate-500">
                    Includes unsubscribe link
                  </span>
                </div>
              </label>

              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <label
                  htmlFor="notif-frequency"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Digest frequency
                </label>
                <select
                  id="notif-frequency"
                  value={prefs.frequency}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      frequency: e.target.value as
                        "instant" | "daily" | "weekly",
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="instant">Instant (on every import)</option>
                  <option value="daily">Daily digest</option>
                  <option value="weekly">Weekly digest</option>
                </select>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Experience Tiers
              </p>
              <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
                {EXPERIENCE_TIER_OPTIONS.map((tier) => (
                  <label
                    key={tier.id}
                    className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <input
                      type="checkbox"
                      checked={prefs.experienceTiers.includes(tier.id)}
                      onChange={() => toggleTier(tier.id)}
                      className="mt-0.5 h-4 w-4 rounded accent-[#5246E5]"
                    />
                    <div>
                      <span className="block font-semibold text-slate-900 dark:text-slate-100">
                        {tier.label}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tier.hint}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                IT Categories (leave all unchecked for any category)
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {IT_CATEGORY_OPTIONS.map((cat) => {
                  const selected = prefs.categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? "border-[#5246E5] bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Work Modes (leave unchecked for any mode)
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {WORK_MODE_OPTIONS.map((wm) => {
                  const selected = prefs.workModes.includes(wm.id);
                  return (
                    <button
                      key={wm.id}
                      type="button"
                      onClick={() => toggleWorkMode(wm.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? "border-[#5246E5] bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {wm.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="pref-locations"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Preferred locations (comma-separated)
                </label>
                <input
                  id="pref-locations"
                  type="text"
                  value={locationsText}
                  onChange={(e) => setLocationsText(e.target.value)}
                  placeholder="e.g. Bengaluru, Kochi, Remote"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="pref-keywords"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Keywords / stack (comma-separated)
                </label>
                <input
                  id="pref-keywords"
                  type="text"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="e.g. React, TypeScript, Node.js, Python"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#5246E5] px-5 text-xs font-semibold text-white shadow-xs hover:bg-[#4338CA] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>{saving ? "Saving..." : "Save Preferences"}</span>
              </button>
            </div>
          </fieldset>
        </form>
      )}

      <NotificationControls variant="card" />
    </div>
  );
}
