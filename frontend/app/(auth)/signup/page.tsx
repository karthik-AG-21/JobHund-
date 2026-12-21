"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useEffect, useState } from "react";
import { CheckCircle2, Lock, Mail, RefreshCw, User } from "lucide-react";
import {
  AuthAlert,
  AuthContextBanner,
  AuthInput,
  AuthSegmentedTabs,
  AuthSubmitButton,
  useAuthFormError,
} from "@/components/auth/AuthFormParts";
import { APP_NAME, authApi } from "@/lib/api";
import {
  getSafeNextPath,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validatePassword,
} from "@/lib/validation";

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const safeNext = getSafeNextPath(rawNext);
  const nextQuery = rawNext
    ? `?next=${encodeURIComponent(safeNext)}`
    : "";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const authError = useAuthFormError("signup");
  const [loading, setLoading] = useState(false);

  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!registeredEmail) return;

    let cancelled = false;
    let checking = false;

    const redirectIfVerified = async () => {
      if (cancelled || checking) return;
      checking = true;
      try {
        await authApi.me();
        if (!cancelled) {
          router.replace(safeNext);
          router.refresh();
        }
      } catch {
        // Still waiting for verification
      } finally {
        checking = false;
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void redirectIfVerified();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("jobhund_auth");
      channel.onmessage = (event) => {
        if (event.data?.type === "EMAIL_VERIFIED") {
          void redirectIfVerified();
        }
      };
    } catch {
      // Ignore if BroadcastChannel is unsupported
    }

    const pollInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void redirectIfVerified();
      }
    }, 4000);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      channel?.close();
      clearInterval(pollInterval);
    };
  }, [registeredEmail, router, safeNext]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    authError.clear();
    setResendFeedback(null);

    const fullNameErr = validateFullName(fullName);
    const emailErr = validateEmail(email);
    const passwordErr = validatePassword(password);
    const confirmErr = validateConfirmPassword(password, confirmPassword);

    if (fullNameErr || emailErr || passwordErr || confirmErr) {
      setFieldErrors({
        fullName: fullNameErr,
        email: emailErr,
        password: passwordErr,
        confirmPassword: confirmErr,
      });
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      const res = await authApi.register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        confirmPassword,
      });
      setRegisteredEmail(res.email || email.trim());
    } catch (err) {
      const mapped = authError.report(err);
      setFieldErrors({
        fullName: mapped.fieldErrors.fullName,
        email: mapped.fieldErrors.email,
        password: mapped.fieldErrors.password,
        confirmPassword: mapped.fieldErrors.confirmPassword,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleResend(targetEmail?: string) {
    const emailToSend = (targetEmail ?? registeredEmail ?? email).trim();
    if (!emailToSend) return;
    setResending(true);
    setResendFeedback(null);
    authError.clear();
    try {
      await authApi.resendVerification(emailToSend);
      setResendFeedback(
        "If an unverified account matches this email, a new link is on its way.",
      );
    } catch (err) {
      authError.report(err, "resend");
    } finally {
      setResending(false);
    }
  }

  if (registeredEmail) {
    return (
      <div>
        {rawNext ? (
          <AuthContextBanner path={safeNext} purpose="signup" />
        ) : null}
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950 dark:text-indigo-300 dark:border-indigo-800">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
          Verify your email
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
          We sent a verification link to{" "}
          <span className="font-semibold text-slate-900">{registeredEmail}</span>.
          Open the link in your inbox to verify your account and enter{" "}
          {APP_NAME}.
        </p>

        <div className="mt-5">
          {resendFeedback ? (
            <AuthAlert
              variant="success"
              message={resendFeedback}
              onDismiss={() => setResendFeedback(null)}
            />
          ) : null}
          {authError.error ? (
            <AuthAlert
              variant="error"
              message={authError.error.message}
              onDismiss={authError.clear}
              action={
                authError.error.action === "resend-verification" ? (
              <button
                type="button"
                onClick={() => void handleResend(email)}
                disabled={resending || authError.retrySeconds > 0}
                className="font-semibold underline underline-offset-2 disabled:opacity-60"
              >
                {resending ? "Sending email..." : "Resend email"}
              </button>
                ) : authError.error.action === "login" ? (
                  <Link
                    href={`/login${nextQuery}`}
                    className="font-semibold underline underline-offset-2"
                  >
                    Log in instead
                  </Link>
                ) : undefined
              }
            />
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => handleResend()}
          disabled={resending || authError.retrySeconds > 0}
          className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-[13.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-4 w-4 ${resending ? "animate-spin" : ""}`} />
          <span>
            {resending ? "Sending new link..." : "Resend verification email"}
          </span>
        </button>

        <div className="mt-5 text-center">
          <Link
            href={`/login${nextQuery}`}
            className="text-[12.5px] font-medium text-[#4F46E5] hover:text-[#4338CA] dark:text-indigo-300 dark:hover:text-indigo-200"
          >
            &larr; Back to Log In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      {rawNext ? (
        <AuthContextBanner path={safeNext} purpose="signup" />
      ) : null}
      <AuthSegmentedTabs
        tabs={[
          { label: "Log In", href: `/login${nextQuery}`, active: false },
          { label: "Sign Up", href: `/signup${nextQuery}`, active: true },
        ]}
      />

      <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
        Create your account
      </h2>
      <p className="mt-1.5 mb-5 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
        Sign up with your email to access Jobs, Profile, and Tracker.
      </p>

      {resendFeedback ? (
        <AuthAlert
          variant="success"
          message={resendFeedback}
          onDismiss={() => setResendFeedback(null)}
        />
      ) : null}

      {authError.error ? (
        <AuthAlert
          variant="error"
          message={authError.error.message}
          onDismiss={authError.clear}
          action={
            authError.error.action === "resend-verification" ? (
              <button
                type="button"
                onClick={() => void handleResend(email)}
                disabled={resending || authError.retrySeconds > 0}
                className="font-semibold underline underline-offset-2 disabled:opacity-60"
              >
                {resending ? "Sending email..." : "Resend email"}
              </button>
            ) : authError.error.action === "login" ? (
              <Link
                href={`/login${nextQuery}`}
                className="font-semibold underline underline-offset-2"
              >
                Log in instead
              </Link>
            ) : undefined
          }
        />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
        <AuthInput
          id="signup-fullname"
          name="fullName"
          type="text"
          autoComplete="name"
          label="Full name"
          placeholder="Alex Morgan"
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            if (fieldErrors.fullName) {
              setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
            }
          }}
          error={fieldErrors.fullName}
          icon={<User className="h-4 w-4" />}
        />

        <AuthInput
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          label="Email address"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) {
              setFieldErrors((prev) => ({ ...prev, email: undefined }));
            }
          }}
          error={fieldErrors.email}
          icon={<Mail className="h-4 w-4" />}
        />

        <AuthInput
          id="signup-password"
          name="password"
          isPassword
          autoComplete="new-password"
          label="Password"
          placeholder="Minimum 8 characters"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) {
              setFieldErrors((prev) => ({ ...prev, password: undefined }));
            }
          }}
          error={fieldErrors.password}
          icon={<Lock className="h-4 w-4" />}
        />

        <AuthInput
          id="signup-confirm-password"
          name="confirmPassword"
          isPassword
          autoComplete="new-password"
          label="Confirm password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (fieldErrors.confirmPassword) {
              setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }
          }}
          error={fieldErrors.confirmPassword}
          icon={<Lock className="h-4 w-4" />}
        />

        <AuthSubmitButton
          loading={loading}
          loadingText="Creating account..."
          disabled={authError.retrySeconds > 0}
        >
          Create {APP_NAME} Account
        </AuthSubmitButton>
      </form>

      <p className="mt-5 text-center text-[12.5px] text-slate-500 dark:text-slate-400">
        Already have an account?{" "}
        <Link
          href={`/login${nextQuery}`}
          className="font-semibold text-[#4F46E5] hover:text-[#4338CA] dark:text-indigo-300 dark:hover:text-indigo-200"
        >
          Log in
        </Link>
      </p>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />}>
      <SignupForm />
    </Suspense>
  );
}
