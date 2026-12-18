import { NextResponse, type NextRequest } from "next/server";

import { checkSession, COOKIE_NAME, unavailableResponse } from "./lib/session";

const PROTECTED_PREFIXES = [
  "/jobs",
  "/profile",
  "/tracker",
  "/notifications",
  "/admin",
];
const AUTH_PATHS = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProtected = matchesPrefix(pathname, PROTECTED_PREFIXES);
  const isAuthPage = matchesPrefix(pathname, AUTH_PATHS);
  const isRoot = pathname === "/";

  if (!isProtected && !isAuthPage && !isRoot) {
    return NextResponse.next();
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;
  const session = token ? await checkSession(token) : null;
  if (session?.state === "unavailable") {
    if (isAuthPage) return NextResponse.next();
    return unavailableResponse();
  }
  const isAuthenticated = session?.state === "authenticated";

  if (isRoot) {
    const target = isAuthenticated ? "/jobs" : "/login";
    return NextResponse.redirect(new URL(target, request.url));
  }

  if (isProtected && !isAuthenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    const response = NextResponse.redirect(loginUrl);
    if (session?.state === "invalid") {
      response.cookies.delete(COOKIE_NAME);
    }
    return response;
  }

  if (isAuthPage && isAuthenticated) {
    return NextResponse.redirect(new URL("/jobs", request.url));
  }

  if (session?.state === "invalid") {
    const response = NextResponse.next();
    response.cookies.delete(COOKIE_NAME);
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/jobs/:path*",
    "/profile/:path*",
    "/tracker/:path*",
    "/notifications/:path*",
    "/admin/:path*",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
  ],
};
