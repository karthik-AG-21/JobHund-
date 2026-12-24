import { NextResponse } from "next/server";
import { COOKIE_NAME } from "@/lib/session";

export function POST(request: Request) {
  // Require a custom header so cross-origin forms cannot trigger logout.
  if (request.headers.get("X-Clear-Session") !== "1") {
    return new Response(null, { status: 403 });
  }
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
