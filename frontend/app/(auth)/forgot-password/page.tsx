"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";
import { Mail } from "lucide-react";
import {
  AuthAlert,
  AuthContextBanner,
  AuthInput,
  AuthSegmentedTabs,
  AuthSubmitButton,
  useAuthFormError,
} from "@/components/auth/AuthFormParts";
import { authApi } from "@/lib/api";
import { getSafeNextPath, validateEmail } from "@/lib/validation";

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const safeNext = getSafeNextPath(rawNext);
  const nextQuery = rawNext ? `?next=${encodeURIComponent(safeNext)}` : "";
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const authError = useAuthFormError("forgot");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    authError.clear();
    setSuccessMessage(null);

    const err = validateEmail(email);
    if (err) {
      setEmailError(err);
      return;
    }

    setEmailError(undefined);
    setLoading(true);

    try {
      await authApi.forgotPassword(email.trim());
      setSuccessMessage(
        "If an account exists for this email, you’ll receive a reset link shortly.",
      );
    } catch (apiErr) {
      const mapped = authError.report(apiErr);
      setEmailError(mapped.fieldErrors.email);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {rawNext ? (
        <AuthContextBanner path={safeNext} purpose="recovery" />
      ) : null}
      <AuthSegmentedTabs
        tabs={[
          { label: "Forgot", href: `/forgot-password${nextQuery}`, active: true },
          { label: "Reset", href: `/reset-password${nextQuery}`, active: false },
        ]}
      />

      <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
        Reset your password
      </h2>
      <p className="mt-1.5 mb-5 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
        Enter your account email and we will send a secure recovery link.
      </p>

      {successMessage ? (
        <AuthAlert
          variant="success"
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      ) : null}
      {authError.error ? (
        <AuthAlert
          variant="error"
          message={authError.error.message}
          onDismiss={authError.clear}
        />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthInput
          id="forgot-email"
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

        <AuthSubmitButton
          loading={loading}
          loadingText="Sending reset link..."
          disabled={authError.retrySeconds > 0}
        >
          Send Reset Link
        </AuthSubmitButton>
      </form>

      <div className="mt-5 text-center space-y-1.5">
        <div>
          <Link
            href={`/login${nextQuery}`}
            className="text-[12.5px] font-medium text-[#4F46E5] hover:text-[#4338CA] dark:text-indigo-300 dark:hover:text-indigo-200"
          >
            &larr; Back to Log In
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />}>
      <ForgotPasswordForm />
    </Suspense>
  );
}
