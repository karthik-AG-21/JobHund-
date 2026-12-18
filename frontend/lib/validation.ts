const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateFullName(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return "Full name is required";
  if (trimmed.length < 2) return "Full name must be at least 2 characters";
  if (trimmed.length > 100) return "Full name must be at most 100 characters";
  return undefined;
}

export function validateEmail(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return "Email address is required";
  if (!EMAIL_REGEX.test(trimmed)) return "Please enter a valid email address";
  return undefined;
}

export function validatePassword(value: string): string | undefined {
  if (!value) return "Password is required";
  if (value.length < 8) return "Password must be at least 8 characters";
  if (value.length > 128) return "Password must be at most 128 characters";
  return undefined;
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string
): string | undefined {
  if (!confirmPassword) return "Please confirm your password";
  if (password !== confirmPassword) return "Passwords do not match";
  return undefined;
}

export function getSafeNextPath(rawNext: string | null): string {
  if (
    !rawNext ||
    !rawNext.startsWith("/") ||
    rawNext.startsWith("//") ||
    rawNext.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(rawNext)
  ) {
    return "/jobs";
  }
  try {
    if (new URL(rawNext, "https://jobhund.invalid").origin !== "https://jobhund.invalid") {
      return "/jobs";
    }
  } catch {
    return "/jobs";
  }
  if (
    rawNext === "/login" ||
    rawNext === "/signup" ||
    rawNext === "/forgot-password" ||
    rawNext === "/reset-password"
  ) {
    return "/jobs";
  }
  return rawNext;
}

export type AuthContextPurpose = "login" | "signup" | "recovery";

export function getAuthContextMessage(
  rawNext: string | null,
  purpose: AuthContextPurpose = "login",
): string | null {
  if (!rawNext) return null;
  const safePath = getSafeNextPath(rawNext);
  const pathname = new URL(safePath, "https://jobhund.invalid").pathname;
  const destination =
    pathname.startsWith("/jobs/") && pathname.split("/").filter(Boolean).length > 1
      ? "job"
      : pathname === "/jobs" || pathname === "/jobs/"
        ? "jobs"
        : pathname === "/tracker" || pathname.startsWith("/tracker/")
          ? "tracker"
          : pathname === "/profile" || pathname.startsWith("/profile/")
            ? "profile"
            : pathname === "/notifications" ||
                pathname.startsWith("/notifications/")
              ? "notifications"
              : "other";

  if (purpose === "recovery") {
    const messages = {
      job: "After resetting your password, you can view this job.",
      jobs: "After resetting your password, you can browse jobs.",
      tracker: "After resetting your password, you can open your tracker.",
      profile: "After resetting your password, you can open your profile.",
      notifications:
        "After resetting your password, you can see your notifications.",
      other: "After resetting your password, you can continue.",
    };
    return messages[destination];
  }

  const action = purpose === "signup" ? "Sign up" : "Log in";
  const messages = {
    job: `${action} to view this job`,
    jobs: `${action} to browse jobs`,
    tracker: `${action} to open your tracker`,
    profile: `${action} to open your profile`,
    notifications: `${action} to see your notifications`,
    other: `${action} to continue`,
  };
  return messages[destination];
}
