import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { type SafeUser, toSafeUser, User } from "../models/User.js";
import { AppError } from "../utils/AppError.js";
import { getClearCookieOptions, verifyAuthJwt } from "../utils/tokens.js";

declare global {
  namespace Express {
    interface Request {
      user?: SafeUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[env.COOKIE_NAME] as string | undefined;

  if (!token) {
    return next(
      new AppError("Authentication required", 401, { code: "UNAUTHORIZED" })
    );
  }

  try {
    const payload = verifyAuthJwt(token);
    const user = await User.findById(payload.sub);

    if (!user || !user.isVerified || user.tokenVersion !== payload.tokenVersion) {
      res.clearCookie(env.COOKIE_NAME, getClearCookieOptions());
      return next(
        new AppError("Session expired or invalid. Please log in again.", 401, {
          code: "SESSION_INVALID",
        })
      );
    }

    req.user = toSafeUser(user);
    next();
  } catch {
    res.clearCookie(env.COOKIE_NAME, getClearCookieOptions());
    next(
      new AppError("Session expired or invalid. Please log in again.", 401, {
        code: "SESSION_INVALID",
      })
    );
  }
}
