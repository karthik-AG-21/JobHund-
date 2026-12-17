"use client";

import Link from "next/link";
import React, { useState } from "react";
import { Mail } from "lucide-react";
import {
  AuthAlert,
  AuthInput,
  AuthSegmentedTabs,
  AuthSubmitButton,
} from "@/components/auth/AuthFormParts";
import { ApiError, authApi } from "@/lib/api";
import { validateEmail } from "@/lib/validation";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const err = validateEmail(email);
    if (err) {
      setEmailError(err);
      return;
    }

    setEmailError(undefined);
    setLoading(true);

    try {
      const res = await authApi.forgotPassword(email.trim());
      setSuccessMessage(res.message);
    } catch (apiErr) {
      if (apiErr instanceof ApiError) {
        setFormError(apiErr.message);
        if (apiErr.errors?.email?.[0]) {
          setEmailError(apiErr.errors.email[0]);
        }
      } else {
        setFormError("Unable to process request right now. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <AuthSegmentedTabs
        tabs={[
          { label: "Forgot", href: "/forgot-password", active: true },
          { label: "Reset", href: "/reset-password", active: false },
        ]}
      />

      <h2 className="text-[24px] font-bold tracking-tight text-slate-900">
        Reset your password
      </h2>
      <p className="mt-1.5 mb-5 text-[12.5px] leading-relaxed text-slate-500">
        Enter your account email and we will send a secure recovery link.
      </p>

      {successMessage ? (
        <AuthAlert variant="success" message={successMessage} />
      ) : null}
      {formError ? <AuthAlert variant="error" message={formError} /> : null}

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

        <AuthSubmitButton loading={loading} loadingText="Sending reset link...">
          Send Reset Link
        </AuthSubmitButton>
      </form>

      <div className="mt-5 text-center space-y-1.5">
        <div>
          <Link
            href="/login"
            className="text-[12.5px] font-medium text-[#4F46E5] hover:text-[#4338CA]"
          >
            &larr; Back to Log In
          </Link>
        </div>
      </div>
    </div>
  );
}
