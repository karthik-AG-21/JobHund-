"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";
import { Lock } from "lucide-react";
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
  validatePassword,
} from "@/lib/validation";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const safeNext = getSafeNextPath(rawNext);
  const nextQuery = rawNext ? `?next=${encodeURIComponent(safeNext)}` : "";
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmPassword?: string;
  }>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const authError = useAuthFormError("reset");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    authError.clear();

    const passwordErr = validatePassword(password);
    const confirmErr = validateConfirmPassword(password, confirmPassword);
    if (passwordErr || confirmErr) {
      setFieldErrors({
        password: passwordErr,
        confirmPassword: confirmErr,
      });
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      await authApi.resetPassword({
        token,
        password,
        confirmPassword,
      });
      setSuccessMessage("Your password has been updated. You can now log in.");
      setTimeout(() => {
        router.replace(`/login?reset=success${nextQuery ? `&${nextQuery.slice(1)}` : ""}`);
      }, 1200);
    } catch (err) {
      const mapped = authError.report(err);
      setFieldErrors({
        password: mapped.fieldErrors.password,
        confirmPassword: mapped.fieldErrors.confirmPassword,
      });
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
          { label: "Forgot", href: `/forgot-password${nextQuery}`, active: false },
          { label: "Reset", href: `/reset-password${nextQuery}`, active: true },
        ]}
      />

      <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
        Set a new password
      </h2>
      <p className="mt-1.5 mb-5 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
        Enter a new password of at least 8 characters for your {APP_NAME}{" "}
        account.
      </p>

      {!token && !successMessage ? (
        <AuthAlert
          variant="error"
          message="This link has expired. Request a new one."
          action={
            <Link
              href={`/forgot-password${nextQuery}`}
              className="font-semibold text-indigo-800 underline underline-offset-2 hover:text-indigo-950"
            >
              Request a reset link
            </Link>
          }
        />
      ) : null}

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
          action={
            authError.error.action === "request-reset" ? (
              <Link
                href={`/forgot-password${nextQuery}`}
                className="font-semibold underline underline-offset-2"
              >
                Request a new reset link
              </Link>
            ) : undefined
          }
        />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthInput
          id="reset-password"
          name="password"
          isPassword
          autoComplete="new-password"
          label="New password"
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
          id="reset-confirm-password"
          name="confirmPassword"
          isPassword
          autoComplete="new-password"
          label="Confirm new password"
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
          loadingText="Updating password..."
          disabled={
            !token || Boolean(successMessage) || authError.retrySeconds > 0
          }
        >
          Update Password
        </AuthSubmitButton>
      </form>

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

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
