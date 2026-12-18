import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { type SafeUser, toSafeUser, User } from "../models/User.js";
import { AppError } from "../utils/AppError.js";
import { getClearCookieOptions, verifyAuthJwt } from "../utils/tokens.js";

declare module "express-serve-static-core" {
  interface Request {
    user?: SafeUser;
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = req.cookies?.[env.COOKIE_NAME] as string | undefined;

  if (!token) {
    return next(
      new AppError("Authentication required", 401, { code: "UNAUTHORIZED" }),
    );
  }

  let payload;
  try {
    payload = verifyAuthJwt(token);
  } catch {
    res.clearCookie(env.COOKIE_NAME, getClearCookieOptions());
    return next(
      new AppError("Session expired. Please sign in again.", 401, {
        code: "SESSION_INVALID",
      }),
    );
  }
  try {
    const user = await User.findById(payload.sub);

    if (
      !user ||
      !user.isVerified ||
      user.tokenVersion !== payload.tokenVersion
    ) {
      res.clearCookie(env.COOKIE_NAME, getClearCookieOptions());
      return next(
        new AppError("Session expired or invalid. Please log in again.", 401, {
          code: "SESSION_INVALID",
        }),
      );
    }

    req.user = toSafeUser(user);
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAdmin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    return next(
      new AppError("Authentication required", 401, { code: "UNAUTHORIZED" }),
    );
  }

  if (req.user.role !== "admin") {
    return next(
      new AppError("Administrator privileges required", 403, {
        code: "FORBIDDEN",
      }),
    );
  }

  next();
}

export function requireCronSecret(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!env.CRON_SECRET) {
    return next(
      new AppError("Cron endpoint is not configured", 503, {
        code: "CRON_NOT_CONFIGURED",
      }),
    );
  }

  const headerSecret = req.get("x-cron-secret");
  const authHeader = req.get("authorization");
  const bearerSecret = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : undefined;
  const provided = headerSecret ?? bearerSecret ?? "";

  const expectedBuf = Buffer.from(env.CRON_SECRET, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");

  if (
    expectedBuf.length === 0 ||
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return next(
      new AppError("Invalid cron credentials", 401, {
        code: "INVALID_CRON_SECRET",
      }),
    );
  }

  next();
}
