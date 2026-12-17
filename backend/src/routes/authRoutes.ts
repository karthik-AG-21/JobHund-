import { Router } from "express";
import {
  forgotPassword,
  login,
  logout,
  me,
  register,
  resendVerification,
  resetPassword,
  verifyEmail,
} from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";
import { authGeneralLimiter, authStrictLimiter } from "../middleware/rateLimiters.js";
import { validateBody } from "../middleware/validate.js";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "../validators/authSchemas.js";

export const authRouter = Router();

authRouter.use(authGeneralLimiter);

authRouter.post("/register", authStrictLimiter, validateBody(registerSchema), register);
authRouter.post("/verify-email", authStrictLimiter, validateBody(verifyEmailSchema), verifyEmail);
authRouter.post(
  "/resend-verification",
  authStrictLimiter,
  validateBody(resendVerificationSchema),
  resendVerification
);
authRouter.post("/login", authStrictLimiter, validateBody(loginSchema), login);
authRouter.post("/logout", logout);
authRouter.get("/me", requireAuth, me);
authRouter.post(
  "/forgot-password",
  authStrictLimiter,
  validateBody(forgotPasswordSchema),
  forgotPassword
);
authRouter.post(
  "/reset-password",
  authStrictLimiter,
  validateBody(resetPasswordSchema),
  resetPassword
);
