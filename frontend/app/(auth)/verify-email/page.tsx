"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Mail, RefreshCw } from "lucide-react";
import {
  AuthAlert,
  AuthInput,
  useAuthFormError,
} from "@/components/auth/AuthFormParts";
import { authApi } from "@/lib/api";
import { mapAuthError } from "@/lib/authErrors";
import { validateEmail } from "@/lib/validation";

const inFlightVerifications = new Map<
  string,
  ReturnType<typeof authApi.verifyEmail>
>();

function verifyEmailOnce(token: string) {
  const existing = inFlightVerifications.get(token);
  if (existing) return existing;

  const request = authApi.verifyEmail(token).catch(error=>{inFlightVerifications.delete(token);throw error});
  inFlightVerifications.set(token, request);
  return request;
}

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const initialEmail = searchParams.get("email") || "";

  const [status, setStatus] = useState<"verifying" | "success" | "error">(
    token ? "verifying" : "error"
  );
  const [message, setMessage] = useState<string>(
    token
      ? "Verifying your email address..."
      : "This verification link has expired or is invalid. Request a new one below."
  );

  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | undefined>();
  const [resending, setResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState<string | null>(null);
  const resendError = useAuthFormError("resend");

  useEffect(() => {
    if (!token) return;

    let cancelled = false;
    let redirectTimer: ReturnType<typeof setTimeout> | undefined;

    verifyEmailOnce(token)
      .then(() => {
        if (cancelled) return;
        try {
          const channel = new BroadcastChannel("jobhund_auth");
          channel.postMessage({ type: "EMAIL_VERIFIED" });
          channel.close();
        } catch {
          // Ignore if BroadcastChannel is unsupported
        }
        setStatus("success");
        setMessage("Your email has been verified.");
        redirectTimer = setTimeout(() => {
          router.replace("/jobs");
          router.refresh();
        }, 700);
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus("error");
        setMessage(mapAuthError(err, "verify").message);
      });

    return () => {
      cancelled = true;
      if (redirectTimer) {
        clearTimeout(redirectTimer);
      }
    };
  }, [token, router]);

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    setResendSuccess(null);
    resendError.clear();

    const err = validateEmail(email);
    if (err) {
      setEmailError(err);
      return;
    }

    setEmailError(undefined);
    setResending(true);
    try {
      await authApi.resendVerification(email.trim());
      setResendSuccess(
        "If an unverified account matches this email, a new link is on its way.",
      );
    } catch (apiErr) {
      const mapped = resendError.report(apiErr);
      setEmailError(mapped.fieldErrors.email);
    } finally {
      setResending(false);
    }
  }

  return (
    <div>
      {status === "verifying" ? (
        <div className="py-6 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950 dark:text-indigo-300 dark:border-indigo-800">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <h2 className="text-[22px] font-bold tracking-tight text-slate-900">
            Verifying your email
          </h2>
          <p className="mt-2 text-[13px] text-slate-500 dark:text-slate-400">{message}</p>
        </div>
      ) : null}

      {status === "success" ? (
        <div className="py-6 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
            Email verified
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
            {message}
          </p>
          <div className="mt-5 inline-flex items-center justify-center gap-2 rounded-full border border-indigo-100 bg-indigo-50/70 px-4 py-2 text-[12.5px] font-medium text-[#4F46E5] dark:bg-indigo-950 dark:text-indigo-300 dark:border-indigo-800">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Redirecting to Jobs dashboard...</span>
          </div>
        </div>
      ) : null}

      {status === "error" ? (
        <div>
          <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
            Verification failed
          </h2>
          <p className="mt-1.5 mb-5 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
            Your link may have expired or already been used. Request a fresh
            verification email below.
          </p>

          {message ? (
            <AuthAlert
              variant="error"
              message={message}
              onDismiss={() => setMessage("")}
            />
          ) : null}
          {resendSuccess ? (
            <AuthAlert
              variant="success"
              message={resendSuccess}
              onDismiss={() => setResendSuccess(null)}
            />
          ) : null}
          {resendError.error ? (
            <AuthAlert
              variant="error"
              message={resendError.error.message}
              onDismiss={resendError.clear}
            />
          ) : null}

          <form onSubmit={handleResend} noValidate className="space-y-4">
            <AuthInput
              id="resend-email"
              name="email"
              type="email"
              autoComplete="email"
              label="Email address"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(undefined);
              }}
              error={emailError}
              icon={<Mail className="h-4 w-4" />}
            />

            <button
              type="submit"
              disabled={resending || resendError.retrySeconds > 0}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#5246E5] px-4 text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#4338CA] disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${resending ? "animate-spin" : ""}`} />
              <span>
                {resending ? "Sending new link..." : "Resend Verification Link"}
              </span>
            </button>
          </form>

          <div className="mt-5 text-center">
            <Link
              href="/login"
              className="text-[12.5px] font-medium text-[#4F46E5] hover:text-[#4338CA] dark:text-indigo-300 dark:hover:text-indigo-200"
            >
              &larr; Back to Log In
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
