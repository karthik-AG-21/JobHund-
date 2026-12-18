import { cache } from "react";
import { cookies } from "next/headers";
import type { AuthUser } from "./api";

import { redirect } from "next/navigation";
import { checkSession, COOKIE_NAME } from "./session";

// React shares the pending validation only within this server render.
export const getServerSessionUser = cache(async (): Promise<AuthUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  const session = await checkSession(token);
  if (session.state === "unavailable") redirect("/session-unavailable");
  return session.state === "authenticated" ? session.user : null;
});
