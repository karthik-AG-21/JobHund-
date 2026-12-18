export type UserRole = "user" | "admin";

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isVerified: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

export type JobSource =
  | "infopark"
  | "arbeitnow"
  | "greenhouse"
  | "remotive"
  | "lever";

export type WorkMode = "remote" | "hybrid" | "onsite" | "unknown";

export interface JobListing {
  id: string;
  title: string;
  company: string | null;
  description: string | null;
  location: string | null;
  workMode: WorkMode;
  employmentType: string | null;
  experienceLevel: string | null;
  category: string | null;
  salary: string | null;
  skills: string[];
  source: JobSource;
  externalId: string;
  applyUrl: string;
  publishedAt: string | null;
  fetchedAt: string | null;
  isActive: boolean;
}

export interface CategoryFacet {
  name: string;
  count: number;
}

export interface JobsListResponse {
  success: boolean;
  jobs: JobListing[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPrev: boolean;
    hasNext: boolean;
  };
  facets: {
    categories: CategoryFacet[];
    sources: JobSource[];
    modes: WorkMode[];
    locations: string[];
    employmentTypes: string[];
    experienceLevels: string[];
  };
  meta: {
    lastSyncedAt: string | null;
  };
}

export interface ProviderSyncState {
  source: JobSource;
  lastAttemptAt: string;
  lastSuccessAt: string | null;
  lastStatus: "success" | "failed" | "skipped";
  lastError: string | null;
  lastFetchedCount: number;
  lastInsertedCount: number;
  lastUpdatedCount: number;
  lastFailedCount: number;
}

export interface SyncRunLog {
  _id: string;
  trigger: "cron" | "manual" | "scheduler" | "cli";
  status: "running" | "success" | "partial" | "failed";
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  totals: {
    fetched: number;
    inserted: number;
    updated: number;
    failed: number;
  };
  notificationSent: boolean;
  notificationResult?: {
    attempted: number;
    sent: number;
    failed: number;
    removedExpired: number;
  };
  providers: Array<{
    source: JobSource;
    status: "success" | "failed" | "skipped";
    fetchedCount: number;
    insertedCount: number;
    updatedCount: number;
    failedCount: number;
    durationMs: number;
    errorMessage?: string;
  }>;
}

export interface SyncStatusResponse {
  success: boolean;
  totalActiveJobs: number;
  countsBySource: Record<string, number>;
  providerStates: ProviderSyncState[];
  recentRuns: SyncRunLog[];
}

export interface NotificationStatusResponse {
  success: boolean;
  pushAvailable: boolean;
  vapidPublicKey: string | null;
  subscribed: boolean;
  subscriptionCount: number;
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

export const jobsApi = {
  list(params: {
    page?: number;
    limit?: number;
    search?: string;
    source?: string;
    mode?: string;
    category?: string;
    location?: string;
    employmentType?: string;
    experience?: string;
  }) {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.search?.trim()) query.set("search", params.search.trim());
    if (params.source && params.source !== "all") query.set("source", params.source);
    if (params.mode && params.mode !== "all") query.set("mode", params.mode);
    if (params.category && params.category !== "all") {
      query.set("category", params.category);
    }
    if (params.location && params.location !== "all") {
      query.set("location", params.location);
    }
    if (params.employmentType && params.employmentType !== "all") {
      query.set("employmentType", params.employmentType);
    }
    if (params.experience && params.experience !== "all") {
      query.set("experience", params.experience);
    }
    const qs = query.toString();
    return request<JobsListResponse>(`/api/jobs${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  getById(id: string) {
    return request<{ success: boolean; job: JobListing }>(
      `/api/jobs/${encodeURIComponent(id)}`,
      { method: "GET" }
    );
  },

  getSyncStatus() {
    return request<SyncStatusResponse>("/api/jobs/sync/status", {
      method: "GET",
    });
  },

  triggerSync() {
    return request<{
      success: boolean;
      message: string;
      syncRun: SyncRunLog;
    }>("/api/jobs/sync", {
      method: "POST",
    });
  },
};

export const notificationsApi = {
  getStatus() {
    return request<NotificationStatusResponse>("/api/notifications/status", {
      method: "GET",
    });
  },

  subscribe(subscription: PushSubscriptionJSON) {
    return request<{
      success: boolean;
      message: string;
      subscriptionId: string;
    }>("/api/notifications/subscribe", {
      method: "POST",
      body: JSON.stringify({
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime ?? null,
        keys: subscription.keys,
      }),
    });
  },

  unsubscribe(endpoint?: string) {
    return request<{
      success: boolean;
      message: string;
      removedCount: number;
    }>("/api/notifications/subscribe", {
      method: "DELETE",
      body: JSON.stringify(endpoint ? { endpoint } : {}),
    });
  },
};
