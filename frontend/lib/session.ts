import type { AuthUser } from "./api";
import { fetchWithRetry, requestSignal } from "./reliableFetch";

const backend = (process.env.BACKEND_URL || "http://localhost:5000").replace(
  /\/+$/,
  "",
);
export const COOKIE_NAME = "jobhund_token";

type Session =
  | { state: "authenticated"; user: AuthUser }
  | { state: "invalid" | "unavailable" };

export async function checkSession(token: string): Promise<Session> {
  const path = "/api/auth/me";
  try {
    const response = await fetchWithRetry(backend + path, {
      method: "GET",
      headers: { cookie: COOKIE_NAME + "=" + token },
      redirect: "error",
      cache: "no-store",
      signal: requestSignal(path),
    });
    if (response.status === 401) return { state: "invalid" };
    if (!response.ok) return { state: "unavailable" };
    const data = (await response.json()) as {
      success?: boolean;
      user?: AuthUser;
    };
    if (
      data?.success === true &&
      data.user?.id &&
      data.user.isVerified === true
    ) {
      return { state: "authenticated", user: data.user };
    }
  } catch {
    // Transport failures and malformed responses cannot establish or invalidate a session.
    return { state: "unavailable" };
  }
  return { state: "unavailable" };
}

// Respond directly so the original URL stays available for a safe, manual reload.
// A streamed Next.js page rewrite can override the requested 503 with a 200.
export function unavailableResponse(retry: "" | "/jobs" = "") {
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      "<title>JobHund temporarily unavailable</title>" +
      "<style>:root{color-scheme:light dark}main{max-width:28rem;margin:12vh auto;padding:1.5rem;font:1rem/1.5 system-ui}h1{font-size:1.25rem}</style>" +
      "<main><h1>We couldn&#39;t check your session</h1>" +
      "<p>The server may be starting up. Wait a moment and try again.</p>" +
      '<a href="' +
      retry +
      '">Try again</a></main></html>',
    {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Retry-After": "10",
      },
    },
  );
}
