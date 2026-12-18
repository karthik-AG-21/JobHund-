import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";

const windowMs = env.AUTH_RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000;
const development = env.NODE_ENV !== "production";

export const authGeneralLimiter = rateLimit({
  windowMs,
  max: env.AUTH_GENERAL_RATE_LIMIT_MAX ?? (development ? 1000 : 120),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === "POST" && req.path === "/login",
  message: {
    success: false,
    code: "RATE_LIMIT_EXCEEDED",
    message: "Too many authentication requests. Please try again later.",
  },
});

export const authStrictLimiter = rateLimit({
  windowMs,
  max: env.AUTH_STRICT_RATE_LIMIT_MAX ?? (development ? 200 : 20),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: "RATE_LIMIT_EXCEEDED",
    message: "Too many attempts. Please wait a few minutes and try again.",
  },
});

export const authLoginLimiter = rateLimit({
  windowMs,
  max: env.AUTH_LOGIN_RATE_LIMIT_MAX ?? (development ? 100 : 10),
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: "RATE_LIMIT_EXCEEDED",
    message: "Too many attempts. Please wait a few minutes and try again.",
  },
});
