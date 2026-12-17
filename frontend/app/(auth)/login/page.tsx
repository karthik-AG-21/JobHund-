"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";
import { Lock, Mail } from "lucide-react";
import {
  AuthAlert,
  AuthContextBanner,
  AuthInput,
  AuthSegmentedTabs,
  AuthSubmitButton,
} from "@/components/auth/AuthFormParts";
import { ApiError, APP_NAME, authApi } from "@/lib/api";
import {
  getSafeNextPath,
  validateEmail,
  validatePassword,
} from "@/lib/validation";

function LoginForm() {
  const router = useRouter();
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
  const [formError, setFormError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const nextQuery = rawNext ? `?next=${encodeURIComponent(safeNext)}` : "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setResendMessage(null);
    setNeedsVerification(false);

    const emailErr = validateEmail(email);
    const passwordErr = validatePassword(password);
    if (emailErr || passwordErr) {
      setFieldErrors({ email: emailErr, password: passwordErr });
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      await authApi.login({ email: email.trim(), password });
      router.replace(safeNext);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.errors) {
          setFieldErrors({
            email: err.errors.email?.[0],
            password: err.errors.password?.[0],
          });
        }
        if (err.code === "EMAIL_NOT_VERIFIED") {
          setNeedsVerification(true);
        }
      } else {
        setFormError("Unable to log in right now. Please try again.");
      }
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
    try {
      const res = await authApi.resendVerification(email.trim());
      setResendMessage(res.message);
      setFormError(null);
      setNeedsVerification(false);
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : "Unable to resend verification email."
      );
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
      <p className="mt-1.5 mb-5 text-[12.5px] leading-relaxed text-slate-500">
        Log in with your email to access Jobs, Profile, and Tracker.
      </p>

      {resetSuccess ? (
        <AuthAlert
          variant="success"
          message="Your password has been updated. Please log in with your new password."
        />
      ) : null}

      {resendMessage ? (
        <AuthAlert variant="success" message={resendMessage} />
      ) : null}

      {formError ? (
        <AuthAlert
          variant="error"
          message={formError}
          action={
            needsVerification ? (
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={resending}
                className="font-semibold text-red-800 underline underline-offset-2 hover:text-red-950 disabled:opacity-60"
              >
                {resending ? "Sending verification email..." : "Resend verification email"}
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
              href="/forgot-password"
              className="text-[12px] font-medium text-[#4F46E5] hover:text-[#4338CA]"
            >
              Forgot password?
            </Link>
          }
        />

        <AuthSubmitButton loading={loading} loadingText="Logging in...">
          Log In to {APP_NAME}
        </AuthSubmitButton>
      </form>

      <p className="mt-5 text-center text-[12.5px] text-slate-500">
        Don&apos;t have an account?{" "}
        <Link
          href={`/signup${nextQuery}`}
          className="font-semibold text-[#4F46E5] hover:text-[#4338CA]"
        >
          Sign up
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-slate-100" />}>
      <LoginForm />
    </Suspense>
  );
}
