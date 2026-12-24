"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";
import { Lock, Mail } from "lucide-react";
import {
  AuthAlert,
  AuthContextBanner,
  AuthInput,
  AuthSegmentedTabs,
  AuthSubmitButton,
  useAuthFormError,
} from "@/components/auth/AuthFormParts";
import { ApiError, APP_NAME, authApi } from "@/lib/api";
import {
  getSafeNextPath,
  validateEmail,
  validatePassword,
} from "@/lib/validation";

function LoginForm() {
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const resetSuccess = searchParams.get("reset") === "success";
  const safeNext = getSafeNextPath(rawNext);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const authError = useAuthFormError("login");
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const nextQuery = rawNext ? `?next=${encodeURIComponent(safeNext)}` : "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    authError.clear();
    setResendMessage(null);

    const emailErr = validateEmail(email);
    const passwordErr = validatePassword(password);
    if (emailErr || passwordErr) {
      setFieldErrors({ email: emailErr, password: passwordErr });
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      const login = await authApi.login({ email: email.trim(), password });
      const session = await authApi.me().catch((error) => {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      });
      if (!session?.user?.isVerified || session.user.id !== login.user.id) {
        throw new ApiError("Session confirmation failed", 401, "SESSION_UNCONFIRMED");
      }
      window.location.replace(safeNext);
    } catch (err) {
      const mapped = authError.report(err);
      setFieldErrors({
        email: mapped.fieldErrors.email,
        password: mapped.fieldErrors.password,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleResendVerification() {
    const emailErr = validateEmail(email);
    if (emailErr) {
      setFieldErrors((prev) => ({ ...prev, email: emailErr }));
      return;
    }

    setResending(true);
    setResendMessage(null);
    authError.clear();
    try {
      await authApi.resendVerification(email.trim());
      setResendMessage(
        "If an unverified account matches this email, a new link is on its way.",
      );
    } catch (err) {
      authError.report(err, "resend");
    } finally {
      setResending(false);
    }
  }

  return (
    <div>
      {rawNext ? <AuthContextBanner path={safeNext} /> : null}

      <AuthSegmentedTabs
        tabs={[
          { label: "Log In", href: `/login${nextQuery}`, active: true },
          { label: "Sign Up", href: `/signup${nextQuery}`, active: false },
        ]}
      />

      <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
        Welcome back
      </h2>
      <p className="mt-1.5 mb-5 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
        Log in with your email to access Jobs, Profile, and Tracker.
      </p>

      {resetSuccess ? (
        <AuthAlert
          variant="success"
          message="Your password has been updated. Please log in with your new password."
        />
      ) : null}

      {resendMessage ? (
        <AuthAlert
          variant="success"
          message={resendMessage}
          onDismiss={() => setResendMessage(null)}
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
                onClick={handleResendVerification}
                disabled={resending || authError.retrySeconds > 0}
                className="font-semibold underline underline-offset-2 disabled:opacity-60"
              >
                {resending ? "Sending email..." : "Resend email"}
              </button>
            ) : undefined
          }
        />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthInput
          id="login-email"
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
          id="login-password"
          name="password"
          isPassword
          autoComplete="current-password"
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
          rightLabel={
            <Link
              href={`/forgot-password${nextQuery}`}
              className="text-[12px] font-medium text-[#4F46E5] hover:text-[#4338CA] dark:text-indigo-300 dark:hover:text-indigo-200"
            >
              Forgot password?
            </Link>
          }
        />

        <AuthSubmitButton
          loading={loading}
          loadingText="Logging in..."
          disabled={authError.retrySeconds > 0}
        >
          Log In to {APP_NAME}
        </AuthSubmitButton>
      </form>

      <p className="mt-5 text-center text-[12.5px] text-slate-500 dark:text-slate-400">
        Don&apos;t have an account?{" "}
        <Link
          href={`/signup${nextQuery}`}
          className="font-semibold text-[#4F46E5] hover:text-[#4338CA] dark:text-indigo-300 dark:hover:text-indigo-200"
        >
          Sign up
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />}>
      <LoginForm />
    </Suspense>
  );
}
