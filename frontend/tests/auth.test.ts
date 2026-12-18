import assert from "node:assert/strict";
import test from "node:test";
import { mapAuthError } from "../lib/authErrors";
import {
  getAuthContextMessage,
  getSafeNextPath,
} from "../lib/validation";

test("redirect targets stay internal", () => {
  assert.equal(getSafeNextPath("/jobs/123?source=mail"), "/jobs/123?source=mail");
  assert.equal(getSafeNextPath("//example.com/jobs"), "/jobs");
  assert.equal(getSafeNextPath("https://example.com/jobs"), "/jobs");
  assert.equal(getSafeNextPath("/\\example.com"), "/jobs");
  assert.equal(getSafeNextPath("/jobs/\u0000"), "/jobs");
  assert.equal(getSafeNextPath("/login"), "/jobs");
});

test("auth banner text describes known destinations without exposing paths", () => {
  assert.equal(
    getAuthContextMessage("/jobs/6b24d8266c23f366fbc5bc22"),
    "Log in to view this job",
  );
  assert.equal(getAuthContextMessage("/jobs"), "Log in to browse jobs");
  assert.equal(getAuthContextMessage("/tracker"), "Log in to open your tracker");
  assert.equal(getAuthContextMessage("/profile"), "Log in to open your profile");
  assert.equal(
    getAuthContextMessage("/notifications"),
    "Log in to see your notifications",
  );
  assert.equal(getAuthContextMessage("/private"), "Log in to continue");
  assert.equal(
    getAuthContextMessage("/jobs/123", "signup"),
    "Sign up to view this job",
  );
  assert.equal(
    getAuthContextMessage("/jobs/123", "recovery"),
    "After resetting your password, you can view this job.",
  );
});

test("auth errors map to safe copy and known field messages", () => {
  assert.equal(
    mapAuthError(
      { status: 401, code: "INVALID_CREDENTIALS", message: "raw server detail" },
      "login",
    ).message,
    "Incorrect email or password. Please try again.",
  );
  assert.deepEqual(
    mapAuthError({ code: "EMAIL_NOT_VERIFIED" }, "login"),
    {
      message: "Please verify your email first",
      fieldErrors: {},
      action: "resend-verification",
    },
  );
  assert.equal(
    mapAuthError({ status: 409, code: "DUPLICATE_EMAIL" }, "signup").message,
    "An account with this email already exists. Log in instead.",
  );
  assert.equal(
    mapAuthError({ code: "TOKEN_EXPIRED", message: "raw token detail" }, "reset")
      .message,
    "This link has expired. Request a new one.",
  );
  assert.equal(
    mapAuthError({ status: 500, message: "database credentials leaked" }, "login")
      .message,
    "We couldn't connect. Check your internet and try again.",
  );
  assert.equal(
    mapAuthError(
      { status: 429, code: "RATE_LIMIT_EXCEEDED", retryAfterSeconds: 30 },
      "login",
    ).retryAfterSeconds,
    30,
  );
  assert.deepEqual(
    mapAuthError(
      {
        status: 400,
        code: "VALIDATION_ERROR",
        errors: { email: ["invalid"], password: ["invalid"] },
        message: "raw server detail",
      },
      "signup",
    ),
    {
      message: "Please check the highlighted fields.",
      fieldErrors: {
        email: "Enter a valid email address.",
        password: "Use a password between 8 and 128 characters.",
      },
    },
  );
});
