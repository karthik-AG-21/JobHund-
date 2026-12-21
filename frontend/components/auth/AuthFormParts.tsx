"use client";

import Link from "next/link";
import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  X,
} from "lucide-react";
import {
  mapAuthError,
  type AuthErrorAction,
  type AuthFieldErrors,
  type AuthFormContext,
} from "@/lib/authErrors";
import { getAuthContextMessage, type AuthContextPurpose } from "@/lib/validation";

export function AuthContextBanner({
  path,
  purpose = "login",
}: {
  path: string;
  purpose?: AuthContextPurpose;
}) {
  const message = getAuthContextMessage(path, purpose);
  if (!message) return null;
  return (
    <div className="mb-5 flex items-center gap-2 rounded-lg border border-[#E6E8F2] bg-[#F3F4FA] px-3.5 py-2 text-[12px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
      <Lock
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-300"
      />
      <span>{message}</span>
    </div>
  );
}

export function AuthSegmentedTabs({
  tabs,
}: {
  tabs: Array<{ label: string; href: string; active: boolean }>;
}) {
  return (
    <nav
      aria-label="Authentication view switcher"
      className="mb-6 grid grid-cols-2 rounded-xl bg-[#F1F3F9] p-1 dark:bg-slate-800"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={`rounded-lg py-2 text-center text-[12.5px] transition-all ${
            tab.active
              ? "bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100"
              : "font-medium text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

export function AuthAlert({
  variant,
  message,
  action,
  onDismiss,
}: {
  variant: "error" | "success" | "info";
  message: string;
  action?: React.ReactNode;
  onDismiss?: () => void;
}) {
  const styles =
    variant === "error"
      ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
      : variant === "success"
        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
        : "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-100";

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      aria-live={variant === "error" ? "assertive" : "polite"}
      className={`mb-4 rounded-lg border px-3.5 py-2.5 text-[12.5px] leading-relaxed ${styles}`}
    >
      <div className="flex items-start gap-2">
        {variant === "success" ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p>{message}</p>
          {action ? <div className="mt-2">{action}</div> : null}
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100 focus-visible:outline-2"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function useAuthFormError(context: AuthFormContext) {
  const [error, setError] = useState<{
    message: string;
    fieldErrors: AuthFieldErrors;
    action?: AuthErrorAction;
  } | null>(null);
  const [retrySeconds, setRetrySeconds] = useState(0);

  useEffect(() => {
    if (retrySeconds <= 0) return;
    const timer = window.setTimeout(
      () => setRetrySeconds((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [retrySeconds]);

  function clear() {
    setError(null);
    setRetrySeconds(0);
  }

  function report(
    reason: unknown,
    overrideContext: AuthFormContext = context,
  ) {
    const mapped = mapAuthError(reason, overrideContext);
    setError(mapped);
    setRetrySeconds(mapped.retryAfterSeconds ?? 0);
    return mapped;
  }

  const message =
    error && retrySeconds > 0
      ? `${error.message} Try again in ${retrySeconds} seconds.`
      : error?.message ?? null;

  return {
    error: error ? { ...error, message: message ?? error.message } : null,
    retrySeconds,
    clear,
    report,
  };
}

interface AuthInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  icon: React.ReactNode;
  error?: string;
  rightLabel?: React.ReactNode;
  isPassword?: boolean;
}

export function AuthInput({
  id,
  label,
  icon,
  error,
  rightLabel,
  isPassword = false,
  type = "text",
  ...rest
}: AuthInputProps) {
  const [showPassword, setShowPassword] = useState(false);
  const effectiveType = isPassword ? (showPassword ? "text" : "password") : type;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-[12.5px] font-medium text-slate-700"
        >
          {label}
        </label>
        {rightLabel}
      </div>

      <div
        className={`flex h-10 items-center gap-2.5 rounded-lg border bg-white px-3 dark:bg-slate-900 transition-all focus-within:ring-2 ${
          error
            ? "border-red-400 focus-within:border-red-500 focus-within:ring-red-500/15"
            : "border-slate-200 dark:border-slate-700 dark:focus-within:border-indigo-400 dark:focus-within:ring-indigo-400/40 focus-within:border-[#4F46E5] focus-within:ring-[#4F46E5]/15"
        }`}
      >
        <span className="shrink-0 text-slate-400">{icon}</span>
        <input
          id={id}
          type={effectiveType}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-full w-full min-w-0 bg-transparent text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
          {...rest}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 focus:outline-none"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        ) : null}
      </div>

      {error ? (
        <p id={`${id}-error`} className="mt-1 text-[11.5px] text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function AuthSubmitButton({
  loading,
  loadingText,
  children,
  disabled,
}: {
  loading: boolean;
  loadingText: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={loading || disabled}
      className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#5246E5] px-4 text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#4338CA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5246E5] disabled:cursor-not-allowed disabled:opacity-60"
    >
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{loadingText}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
