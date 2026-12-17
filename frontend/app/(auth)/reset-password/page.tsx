"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";
import { Lock } from "lucide-react";
import {
  AuthAlert,
  AuthInput,
  AuthSegmentedTabs,
  AuthSubmitButton,
} from "@/components/auth/AuthFormParts";
import { ApiError, APP_NAME, authApi } from "@/lib/api";
import { validateConfirmPassword, validatePassword } from "@/lib/validation";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [tokenExpiredOrInvalid, setTokenExpiredOrInvalid] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setTokenExpiredOrInvalid(false);

    if (!token) {
      setTokenExpiredOrInvalid(true);
      setFormError(
        "No reset token was found in this link. Please request a new password reset email."
      );
      return;
    }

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
      const res = await authApi.resetPassword({
        token,
        password,
        confirmPassword,
      });
      setSuccessMessage(res.message);
      setTimeout(() => {
        router.replace("/login?reset=success");
      }, 1200);
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.errors) {
          setFieldErrors({
            password: err.errors.password?.[0],
            confirmPassword: err.errors.confirmPassword?.[0],
          });
        }
        if (
          err.code === "TOKEN_EXPIRED" ||
          err.code === "TOKEN_USED" ||
          err.code === "TOKEN_INVALID"
        ) {
          setTokenExpiredOrInvalid(true);
        }
      } else {
        setFormError("Unable to reset password right now. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <AuthSegmentedTabs
        tabs={[
          { label: "Forgot", href: "/forgot-password", active: false },
          { label: "Reset", href: "/reset-password", active: true },
        ]}
      />

      <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
        Set a new password
      </h2>
      <p className="mt-1.5 mb-5 text-[12.5px] leading-relaxed text-slate-500">
        Enter a new password of at least 8 characters for your {APP_NAME}{" "}
        account.
      </p>

      {!token && !formError && !successMessage ? (
        <AuthAlert
          variant="info"
          message="Open the password reset link from your email, or request a new recovery link."
          action={
            <Link
              href="/forgot-password"
              className="font-semibold text-indigo-800 underline underline-offset-2 hover:text-indigo-950"
            >
              Request a reset link
            </Link>
          }
        />
      ) : null}

      {successMessage ? (
        <AuthAlert variant="success" message={successMessage} />
      ) : null}

      {formError ? (
        <AuthAlert
          variant="error"
          message={formError}
          action={
            tokenExpiredOrInvalid ? (
              <Link
                href="/forgot-password"
                className="font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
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
          disabled={!token || Boolean(successMessage)}
        >
          Update Password
        </AuthSubmitButton>
      </form>

      <div className="mt-5 text-center">
        <Link
          href="/login"
          className="text-[12.5px] font-medium text-[#4F46E5] hover:text-[#4338CA]"
        >
          &larr; Back to Log In
        </Link>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-slate-100" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
