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
  if (!rawNext) return "/jobs";
  if (!rawNext.startsWith("/") || rawNext.startsWith("//")) return "/jobs";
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
