"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, authApi } from "@/lib/api";
import { loadProfile, type Data } from "./Matches";
import { ResumeUpload, uploadResume } from "./ResumeUpload";
import { SkillsInput } from "./SkillsInput";

type Props = {
  open: boolean;
  onClose: () => void;
  onContinue: () => Promise<void>;
  onProfileLoaded?: (profile: Data) => void;
};

const requiredItems = [
  { id: "resume", label: "Resume uploaded" },
  { id: "stack", label: "Primary role selected" },
  { id: "skills", label: "At least 3 skills added" },
] as const;

function profileSkills(profile?: Data): string[] {
  const skills = profile?.profile.skills;
  return Array.isArray(skills) ? skills : [];
}

export function ApplyGateDialog({ open, onClose, onContinue, onProfileLoaded }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Data | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const next = await loadProfile();
      setData(next);
      onProfileLoaded?.(next);
      return next;
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not load your profile.",
      );
      throw reason;
    } finally {
      setLoading(false);
    }
  }, [onProfileLoaded]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setFile(null);
      void refresh().catch(() => undefined);
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, refresh]);

  const completeRequirements = data?.required.filter((item) => item.complete).length ?? 0;
  const canApply = data?.canApply ?? false;

  async function saveRole(primaryStack: string) {
    if (!primaryStack || savingRole) return;
    setSavingRole(true);
    setError("");
    try {
      const secondaryStacks = Array.isArray(data?.profile.secondaryStacks)
        ? data.profile.secondaryStacks.filter((role) => role !== primaryStack)
        : [];
      await authApi.updateProfile({ primaryStack, secondaryStacks });
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save your role.");
    } finally {
      setSavingRole(false);
    }
  }

  async function saveSkills(skills: string[]) {
    await authApi.updateProfile({ skills });
    const next = await refresh();
    return profileSkills(next);
  }

  async function uploadSelectedResume() {
    if (!file || uploading) return;
    setUploading(true);
    setError("");
    try {
      await uploadResume(file, setProgress);
      setFile(null);
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Resume upload failed. Retry.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function continueToApply() {
    if (!canApply || continuing) return;
    setContinuing(true);
    setError("");
    try {
      await onContinue();
      onClose();
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === "PROFILE_INCOMPLETE") {
        await refresh().catch(() => undefined);
        setError("Your profile changed. Complete the remaining required items.");
      } else {
        setError(
          reason instanceof Error
            ? reason.message
            : "Could not continue to the application. Retry.",
        );
      }
    } finally {
      setContinuing(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="apply-gate-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={onClose}
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="space-y-5 p-5 sm:p-7">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2 id="apply-gate-title" className="text-xl font-bold">
              Complete 3 quick steps to apply
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Only these three profile items are required.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close apply requirements"
            onClick={onClose}
            className="rounded-lg px-3 py-1 text-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            ×
          </button>
        </header>

        <div>
          <div className="mb-1 flex justify-between text-xs font-semibold">
            <span>Required to apply</span>
            <span>{completeRequirements} of 3 complete</span>
          </div>
          <progress
            aria-label="Required profile items complete"
            className="h-2 w-full accent-indigo-600"
            value={completeRequirements}
            max={3}
          />
        </div>

        {loading && !data ? (
          <p role="status">Loading your profile...</p>
        ) : (
          <ol className="space-y-4">
            {requiredItems.map((item, index) => {
              const complete =
                data?.required.find((requirement) => requirement.id === item.id)
                  ?.complete ?? false;
              return (
                <li
                  key={item.id}
                  id={`apply-required-${item.id}`}
                  className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"
                >
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="grid size-6 place-items-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
                    >
                      {complete ? "✓" : index + 1}
                    </span>
                    <h3 className="font-semibold">{item.label}</h3>
                    <span className="ml-auto text-xs">
                      {complete ? "Complete" : "Required"}
                    </span>
                  </div>

                  {!complete && data && item.id === "resume" && (
                    <div className="mt-3 space-y-3">
                      <ResumeUpload
                        file={file}
                        busy={uploading}
                        progress={progress}
                        choose={(next, message) => {
                          setFile(next);
                          setError(message);
                        }}
                      />
                      {file && (
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => void uploadSelectedResume()}
                          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          {uploading ? "Uploading..." : "Upload resume"}
                        </button>
                      )}
                    </div>
                  )}

                  {!complete && data && item.id === "stack" && (
                    <label className="mt-3 block text-xs font-semibold">
                      Primary role
                      <select
                        aria-label="Primary role"
                        value={String(data.profile.primaryStack ?? "")}
                        disabled={savingRole || loading}
                        onChange={(event) => void saveRole(event.target.value)}
                        className="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value="">Choose your primary role...</option>
                        {data.stacks.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {data && item.id === "skills" && (
                    <div className="mt-3">
                      <SkillsInput
                        skills={profileSkills(data)}
                        primaryRole={String(data.profile.primaryStack ?? "")}
                        foundInResume={data.foundInResume ?? []}
                        onSave={saveSkills}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
        {error && !loading && !data && (
          <button
            type="button"
            onClick={() => void refresh().catch(() => undefined)}
            className="text-sm font-semibold text-indigo-600 underline dark:text-indigo-300"
          >
            Retry
          </button>
        )}
        <footer className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700"
          >
            Not now
          </button>
          {canApply && (
            <button
              type="button"
              disabled={continuing || loading}
              onClick={() => void continueToApply()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {continuing ? "Continuing..." : "Continue to apply"}
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
