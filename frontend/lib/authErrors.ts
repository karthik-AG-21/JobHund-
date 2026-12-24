export type AuthFormContext =
  | "login"
  | "signup"
  | "forgot"
  | "reset"
  | "verify"
  | "resend";

export type AuthFieldErrors = Partial<
  Record<"fullName" | "email" | "password" | "confirmPassword", string>
>;

export type AuthErrorAction =
  | "resend-verification"
  | "login"
  | "request-reset"
  | "request-verification";

export interface FriendlyAuthError {
  message: string;
  fieldErrors: AuthFieldErrors;
  retryAfterSeconds?: number;
  action?: AuthErrorAction;
}

const fieldMessages: Record<keyof AuthFieldErrors, string> = {
  fullName: "Enter a valid full name.",
  email: "Enter a valid email address.",
  password: "Use a password between 8 and 128 characters.",
  confirmPassword: "Passwords do not match.",
};

function getFieldErrors(errors: unknown): AuthFieldErrors {
  if (!errors || typeof errors !== "object") return {};
  const source = errors as Record<string, unknown>;
  const result: AuthFieldErrors = {};
  for (const key of Object.keys(fieldMessages) as Array<
    keyof AuthFieldErrors
  >) {
    if (Array.isArray(source[key]) && source[key].length > 0) {
      result[key] = fieldMessages[key];
    }
  }
  return result;
}

export function mapAuthError(
  error: unknown,
  context: AuthFormContext,
): FriendlyAuthError {
  const value =
    typeof error === "object" && error !== null
      ? (error as {
          status?: unknown;
          code?: unknown;
          errors?: unknown;
          retryAfterSeconds?: unknown;
        })
      : {};
  const status = typeof value.status === "number" ? value.status : 0;
  const code = typeof value.code === "string" ? value.code : "";
  const fieldErrors = getFieldErrors(value.errors);
  const retryAfterSeconds =
    typeof value.retryAfterSeconds === "number" &&
    Number.isFinite(value.retryAfterSeconds) &&
    value.retryAfterSeconds > 0
      ? Math.ceil(value.retryAfterSeconds)
      : undefined;

  if (code === "SESSION_UNCONFIRMED") {
    return {
      message: "We couldn't confirm your session. Allow cookies for this site and try again.",
      fieldErrors: {},
    };
  }

  if (
    context === "login" &&
    (code === "INVALID_CREDENTIALS" || status === 401)
  ) {
    return {
      message: "Incorrect email or password. Please try again.",
      fieldErrors: {},
    };
  }

  if (code === "EMAIL_NOT_VERIFIED") {
    return {
      message: "Please verify your email first",
      fieldErrors: {},
      action: "resend-verification",
    };
  }

  if (
    context === "signup" &&
    (code === "DUPLICATE_EMAIL" || status === 409)
  ) {
    return {
      message: "An account with this email already exists. Log in instead.",
      fieldErrors: {},
      action: "login",
    };
  }

  if (
    code === "TOKEN_EXPIRED" ||
    code === "TOKEN_USED" ||
    code === "TOKEN_INVALID"
  ) {
    return {
      message:
        context === "verify"
          ? "This verification link has expired or is invalid. Request a new one."
          : "This link has expired. Request a new one.",
      fieldErrors: {},
      action:
        context === "verify" ? "request-verification" : "request-reset",
    };
  }

  if (code === "REQUEST_TIMEOUT" || [502, 503, 504].includes(status)) {
    return {
      message: code === "REQUEST_TIMEOUT"
        ? "The server took too long to respond. Check your account or inbox before retrying."
        : "The server is temporarily unavailable. Please try again shortly.",
      fieldErrors: {},
    };
  }

  if (status === 429 || code === "RATE_LIMIT_EXCEEDED") {
    return {
      message: "Too many attempts. Please wait a few minutes and try again.",
      fieldErrors: {},
      retryAfterSeconds,
    };
  }

  if (code === "VALIDATION_ERROR" || status === 400) {
    if (Object.keys(fieldErrors).length > 0) {
      return {
        message: "Please check the highlighted fields.",
        fieldErrors,
      };
    }
    if (context === "reset" || context === "verify") {
      return {
        message:
          context === "verify"
            ? "This verification link has expired or is invalid. Request a new one."
            : "This link has expired. Request a new one.",
        fieldErrors: {},
        action:
          context === "verify" ? "request-verification" : "request-reset",
      };
    }
  }

  return {
    message: "We couldn't connect. Check your internet and try again.",
    fieldErrors: {},
  };
}
