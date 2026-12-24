import { fetchWithRetry, requestSignal } from "./reliableFetch";

export type UserRole = "user" | "admin";

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  skills: string[];
  lastJobsVisitAt: string | null;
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
export type ExperienceTier = "fresher" | "entry" | "stretch";
export type LinkStatus =
  | "unchecked"
  | "ok"
  | "broken"
  | "blocked"
  | "expired"
  | "redirected";

export interface JobListing {
  id: string;
  title: string;
  company: string | null;
  description: string | null;
  rawDescription: string | null;
  descriptionQuality: "full" | "minimal";
  hasRealDescription: boolean;
  structuredSummary: string[];
  location: string | null;
  workMode: WorkMode;
  employmentType: string | null;
  experienceLevel: string | null;
  experienceTier: ExperienceTier;
  minExperience: number | null;
  maxExperience: number | null;
  fresherFriendly: boolean;
  category: string | null;
  salary: string | null;
  benefits: string | null;
  skills: string[];
  matchScore?: number | null;
  fieldProvenance: Record<string, "source" | "estimated">;
  source: JobSource;
  externalId: string;
  applyUrl: string;
  originalUrl: string;
  applyLinkSpecific: boolean;
  linkStatus: LinkStatus;
  lastCheckedAt: string | null;
  finalUrl: string | null;
  httpStatus: number | null;
  postedDate: string | null;
  publishedAt: string | null;
  fetchedAt: string | null;
  isActive: boolean;
}

export interface CategoryFacet {
  name: string;
  count: number;
}

export interface ExperienceOptionFacet {
  value: ExperienceTier;
  label: string;
  count: number;
}

export type ListingApplication = Pick<ApplicationStatusSummary, "status" | "savedAt">;

export interface JobsListResponse {
  success: boolean;
  jobs: (JobListing & { application: ListingApplication | null })[];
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
    experienceOptions: ExperienceOptionFacet[];
  };
  meta: {
    lastSyncedAt: string | null;
    previousJobsVisitAt: string | null;
  };
}

export interface JobSkillMatchResult {
  requiredSkills: string[];
  niceToHaveSkills: string[];
  matched: Array<{
    name: string;
    importance: "required" | "niceToHave";
    source: "Profile" | "Resume" | "Both";
  }>;
  resumeOnly: Array<{
    name: string;
    importance: "required" | "niceToHave";
    source: "Resume";
  }>;
  missing: Array<{
    name: string;
    importance: "required" | "niceToHave";
    descriptionQuote: string;
    practicalSuggestion: string;
  }>;
  score: number | null;
  label: string;
  scoreFormula: string;
  limitedDetails: boolean;
  hasResume: boolean;
  hasPrimaryRole: boolean;
  profileSkills: string[];
  resumeEdits: {
    missingKeywords: string[];
    suggestions: string[];
    templates: Array<{ before: string; after: string }>;
  };
}

export interface InAppNotification {
  id: string;
  type: "new_jobs" | "application_reminder" | "system";
  title: string;
  message: string;
  link: string;
  jobIds: string[];
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferenceData {
  inApp: boolean;
  email: boolean;
  frequency: "instant" | "daily" | "weekly";
  categories: string[];
  locations: string[];
  workModes: Array<"remote" | "hybrid" | "onsite">;
  keywords: string[];
  experienceTiers: ExperienceTier[];
  lastDigestSentAt: string | null;
}

export interface ProblemLinkRow {
  id: string;
  title: string;
  company: string | null;
  source: JobSource;
  applyUrl: string;
  originalUrl: string;
  finalUrl: string | null;
  linkStatus: LinkStatus;
  httpStatus: number | null;
  checkFailures: number;
  lastCheckedAt: string | null;
  reportCount: number;
}

export type ApplicationStatus =
  | "viewed"
  | "saved"
  | "apply_clicked"
  | "applied"
  | "interview"
  | "offer"
  | "rejected";

export type TrackerColumnStatus =
  | "saved"
  | "applied"
  | "interview"
  | "offer"
  | "rejected";

export interface StatusHistoryEntry {
  status: ApplicationStatus;
  date: string;
}

export interface ApplicationStatusSummary {
  status: ApplicationStatus;
  notes: string;
  viewedAt: string | null;
  savedAt: string | null;
  appliedAt: string | null;
  updatedAt: string;
  statusHistory: StatusHistoryEntry[];
}

export interface ApplicationRecord {
  id: string;
  userId?: string;
  jobId: string;
  status: ApplicationStatus;
  notes: string;
  statusHistory: StatusHistoryEntry[];
  viewedAt: string | null;
  savedAt: string | null;
  appliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  job?: {
    id: string;
    title: string;
    company: string | null;
    description: string | null;
    location: string | null;
    workMode: WorkMode;
    employmentType: string | null;
    experienceLevel: string | null;
    minExperience: number | null;
    maxExperience: number | null;
    fresherFriendly: boolean;
    category: string | null;
    salary: string | null;
    skills: string[];
    source: JobSource;
    externalId: string;
    applyUrl: string;
    postedDate: string | null;
  };
}

export interface ApplicationsListResponse {
  success: boolean;
  stats: {
    totalTracked: number;
    appliedThisWeek: number;
    interviews: number;
    offers: number;
  };
  applications: ApplicationRecord[];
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
  public readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    errors?: Record<string, string[]>,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return undefined;
  return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
}

const configuredName = process.env.NEXT_PUBLIC_APP_NAME?.trim();
export const APP_NAME =
  !configuredName || /^jo[bn]hun[dt]$/i.test(configuredName) ? "jobHunt" : configuredName;

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const signal = requestSignal(path.split("?")[0], init?.signal);
  function checkCancellation() {
    if (!signal.aborted) return;
    if (init?.signal?.aborted) throw init.signal.reason;
    const read = (init?.method ?? "GET") === "GET";
    throw new ApiError(
      read
        ? "The server took too long to respond. Please try again."
        : "The request timed out. Check whether it succeeded before trying again.",
      0,
      "REQUEST_TIMEOUT",
    );
  }
  let response: Response;
  try {
    response = await fetchWithRetry(path, {
      ...init,
      signal,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    checkCancellation();
    throw new ApiError(
      "Cannot reach the server. Check your connection and retry.",
      0,
      "NETWORK_ERROR"
    );
  }

  const unavailable = [502, 503, 504].includes(response.status);
  const temporaryMessage = "The server is temporarily unavailable. Please try again shortly.";
  let data: Record<string, unknown> = {};
  try {
    const parsed:unknown=await response.json()
    if(!parsed||typeof parsed!=="object")throw new Error("Missing response")
    data=parsed as Record<string,unknown>
  } catch {
    checkCancellation();
    throw new ApiError(
      unavailable ? temporaryMessage : "The server returned an unreadable response.",
      response.status,
      undefined,
      undefined,
      parseRetryAfter(response.headers.get("Retry-After")),
    )
  }

  if (!response.ok || data.success!==true) {
    throw new ApiError(
      response.status===401&&path!=="/api/auth/login"?"Your session expired. Please sign in again.":(typeof data.message === "string" && data.message) ||
        (unavailable ? temporaryMessage : "Request failed. Please try again."),
      response.status,
      typeof data.code === "string" ? data.code : undefined,
      typeof data.errors === "object" && data.errors !== null
        ? (data.errors as Record<string, string[]>)
        : undefined,
      parseRetryAfter(response.headers.get("Retry-After")),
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
      signal: AbortSignal.timeout(8_000),
    });
  },

  me() {
    return request<{ success: boolean; user: AuthUser }>("/api/auth/me", {
      method: "GET",
      cache: "no-store",
    });
  },

  updateProfile(payload: Record<string,string|string[]>) {
    return request<{ success: boolean; message: string; user: AuthUser }>(
      "/api/auth/profile",
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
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

export interface SkillSuggestionsResponse {
  success: boolean;
  items: string[];
  suggested: string[];
}

export const skillsApi = {
  suggest(query: string, role?: string) {
    const params = new URLSearchParams({ q: query });
    if (role) params.set("role", role);
    return request<SkillSuggestionsResponse>(
      `/api/skills/suggest?${params.toString()}`,
      { method: "GET" },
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
    hideMinimalWithoutLink?: boolean;
    showBrokenLinks?: boolean;
    posted?: string;
    sort?: "newest" | "oldest";
    appStatus?: "all" | "not_applied" | "applied";
    jobIds?: string;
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
    if (params.hideMinimalWithoutLink) query.set("hideMinimalWithoutLink", "true");
    if (params.showBrokenLinks) query.set("showBrokenLinks", "true");
    if (params.posted && params.posted !== "any") {
      query.set("posted", params.posted);
    }
    if (params.sort && params.sort !== "newest") {
      query.set("sort", params.sort);
    }
    if (params.appStatus && params.appStatus !== "all") {
      query.set("appStatus", params.appStatus);
    }
    if (params.jobIds?.trim()) {
      query.set("jobIds", params.jobIds.trim());
    }
    const qs = query.toString();
    return request<JobsListResponse>(`/api/jobs${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  markVisited() {
    return request<{ success: boolean }>("/api/jobs/visited", {
      method: "POST",
    });
  },

  getById(id: string) {
    return request<{
      success: boolean;
      job: JobListing;
      similarJobs?: JobListing[];
    }>(`/api/jobs/${encodeURIComponent(id)}`, { method: "GET" });
  },

  match(id: string) {
    return request<{ success: boolean } & JobSkillMatchResult>(
      `/api/jobs/${encodeURIComponent(id)}/match`,
      { method: "GET", cache: "no-store" },
    );
  },

  reportBrokenLink(id: string, reason?: string) {
    return request<{
      success: boolean;
      message: string;
      reportCount: number;
      recheckTriggered: boolean;
    }>(`/api/jobs/${encodeURIComponent(id)}/report-broken`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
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

  simulateImport() {
    return request<{
      success: boolean;
      message: string;
      summary: {
        runId: string;
        inserted: number;
        usersMatched: number;
        notificationsCreated: number;
        emailsQueued: number;
        emailsSent: number;
        emailsFailed: number;
        duplicatesSkipped: number;
      };
    }>("/api/jobs/simulate-import", {
      method: "POST",
    });
  },

  listProblemLinks(status = "all") {
    const qs = status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
    return request<{
      success: boolean;
      counts: { broken: number; expired: number; blocked: number };
      links: ProblemLinkRow[];
    }>(`/api/jobs/admin/links${qs}`, { method: "GET" });
  },

  recheckLink(id: string) {
    return request<{
      success: boolean;
      message: string;
      jobLink: {
        linkStatus: LinkStatus;
        httpStatus: number | null;
        checkFailures: number;
        lastCheckedAt: string | null;
        finalUrl: string | null;
      };
    }>(`/api/jobs/admin/links/${encodeURIComponent(id)}/recheck`, {
      method: "POST",
    });
  },
};

export const notificationsApi = {
  list(page = 1, limit = 15, signal?: AbortSignal) {
    return request<{
      success: boolean;
      notifications: InAppNotification[];
      unreadCount: number;
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
        hasPrev: boolean;
        hasNext: boolean;
      };
    }>(`/api/notifications?page=${page}&limit=${limit}`, { method: "GET", signal });
  },

  unreadCount(signal?: AbortSignal) {
    return request<{ success: boolean; unreadCount: number }>(
      "/api/notifications/unread-count",
      { method: "GET", signal }
    );
  },

  markRead(id: string) {
    return request<{
      success: boolean;
      unreadCount: number;
      notification: { id: string; readAt: string | null };
    }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: "PATCH",
    });
  },

  markAllRead() {
    return request<{
      success: boolean;
      markedCount: number;
      unreadCount: number;
    }>("/api/notifications/read-all", { method: "PATCH" });
  },

  getPreferences() {
    return request<{
      success: boolean;
      preferences: NotificationPreferenceData;
    }>("/api/notifications/preferences", { method: "GET" });
  },

  updatePreferences(
    payload: Partial<Omit<NotificationPreferenceData, "lastDigestSentAt">>
  ) {
    return request<{
      success: boolean;
      message: string;
      preferences: NotificationPreferenceData;
    }>("/api/notifications/preferences", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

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

export const applicationsApi = {
  list(params?: {
    status?: string;
    search?: string;
    workMode?: string;
    sort?: "newest" | "oldest" | "company_asc";
  }) {
    const query = new URLSearchParams();
    if (params?.status && params.status !== "all") query.set("status", params.status);
    if (params?.search?.trim()) query.set("search", params.search.trim());
    if (params?.workMode && params.workMode !== "all") {
      query.set("workMode", params.workMode);
    }
    if (params?.sort) query.set("sort", params.sort);
    const qs = query.toString();
    return request<ApplicationsListResponse>(
      `/api/applications${qs ? `?${qs}` : ""}`,
      { method: "GET" }
    );
  },

  batchStatuses(jobIds: string[]) {
    if (jobIds.length === 0) {
      return Promise.resolve({
        success: true,
        statuses: {} as Record<string, ApplicationStatusSummary>,
      });
    }
    const qs = new URLSearchParams({ jobIds: jobIds.join(",") }).toString();
    return request<{
      success: boolean;
      statuses: Record<string, ApplicationStatusSummary>;
    }>(`/api/applications/status?${qs}`, { method: "GET" });
  },

  recordView(jobId: string) {
    return request<{ success: boolean; application: ApplicationRecord }>(
      "/api/applications/view",
      {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }
    );
  },

  save(jobId: string) {
    return request<{
      success: boolean;
      message: string;
      application: ApplicationRecord;
    }>("/api/applications/save", {
      method: "POST",
      body: JSON.stringify({ jobId }),
    });
  },

  unsave(jobId: string) {
    return request<{
      success: boolean;
      message: string;
      application: ApplicationRecord | null;
    }>("/api/applications/save", {
      method: "DELETE",
      body: JSON.stringify({ jobId }),
    });
  },

  applyClick(jobId: string) {
    return request<{ success: boolean; application: ApplicationRecord }>(
      "/api/applications/apply-click",
      {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }
    );
  },

  update(
    jobId: string,
    payload: { status?: ApplicationStatus; notes?: string }
  ) {
    return request<{ success: boolean; application: ApplicationRecord }>(
      `/api/applications/${encodeURIComponent(jobId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  remove(jobId: string) {
    return request<{ success: boolean; message: string }>(
      `/api/applications/${encodeURIComponent(jobId)}`,
      { method: "DELETE" }
    );
  },
};
