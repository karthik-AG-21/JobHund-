import { cookies } from "next/headers";
import type { AuthUser } from "./api";

const COOKIE_NAME = "jobhund_token";
const BACKEND_URL = (process.env.BACKEND_URL || "http://localhost:5000").replace(/\/+$/, "");

export async function getServerSessionUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  try {
    const res = await fetch(`${BACKEND_URL}/api/auth/me`, {
      method: "GET",
      headers: {
        cookie: `${COOKIE_NAME}=${token}`,
      },
      redirect: "error",
      cache: "no-store",
    });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as { success?: boolean; user?: AuthUser };
    return data.user ?? null;
  } catch {
    return null;
  }
}
