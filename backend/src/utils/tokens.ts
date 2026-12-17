import crypto from "node:crypto";
import type { CookieOptions } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env, isProduction } from "../config/env.js";

export interface AuthJwtPayload {
  sub: string;
  tokenVersion: number;
  iat?: number;
  exp?: number;
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function signAuthJwt(payload: { sub: string; tokenVersion: number }): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyAuthJwt(token: string): AuthJwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (typeof decoded === "string" || !decoded.sub || typeof decoded.tokenVersion !== "number") {
    throw new Error("Invalid token payload");
  }
  return {
    sub: decoded.sub,
    tokenVersion: decoded.tokenVersion,
    iat: decoded.iat,
    exp: decoded.exp,
  };
}

function parseDurationMs(duration: string): number {
  const match = /^(\d+)([smhd])$/i.exec(duration.trim());
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * (multipliers[unit] ?? 24 * 60 * 60 * 1000);
}

export function getAuthCookieOptions(): CookieOptions {
  const sameSite = isProduction && env.COOKIE_SAME_SITE === "none" ? "none" : env.COOKIE_SAME_SITE;
  return {
    httpOnly: true,
    secure: isProduction || sameSite === "none",
    sameSite,
    path: "/",
    maxAge: parseDurationMs(env.JWT_EXPIRES_IN),
  };
}

export function getClearCookieOptions(): CookieOptions {
  const sameSite = isProduction && env.COOKIE_SAME_SITE === "none" ? "none" : env.COOKIE_SAME_SITE;
  return {
    httpOnly: true,
    secure: isProduction || sameSite === "none",
    sameSite,
    path: "/",
  };
}
