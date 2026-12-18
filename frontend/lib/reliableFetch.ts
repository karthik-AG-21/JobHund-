// One deadline for both attempts and the response body, including cold starts.
export function requestSignal(path: string, caller?: AbortSignal | null) {
  const ms =
    path === "/api/notifications/unread-count"
      ? 15_000
      : path === "/api/jobs/sync" || path === "/api/jobs/simulate-import"
        ? 180_000
        : 90_000;
  const deadline = AbortSignal.timeout(ms);
  return caller ? AbortSignal.any([caller, deadline]) : deadline;
}

const retryableReads = new Set([
  "/api/auth/me",
  "/api/auth/profile",
  "/api/jobs",
  "/api/applications",
  "/api/notifications",
  "/api/notifications/preferences",
]);

// Only explicit safe reads. Some GET endpoints, including unsubscribe, mutate state.
export async function fetchWithRetry(
  url: string,
  init: RequestInit & { signal: AbortSignal },
) {
  const path = new URL(url, "https://local.invalid").pathname;
  if ((init.method ?? "GET") !== "GET" || !retryableReads.has(path)) {
    return fetch(url, init);
  }
  try {
    const response = await fetch(url, init);
    if (
      ![502, 503, 504].includes(response.status) ||
      response.headers.has("Retry-After")
    ) {
      return response;
    }
    await response.body?.cancel();
  } catch (error) {
    if (init.signal.aborted || !(error instanceof TypeError)) throw error;
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 350));
  init.signal.throwIfAborted();
  return fetch(url, init);
}
