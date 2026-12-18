import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import { env } from "../config/env.js";
import { AuthToken, type AuthTokenType } from "../models/AuthToken.js";
import { toSafeUser, User } from "../models/User.js";
import { sendPasswordResetEmail, sendVerificationEmail } from "../services/mailer.js";
import { canonicalSkill } from "../services/skillNormalization.js";
import { AppError } from "../utils/AppError.js";
import { safeErrorName } from "../utils/safeErrorName.js";
import {
  generateOpaqueToken,
  getAuthCookieOptions,
  getClearCookieOptions,
  hashToken,
  signAuthJwt,
} from "../utils/tokens.js";

const BCRYPT_ROUNDS = 12;

async function issueSingleUseToken(
  userId: string,
  type: AuthTokenType,
  ttlMinutes: number
): Promise<string> {
  // Invalidate any previous unused tokens of the same type for this user
  await AuthToken.updateMany(
    { userId, type, usedAt: null },
    { $set: { usedAt: new Date() } }
  );

  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

  await AuthToken.create({
    userId,
    type,
    tokenHash,
    expiresAt,
  });

  return rawToken;
}

async function consumeSingleUseToken(rawToken: string, type: AuthTokenType) {
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const consumed = await AuthToken.findOneAndUpdate(
    {
      tokenHash,
      type,
      usedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
    { returnDocument: "after" }
  );

  if (consumed) {
    return consumed;
  }

  const existing = await AuthToken.findOne({ tokenHash, type });
  if (existing?.usedAt) {
    throw new AppError("This link has already been used. Please request a new one.", 400, {
      code: "TOKEN_USED",
    });
  }
  if (existing && existing.expiresAt <= now) {
    throw new AppError("This link has expired. Please request a new one.", 400, {
      code: "TOKEN_EXPIRED",
    });
  }

  throw new AppError("This link is invalid or has expired. Please request a new one.", 400, {
    code: "TOKEN_INVALID",
  });
}

function setSessionCookie(res: Response, userId: string, tokenVersion: number): void {
  const jwtToken = signAuthJwt({ sub: userId, tokenVersion });
  res.cookie(env.COOKIE_NAME, jwtToken, getAuthCookieOptions());
}

export async function register(req: Request, res: Response): Promise<void> {
  const { fullName, email, password } = req.body as {
    fullName: string;
    email: string;
    password: string;
  };

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    if (!existingUser.isVerified) {
      throw new AppError(
        "An unverified account with this email already exists. Please resend the verification email.",
        409,
        { code: "EMAIL_NOT_VERIFIED" }
      );
    }
    throw new AppError("An account with this email already exists", 409, {
      code: "DUPLICATE_EMAIL",
    });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await User.create({
    fullName,
    email,
    passwordHash,
    isVerified: false,
  });

  const rawToken = await issueSingleUseToken(
      user._id.toString(),
      "email_verification",
      env.EMAIL_VERIFICATION_TTL_MINUTES
  );
  const verifyUrl = `${env.FRONTEND_URL}/verify-email?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
  try {
    await sendVerificationEmail({
      to: user.email,
      fullName: user.fullName,
      verifyUrl,
    });
  } catch (err) {
    console.error(
      "[auth] Verification email delivery failed:",
      safeErrorName(err),
    );
    // Clean up uncommitted registration if sending verification email failed
    await AuthToken.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });
    throw new AppError(
      "Unable to send the verification email. Please try again later.",
      500,
      { code: "EMAIL_SEND_FAILED" }
    );
  }

  res.status(201).json({
    success: true,
    message: "Account created. Please check your email to verify your address.",
    email: user.email,
  });
}

export async function verifyEmail(req: Request, res: Response): Promise<void> {
  const { token } = req.body as { token: string };
  const tokenDoc = await consumeSingleUseToken(token, "email_verification");

  const user = await User.findByIdAndUpdate(
    tokenDoc.userId,
    {
      $set: {
        isVerified: true,
        verifiedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  );

  if (!user) {
    throw new AppError("Account associated with this token no longer exists.", 404, {
      code: "USER_NOT_FOUND",
    });
  }

  // Invalidate any remaining verification tokens for this user
  await AuthToken.updateMany(
    { userId: user._id, type: "email_verification", usedAt: null },
    { $set: { usedAt: new Date() } }
  );

  setSessionCookie(res, user._id.toString(), user.tokenVersion);

  res.status(200).json({
    success: true,
    message: "Email verified successfully.",
    user: toSafeUser(user),
  });
}

export async function resendVerification(req: Request, res: Response): Promise<void> {
  const { email } = req.body as { email: string };
  const user = await User.findOne({ email });

  if (user && !user.isVerified) {
    try {
      const rawToken = await issueSingleUseToken(
        user._id.toString(),
        "email_verification",
        env.EMAIL_VERIFICATION_TTL_MINUTES
      );
      const verifyUrl = `${env.FRONTEND_URL}/verify-email?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
      await sendVerificationEmail({
        to: user.email,
        fullName: user.fullName,
        verifyUrl,
      });
    } catch (err) {
      console.error(
        "[auth] Verification resend failed:",
        safeErrorName(err),
      );
    }
  }

  res.status(200).json({
    success: true,
    message:
      "If an unverified account exists, a verification email has been requested.",
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body as { email: string; password: string };
  const user = await User.findOne({ email }).select("+passwordHash");

  if (!user) {
    throw new AppError("Invalid email or password", 401, {
      code: "INVALID_CREDENTIALS",
    });
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError("Invalid email or password", 401, {
      code: "INVALID_CREDENTIALS",
    });
  }

  if (!user.isVerified) {
    throw new AppError(
      "Please verify your email address before logging in.",
      403,
      { code: "EMAIL_NOT_VERIFIED" }
    );
  }

  setSessionCookie(res, user._id.toString(), user.tokenVersion);

  res.status(200).json({
    success: true,
    message: "Logged in successfully.",
    user: toSafeUser(user),
  });
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie(env.COOKIE_NAME, getClearCookieOptions());
  res.status(200).json({
    success: true,
    message: "Logged out successfully.",
  });
}

export async function me(req: Request, res: Response): Promise<void> {
  res.status(200).json({
    success: true,
    user: req.user,
  });
}

export async function updateProfile(req: Request, res: Response): Promise<void> {
  const { fullName, skills } = req.body as {
    fullName?: string;
    skills?: string[];
  };

  const updateSet: Record<string, unknown> = { ...req.body };
  if (fullName !== undefined) {
    updateSet.fullName = fullName;
  }
  if (skills !== undefined) {
    updateSet.skills = skills.map(canonicalSkill);
  }

  const user = await User.findByIdAndUpdate(
    req.user!.id,
    { $set: updateSet },
    { returnDocument: "after",runValidators:true }
  );

  if (!user) {
    throw new AppError("User not found", 404, { code: "USER_NOT_FOUND" });
  }

  res.status(200).json({
    success: true,
    message: "Profile updated.",
    user: toSafeUser(user),
  });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const { email } = req.body as { email: string };
  const user = await User.findOne({ email });

  if (user) {
    try {
      const rawToken = await issueSingleUseToken(
        user._id.toString(),
        "password_reset",
        env.PASSWORD_RESET_TTL_MINUTES
      );
      const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
      await sendPasswordResetEmail({
        to: user.email,
        fullName: user.fullName,
        resetUrl,
      });
    } catch (err) {
      console.error(
        "[auth] Password reset email request failed:",
        safeErrorName(err),
      );
    }
  }

  // Never reveal whether the email address is registered
  res.status(200).json({
    success: true,
    message:
      "If an account exists, a password reset email has been requested.",
  });
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const { token, password } = req.body as { token: string; password: string };
  const tokenDoc = await consumeSingleUseToken(token, "password_reset");

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  // Increment tokenVersion so all existing JWT sessions are immediately invalidated
  const user = await User.findByIdAndUpdate(
    tokenDoc.userId,
    {
      $set: { passwordHash },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: "after" }
  );

  if (!user) {
    throw new AppError("Account associated with this token no longer exists.", 404, {
      code: "USER_NOT_FOUND",
    });
  }

  await AuthToken.updateMany(
    { userId: user._id, type: "password_reset", usedAt: null },
    { $set: { usedAt: new Date() } }
  );

  res.clearCookie(env.COOKIE_NAME, getClearCookieOptions());

  res.status(200).json({
    success: true,
    message:
      "Password reset successfully. All old sessions have been signed out. Please log in.",
  });
}
