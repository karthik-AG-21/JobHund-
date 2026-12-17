export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  isVerified: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly errors?: Record<string, string[]>;

  constructor(
    message: string,
    status: number,
    code?: string,
    errors?: Record<string, string[]>
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "JobHund";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      "Unable to reach the authentication server. Make sure the backend is running.",
      0,
      "NETWORK_ERROR"
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    throw new ApiError(
      (typeof data.message === "string" && data.message) ||
        "Request failed. Please try again.",
      response.status,
      typeof data.code === "string" ? data.code : undefined,
      typeof data.errors === "object" && data.errors !== null
        ? (data.errors as Record<string, string[]>)
        : undefined
    );
  }

  return data as T;
}

export const authApi = {
  register(payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
  }) {
    return request<{ success: boolean; message: string; email: string }>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  verifyEmail(token: string) {
    return request<{ success: boolean; message: string; user: AuthUser }>(
      "/api/auth/verify-email",
      {
        method: "POST",
        body: JSON.stringify({ token }),
      }
    );
  },

  resendVerification(email: string) {
    return request<{ success: boolean; message: string }>(
      "/api/auth/resend-verification",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      }
    );
  },

  login(payload: { email: string; password: string }) {
    return request<{ success: boolean; message: string; user: AuthUser }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  logout() {
    return request<{ success: boolean; message: string }>("/api/auth/logout", {
      method: "POST",
    });
  },

  me() {
    return request<{ success: boolean; user: AuthUser }>("/api/auth/me", {
      method: "GET",
    });
  },

  forgotPassword(email: string) {
    return request<{ success: boolean; message: string }>(
      "/api/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      }
    );
  },

  resetPassword(payload: {
    token: string;
    password: string;
    confirmPassword: string;
  }) {
    return request<{ success: boolean; message: string }>(
      "/api/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },
};
